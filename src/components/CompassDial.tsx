import { useState } from 'react';
import { Compass } from 'lucide-react';
import { normalizeDegrees, shortestAngleDelta } from '../utils/geo';

interface CompassDialProps {
  bearingDegrees: number | null;
  headingDegrees: number | null;
  hasTarget: boolean;
  isLoading: boolean;
  hasSensorHeading: boolean;
}

function useContinuousAngle(targetDeg: number): number {
  const [state, setState] = useState(() => ({
    target: targetDeg,
    continuous: normalizeDegrees(targetDeg),
  }));

  if (state.target !== targetDeg) {
    const delta = shortestAngleDelta(state.continuous, targetDeg);
    setState({
      target: targetDeg,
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
    <div className="relative flex w-full flex-col items-center justify-center select-none py-1">
      {/* Subtle warm ambient tone when aligned */}
      <div
        className={`pointer-events-none absolute h-[clamp(11rem,28dvh,16rem)] w-[clamp(11rem,28dvh,16rem)] rounded-full blur-3xl transition-opacity duration-700 ${
          isAligned
            ? 'bg-[#e5a93c]/12 opacity-100'
            : hasTarget
              ? 'bg-[#e5a93c]/5 opacity-100'
              : 'opacity-0'
        }`}
      />

      {/* Precision top index mark */}
      <div className="relative z-10 mb-1.5 flex flex-col items-center">
        <div
          className={`h-2 w-px transition-colors duration-300 ${
            isAligned ? 'bg-[#e5a93c]' : 'bg-white/30'
          }`}
        />
      </div>

      {/* Minimalist Scandinavian instrument dial */}
      <div
        className={`relative flex h-[clamp(12rem,31dvh,17rem)] w-[clamp(12rem,31dvh,17rem)] items-center justify-center rounded-full border bg-[#121419] transition-colors duration-500 ${
          isAligned
            ? 'border-[#e5a93c]/45 shadow-[0_0_0_1px_rgba(229,169,60,0.12)]'
            : 'border-white/[0.08]'
        }`}
      >
        {/* Subtle inner hairline ring */}
        <div className="pointer-events-none absolute inset-6 rounded-full border border-white/[0.04]" />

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
                      ? 'mt-2 h-2 w-px bg-[#e5a93c]/80'
                      : isMedium
                        ? 'mt-2 h-1.5 w-px bg-white/30'
                        : 'mt-2.5 h-1 w-px bg-white/10'
                  }
                />
              </div>
            );
          })}

          {/* Upright cardinal typography */}
          <span
            className="absolute top-5 left-1/2 -translate-x-1/2 text-[10px] font-semibold tracking-widest text-[#e5a93c] transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            N
          </span>
          <span
            className="absolute right-5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-zinc-500 transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            E
          </span>
          <span
            className="absolute bottom-5 left-1/2 -translate-x-1/2 text-[10px] font-medium text-zinc-500 transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            S
          </span>
          <span
            className="absolute left-5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-zinc-500 transition-transform duration-150 ease-out"
            style={{ transform: `rotate(${-continuousDial}deg)` }}
          >
            W
          </span>
        </div>

        {/* Minimalist geometric pointer */}
        {hasTarget && bearingDegrees !== null ? (
          <div
            className="relative z-10 flex h-full w-full items-center justify-center transition-transform duration-150 ease-out will-change-transform"
            style={{ transform: `rotate(${continuousArrow}deg)` }}
          >
            <svg viewBox="0 0 200 200" className="h-[74%] w-[74%] overflow-visible">
              {/* Matte counterweight tail */}
              <polygon points="100,158 106,108 100,113 94,108" fill="#2c303a" />

              {/* Precision Nordic brass needle */}
              <polygon
                points="100,26 114,106 100,96 86,106"
                fill="#e5a93c"
                strokeLinejoin="round"
              />

              {/* Center ring pivot */}
              <circle
                cx="100"
                cy="100"
                r="7.5"
                fill="#121419"
                stroke="#e5a93c"
                strokeWidth="2.5"
              />
            </svg>
          </div>
        ) : (
          <div className="relative z-10 flex flex-col items-center justify-center gap-2 text-zinc-500">
            <Compass
              className={`h-7 w-7 stroke-[1.5] ${
                isLoading ? 'animate-spin text-[#e5a93c]/70' : ''
              }`}
            />
            <span className="text-[10px] font-medium tracking-[0.14em] uppercase">
              {isLoading ? 'Searching' : 'No target'}
            </span>
          </div>
        )}
      </div>

      {/* Quiet telemetry line */}
      <div className="mt-2.5 flex items-center justify-center">
        {isAligned ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5a93c]/30 bg-[#e5a93c]/10 px-3 py-0.5 text-[11px] font-medium tracking-wide text-[#f0c46c]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e5a93c]" />
            Straight ahead
          </span>
        ) : hasTarget ? (
          <span className="font-mono text-[11px] tracking-wide text-zinc-500 tabular-nums">
            {hasSensorHeading
              ? `HDG ${Math.round(effectiveHeading)}° · REL ${Math.round(rawArrowAngle)}°`
              : `BEARING ${Math.round(bearingDegrees ?? 0)}°`}
          </span>
        ) : (
          <span className="text-[11px] text-zinc-600">Waiting for nearby venues</span>
        )}
      </div>
    </div>
  );
}
