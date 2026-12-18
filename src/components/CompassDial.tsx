import { useState } from 'react';
import { Compass } from 'lucide-react';
import type { ThemeMode } from '../types';
import { formatBearingCardinal, normalizeDegrees, shortestAngleDelta } from '../utils/geo';

interface CompassDialProps {
  bearingDegrees: number | null;
  headingDegrees: number | null;
  distanceMeters: number | null;
  nearbyBearings?: number[];
  hasTarget: boolean;
  isLoading: boolean;
  hasSensorHeading: boolean;
  needsCalibration: boolean;
  theme: ThemeMode;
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
  distanceMeters,
  nearbyBearings = [],
  hasTarget,
  isLoading,
  hasSensorHeading,
  needsCalibration,
  theme,
}: CompassDialProps) {
  const isNight = theme === 'night';
  const effectiveHeading = headingDegrees ?? 0;
  const rawArrowAngle =
    bearingDegrees !== null ? normalizeDegrees(bearingDegrees - effectiveHeading) : 0;

  const continuousArrow = useContinuousAngle(rawArrowAngle);
  const continuousDial = useContinuousAngle(-effectiveHeading);

  const relativeDiff =
    bearingDegrees !== null ? Math.abs(shortestAngleDelta(rawArrowAngle, 0)) : 180;
  const isAligned = hasTarget && relativeDiff <= 15;
  const isArrived = hasTarget && distanceMeters !== null && distanceMeters < 25;

  const ticks = Array.from({ length: 60 }, (_, i) => i * 6);

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center rounded-[24px] border px-4 py-2.5 select-none transition-colors ${
        isNight
          ? 'border-white/[0.08] bg-[#171A21]'
          : 'border-black/[0.06] bg-white'
      }`}
    >
      {/* Top index notch */}
      <div className="mb-1.5 flex flex-col items-center">
        <div
          className={`h-2 w-0.5 rounded-full transition-colors duration-150 ${
            isAligned || isArrived
              ? 'bg-[#FF3B30]'
              : hasTarget
                ? isNight
                  ? 'bg-[#F3F3F1]'
                  : 'bg-[#111317]'
                : isNight
                  ? 'bg-[#363A44]'
                  : 'bg-[#D0D1D4]'
          }`}
        />
      </div>

      {/* Circular instrument dial */}
      <div
        className={`relative flex h-[clamp(11.5rem,30dvh,17rem)] w-[clamp(11.5rem,30dvh,17rem)] items-center justify-center rounded-full border transition-colors duration-150 ${
          isNight
            ? isArrived
              ? 'border-[#FF453A] bg-[#12141A]'
              : isAligned
                ? 'border-[#F3F3F1]/80 bg-[#12141A]'
                : 'border-white/[0.09] bg-[#12141A]'
            : isArrived
              ? 'border-[#FF3B30] bg-[#F7F7F5]'
              : isAligned
                ? 'border-[#111317] bg-[#F7F7F5]'
                : 'border-[#E3E3DF] bg-[#F7F7F5]'
        }`}
      >
        {/* Inner hairline ring */}
        <div
          className={`pointer-events-none absolute inset-6 rounded-full border ${
            isNight ? 'border-white/[0.05]' : 'border-black/[0.05]'
          }`}
        />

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
                      ? isNight
                        ? 'mt-2 h-2.5 w-px bg-[#F3F3F1]'
                        : 'mt-2 h-2.5 w-px bg-[#111317]'
                      : isMedium
                        ? 'mt-2 h-1.5 w-px bg-[#8A8D94]'
                        : isNight
                          ? 'mt-2.5 h-1 w-px bg-white/15'
                          : 'mt-2.5 h-1 w-px bg-[#DCDCD7]'
                  }
                />
              </div>
            );
          })}

          {/* Upright cardinal typography */}
          <span
            className={`absolute top-5 left-1/2 -translate-x-1/2 text-[11px] font-bold tracking-widest transition-transform duration-150 ease-out ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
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

          {/* Subtle peripheral dots showing direction of #2-#5 alternatives */}
          {nearbyBearings.map((deg, idx) => (
            <div
              key={`${idx}-${Math.round(deg)}`}
              className="absolute inset-0 flex justify-center"
              style={{ transform: `rotate(${deg}deg)` }}
            >
              <span
                className={`mt-6.5 h-1.5 w-1.5 rounded-full ${
                  isNight ? 'bg-white/30' : 'bg-[#111317]/25'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Geometric pointer */}
        {hasTarget && bearingDegrees !== null ? (
          <div
            className="relative z-10 flex h-full w-full items-center justify-center transition-transform duration-150 ease-out will-change-transform"
            style={{ transform: `rotate(${continuousArrow}deg)` }}
          >
            <svg viewBox="0 0 200 200" className="h-[74%] w-[74%] overflow-visible">
              {/* Neutral counterweight tail */}
              <polygon
                points="100,158 106,100 100,108 94,100"
                fill={isNight ? '#444954' : '#B8BAC0'}
              />

              {/* Flat red instrument needle */}
              <polygon points="100,22 112,102 100,92 88,102" fill="#FF3B30" />

              {/* Center pivot */}
              <circle
                cx="100"
                cy="100"
                r="6.5"
                fill={isNight ? '#171A21' : '#FFFFFF'}
                stroke={isNight ? '#F3F3F1' : '#111317'}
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

      {/* Clean telemetry / arrival / calibration line */}
      <div className="mt-2 flex h-5 items-center justify-center">
        {isArrived ? (
          <span className="font-mono text-xs font-semibold text-[#FF3B30] tabular-nums">
            Arrived · &lt;25 m
          </span>
        ) : needsCalibration ? (
          <span className="font-mono text-[11px] font-medium text-[#FF3B30]">
            Wave phone in ∞ to calibrate compass
          </span>
        ) : isAligned && bearingDegrees !== null ? (
          <span
            className={`font-mono text-xs font-semibold tabular-nums ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            Aligned · {Math.round(bearingDegrees)}° {formatBearingCardinal(bearingDegrees)}
          </span>
        ) : hasTarget && bearingDegrees !== null ? (
          <span
            className={`font-mono text-xs tabular-nums ${
              isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'
            }`}
          >
            {hasSensorHeading
              ? `HDG ${Math.round(effectiveHeading)}° · REL ${Math.round(rawArrowAngle)}°`
              : `North-up · ${Math.round(bearingDegrees)}° ${formatBearingCardinal(bearingDegrees)}`}
          </span>
        ) : (
          <span className="text-xs text-[#8A8D94]">Waiting for matching venue</span>
        )}
      </div>
    </div>
  );
}
