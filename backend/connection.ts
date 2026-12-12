import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  type WASocket,
  type Contact,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import pino from 'pino';
import path from 'path';
import fs from 'fs/promises';
import { dashboard } from './DashboardServer';

/**
 * WXATA Connection Manager
 * Implements stability patterns for Baileys/WhatsApp Protocol
 */

// Baileys logs every undecryptable message as a ~1KB error; on a broken session that floods the logs and CPU.
// Count them all, print the first and every 50th.
const logger = pino({
  level: 'warn',
  hooks: {
    logMethod(args, method) {
      if (args[1] === 'failed to decrypt message' && stats.decryptFailures++ % 50 !== 0) return;
      method.apply(this, args);
    },
  },
});

import fsSync from 'fs';
import { stats } from './health.js';

const RECONNECT_INTERVALS = [5000, 15000, 30000, 60000]; // Exponential backoff

export function authDirFor(accountId: string) {
  return fsSync.existsSync('/data')
    ? `/data/auth_info_${accountId}`
    : path.resolve(__dirname, `auth_info_${accountId}`);
}

/** Delete only the Signal session-* files; creds, pre-keys and identities stay, so no re-pair is needed. */
export async function clearSignalSessions(accountId: string): Promise<number> {
  const dir = authDirFor(accountId);
  const files = (await fs.readdir(dir).catch(() => [] as string[])).filter(f => f.startsWith('session-'));
  await Promise.all(files.map(f => fs.rm(path.join(dir, f), { force: true })));
  return files.length;
}

interface ConnectionOptions {
  accountId: "primary" | "secondary";
  phoneNumber?: string;
  usePairingCode?: boolean;
  onQR?: (qr: string) => void;
  onPairingCode?: (code: string) => void;
  onOpen?: () => void;
  onLogout?: () => void;
  onSocketCreated?: (sock: WASocket) => void;
}

export class WXATAConnection {
  private sock: WASocket | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private isConnected = false;
  private isShuttingDown = false;

  constructor(private options: ConnectionOptions) {}

  public get accountId() {
    return this.options.accountId;
  }

  private getAuthDir() {
    return authDirFor(this.options.accountId);
  }

  /** True while a backoff reconnect is already scheduled. */
  public isReconnecting() {
    return this.reconnectTimer !== null;
  }

  /**
   * Initialize the connection with robust state handling
   */
  public async createConnection(): Promise<WASocket> {
    // Refuse to spawn a connection on a manager that was explicitly shut down
    // (e.g. by LOGOUT / CLEAR_AUTH / destroy) — otherwise a stale reconnect
    // timer could resurrect the session and attach duplicate handlers.
    if (this.isShuttingDown) {
      logger.info(`createConnection skipped — manager for ${this.options.accountId} is shut down`);
      dashboard.log(this.options.accountId, 'WARN', 'Blocked a stale connection attempt on a shut-down session.');
      return (this.sock ?? null) as WASocket;
    }
    const authDir = this.getAuthDir();
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();

    dashboard.setConnectionStatus(this.options.accountId, 'CONNECTING');

    this.sock = makeWASocket({
      version,
      printQRInTerminal: false,
      mobile: false,
      logger,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      // Fingerprinting: Use a more stable, standard browser string
      browser: ['Mac OS', 'Chrome', '121.0.0.0'],
      connectTimeoutMs: 120000,
      defaultQueryTimeoutMs: 0,
      keepAliveIntervalMs: 30000,    // 30s keepalive — avoids WhatsApp rate-limiting while still detecting stalls
      retryRequestDelayMs: 250,      // faster retry on failed requests
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
      markOnlineOnConnect: true,

      // Do NOT ignore status@broadcast here. For ignored JIDs Baileys NACKs each
      // incoming node (error=UnhandledError), and WhatsApp answers a NACK on status
      // media by killing the stream ("Stream Errored (ack)", ~every 50 min, then a
      // reconnect + session errors). Let Baileys ack statuses normally; the message
      // handler in index.ts already skips status@broadcast.
      // Other broadcast lists are still ignored.
      shouldIgnoreJid: (jid) => {
        return jid !== 'status@broadcast' && !!jid?.endsWith('@broadcast');
      },

      // Fix for Bun's websocket implementation
      patchMessageBeforeSending: (message) => {
        return message;
      },
      // Return empty message for unknown keys so Baileys doesn't stall
      // waiting for a retry that will never come.
      getMessage: async (_key) => {
        return { conversation: '' };
      },
    });

    if (this.options.onSocketCreated) {
      this.options.onSocketCreated(this.sock);
    }

    // Connection events (single handler for all connection.update events)
    this.sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      // Handle Pairing Code — request it when QR arrives (or re-request on reconnect)
      if (qr && this.options.usePairingCode && !this.sock!.authState.creds.registered && this.options.phoneNumber) {
        try {
          const code = await this.sock!.requestPairingCode(this.options.phoneNumber.replace(/\D/g, ''));
          if (this.options.onPairingCode) this.options.onPairingCode(code);
          dashboard.log(this.options.accountId, 'SUCCESS', `Pairing code generated for ${this.options.phoneNumber}`);
        } catch (err) {
          logger.error({ err }, 'Failed to request pairing code');
          dashboard.log(this.options.accountId, 'ERROR', 'Failed to generate pairing code');
        }
      }

      if (qr && !this.options.usePairingCode && this.options.onQR) {
        this.options.onQR(qr);
      }

      if (connection === 'close') {
        this.isConnected = false;
        dashboard.setConnectionStatus(this.options.accountId, 'DISCONNECTED');
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const reason = lastDisconnect?.error;

        console.log(`[${this.options.accountId.toUpperCase()}] Connection closed. Reason: ${statusCode} (${reason})`);
        dashboard.log(this.options.accountId, 'ERROR', `Connection closed: ${statusCode}`);

        if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
          logger.warn(`Auth failure (${statusCode}). Clearing session and stopping — manual re-pair required.`);
          dashboard.log(this.options.accountId, 'WARN', `Auth failure (${statusCode}). Session cleared. Please re-pair from the dashboard.`);
          await this.clearSession();
          this.reconnectAttempts = 0;
          if (this.options.onLogout) this.options.onLogout();
          // Do NOT reconnect — credentials are gone. The dashboard must issue a new START_CONNECTION.
        } else if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
          logger.error('Connection replaced by another session. Stopping reconnects to prevent conflict loops.');
          dashboard.log(this.options.accountId, 'ERROR', 'Session taken over by another instance. Please restart the container if this is unexpected.');
          // Do not automatically reconnect on 440. This allows PaaS rolling-deployments to cleanly transition
          // by letting the old container die instead of fighting the new container for the session.
        } else {
          // Make sure to clean up the old socket before reconnecting to prevent memory leaks and zombie listeners
          try { this.sock?.ws?.close(); } catch {}
          this.sock?.ev.removeAllListeners('connection.update');
          this.sock?.ev.removeAllListeners('creds.update');
          if (!this.isShuttingDown) {
            this.handleReconnect();
          }
        }
      } else if (connection === 'open') {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        dashboard.setConnectionStatus(this.options.accountId, 'CONNECTED');
        console.log('\n----------------------------------------');
        console.log(`🟢 WXATA: Protocol connection established (${this.options.accountId.toUpperCase()})`);
        console.log('----------------------------------------\n');
        dashboard.log(this.options.accountId, 'SUCCESS', 'WhatsApp Protocol connection established');
        if (this.options.onOpen) this.options.onOpen();
      }
    });

    // Handle History Sync
    this.sock.ev.on('messaging-history.set', ({ isLatest }) => {
      const msg = `Syncing chat history (isLatest: ${isLatest}). Please wait...`;
      console.log(`📡 WXATA (${this.options.accountId.toUpperCase()}): ${msg}`);
      dashboard.log(this.options.accountId, 'INFO', msg);
      if (isLatest) {
        dashboard.log(this.options.accountId, 'SUCCESS', 'Initial history sync completed! Bot is ready to receive commands.');
      }
    });

    // Atomic credential updates
    this.sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
      } catch (err) {
        logger.error({ err }, 'Failed to save credentials atomically');
      }
    });

    return this.sock;
  }

  /**
   * Exponential backoff reconnection logic
   */
  private handleReconnect() {
    const delay = RECONNECT_INTERVALS[Math.min(this.reconnectAttempts, RECONNECT_INTERVALS.length - 1)] ?? 60000;
    this.reconnectAttempts++;
    stats.reconnects++;

    logger.info(`Reconnecting in ${delay / 1000}s (Attempt ${this.reconnectAttempts})...`);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.createConnection(), delay);
  }

  /**
   * Cleanly wipe session data to prevent corruption loops
   */
  public async clearSession() {
    try {
      const authDir = this.getAuthDir();
      await fs.rm(authDir, { recursive: true, force: true });
      logger.info(`Session data wiped successfully for ${this.options.accountId}`);
    } catch (err) {
      logger.error({ err }, `Failed to wipe session data for ${this.options.accountId}`);
    }
  }

  public getSocket() {
    return this.sock;
  }

  /**
   * Explicitly logout and clear session data
   */
  public async logout() {
    try {
      if (this.sock) {
        await this.sock.logout();
      }
    } catch (err) {
      logger.error({ err }, 'Error during socket logout');
    } finally {
      await this.clearSession();
    }
  }

  /**
   * Completely shut down the connection and prevent reconnects
   */
  public async destroy() {
    this.isShuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      if (this.sock) {
        this.sock.ev.removeAllListeners('connection.update');
        this.sock.ev.removeAllListeners('creds.update');
        this.sock.ev.removeAllListeners('messaging-history.set');
        this.sock.ws.close();
      }
    } catch (err) {
      logger.error({ err }, 'Error during socket destruction');
    }
  }
}
