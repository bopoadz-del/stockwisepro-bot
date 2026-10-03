import fs from 'fs';
import path from 'path';
import { logger } from './logger';

/**
 * Free-tier guard for metered third-party APIs. Counts calls per period
 * (UTC day or UTC month) and refuses once the budget is spent, so a polling
 * loop can never run a free plan into overage or lockout. Counters are
 * persisted to DATA_DIR so a restart does not reset them.
 */
type Period = 'day' | 'month';

const dataDir = process.env.DATA_DIR || './data';

function periodKey(period: Period): string {
  const iso = new Date().toISOString();
  return period === 'day' ? iso.slice(0, 10) : iso.slice(0, 7);
}

export class QuotaGuard {
  private count = 0;
  private key = '';
  private lastCall = 0;
  private warned = false;
  private readonly file: string;

  constructor(
    private readonly name: string,
    private readonly limit: number,
    private readonly period: Period,
    private readonly minIntervalMs = 0,
  ) {
    this.file = path.resolve(dataDir, `quota_${name}.json`);
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (saved && saved.key === periodKey(period)) {
        this.key = saved.key;
        this.count = Number(saved.count) || 0;
      }
    } catch { /* first run */ }
  }

  /** Reserve one call. Returns false when the budget for this period is spent. */
  async take(): Promise<boolean> {
    const k = periodKey(this.period);
    if (k !== this.key) {
      this.key = k;
      this.count = 0;
      this.warned = false;
    }
    if (this.limit <= 0 || this.count >= this.limit) {
      if (!this.warned) {
        logger.warn(`${this.name} free-tier budget reached; calls skipped until next ${this.period}`, {
          limit: this.limit,
        });
        this.warned = true;
      }
      return false;
    }
    if (this.minIntervalMs > 0) {
      const wait = this.lastCall + this.minIntervalMs - Date.now();
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      this.lastCall = Date.now();
    }
    this.count++;
    try {
      fs.writeFileSync(this.file, JSON.stringify({ key: this.key, count: this.count }));
    } catch { /* best effort */ }
    return true;
  }

  get used(): number {
    return this.key === periodKey(this.period) ? this.count : 0;
  }
}

export function intEnv(name: string, def: number): number {
  const n = parseInt(process.env[name] || '', 10);
  return Number.isNaN(n) ? def : n;
}
