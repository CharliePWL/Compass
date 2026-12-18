import { X } from 'lucide-react';
import type { BarPlace, ThemeMode } from '../types';
import { formatBearingCardinal, formatDistance, normalizeDegrees } from '../utils/geo';

interface VenueListSheetProps {
  open: boolean;
  onClose: () => void;
  venues: BarPlace[];
  activeId: string | null;
  headingDegrees: number | null;
  onSelectVenue: (venue: BarPlace) => void;
  theme: ThemeMode;
  categoryLabel: string;
  nowMs: number;
}

function formatCloseLabel(bar: BarPlace, nowMs: number): { text: string; urgent: boolean } {
  if (bar.openStatus === 'open') {
    if (bar.nextChange) {
      const minsLeft = Math.round((bar.nextChange.getTime() - nowMs) / 60_000);
      if (minsLeft > 0 && minsLeft <= 35) {
        return { text: `Closes in ${minsLeft}m`, urgent: true };
      }
      const hh = String(bar.nextChange.getHours()).padStart(2, '0');
      const mm = String(bar.nextChange.getMinutes()).padStart(2, '0');
      return { text: `Open · until ${hh}:${mm}`, urgent: false };
    }
    return { text: 'Open', urgent: false };
  }
  if (bar.openStatus === 'closed') {
    if (bar.nextChange) {
      const hh = String(bar.nextChange.getHours()).padStart(2, '0');
      const mm = String(bar.nextChange.getMinutes()).padStart(2, '0');
      return { text: `Closed · opens ${hh}:${mm}`, urgent: false };
    }
    return { text: 'Closed', urgent: false };
  }
  return { text: 'Hours unknown', urgent: false };
}

export function VenueListSheet({
  open,
  onClose,
  venues,
  activeId,
  headingDegrees,
  onSelectVenue,
  theme,
  categoryLabel,
  nowMs,
}: VenueListSheetProps) {
  if (!open) return null;

  const isNight = theme === 'night';
  const effectiveHeading = headingDegrees ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#090A0D]/70 p-0 sm:p-4">
      <div
        className={`w-full max-w-md max-h-[82dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] border safe-pb overflow-hidden ${
          isNight
            ? 'border-white/10 bg-[#111317] text-[#F3F3F1]'
            : 'border-black/[0.08] bg-[#F3F3F1] text-[#111317]'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isNight ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Nearby {categoryLabel}
            </h2>
            <p
              className={`text-xs ${
                isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'
              }`}
            >
              Tap any venue to lock compass for 60s
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close nearby list"
            className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${
              isNight
                ? 'border-white/10 bg-[#1A1D24] text-[#F3F3F1] hover:bg-[#232730]'
                : 'border-black/[0.07] bg-white text-[#111317] hover:bg-[#EAEAE6]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Venue List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
          {venues.map((venue, idx) => {
            const isSelected = venue.id === activeId;
            const relAngle = normalizeDegrees(venue.bearingDegrees - effectiveHeading);
            const statusMeta = formatCloseLabel(venue, nowMs);

            return (
              <button
                key={venue.id}
                type="button"
                onClick={() => {
                  onSelectVenue(venue);
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? isNight
                      ? 'border-[#FF453A] bg-[#1D2028]'
                      : 'border-[#111317] bg-white'
                    : isNight
                      ? 'border-white/[0.08] bg-[#171A21] hover:bg-[#1E222B]'
                      : 'border-black/[0.06] bg-white hover:bg-[#FAFAFA]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isSelected
                          ? 'font-semibold text-[#FF3B30]'
                          : isNight
                            ? 'text-[#8E929B]'
                            : 'text-[#8A8D94]'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <span className="truncate text-sm font-semibold">
                      {venue.name}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        isNight
                          ? 'bg-white/[0.08] text-[#C5C8CE]'
                          : 'bg-[#F3F3F1] text-[#555860]'
                      }`}
                    >
                      {venue.venueTypeLabel}
                    </span>
                  </div>

                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span
                      className={
                        statusMeta.urgent
                          ? 'font-semibold text-[#FF3B30]'
                          : isNight
                            ? 'text-[#9CA0A8]'
                            : 'text-[#6E7178]'
                      }
                    >
                      {statusMeta.text}
                    </span>
                    {venue.address && (
                      <span
                        className={`truncate ${
                          isNight ? 'text-[#6E727C]' : 'text-[#8A8D94]'
                        }`}
                      >
                        · {venue.address}
                      </span>
                    )}
                  </div>
                </div>

                {/* Distance + Mini Relative Compass Arrow */}
                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-semibold">
                      {formatDistance(venue.distanceMeters)}
                    </div>
                    <div
                      className={`text-[10px] ${
                        isNight ? 'text-[#8E929B]' : 'text-[#8A8D94]'
                      }`}
                    >
                      {venue.walkingMinutes}m · {formatBearingCardinal(venue.bearingDegrees)}
                    </div>
                  </div>

                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border ${
                      isNight
                        ? 'border-white/10 bg-[#111317]'
                        : 'border-black/[0.06] bg-[#F7F7F5]'
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4 transition-transform duration-150"
                      style={{ transform: `rotate(${relAngle}deg)` }}
                    >
                      <polygon
                        points="12,3 17,18 12,15 7,18"
                        fill={isSelected ? '#FF3B30' : isNight ? '#F3F3F1' : '#111317'}
                      />
                    </svg>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
