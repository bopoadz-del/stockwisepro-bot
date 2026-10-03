/**
 * The one place a score becomes a BUY / HOLD / SELL verdict.
 *
 * Every API response, the live feed and the screenshot flow call this, and
 * the website renders the verdict it is sent — it holds no thresholds of its
 * own. Before this, the rule was written out six times on the server (HOLD
 * floor 45) and three more times in the website (HOLD floor 40), so a score
 * of 40–44 read SELL from the server and HOLD from a client fallback.
 *
 * No score means no verdict: `null` in, `null` out. A scoring failure is not
 * a recommendation.
 */
export type Verdict = 'buy' | 'hold' | 'sell';

export const BUY_FLOOR = 70;
export const HOLD_FLOOR = 45;

export function verdictFor(score: number | null | undefined): Verdict | null {
  if (typeof score !== 'number' || Number.isNaN(score)) return null;
  if (score >= BUY_FLOOR) return 'buy';
  if (score >= HOLD_FLOOR) return 'hold';
  return 'sell';
}
