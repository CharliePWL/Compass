import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BarPlace, OpenStatus } from '../types';
import { formatBearingCardinal, formatDistance } from '../utils/geo';

interface BarInfoCardProps {
  bar: BarPlace | null;
  currentIndex: number;
  totalDisplayed: number;
  onPrev: () => void;
  onNext: () => void;
  isLoading: boolean;
  emptyMessage: string | null;
  searchRadiusMeters: number;
}

const STATUS_STYLE: Record<
  OpenStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  open: {
    label: 'Open',
    textClass: 'text-emerald-300',
    dotClass: 'bg-emerald-400',
  },
  closed: {
    label: 'Closed',
    textClass: 'text-rose-300',
    dotClass: 'bg-rose-400',
  },
  unknown: {
    label: 'Hours unknown',
    textClass: 'text-zinc-400',
    dotClass: 'bg-zinc-500',
  },
};

function formatNextChange(date: Date | undefined, status: OpenStatus): string | null {
  if (!date) return null;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (status === 'open') return `until ${hh}:${mm}`;
  if (status === 'closed') return `opens ${hh}:${mm}`;
  return null;
}

export function BarInfoCard({
  bar,
  currentIndex,
  totalDisplayed,
  onPrev,
  onNext,
  isLoading,
  emptyMessage,
  searchRadiusMeters,
}: BarInfoCardProps) {
  if (!bar) {
    return (
      <div className="w-full rounded-2xl border border-white/[0.08] bg-[#13151a] px-4 py-4">
        <div className="flex flex-col items-center text-center gap-1">
          <p className="text-sm font-medium text-zinc-200">
            {isLoading
              ? `Searching within ${(searchRadiusMeters / 1000).toFixed(1)} km`
              : emptyMessage ?? 'No venues found nearby'}
          </p>
          <p className="text-xs text-zinc-500">
            {isLoading
              ? 'Checking OpenStreetMap venues and hours'
              : 'Try turning off Open Only or refreshing'}
          </p>
        </div>
      </div>
    );
  }

  const status = STATUS_STYLE[bar.openStatus];
  const nextLabel = formatNextChange(bar.nextChange, bar.openStatus);
  const cardinal = formatBearingCardinal(bar.bearingDegrees);

  return (
    <div className="w-full rounded-2xl border border-white/[0.08] bg-[#13151a] px-4 py-3.5">
      {/* Top row: quiet status + minimal stepper */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.textClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`} />
            {status.label}
          </span>
          {nextLabel && (
            <span className="text-xs text-zinc-500 truncate">· {nextLabel}</span>
          )}
          <span className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">
            · {bar.amenity}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onPrev}
            disabled={totalDisplayed <= 1}
            aria-label="Previous bar"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#191c23] text-zinc-300 transition active:scale-95 hover:border-white/20 hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
          <span className="min-w-[2.4rem] text-center font-mono text-[11px] text-zinc-400 tabular-nums">
            {currentIndex + 1}/{totalDisplayed}
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={totalDisplayed <= 1}
            aria-label="Next bar"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#191c23] text-zinc-300 transition active:scale-95 hover:border-white/20 hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5 stroke-[1.75]" />
          </button>
        </div>
      </div>

      {/* Bar title & address */}
      <div className="mt-2">
        <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#f4f4f2] truncate">
          {bar.name}
        </h2>
        {bar.address && (
          <p className="text-xs text-zinc-500 truncate mt-0.5">{bar.address}</p>
        )}
      </div>

      {/* Clean architectural metrics strip */}
      <div className="mt-3 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-2.5">
        <div>
          <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
            Distance
          </div>
          <div className="mt-0.5 text-sm font-medium tabular-nums text-[#f4f4f2]">
            {formatDistance(bar.distanceMeters)}
          </div>
        </div>

        <div>
          <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
            Walk
          </div>
          <div className="mt-0.5 text-sm font-medium tabular-nums text-[#f4f4f2]">
            {bar.walkingMinutes} min
          </div>
        </div>

        <div className="text-right">
          <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-500">
            Bearing
          </div>
          <div className="mt-0.5 text-sm font-medium tabular-nums text-[#e5a93c]">
            {Math.round(bar.bearingDegrees)}° {cardinal}
          </div>
        </div>
      </div>
    </div>
  );
}
