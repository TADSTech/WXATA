# Changelog

## 2.1.0

### Security
- Dashboard WebSocket: broadcasts (QR codes, logs, status) now reach only authenticated clients. Before, a client was added to the broadcast list before the password check, so for its first 5 seconds anyone could receive the pairing QR.
- Dashboard WebSocket: commands from clients that have not authenticated are now ignored. Previously, with `DASHBOARD_PASSWORD` set, an unauthenticated client's first message ran as a command before the auth handler closed the socket.

### Stability
- Undecryptable-message errors are counted and logged once per 50 instead of each time, which flooded logs and burned CPU on small hosts.
- Watchdog: the silence threshold doubles after each restart that gets no message (up to 8x), and it no longer restarts a connection that is already in backoff. This stops reconnect and redelivery storms.
- `useWXATASocket`: fixed a stale `status` closure that reset the reconnect counter and re-set status on every message.

### Dashboard
- Restyled: graphite neutrals with one amber accent, IBM Plex Sans with Plex Mono for logs and figures, sentence-case labels, line icons instead of emoji, and a status lamp for the connection. The header version now comes from `package.json` instead of the stale hard-coded v1.0.0.
- New **System Health** panel: server version, CPU steal, load, memory, decrypt failures, reconnects, watchdog restarts.
- Update check: warns when the server version differs from the dashboard version.
- Quick Actions: **Repair Sessions (keep login)** removes only Signal `session-*` files and reconnects without a new QR; **Clear Server Log Files** truncates `logs/*.log`.
- Fixed `Mist` background re-randomising on every render.
- Removed unreachable loading screens; lint is clean (0 errors).

### Tests
- Fixed 9 failing frontend tests (stale theme default, WebSocket mock timing). Added tests for the health panel and `getHealth`.
