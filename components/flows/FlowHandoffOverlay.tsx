// components/flow/FlowHandoffOverlay.tsx

'use client'

type FlowHandoffOverlayProps = {
  venueName: string
  visible: boolean
}

export default function FlowHandoffOverlay({
  venueName,
  visible,
}: FlowHandoffOverlayProps) {
  const normalizedVenueName = venueName.trim()

  return (
    <div
      aria-hidden={!visible}
      className={[
        'fixed inset-0 z-[7000]',
        'flex items-center justify-center',
        'overflow-hidden bg-[#090b10]',
        'px-6 text-white',
        'transition-opacity ease-in-out',
        'motion-reduce:transition-none',
        visible
          ? 'pointer-events-auto opacity-100 duration-[220ms]'
          : 'pointer-events-none opacity-0 duration-[350ms]',
      ].join(' ')}
    >
      {/* ==================================================
          FLOW HANDOFF — AMBIENT BACKGROUND

          Restrained copper illumination maintains Roam's
          existing visual identity without distracting from
          the transition.
          ================================================== */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(198,139,103,0.07),transparent_65%)]" />
      </div>

      {/* ==================================================
          FLOW HANDOFF — TRANSITION CONTENT

          Presentation only.

          Authentication, navigation, attribution and map
          readiness are owned by their existing systems
          and the Flow Handoff provider.
          ================================================== */}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="relative z-10 flex w-full max-w-sm flex-col items-center text-center"
      >
        <div
          className={[
            'mb-7 flex h-24 w-24 items-center justify-center',
            'transition-[opacity,transform]',
            'duration-[250ms] ease-out',
            'motion-reduce:transform-none',
            'motion-reduce:transition-none',
            visible
              ? 'scale-100 opacity-100'
              : 'scale-95 opacity-0',
          ].join(' ')}
        >
          <img
            src="/branding/logo-transparent.png"
            alt="Roam"
            width={96}
            height={96}
            draggable={false}
            className="h-full w-full select-none object-contain"
          />
        </div>

        <p className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Building your Flow.
        </p>

        <p className="mt-3 max-w-xs break-words text-sm leading-6 text-zinc-400 sm:text-base">
          {normalizedVenueName
            ? `Starting with ${normalizedVenueName}.`
            : 'Preparing your starting place.'}
        </p>

        {/* ================================================
            FLOW HANDOFF — INDETERMINATE LOADING INDICATOR

            No fabricated progress percentages.
            No artificial loading duration.
            ================================================= */}

        <div
          aria-hidden="true"
          className="relative mt-8 h-[2px] w-24 overflow-hidden rounded-full bg-white/10"
        >
          <div className="roam-flow-handoff-indicator absolute inset-y-0 left-0 w-8 rounded-full bg-[#C68B67]" />
        </div>

        <p className="mt-12 text-[10px] font-medium uppercase tracking-[0.35em] text-[#C68B67]/80">
          Play your city
        </p>
      </div>

      <style jsx>{`
        .roam-flow-handoff-indicator {
          animation: roam-flow-handoff-progress 1.5s
            ease-in-out infinite;
        }

        @keyframes roam-flow-handoff-progress {
          0% {
            transform: translateX(-100%);
          }

          100% {
            transform: translateX(300%);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .roam-flow-handoff-indicator {
            animation: none;
            transform: translateX(100%);
          }
        }
      `}</style>
    </div>
  )
}