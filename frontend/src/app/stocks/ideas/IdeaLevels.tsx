import type { StockIdea } from '@myfinances/core/types';
import {
  formatDistanceFromPrice,
  formatRewardRisk,
  formatRupee,
  formatRupeeRange,
} from './ideaFormat';
import { NO_STOP_TEXT } from './ideaConstants';

interface IdeaLevelsProps {
  idea: StockIdea;
  currentPrice: number | null;
}

interface LevelCellProps {
  label: string;
  value: string;
  detail?: string | null;
}

function LevelCell({ label, value, detail }: LevelCellProps) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold break-words">{value}</div>
      {detail && <div className="text-xs text-muted-foreground">{detail}</div>}
    </div>
  );
}

export function IdeaLevels({ idea, currentPrice }: IdeaLevelsProps) {
  const stopValue = idea.stop === null ? NO_STOP_TEXT : formatRupee(idea.stop);
  const stopDetail = idea.stop === null ? null : formatDistanceFromPrice(idea.stop, currentPrice);

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
      <LevelCell label="Entry zone" value={formatRupeeRange(idea.entryLow, idea.entryHigh)} />
      <LevelCell
        label="Target"
        value={formatRupee(idea.target)}
        detail={formatDistanceFromPrice(idea.target, currentPrice)}
      />
      <LevelCell label="Stop" value={stopValue} detail={stopDetail} />
      <LevelCell label="Reward : risk" value={formatRewardRisk(idea.rewardRisk)} />
    </div>
  );
}
