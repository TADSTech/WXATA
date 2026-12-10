import os from "os";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Counters bumped from connection.ts / index.ts and reported to the dashboard. */
export const stats = { decryptFailures: 0, reconnects: 0, watchdogRestarts: 0 };

export const VERSION: string = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "package.json"), "utf8")).version ?? "unknown";
  } catch {
    return "unknown";
  }
})();

let lastCpu: number[] | null = null;

/** Percent of CPU time the hypervisor stole since the last call; null off Linux. */
function cpuStealPercent(): number | null {
  try {
    const f = fs.readFileSync("/proc/stat", "utf8").split("\n")[0]!.trim().split(/\s+/).slice(1, 9).map(Number);
    const prev = lastCpu;
    lastCpu = f;
    if (!prev) return null;
    const total = f.reduce((a, b) => a + b, 0) - prev.reduce((a, b) => a + b, 0);
    return total > 0 ? Math.round((((f[7] ?? 0) - (prev[7] ?? 0)) / total) * 1000) / 10 : null;
  } catch {
    return null;
  }
}

export interface HealthInfo {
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

export function getHealth(): HealthInfo {
  const mb = (n: number) => Math.round(n / 1048576);
  return {
    version: VERSION,
    load1: Math.round((os.loadavg()[0] ?? 0) * 100) / 100,
    cpuSteal: cpuStealPercent(),
    memUsedMb: mb(os.totalmem() - os.freemem()),
    memTotalMb: mb(os.totalmem()),
    rssMb: mb(process.memoryUsage().rss),
    ...stats,
  };
}
