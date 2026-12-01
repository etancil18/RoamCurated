'use client'

import { useCallback, useRef, useState } from 'react'
import Link from 'next/link'

import RoamAuthSheet from '@/components/auth/RoamAuthSheet'
import { useFlowHandoff } from '@/components/flows/FlowHandoffProvider'
import { useUser } from '@/hooks/useUser'
import { getAppDownloadLink } from '@/lib/constants/appLinks'
import { logEvent } from '@/lib/logEvent'

type VenueBuildFlowButtonProps = {
  venueId: string
  venueName: string
  city: string | null

  // ==========================================================
  // INSPIRED OUTINGS — EDITION REFERRAL
  //
  // Optional, server-verified referral supplied by the
  // venue-profile page. Ordinary venue visits are unaffected.
  // ==========================================================

  editionReferral?: string | null
}

function getMapFlowHref({
  venueId,
  city,
}: {
  venueId: string
  city: string
}): string {
  const normalizedCity = city.trim().toLowerCase()

  const mapCity =
    normalizedCity === 'los angeles'
      ? 'la'
      : normalizedCity

  const params = new URLSearchParams({
    city: mapCity,
    venue: venueId,
    buildFlow: '1',
  })

  return `/?${params.toString()}`
}

function FlowArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

function logVenueFlowClick({
  venueId,
  city,
  authenticated,
}: {
  venueId: string
  city: string
  authenticated: boolean
}) {
  try {
    void Promise.resolve(
      logEvent('venue_profile_build_flow_clicked', {
        venue_id: venueId,
        metadata: {
          page: 'venue_profile',
          source: 'venue_profile_action',
          city,
          authenticated,
        },
      }),
    ).catch((error) => {
      console.warn(
        '[VenueBuildFlowButton] Analytics logging failed:',
        error,
      )
    })
  } catch (error) {
    console.warn(
      '[VenueBuildFlowButton] Analytics logging failed:',
      error,
    )
  }
}

// ============================================================
// INSPIRED OUTINGS — AUTHENTICATED ATTRIBUTION REQUEST
//
// The server endpoint is authoritative. It verifies:
// - The authenticated Supabase user
// - The signed and unexpired Edition referral
// - The Edition's public publication eligibility
// - The venue's membership in the Edition
// - Daily deduplication
//
// The browser does not supply a user ID or event date.
//
// Attribution is intentionally separate from logEvent()
// and must never prevent the existing Flow navigation.
// ============================================================

async function recordEditionInspiration(
  editionReferral: string | null | undefined,
): Promise<void> {
  if (!editionReferral) return

  try {
    const response = await fetch(
      '/api/editions/inspirations',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          referral: editionReferral,
        }),
      },
    )

    if (!response.ok) {
      console.warn(
        '[VenueBuildFlowButton] Edition inspiration was not recorded:',
        response.status,
      )
    }
  } catch (error) {
    console.warn(
      '[VenueBuildFlowButton] Edition inspiration request failed:',
      error,
    )
  }
}

export default function VenueBuildFlowButton({
  venueId,
  venueName,
  city,
  editionReferral = null,
}: VenueBuildFlowButtonProps) {
  const {
    user,
    loading: authLoading,
  } = useUser()

  const [authSheetOpen, setAuthSheetOpen] =
    useState(false)

  // ==========================================================
  // FLOW HANDOFF — PRESENTATION AND REQUEST PROTECTION
  //
  // The optional provider controls transition presentation.
  // It does not own authentication, attribution or generation.
  //
  // The local ref prevents duplicate attribution requests
  // while an authenticated continuation is being prepared.
  // ==========================================================

  const flowHandoff = useFlowHandoff()

  const startHandoff = flowHandoff?.startHandoff
  const cancelHandoff = flowHandoff?.cancelHandoff
  const isHandoffActive = flowHandoff?.isHandoffActive ?? false

  const navigationPendingRef = useRef(false)

  const [isNavigationPending, setIsNavigationPending] =
    useState(false)

  const normalizedCity =
    typeof city === 'string'
      ? city.trim()
      : ''

  const normalizedVenueId = venueId.trim()

  const canBuildFlow =
    normalizedVenueId.length > 0 &&
    normalizedCity.length > 0

  const flowHref = canBuildFlow
    ? getMapFlowHref({
        venueId: normalizedVenueId,
        city: normalizedCity,
      })
    : null

  // ==========================================================
  // FLOW HANDOFF — EXISTING DOCUMENT NAVIGATION
  //
  // Preserve the original full-document navigation used
  // by authenticated Edition attribution and email/password
  // authentication continuation.
  //
  // The provider persists presentation metadata in
  // sessionStorage so the destination can restore the overlay.
  //
  // An unavailable transition must never prevent navigation.
  // ==========================================================

  const navigateWithDocumentHandoff = useCallback(() => {
    if (!flowHref) return

    const handoffId =
      startHandoff?.({
        venueId: normalizedVenueId,
        venueName,
        destination: flowHref,
        navigationMode: 'document',
      }) ?? null

    try {
      window.location.assign(flowHref)
    } catch (error) {
      if (handoffId) {
        cancelHandoff?.(handoffId)
      }

      throw error
    }
  }, [
    flowHref,
    normalizedVenueId,
    venueName,
    startHandoff,
    cancelHandoff,
  ])

  // ==========================================================
  // INSPIRED OUTINGS — GOOGLE AUTHENTICATION RETURN
  //
  // Google OAuth leaves the current page and therefore cannot
  // rely on the existing in-memory onAuthenticated callback.
  //
  // For a valid Edition referral, OAuth returns to this venue
  // profile with the signed referral intact.
  //
  // The authenticated visitor can then click Build a Flow.
  // Merely returning from OAuth does not count an outing.
  //
  // Without an Edition referral, the existing post-auth
  // destination remains unchanged.
  // ==========================================================

  const venueProfileHref = (() => {
    const path =
      `/venue-profile/${encodeURIComponent(normalizedVenueId)}`

    if (!editionReferral) {
      return path
    }

    const params = new URLSearchParams({
      edition_ref: editionReferral,
    })

    return `${path}?${params.toString()}`
  })()

  const handleGuestBuildFlow = useCallback(() => {
    if (!flowHref) return

    if (navigationPendingRef.current || isHandoffActive) {
      return
    }

    logVenueFlowClick({
      venueId: normalizedVenueId,
      city: normalizedCity,
      authenticated: false,
    })

    setAuthSheetOpen(true)
  }, [
    flowHref,
    normalizedVenueId,
    normalizedCity,
    isHandoffActive,
  ])

  const handleFlowAuthenticated = useCallback(
    async () => {
      if (!flowHref) return

      if (navigationPendingRef.current || isHandoffActive) {
        return
      }

      navigationPendingRef.current = true
      setIsNavigationPending(true)

      try {
        // ======================================================
        // INSPIRED OUTINGS — EMAIL/PASSWORD AUTH CONTINUATION
        //
        // RoamAuthForm awaits onAuthenticated and does not
        // perform an additional redirect in this path.
        //
        // The guest has now authenticated and is continuing
        // the original Build a Flow action.
        //
        // Opening the authentication sheet alone never counts.
        // ======================================================

        await recordEditionInspiration(editionReferral)

        // ====================================================
        // FLOW HANDOFF — AUTHENTICATED CONTINUATION
        //
        // Begin the transition only after authentication
        // and the existing attribution request have completed.
        //
        // Preserve full-document navigation.
        // ====================================================

        navigateWithDocumentHandoff()
      } finally {
        navigationPendingRef.current = false
        setIsNavigationPending(false)
      }
    },
    [
      flowHref,
      editionReferral,
      isHandoffActive,
      navigateWithDocumentHandoff,
    ],
  )

  // ==========================================================
  // INSPIRED OUTINGS — AUTHENTICATED BUILD FLOW CLICK
  //
  // Only Edition-attributed ordinary left-click navigation
  // waits for the server to record the event.
  //
  // Non-Edition clicks retain the original Link behavior.
  // Modified clicks retain normal browser link behavior.
  //
  // Recording failures never block Flow generation.
  // ==========================================================

  const handleAuthenticatedBuildFlowClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented
      ) {
        logVenueFlowClick({
          venueId: normalizedVenueId,
          city: normalizedCity,
          authenticated: true,
        })

        return
      }

      // ======================================================
      // FLOW HANDOFF — DUPLICATE NAVIGATION PROTECTION
      //
      // Protect ordinary navigation without interfering
      // with modified clicks or native browser link behavior.
      // ======================================================

      if (navigationPendingRef.current || isHandoffActive) {
        event.preventDefault()
        return
      }

      logVenueFlowClick({
        venueId: normalizedVenueId,
        city: normalizedCity,
        authenticated: true,
      })

      if (!flowHref) {
        return
      }

      // ======================================================
      // FLOW HANDOFF — ORDINARY CLIENT-SIDE NAVIGATION
      //
      // Activate the persistent overlay and allow Next.js
      // Link to perform its original navigation.
      //
      // No router replacement, artificial delay or
      // additional generation request is introduced.
      // ======================================================

      if (!editionReferral) {
        startHandoff?.({
          venueId: normalizedVenueId,
          venueName,
          destination: flowHref,
          navigationMode: 'client',
        })

        return
      }

      event.preventDefault()

      navigationPendingRef.current = true
      setIsNavigationPending(true)

      void (async () => {
        try {
          await recordEditionInspiration(editionReferral)

          // ==================================================
          // FLOW HANDOFF — EDITION-ATTRIBUTED NAVIGATION
          //
          // Preserve the existing attribution ordering
          // and full-document navigation behavior.
          // ==================================================

          navigateWithDocumentHandoff()
        } catch (error) {
          console.error(
            '[VenueBuildFlowButton] Flow navigation failed:',
            error,
          )
        } finally {
          navigationPendingRef.current = false
          setIsNavigationPending(false)
        }
      })()
    },
    [
      normalizedVenueId,
      normalizedCity,
      venueName,
      editionReferral,
      flowHref,
      isHandoffActive,
      startHandoff,
      navigateWithDocumentHandoff,
    ],
  )

  const buttonClassName = [
    'flex min-h-11 w-full items-center justify-center gap-2',
    'rounded-xl bg-gradient-to-r',
    'from-indigo-500 via-violet-500 to-cyan-500',
    'px-4 py-3 text-center text-sm font-black text-white',
    'shadow-[0_12px_30px_rgba(34,211,238,0.12)]',
    'transition hover:brightness-110',
    'focus-visible:outline focus-visible:outline-2',
    'focus-visible:outline-offset-2',
    'focus-visible:outline-cyan-300',
    'disabled:cursor-wait disabled:opacity-60',
  ].join(' ')

  const isFlowNavigationBusy =
    isNavigationPending || isHandoffActive

  if (!flowHref) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled
          className={`${buttonClassName} cursor-not-allowed opacity-50`}
        >
          Build a Flow
          <FlowArrowIcon />
        </button>

        <p className="text-xs leading-5 text-slate-400">
          Flow building is unavailable until this place
          has a supported city.
        </p>
      </div>
    )
  }

  return (
    <>
      {user ? (
        <Link
          href={flowHref}
          onClick={handleAuthenticatedBuildFlowClick}
          aria-busy={isFlowNavigationBusy}
          className={[
            buttonClassName,
            isFlowNavigationBusy
              ? 'cursor-wait opacity-60'
              : '',
          ].join(' ')}
        >
          {isFlowNavigationBusy
            ? 'Building your Flow…'
            : 'Build a Flow'}
          <FlowArrowIcon />
        </Link>
      ) : (
        <button
          type="button"
          disabled={authLoading || isFlowNavigationBusy}
          aria-busy={isFlowNavigationBusy}
          onClick={handleGuestBuildFlow}
          className={buttonClassName}
        >
          {isFlowNavigationBusy
            ? 'Building your Flow…'
            : 'Build a Flow'}
          <FlowArrowIcon />
        </button>
      )}

      <RoamAuthSheet
        open={authSheetOpen}
        onClose={() => {
          setAuthSheetOpen(false)
        }}
        onAuthenticated={handleFlowAuthenticated}
        title="Your next Flow starts here"
        description={`Sign in or create your Roam account to build a personalized Flow starting at ${venueName}.`}
        submitLabel="Continue to your Flow"

        // INSPIRED OUTINGS — PRESERVE GOOGLE OAUTH REFERRAL
        postAuthPath={
          editionReferral
            ? venueProfileHref
            : flowHref
        }
      >
        <div className="mt-4 border-t border-white/10 pt-4 text-center">
          <p className="mb-3 text-xs leading-5 text-neutral-400">
            Prefer to explore on your phone?
          </p>

          <button
            type="button"
            onClick={() => {
              window.open(
                getAppDownloadLink(),
                '_blank',
                'noopener,noreferrer',
              )
            }}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/[0.09] px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-300/[0.15] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Get the RoamCurated App
          </button>
        </div>
      </RoamAuthSheet>
    </>
  )
}