import type { ThemeMode } from '../types';

interface OnboardingGateProps {
  onStartCompass: () => void;
  onStartDemo: () => void;
  compassDenied: boolean;
  theme: ThemeMode;
}

export function OnboardingGate({
  onStartCompass,
  onStartDemo,
  compassDenied,
  theme,
}: OnboardingGateProps) {
  const isNight = theme === 'night';

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-between bg-[#111317]">
      {/* Top sheet */}
      <div
        className={`mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-between rounded-b-[28px] px-6 py-10 safe-pt text-center ${
          isNight ? 'bg-[#171A21] text-[#F3F3F1]' : 'bg-[#F3F3F1] text-[#111317]'
        }`}
      >
        <div
          className={`text-sm font-semibold tracking-tight ${
            isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'
          }`}
        >
          Bar Compass
        </div>

        <div className="flex max-w-xs flex-col items-center">
          <div
            className={`mb-8 flex h-28 w-28 items-center justify-center rounded-[28px] border ${
              isNight
                ? 'border-white/[0.08] bg-[#12141A]'
                : 'border-black/[0.06] bg-white'
            }`}
          >
            <svg viewBox="0 0 120 120" className="h-18 w-18">
              <circle
                cx="60"
                cy="60"
                r="48"
                fill={isNight ? '#171A21' : '#F7F7F5'}
                stroke={isNight ? 'rgba(255,255,255,0.1)' : '#E5E5E0'}
                strokeWidth="1.25"
              />
              <g transform="translate(60 60) rotate(28)">
                <polygon points="0,-34 8,4 0,-2 -8,4" fill="#FF3B30" />
                <polygon
                  points="0,30 5,4 0,10 -5,4"
                  fill={isNight ? '#444954' : '#C7C8CC'}
                />
                <circle
                  cx="0"
                  cy="0"
                  r="4"
                  fill={isNight ? '#171A21' : '#FFFFFF'}
                  stroke={isNight ? '#F3F3F1' : '#111317'}
                  strokeWidth="1.75"
                />
              </g>
            </svg>
          </div>

          <h1
            className={`text-2xl font-semibold tracking-tight ${
              isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
            }`}
          >
            Closest open beer bar, dance spot, or drink
          </h1>
          <p
            className={`mt-2.5 text-sm leading-relaxed ${
              isNight ? 'text-[#9CA0A8]' : 'text-[#6E7178]'
            }`}
          >
            Point-and-walk bearing navigation to nearby beer bars, pubs, dance bars,
            clubs, and bottle shops using live GPS and OpenStreetMap hours.
          </p>

          {compassDenied && (
            <div
              className={`mt-4 rounded-2xl border border-[#FF3B30] px-4 py-3 text-xs ${
                isNight ? 'bg-[#12141A] text-[#F3F3F1]' : 'bg-white text-[#111317]'
              }`}
            >
              Compass access was denied on iOS. Enable Motion &amp; Orientation Access in
              Safari settings, or use Demo Mode below.
            </div>
          )}
        </div>

        <p className={`text-xs ${isNight ? 'text-[#6E727C]' : 'text-[#8A8D94]'}`}>
          Requests GPS &amp; motion sensor permission on tap
        </p>
      </div>

      {/* Curved dark bottom dock */}
      <div className="mx-auto flex w-full max-w-md flex-col gap-2.5 bg-[#111317] px-6 py-5 safe-pb">
        <button
          type="button"
          onClick={onStartCompass}
          className="w-full rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-[#111317] transition-colors hover:bg-[#EAEAE6] cursor-pointer"
        >
          Start Compass
        </button>

        <button
          type="button"
          onClick={onStartDemo}
          className="w-full rounded-full border border-white/15 bg-[#1D2026] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#272B33] cursor-pointer"
        >
          Demo Mode
        </button>
      </div>
    </div>
  );
}
