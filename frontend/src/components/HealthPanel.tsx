import { Cpu, ArrowUpCircle } from 'lucide-react';
import { DASHBOARD_VERSION } from '../version';

export interface Health {
  version: string;
  load1: number;
  cpuSteal: number | null;
  memUsedMb: number;
  memTotalMb: number;
  rssMb: number;
  decryptFailures: number;
  reconnects: number;
  watchdogRestarts: number;
}

// Steal above these means the host, not the bot, is the bottleneck.
const stealTone = (n: number) => (n >= 60 ? 'text-danger-text' : n >= 30 ? 'text-warning-text' : 'text-accent-light');

function Row({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-text-muted">{label}</span>
      <span className={`font-medium ${tone}`}>{value}</span>
    </div>
  );
}

export function HealthPanel({ health }: { health: Health | null }) {
  if (!health) return null;
  const outdated = health.version !== 'unknown' && DASHBOARD_VERSION !== 'dev' && health.version !== DASHBOARD_VERSION;
  const steal = health.cpuSteal;

  return (
    <div className="bg-bg-panel border border-border-subtle rounded-2xl p-5 space-y-3 shadow-sm text-xs">
      <h3 className="uppercase tracking-wide opacity-60 border-b border-border-subtle pb-2 font-medium flex items-center gap-2">
        <Cpu className="w-3.5 h-3.5" /> System Health
      </h3>
      <Row label="Server version" value={`v${health.version}`} />
      {outdated && (
        <div className="flex items-center gap-2 text-warning-text border border-warning-subtle bg-warning-subtle px-2.5 py-1.5 rounded-xl">
          <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Server runs v{health.version}, dashboard is v{DASHBOARD_VERSION}. Redeploy the backend.</span>
        </div>
      )}
      {steal !== null && <Row label="CPU steal" value={`${steal}%`} tone={stealTone(steal)} />}
      {steal !== null && steal >= 30 && (
        <p className="text-text-muted">The host is throttling this VM. Slowness and reconnects are likely not the bot's fault.</p>
      )}
      <Row label="Load (1m)" value={health.load1} />
      <Row label="Host memory" value={`${health.memUsedMb} / ${health.memTotalMb} MB`} />
      <Row label="Bot memory" value={`${health.rssMb} MB`} />
      <Row label="Decrypt failures" value={health.decryptFailures} tone={health.decryptFailures > 0 ? 'text-warning-text' : ''} />
      <Row label="Reconnects" value={health.reconnects} />
      <Row label="Watchdog restarts" value={health.watchdogRestarts} />
    </div>
  );
}
