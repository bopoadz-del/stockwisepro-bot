/**
 * One score, one verdict, one source.
 *
 * The website never invents a score or a BUY/HOLD/SELL verdict: it shows what
 * the API sent, and a dash with no badge when the API sent nothing. These
 * tests drive the real table and the real drawer against a stubbed API, with
 * an invented symbol and invented numbers. Nothing here knows a real ticker.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, cleanup } from '@testing-library/react';
import type { ReactNode } from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { StockDetailDrawer } from '@/components/StockDetailDrawer';
import { StockScreener } from '@/sections/StockScreener';
import { stocksApi, type StockQuote } from '@/lib/api/stocks';

vi.mock('@/lib/api/stocks', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/stocks')>();
  return {
    ...actual,
    stocksApi: {
      ...actual.stocksApi,
      getQuote: vi.fn(),
      getKeyMetrics: vi.fn(),
      getHistorical: vi.fn(),
      getScreener: vi.fn(),
      getBatchQuotes: vi.fn(),
      search: vi.fn(),
    },
  };
});

const api = vi.mocked(stocksApi);

function quote(over: Partial<StockQuote>): StockQuote {
  return {
    symbol: 'ZZTEST',
    name: 'Test Holdings',
    price: 100,
    change: 1,
    changesPercentage: 1,
    marketCap: 1_000_000,
    pe: 10,
    volume: 1000,
    avgVolume: 1000,
    dayLow: 99,
    dayHigh: 101,
    yearLow: 80,
    yearHigh: 120,
    eps: 5,
    ...over,
  };
}

function serve(q: StockQuote) {
  api.getQuote.mockResolvedValue({ data: q } as never);
  api.getKeyMetrics.mockResolvedValue({ data: null } as never);
  api.getHistorical.mockResolvedValue({ data: [] } as never);
  api.getScreener.mockResolvedValue({ data: [q] } as never);
}

const wrap = (ui: ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);

interface Answer {
  score: number | null;
  verdict: string | null;
  scope: HTMLElement;
}

function read(scope: HTMLElement): Answer {
  // textContent runs adjacent elements together ("91Sell"), so no word
  // boundaries: the scope holds only a score and a verdict.
  const shown = scope.textContent ?? '';
  const number = shown.match(/(\d{1,3})/);
  const badge = shown.match(/(buy|hold|sell)/i);
  return {
    scope,
    score: number ? Number(number[1]) : null,
    verdict: badge ? badge[1].toLowerCase() : null,
  };
}

/** What the drawer's "AI Score" card shows. */
async function drawerAnswer(q: StockQuote): Promise<Answer> {
  serve(q);
  wrap(<StockDetailDrawer ticker={q.symbol} isOpen onClose={() => {}} />);
  await waitFor(() => expect(api.getQuote).toHaveBeenCalled());
  const label = await screen.findByText('AI Score');
  const card = label.closest('.rounded-xl') as HTMLElement;
  // Read only what follows the label inside the card.
  const body = card.lastElementChild as HTMLElement;
  return read(body);
}

/** What the screener row shows in its Score and Signal cells. */
async function tableAnswer(q: StockQuote): Promise<Answer> {
  serve(q);
  wrap(<StockScreener onSelectStock={() => {}} />);
  const cell = await screen.findByText(q.symbol);
  const row = cell.closest('tr') as HTMLElement;
  const cells = within(row).getAllByRole('cell');
  const scoreCell = cells[cells.length - 2];
  const signalCell = cells[cells.length - 1];
  return {
    scope: row,
    score: read(scoreCell).score,
    verdict: read(signalCell).verdict,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('the detail drawer never invents a score', () => {
  it('drawer_renders_dash_and_no_badge_when_score_null', async () => {
    const answer = await drawerAnswer(quote({ score: null, signal: null }));
    expect(answer.score).toBeNull();
    expect(answer.verdict).toBeNull();
    expect(answer.scope).toHaveTextContent('—');
  });

  it('drawer_renders_dash_when_the_api_omits_the_score_entirely', async () => {
    const answer = await drawerAnswer(quote({}));
    expect(answer.score).toBeNull();
    expect(answer.verdict).toBeNull();
  });

  it('drawer_renders_zero_when_score_is_zero', async () => {
    const answer = await drawerAnswer(quote({ score: 0, signal: 'sell' }));
    expect(answer.score).toBe(0);
    expect(answer.verdict).toBe('sell');
  });
});

describe('table and drawer give one answer', () => {
  const cases: Array<[string, Partial<StockQuote>]> = [
    ['unscored', { score: null, signal: null }],
    ['scored', { score: 83, signal: 'buy' }],
    ['scored zero', { score: 0, signal: 'sell' }],
  ];

  it.each(cases)('table_and_drawer_agree_for_same_symbol (%s)', async (_name, over) => {
    const q = quote(over);
    const table = await tableAnswer(q);
    const tableResult = { score: table.score, verdict: table.verdict };
    cleanup();
    const drawer = await drawerAnswer(q);
    expect({ score: drawer.score, verdict: drawer.verdict }).toEqual(tableResult);
    expect(tableResult).toEqual({ score: over.score ?? null, verdict: over.signal ?? null });
  });
});

describe('the verdict is the server’s', () => {
  it('verdict_comes_from_api_response', async () => {
    // A verdict no threshold would produce for this score: a view that
    // computed its own would not say SELL for a 91.
    const q = quote({ score: 91, signal: 'sell' });
    const table = await tableAnswer(q);
    expect(table.verdict).toBe('sell');
    cleanup();
    const drawer = await drawerAnswer(q);
    expect(drawer.verdict).toBe('sell');
  });

  it('a score with no verdict from the server shows no badge, not a computed one', async () => {
    const drawer = await drawerAnswer(quote({ score: 91 }));
    expect(drawer.score).toBe(91);
    expect(drawer.verdict).toBeNull();
  });

  it('score_40_to_44_reads_same_verdict_everywhere', async () => {
    // The band the old client floor (40) and the server floor (45) split on.
    for (const score of [40, 42, 44]) {
      const q = quote({ score, signal: 'sell' });
      const table = await tableAnswer(q);
      expect(table.verdict).toBe('sell');
      cleanup();
      const drawer = await drawerAnswer(q);
      expect(drawer.verdict).toBe('sell');
      cleanup();
    }
  });

  it('no client threshold constants or default scores exist in the website source', () => {
    const root = path.resolve(__dirname, '..');
    const offenders: string[] = [];
    const threshold = /(>=|<=|>|<)\s*\d+[^\n]*['"`](buy|hold|sell)['"`]/;
    const defaultScore = /score[^\n]*(\|\||\?\?)\s*50\b/i;
    (function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          fs.readFileSync(full, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (threshold.test(line) || defaultScore.test(line)) {
                offenders.push(`${path.relative(root, full)}:${i + 1}: ${line.trim()}`);
              }
            });
        }
      }
    })(root);
    expect(offenders).toEqual([]);
  });
});
