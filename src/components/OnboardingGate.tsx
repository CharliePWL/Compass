interface OnboardingGateProps {
  onStartCompass: () => void;
  onStartDemo: () => void;
  compassDenied: boolean;
}

export function OnboardingGate({
  onStartCompass,
  onStartDemo,
  compassDenied,
}: OnboardingGateProps) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-between bg-[#0d0e11] px-6 py-10 safe-pt safe-pb text-center">
      <div className="text-[11px] font-medium tracking-[0.2em] text-zinc-500 uppercase">
        Bar Compass
      </div>

      <div className="flex max-w-xs flex-col items-center">
        <div className="mb-8 flex h-24 w-24 items-center justify-center rounded-full border border-white/[0.08] bg-[#13151a]">
          <svg viewBox="0 0 120 120" className="h-16 w-16">
            <circle
              cx="60"
              cy="60"
              r="48"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="1.5"
            />
            <g transform="translate(60 60) rotate(28)">
              <polygon points="0,-34 8,8 0,2 -8,8" fill="#e5a93c" />
              <polygon points="0,30 5,6 0,2 -5,6" fill="#2c303a" />
              <circle
                cx="0"
                cy="0"
                r="4"
                fill="#13151a"
                stroke="#e5a93c"
                strokeWidth="2"
              />
            </g>
          </svg>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f2]">
          Find the closest open beer bar
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
          Real-time compass navigation to nearby pubs, beer bars, and taprooms using live
          GPS and OpenStreetMap hours.
        </p>

        {compassDenied && (
          <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            Compass access was denied on iOS. Enable Motion &amp; Orientation Access in
            Safari settings, or use Demo Mode below.
          </div>
        )}
      </div>

      <div className="flex w-full max-w-xs flex-col gap-2.5">
        <button
          type="button"
          onClick={onStartCompass}
          className="w-full rounded-xl bg-[#f4f4f2] px-6 py-3.5 text-sm font-semibold text-[#0d0e11] transition active:scale-[0.98] hover:bg-white cursor-pointer"
        >
          Start Compass
        </button>

        <button
          type="button"
          onClick={onStartDemo}
          className="w-full rounded-xl border border-white/[0.08] bg-[#13151a] px-4 py-3 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:text-white cursor-pointer"
        >
          Try Desktop Demo Mode
        </button>

        <p className="mt-1 text-[11px] text-zinc-600">
          Requests GPS &amp; motion sensor permission on tap
        </p>
      </div>
    </div>
  );
}
