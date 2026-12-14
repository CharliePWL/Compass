import { useState } from 'react';
import { Compass } from 'lucide-react';
import { formatBearingCardinal, normalizeDegrees, shortestAngleDelta } from '../utils/geo';

interface CompassDialProps {
  bearingDegrees: number | null;
  headingDegrees: number | null;
  hasTarget: boolean;
  isLoading: boolean;
  hasSensorHeading: boolean;
}

function useContinuousAngle(targetDeg: number): number {
  const safeTarget = Number.isFinite(targetDeg) ? targetDeg : 0;
  const [state, setState] = useState(() => ({
    target: safeTarget,
    continuous: normalizeDegrees(safeTarget),
  }));

  if (state.target !== safeTarget) {
    const delta = shortestAngleDelta(state.continuous, safeTarget);
    setState({
      target: safeTarget,
      continuous:
        Math.abs(delta) < 0.05 ? state.continuous : state.continuous + delta,
    });
  }

  return state.continuous;
}

export function CompassDial({
  bearingDegrees,
  headingDegrees,
  hasTarget,
  isLoading,
  hasSensorHeading,
}: CompassDialProps) {
  const effectiveHeading = headingDegrees ?? 0;
  const rawArrowAngle =
    bearingDegrees !== null ? normalizeDegrees(bearingDegrees - effectiveHeading) : 0;

  const continuousArrow = useContinuousAngle(rawArrowAngle);
  const continuousDial = useContinuousAngle(-effectiveHeading);

  const relativeDiff =
    bearingDegrees !== null ? Math.abs(shortestAngleDelta(rawArrowAngle, 0)) : 180;
  const isAligned = hasTarget && relativeDiff <= 15;

  const ticks = Array.from({ length: 60 }, (_, i) => i * 6);

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center rounded-[24px] border border-black/[0.06] bg-white px-4 py-2.5 select-none">
      {/* Top index notch */}
      <div className="mb-1.5 flex flex-col items-center">
        <div
          className={`h-2 w-0.5 rounded-full transition-colors duration-150 ${
            isAligned ? 'bg-[#FF3B30]' : hasTarget ? 'bg-[#111317]' : 'bg-[#D0D1D4]'
          }`}
        />
      </div>

      {/* Circular instrument dial */}
      <div
        className={`relative flex h-[clamp(11.5rem,30dvh,17rem)] w-[clamp(11.5rem,30dvh,17rem)] items-center justify-center rounded-full border bg-[#F7F7F5] transition-colors duration-150 ${
          isAligned ? 'border-[#111317]' : 'border-[#E3E3DF]'
        }`}
      >
        {/* Inner hairline ring */}
        <div className="pointer-events-none absolute inset-6 rounded-full border border-black/[0.05]" />

        {/* Rotating precision bezel */}
        <div
          className="pointer-events-none absolute inset-0 transition-transform duration-150 ease-out will-change-transform"
          style={{ transform: `rotate(${continuousDial}deg)` }}
        >
          {ticks.map((deg) => {
            const isMajor = deg % 90 === 0;
            const isMedium = deg % 30 === 0 && !isMajor;
            return (
              <div
                key={deg}
                className="absolute inset-0 flex justify-center"
                style={{ transform: `rotate(${deg}deg)` }}
              >
                <div
                  className={
                    isMajor
                      ? 'mt-2 h-2.5 w-px bg-[#111317]'
                      : isMedium
                        ? 'mt-2 h-1.5 w-px bg-[#8A8D94]'
                        : 'mt-2.5 h-1 w-px bg-[#DCDCD7]'
                  }
                />
              </div>
            );
          })}

          {/* Upright cardinal typography */}
          <span
            className="absolute top-5 left-1/2 -translate-x-1/2 text-[11px] font-bold tracking-widest text-[#111317] transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            N
          </span>
          <span
            className="absolute right-5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#8A8D94] transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            E
          </span>
          <span
            className="absolute bottom-5 left-1/2 -translate-x-1/2 text-[10px] font-medium text-[#8A8D94] transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            S
          </span>
          <span
            className="absolute left-5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#8A8D94] transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            W
          </span>
        </div>

        {/* Geometric pointer */}
        {hasTarget && bearingDegrees !== null ? (
          <div
            className="relative z-10 flex h-full w-full items-center justify-center transition-transform duration-150 ease-out will-change-transform"
            style={{ transform: `rotate(${continuousArrow}deg)` }}
          >
            <svg viewBox="0 0 200 200" className="h-[74%] w-[74%] overflow-visible">
              {/* Neutral counterweight tail */}
              <polygon points="100,158 106,100 100,108 94,100" fill="#B8BAC0" />

              {/* Flat red instrument needle */}
              <polygon points="100,22 112,102 100,92 88,102" fill="#FF3B30" />

              {/* Center pivot */}
              <circle
                cx="100"
                cy="100"
                r="6.5"
                fill="#FFFFFF"
                stroke="#111317"
                strokeWidth="2"
              />
            </svg>
          </div>
        ) : (
          <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-[#8A8D94]">
            <Compass className="h-6 w-6 stroke-[1.5]" />
            <span className="text-[11px] font-medium tracking-wide uppercase">
              {isLoading ? 'Searching' : 'No target'}
            </span>
          </div>
        )}
      </div>

      {/* Clean telemetry line */}
      <div className="mt-2 flex h-5 items-center justify-center">
        {isAligned && bearingDegrees !== null ? (
          <span className="font-mono text-xs font-semibold text-[#111317] tabular-nums">
            Aligned · {Math.round(bearingDegrees)}° {formatBearingCardinal(bearingDegrees)}
          </span>
        ) : hasTarget && bearingDegrees !== null ? (
          <span className="font-mono text-xs text-[#6E7178] tabular-nums">
            {hasSensorHeading
              ? `HDG ${Math.round(effectiveHeading)}° · REL ${Math.round(rawArrowAngle)}°`
              : `Bearing ${Math.round(bearingDegrees)}° ${formatBearingCardinal(bearingDegrees)}`}
          </span>
        ) : (
          <span className="text-xs text-[#8A8D94]">Waiting for matching venue</span>
        )}
      </div>
    </div>
  );
}
