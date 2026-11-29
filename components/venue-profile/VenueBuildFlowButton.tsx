
'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'

import RoamAuthSheet from '@/components/auth/RoamAuthSheet'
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

    logVenueFlowClick({
      venueId: normalizedVenueId,
      city: normalizedCity,
      authenticated: false,
    })

    setAuthSheetOpen(true)
  }, [flowHref, normalizedVenueId, normalizedCity])

  const handleFlowAuthenticated = useCallback(
    async () => {
      if (!flowHref) return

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

      window.location.assign(flowHref)
    },
    [flowHref, editionReferral],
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
      logVenueFlowClick({
        venueId: normalizedVenueId,
        city: normalizedCity,
        authenticated: true,
      })

      if (!editionReferral || !flowHref) {
        return
      }

      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.defaultPrevented
      ) {
        return
      }

      event.preventDefault()

      void (async () => {
        await recordEditionInspiration(editionReferral)

        window.location.assign(flowHref)
      })()
    },
    [
      normalizedVenueId,
      normalizedCity,
      editionReferral,
      flowHref,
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
          className={buttonClassName}
        >
          Build a Flow
          <FlowArrowIcon />
        </Link>
      ) : (
        <button
          type="button"
          disabled={authLoading}
          onClick={handleGuestBuildFlow}
          className={buttonClassName}
        >
          Build a Flow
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
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/[0.09] px-4 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-300/[0.15] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Get the RoamCurated App
          </button>
        </div>
      </RoamAuthSheet>
    </>
  )
}
