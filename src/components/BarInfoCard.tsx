import { ChevronLeft, ChevronRight, List } from 'lucide-react';
import type { BarPlace, OpenStatus, ThemeMode } from '../types';
import { formatBearingCardinal, formatDistance } from '../utils/geo';

interface BarInfoCardProps {
  bar: BarPlace | null;
  currentIndex: number;
  totalDisplayed: number;
  totalAvailable: number;
  onPrev: () => void;
  onNext: () => void;
  onOpenList: () => void;
  isManualLocked: boolean;
  lockRemainingSeconds: number;
  onResetAuto: () => void;
  isLoading: boolean;
  emptyMessage: string | null;
  emptySubtext?: string | null;
  searchRadiusMeters: number;
  theme: ThemeMode;
  nowMs: number;
}

function getStatusMeta(
  status: OpenStatus,
  isNight: boolean
): { label: string; textClass: string; dotClass: string } {
  switch (status) {
    case 'open':
      return {
        label: 'Open',
        textClass: isNight ? 'text-[#F3F3F1] font-semibold' : 'text-[#111317] font-semibold',
        dotClass: isNight ? 'bg-emerald-400' : 'bg-[#111317]',
      };
    case 'closed':
      return {
        label: 'Closed',
        textClass: isNight ? 'text-[#8E929B] font-medium' : 'text-[#6E7178] font-medium',
        dotClass: 'border border-[#8A8D94] bg-transparent',
      };
    default:
      return {
        label: 'Hours unknown',
        textClass: isNight ? 'text-[#8E929B] font-medium' : 'text-[#8A8D94] font-medium',
        dotClass: isNight ? 'bg-[#525763]' : 'bg-[#C7C8CC]',
      };
  }
}

function getNextChangeMeta(
  date: Date | undefined,
  status: OpenStatus,
  nowMs: number
): { label: string; urgent: boolean } | null {
  if (!date) return null;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (status === 'open') {
    const minsLeft = Math.round((date.getTime() - nowMs) / 60_000);
    if (minsLeft > 0 && minsLeft <= 35) {
      return { label: `Closes ${minsLeft}m`, urgent: true };
    }
    return { label: `until ${hh}:${mm}`, urgent: false };
  }
  if (status === 'closed') return { label: `opens ${hh}:${mm}`, urgent: false };
  return null;
}

export function BarInfoCard({
  bar,
  currentIndex,
  totalDisplayed,
  totalAvailable,
  onPrev,
  onNext,
  onOpenList,
  isManualLocked,
  lockRemainingSeconds,
  onResetAuto,
  isLoading,
  emptyMessage,
  emptySubtext,
  searchRadiusMeters,
  theme,
  nowMs,
}: BarInfoCardProps) {
  const isNight = theme === 'night';

  if (!bar) {
    return (
      <div
        className={`w-full rounded-[24px] border px-4 py-4 transition-colors ${
          isNight
            ? 'border-white/[0.08] bg-[#171A21]'
            : 'border-black/[0.06] bg-white'
        }`}
      >
        <div className="flex flex-col items-center text-center gap-1">
          <p
            className={`text-sm font-medium ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            {isLoading
              ? `Searching within ${(searchRadiusMeters / 1000).toFixed(1)} km`
              : emptyMessage ?? 'No matching venues found'}
          </p>
          <p className={`text-xs ${isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'}`}>
            {isLoading
              ? 'Checking OpenStreetMap venues and hours'
              : emptySubtext ?? 'Try turning off Open Only or switching category'}
          </p>
        </div>
      </div>
    );
  }

  const status = getStatusMeta(bar.openStatus, isNight);
  const nextMeta = getNextChangeMeta(bar.nextChange, bar.openStatus, nowMs);
  const cardinal = formatBearingCardinal(bar.bearingDegrees);

  return (
    <div
      className={`w-full rounded-[24px] border px-4 py-3.5 transition-colors ${
        isNight
          ? 'border-white/[0.08] bg-[#171A21]'
          : 'border-black/[0.06] bg-white'
      }`}
    >
      {/* Top row: status + manual lock reset + circular stepper + list button */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`inline-flex items-center gap-1.5 text-xs ${status.textClass}`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dotClass}`} />
            {status.label}
          </span>
          {nextMeta && (
            <span
              className={`truncate text-xs ${
                nextMeta.urgent
                  ? 'font-semibold text-[#FF3B30]'
                  : isNight
                    ? 'text-[#8E929B]'
                    : 'text-[#6E7178]'
              }`}
            >
              · {nextMeta.label}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isManualLocked && (
            <button
              type="button"
              onClick={onResetAuto}
              aria-label="Auto reset to closest venue"
              title="Resume automatic closest-venue switching"
              className={`rounded-full border border-[#FF3B30] px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                isNight
                  ? 'bg-[#12141A] text-[#F3F3F1] hover:bg-[#1E222B]'
                  : 'bg-white text-[#111317] hover:bg-[#F7F7F5]'
              }`}
            >
              Auto {lockRemainingSeconds}s
            </button>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              disabled={totalDisplayed <= 1}
              aria-label="Previous venue"
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors disabled:pointer-events-none disabled:opacity-35 cursor-pointer ${
                isNight
                  ? 'border-white/[0.08] bg-[#111317] text-[#F3F3F1] hover:bg-[#232730]'
                  : 'border-black/[0.06] bg-[#F3F3F1] text-[#111317] hover:bg-[#E7E7E4]'
              }`}
            >
              <ChevronLeft className="h-3.5 w-3.5 stroke-[2]" />
            </button>

            <button
              type="button"
              onClick={onOpenList}
              disabled={totalAvailable <= 1}
              aria-label="View nearby venue list"
              title="View top nearby venues"
              className={`inline-flex h-7 items-center gap-1 rounded-full px-2 font-mono text-xs transition-colors tabular-nums disabled:pointer-events-none cursor-pointer ${
                isNight
                  ? 'text-[#C5C8CE] hover:bg-white/[0.08]'
                  : 'text-[#6E7178] hover:bg-[#F3F3F1] hover:text-[#111317]'
              }`}
            >
              <span>
                {currentIndex + 1}/{totalDisplayed}
              </span>
              {totalAvailable > 1 && <List className="h-3 w-3 opacity-75" />}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={totalDisplayed <= 1}
              aria-label="Next venue"
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors disabled:pointer-events-none disabled:opacity-35 cursor-pointer ${
                isNight
                  ? 'border-white/[0.08] bg-[#111317] text-[#F3F3F1] hover:bg-[#232730]'
                  : 'border-black/[0.06] bg-[#F3F3F1] text-[#111317] hover:bg-[#E7E7E4]'
              }`}
            >
              <ChevronRight className="h-3.5 w-3.5 stroke-[2]" />
            </button>
          </div>
        </div>
      </div>

      {/* Venue title & category/type + address */}
      <div className="mt-2">
        <div className="flex items-baseline gap-2">
          <h2
            className={`min-w-0 truncate text-lg font-semibold tracking-tight ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            {bar.name}
          </h2>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              isNight
                ? 'border-white/[0.08] bg-[#111317] text-[#C5C8CE]'
                : 'border-black/[0.06] bg-[#F3F3F1] text-[#555860]'
            }`}
          >
            {bar.venueTypeLabel}
          </span>
        </div>
        {bar.address && (
          <p
            className={`mt-0.5 truncate text-xs ${
              isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'
            }`}
          >
            {bar.address}
          </p>
        )}
      </div>

      {/* Crisp metrics strip with bold tabular numerals */}
      <div
        className={`mt-2.5 grid grid-cols-3 gap-3 border-t pt-2.5 ${
          isNight ? 'border-white/[0.07]' : 'border-black/[0.06]'
        }`}
      >
        <div>
          <div className="text-[11px] font-medium text-[#8A8D94]">Distance</div>
          <div
            className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            {formatDistance(bar.distanceMeters)}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-[#8A8D94]">Walk</div>
          <div
            className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            {bar.walkingMinutes} min
          </div>
        </div>

        <div className="text-right">
          <div className="text-[11px] font-medium text-[#8A8D94]">Bearing</div>
          <div
            className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            {Math.round(bar.bearingDegrees)}° {cardinal}
          </div>
        </div>
      </div>
    </div>
  );
}
