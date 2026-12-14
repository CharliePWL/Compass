import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BarPlace, OpenStatus } from '../types';
import { formatBearingCardinal, formatDistance } from '../utils/geo';

interface BarInfoCardProps {
  bar: BarPlace | null;
  currentIndex: number;
  totalDisplayed: number;
  onPrev: () => void;
  onNext: () => void;
  isManualLocked: boolean;
  lockRemainingSeconds: number;
  onResetAuto: () => void;
  isLoading: boolean;
  emptyMessage: string | null;
  searchRadiusMeters: number;
}

const STATUS_META: Record<
  OpenStatus,
  { label: string; textClass: string; dotClass: string }
> = {
  open: {
    label: 'Open',
    textClass: 'text-[#111317] font-semibold',
    dotClass: 'bg-[#111317]',
  },
  closed: {
    label: 'Closed',
    textClass: 'text-[#6E7178] font-medium',
    dotClass: 'border border-[#8A8D94] bg-transparent',
  },
  unknown: {
    label: 'Hours unknown',
    textClass: 'text-[#8A8D94] font-medium',
    dotClass: 'bg-[#C7C8CC]',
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
  isManualLocked,
  lockRemainingSeconds,
  onResetAuto,
  isLoading,
  emptyMessage,
  searchRadiusMeters,
}: BarInfoCardProps) {
  if (!bar) {
    return (
      <div className="w-full rounded-[24px] border border-black/[0.06] bg-white px-4 py-4">
        <div className="flex flex-col items-center text-center gap-1">
          <p className="text-sm font-medium text-[#111317]">
            {isLoading
              ? `Searching within ${(searchRadiusMeters / 1000).toFixed(1)} km`
              : emptyMessage ?? 'No matching venues found'}
          </p>
          <p className="text-xs text-[#6E7178]">
            {isLoading
              ? 'Checking OpenStreetMap venues and hours'
              : 'Try turning off Open Only or switching category'}
          </p>
        </div>
      </div>
    );
  }

  const status = STATUS_META[bar.openStatus];
  const nextLabel = formatNextChange(bar.nextChange, bar.openStatus);
  const cardinal = formatBearingCardinal(bar.bearingDegrees);

  return (
    <div className="w-full rounded-[24px] border border-black/[0.06] bg-white px-4 py-3.5">
      {/* Top row: status + manual lock reset + circular stepper */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 text-xs ${status.textClass}`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dotClass}`} />
            {status.label}
          </span>
          {nextLabel && (
            <span className="truncate text-xs text-[#6E7178]">· {nextLabel}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isManualLocked && (
            <button
              type="button"
              onClick={onResetAuto}
              aria-label="Auto reset to closest venue"
              title="Resume automatic closest-venue switching"
              className="rounded-full border border-[#FF3B30] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111317] transition-colors hover:bg-[#F7F7F5] cursor-pointer tabular-nums"
            >
              Auto · {lockRemainingSeconds}s
            </button>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={totalDisplayed <= 1}
              aria-label="Previous venue"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.06] bg-[#F3F3F1] text-[#111317] transition-colors hover:bg-[#E7E7E4] disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5 stroke-[2]" />
            </button>
            <span className="min-w-[2.2rem] text-center font-mono text-xs text-[#6E7178] tabular-nums">
              {currentIndex + 1}/{totalDisplayed}
            </span>
            <button
              type="button"
              onClick={onNext}
              disabled={totalDisplayed <= 1}
              aria-label="Next venue"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.06] bg-[#F3F3F1] text-[#111317] transition-colors hover:bg-[#E7E7E4] disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5 stroke-[2]" />
            </button>
          </div>
        </div>
      </div>

      {/* Venue title & category/type + address */}
      <div className="mt-2">
        <div className="flex items-baseline gap-2">
          <h2 className="min-w-0 truncate text-lg font-semibold tracking-tight text-[#111317]">
            {bar.name}
          </h2>
          <span className="shrink-0 rounded-full border border-black/[0.06] bg-[#F3F3F1] px-2.5 py-0.5 text-[11px] font-medium text-[#555860]">
            {bar.venueTypeLabel}
          </span>
        </div>
        {bar.address && (
          <p className="mt-0.5 truncate text-xs text-[#6E7178]">{bar.address}</p>
        )}
      </div>

      {/* Crisp metrics strip with bold tabular numerals */}
      <div className="mt-2.5 grid grid-cols-3 gap-3 border-t border-black/[0.06] pt-2.5">
        <div>
          <div className="text-[11px] font-medium text-[#8A8D94]">Distance</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-[#111317] tabular-nums">
            {formatDistance(bar.distanceMeters)}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[#8A8D94]">Walk</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-[#111317] tabular-nums">
            {bar.walkingMinutes} min
          </div>
        </div>

        <div className="text-right">
          <div className="text-[11px] font-medium text-[#8A8D94]">Bearing</div>
          <div className="mt-0.5 font-mono text-base font-semibold text-[#111317] tabular-nums">
            {Math.round(bar.bearingDegrees)}° {cardinal}
          </div>
        </div>
      </div>
    </div>
  );
}
