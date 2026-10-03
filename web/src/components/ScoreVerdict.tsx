import type { SignalType } from '@/types';
import { getScoreColor } from '@/lib/utils';
import { useTranslation } from '@/contexts/LanguageContext';
import { ScoreVisualizer } from './ScoreVisualizer';
import { SignalBadge } from './SignalBadge';

/**
 * The one way a score and its verdict are drawn — table, detail drawer and
 * comparison all render through here, so the same symbol cannot show two
 * different answers.
 *
 * The website holds no scoring rules and no thresholds. It shows the score
 * and the verdict the API sent, and when the API sent none it shows a dash
 * and no badge. It never substitutes a number: beside a BUY/HOLD/SELL label an
 * invented score is indistinguishable from a real one.
 */

/** A real score, including 0. Anything else is "not scored". */
export function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

interface ScoreValueProps {
  score: number | null | undefined;
  size?: 'sm' | 'lg';
}

export function ScoreValue({ score, size = 'sm' }: ScoreValueProps) {
  const { t } = useTranslation();
  if (!isScore(score)) {
    return (
      <span
        data-testid="score-unavailable"
        className={`font-bold text-white/40 ${size === 'lg' ? 'text-3xl' : ''}`}
        title={t('screener.scoreUnavailable')}
      >
        —
      </span>
    );
  }
  return (
    <>
      <ScoreVisualizer score={score} size={size} showLabel={false} />
      <span
        data-testid="score-value"
        className={`font-bold ${size === 'lg' ? 'text-3xl' : ''} ${getScoreColor(score)}`}
      >
        {score}
      </span>
    </>
  );
}

interface VerdictBadgeProps {
  signal: SignalType | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  /** What an empty table cell shows. Omit to render nothing at all. */
  placeholder?: string;
}

export function VerdictBadge({ signal, size = 'sm', placeholder }: VerdictBadgeProps) {
  if (signal !== 'buy' && signal !== 'hold' && signal !== 'sell') {
    return placeholder ? <span className="text-white/40">{placeholder}</span> : null;
  }
  return (
    <span data-testid="verdict-badge" data-verdict={signal}>
      <SignalBadge signal={signal} size={size} />
    </span>
  );
}
