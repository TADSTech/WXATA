import { describe, it, expect } from "bun:test";
import { getHealth, stats, VERSION } from "./health";

describe("health", () => {
  it("reports the root package version", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("includes live counters and sane memory numbers", () => {
    stats.decryptFailures = 7;
    const h = getHealth();
    expect(h.decryptFailures).toBe(7);
    expect(h.memTotalMb).toBeGreaterThan(0);
    expect(h.memUsedMb).toBeLessThanOrEqual(h.memTotalMb);
    expect(h.version).toBe(VERSION);
  });

  it("returns a steal percentage between 0 and 100, or null off Linux", () => {
    getHealth();
    const s = getHealth().cpuSteal;
    expect(s === null || (s >= 0 && s <= 100)).toBe(true);
  });
});
