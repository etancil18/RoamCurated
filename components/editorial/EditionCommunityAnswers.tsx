
'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Trash2,
} from 'lucide-react'

import { useUser } from '@/hooks/useUser'

import type {
  PublicEditionCommunityContribution,
} from '@/lib/editorial/publicEditionCommunity.server'

// ============================================================
// COMMUNITY'S EDITION — APPROVED OTHER ANSWERS
//
// - Receives approved answers from the server loader
// - Does not query the database directly
// - Does not expose internal contributor user IDs
// - Preserves the signed contribution-specific venue links
// - Does not modify the original Edition's venue slides
// - Does not initiate or record Inspired Outings
//
// Authenticated contributors may permanently delete their
// own perspectives through the existing protected API.
//
// Public presentation remains independent of authentication.
//
// Ownership checks in this component are presentation-only.
// The DELETE endpoint independently enforces authorization.
// ============================================================

type EditionCommunityAnswersProps = {
  editionId: string
  contributions: PublicEditionCommunityContribution[]
}

// ============================================================
// COMMUNITY'S EDITION — AUTHENTICATED OWNERSHIP CONTRACT
//
// Ownership information is retrieved exclusively from the
// authenticated contribution ownership endpoint.
//
// Never infer ownership from a public username, photograph,
// signed venue referral, or client-supplied contributor ID.
// ============================================================

type CommunityOwnershipState = {
  editionId: string
  userId: string
  contributionIds: ReadonlySet<string>
}

const EMPTY_OWNED_CONTRIBUTION_IDS:
  ReadonlySet<string> = new Set<string>()

// ============================================================
// COMMUNITY'S EDITION — MULTIPLE PERSPECTIVES
//
// Group visible contributions by their canonical venue UUID.
//
// The venue remains the permanent editorial card.
// Individual answers remain independently authored.
//
// Never merge observations, contributor identities,
// photographs, editorial highlights, or signed referrals.
//
// This presentation groups only contributions supplied by
// the existing public reader. It does not claim to include
// contributions beyond the server's current display limit.
// ============================================================

type CommunityVenueGroup = {
  venueId: string
  perspectives: PublicEditionCommunityContribution[]
}

function groupCommunityContributions(
  contributions: PublicEditionCommunityContribution[],
): CommunityVenueGroup[] {
  const groups =
    new Map<string, CommunityVenueGroup>()

  for (const contribution of contributions) {
    const existingGroup =
      groups.get(contribution.venueId)

    if (existingGroup) {
      existingGroup.perspectives.push(
        contribution,
      )

      continue
    }

    groups.set(
      contribution.venueId,
      {
        venueId: contribution.venueId,
        perspectives: [contribution],
      },
    )
  }

  return Array.from(groups.values())
}

// ============================================================
// COMMUNITY'S EDITION — INITIAL PERSPECTIVE
//
// Prioritize personal photography for the initial venue
// presentation while retaining the server's existing
// ordering within each selection category.
//
// Priority:
//
// 1. Featured answer with personal photography
// 2. Answer with personal photography
// 3. Featured answer without personal photography
// 4. First answer in the existing server order
//
// The order of venue groups remains unchanged.
// ============================================================

function getInitialCommunityPerspective(
  perspectives: PublicEditionCommunityContribution[],
): PublicEditionCommunityContribution | undefined {
  return (
    perspectives.find(
      (perspective) =>
        Boolean(perspective.featuredAt) &&
        Boolean(perspective.personalPhotoUrl),
    ) ??
    perspectives.find(
      (perspective) =>
        Boolean(perspective.personalPhotoUrl),
    ) ??
    perspectives.find(
      (perspective) =>
        Boolean(perspective.featuredAt),
    ) ??
    perspectives[0]
  )
}

// ============================================================
// COMMUNITY'S EDITION — PUBLIC CONTRIBUTOR PROFILE
//
// Link public contributor usernames to the existing
// canonical Roam profile route:
//
// /u/[username]
//
// Use only the public username supplied by the server.
//
// No additional database queries, internal user IDs,
// authentication requirements, or profile mutations.
//
// Contributors without a public username retain the
// existing anonymous "a Roamer" attribution.
// ============================================================

function CommunityContributorLink({
  username,
}: {
  username: string | null
}) {
  if (!username) {
    return (
      <span className="text-neutral-400">
        a Roamer
      </span>
    )
  }

  return (
    <Link
      href={`/u/${encodeURIComponent(username)}`}
      className="break-words font-medium text-[#d2ab86] underline-offset-4 transition-colors hover:text-[#f5f3ef] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]"
    >
      @{username}
    </Link>
  )
}

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Render the selected contribution's personal photograph.
//
// Fallback hierarchy:
//
// 1. Contribution-specific personal photograph
// 2. Canonical venue cover
// 3. Typography-only editorial presentation
//
// If an image fails to load, continue to the next eligible
// source without hiding the observation or its author.
//
// Never borrow another contribution's personal photograph.
//
// Use the existing privacy-preserving photograph endpoint
// directly rather than exposing private storage URLs or
// introducing an independently cached image optimization
// layer for contribution photography.
// ============================================================

function CommunityPerspectivePhotograph({
  contribution,
}: {
  contribution: PublicEditionCommunityContribution
}) {
  const [
    failedPersonalPhotoUrl,
    setFailedPersonalPhotoUrl,
  ] = useState<string | null>(null)

  const [
    failedVenueCoverUrl,
    setFailedVenueCoverUrl,
  ] = useState<string | null>(null)

  const personalPhotoUrl =
    contribution.personalPhotoUrl &&
    contribution.personalPhotoUrl !==
      failedPersonalPhotoUrl
      ? contribution.personalPhotoUrl
      : null

  const venueCoverUrl =
    contribution.venueCoverUrl &&
    contribution.venueCoverUrl !==
      failedVenueCoverUrl
      ? contribution.venueCoverUrl
      : null

  const imageUrl =
    personalPhotoUrl ??
    venueCoverUrl

  const isPersonalPhoto =
    Boolean(personalPhotoUrl)

  if (!imageUrl) {
    return null
  }

  const username =
    contribution.contributorUsername

  // ==========================================================
  // COMMUNITY'S EDITION — EDITORIAL PHOTOGRAPHY REFINEMENT
  //
  // Give photography the full width of the editorial card.
  //
  // Remove the nested bordered photograph container.
  //
  // Preserve photograph provenance through a discreet
  // caption, with direct public profile attribution
  // for personal photography.
  //
  // Existing photograph resolution and failure handling
  // remain completely unchanged.
  // ==========================================================

  return (
    <figure className="min-w-0">
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-white/[0.025]">
        {/* =================================================

            COMMUNITY'S EDITION — PHOTOGRAPH DELIVERY

            Use the public contribution photograph endpoint
            directly so subsequent requests independently
            revalidate publication eligibility.

            The browser receives no internal contributor
            user ID or private storage reference.

            ================================================= */}

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={imageUrl}
          src={imageUrl}
          alt={
            isPersonalPhoto
              ? `Community photograph of ${contribution.venueName}`
              : `Venue cover photograph of ${contribution.venueName}`
          }
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => {
            if (isPersonalPhoto) {
              setFailedPersonalPhotoUrl(
                imageUrl,
              )

              return
            }

            setFailedVenueCoverUrl(
              imageUrl,
            )
          }}
        />
      </div>

      <figcaption className="mt-2 flex min-w-0 flex-wrap items-center gap-x-1 text-[11px] leading-5 text-neutral-500">
        {isPersonalPhoto ? (
          <>
            <span>
              Photo by
            </span>

            <CommunityContributorLink
              username={username}
            />
          </>
        ) : (
          <span>
            Venue cover
          </span>
        )}
      </figcaption>
    </figure>
  )
}

// ============================================================
// COMMUNITY'S EDITION — OWNER-ONLY PERSPECTIVE MANAGEMENT
//
// Present a discreet three-dot action exclusively for a
// contribution verified as belonging to the current user.
//
// No permanent destructive button is added to the public
// editorial presentation.
//
// Deletion requires an explicit confirmation.
//
// All requests use the authenticated contribution endpoint.
//
// Never send contributor user IDs, usernames, photograph
// paths, or ownership assertions in the request.
//
// Successful deletion removes only the exact contribution
// returned by the server.
//
// A failed deletion preserves the existing perspective.
//
// This component is keyed by contribution identity so
// confirmation and error state cannot carry over when
// switching between different authors' perspectives.
// ============================================================

function CommunityPerspectiveManagement({
  editionId,
  contribution,
  onDeleted,
}: {
  editionId: string
  contribution: PublicEditionCommunityContribution
  onDeleted: (
    contributionId: string,
  ) => void
}) {
  const menuId = useId()
  const confirmationId = useId()
  const confirmationHeadingId = useId()
  const confirmationDescriptionId = useId()

  const [
    menuOpen,
    setMenuOpen,
  ] = useState(false)

  const [
    confirming,
    setConfirming,
  ] = useState(false)

  const [
    deleting,
    setDeleting,
  ] = useState(false)

  const [
    deletionError,
    setDeletionError,
  ] = useState<string | null>(null)

  const managementRef =
    useRef<HTMLDivElement | null>(null)

  const triggerRef =
    useRef<HTMLButtonElement | null>(null)

  const deleteActionRef =
    useRef<HTMLButtonElement | null>(null)

  const cancelConfirmationRef =
    useRef<HTMLButtonElement | null>(null)

  // Prevent duplicate destructive requests before React
  // has committed the disabled button state.

  const deletionInFlightRef =
    useRef(false)

  // ==========================================================
  // COMMUNITY'S EDITION — MANAGEMENT INTERACTION
  //
  // Close the action menu when clicking outside it.
  //
  // Escape dismisses the menu or confirmation when a
  // deletion request is not currently in progress.
  //
  // Restore focus to the management trigger on dismissal.
  //
  // Do not dismiss an active deletion request.
  // ==========================================================

  useEffect(() => {
    if (!menuOpen && !confirming) {
      return
    }

    function handlePointerDown(
      event: PointerEvent,
    ) {
      if (
        !menuOpen ||
        deletionInFlightRef.current
      ) {
        return
      }

      const target = event.target

      if (
        target instanceof Node &&
        !managementRef.current?.contains(
          target,
        )
      ) {
        setMenuOpen(false)
      }
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (
        event.key !== 'Escape' ||
        deletionInFlightRef.current
      ) {
        return
      }

      event.preventDefault()

      setMenuOpen(false)
      setConfirming(false)
      setDeletionError(null)

      triggerRef.current?.focus()
    }

    document.addEventListener(
      'pointerdown',
      handlePointerDown,
    )

    document.addEventListener(
      'keydown',
      handleKeyDown,
    )

    return () => {
      document.removeEventListener(
        'pointerdown',
        handlePointerDown,
      )

      document.removeEventListener(
        'keydown',
        handleKeyDown,
      )
    }
  }, [
    menuOpen,
    confirming,
  ])

  useEffect(() => {
    if (confirming) {
      cancelConfirmationRef.current?.focus()
      return
    }

    if (menuOpen) {
      deleteActionRef.current?.focus()
    }
  }, [
    menuOpen,
    confirming,
  ])

  // ==========================================================
  // COMMUNITY'S EDITION — CONFIRM PERMANENT DELETION
  //
  // Keep the contribution visible until the authenticated
  // server endpoint confirms successful deletion.
  //
  // A pending photograph cleanup task does not invalidate
  // an already committed contribution deletion.
  //
  // Do not expose internal cleanup details to the public
  // interface or incorrectly report deletion failure after
  // a successful database deletion.
  // ==========================================================

  async function handleDeletePerspective() {
    if (
      !confirming ||
      deletionInFlightRef.current
    ) {
      return
    }

    deletionInFlightRef.current = true

    setDeleting(true)
    setDeletionError(null)

    try {
      const response = await fetch(
        `/api/editions/${encodeURIComponent(
          editionId,
        )}/contributions/${encodeURIComponent(
          contribution.id,
        )}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          cache: 'no-store',
        },
      )

      const result: unknown =
        await response.json().catch(
          () => null,
        )

      if (!response.ok) {
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to delete your perspective. Please try again.'

        throw new Error(message)
      }

      // Confirm the response refers to the exact requested
      // contribution before removing anything locally.

      if (
        !result ||
        typeof result !== 'object' ||
        !('deleted' in result) ||
        result.deleted !== true ||
        !('contributionId' in result) ||
        result.contributionId !== contribution.id
      ) {
        throw new Error(
          'Unable to confirm deletion. Please refresh the Edition before trying again.',
        )
      }

      onDeleted(
        contribution.id,
      )
    } catch (error) {
      setDeletionError(
        error instanceof Error
          ? error.message
          : 'Unable to delete your perspective. Please try again.',
      )
    } finally {
      deletionInFlightRef.current = false

      setDeleting(false)
    }
  }

  // ==========================================================
  // COMMUNITY'S EDITION — QUIET MANAGEMENT PRESENTATION
  //
  // Preserve the original editorial card styling.
  //
  // Provide a mobile-friendly 44px management touch target.
  //
  // Render destructive styling only inside the explicitly
  // opened management and confirmation interfaces.
  //
  // The confirmation panel is nonmodal and remains within
  // the relevant perspective's editorial card.
  // ==========================================================

  return (
    <div
      ref={managementRef}
      className="relative shrink-0"
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label="Manage your perspective"
        aria-expanded={
          menuOpen || confirming
        }
        aria-controls={
          confirming
            ? confirmationId
            : menuOpen
              ? menuId
              : undefined
        }
        disabled={deleting}
        onClick={() => {
          if (
            deletionInFlightRef.current
          ) {
            return
          }

          setDeletionError(null)

          if (confirming) {
            setConfirming(false)
            setMenuOpen(false)

            return
          }

          setMenuOpen(
            (previous) => !previous,
          )
        }}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-[#d2ab86] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:cursor-wait disabled:opacity-50"
      >
        <MoreHorizontal
          aria-hidden="true"
          className="h-5 w-5"
        />
      </button>

      {menuOpen && !confirming && (
        <div
          id={menuId}
          className="absolute right-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#17191b] p-1 shadow-xl shadow-black/30 [color-scheme:dark]"
        >
          <button
            ref={deleteActionRef}
            type="button"
            onClick={() => {
              setMenuOpen(false)
              setConfirming(true)
              setDeletionError(null)
            }}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-300 transition-colors hover:bg-red-400/[0.08] hover:text-red-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300"
          >
            <Trash2
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0"
            />

            Delete perspective
          </button>
        </div>
      )}

      {confirming && (
        <div
          id={confirmationId}
          role="dialog"
          aria-labelledby={
            confirmationHeadingId
          }
          aria-describedby={
            confirmationDescriptionId
          }
          aria-busy={deleting}
          className="absolute right-0 top-full z-30 mt-1 w-[min(18rem,calc(100vw-3rem))] rounded-xl border border-white/10 bg-[#17191b] p-4 shadow-xl shadow-black/40 [color-scheme:dark]"
        >
          <p
            id={confirmationHeadingId}
            className="text-sm font-semibold leading-6 text-[#f5f3ef]"
          >
            Delete your perspective?
          </p>

          <p
            id={confirmationDescriptionId}
            className="mt-2 text-xs leading-5 text-neutral-400"
          >
            {contribution.personalPhotoUrl
              ? 'Your answer and its personal photograph will be removed from this Edition.'
              : 'Your answer will be removed from this Edition.'}

            {' '}This cannot be undone.
          </p>

          {deletionError && (
            <p
              role="alert"
              className="mt-3 break-words text-xs leading-5 text-red-300"
            >
              {deletionError}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              ref={cancelConfirmationRef}
              type="button"
              disabled={deleting}
              onClick={() => {
                setConfirming(false)
                setMenuOpen(false)
                setDeletionError(null)

                triggerRef.current?.focus()
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-[#f5f3ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:opacity-40"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                void handleDeletePerspective()
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-red-400/[0.12] px-3 text-xs font-semibold text-red-200 transition-colors hover:bg-red-400/[0.20] focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300 disabled:cursor-wait disabled:opacity-50"
            >
              {deleting
                ? 'Deleting…'
                : 'Delete'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
// COMMUNITY'S EDITION — VENUE PERSPECTIVE CARD
//
// One editorial card per canonical venue.
//
// Preserve venue typography, observations, contributor
// attribution, Editor's Highlight, and signed venue links.
//
// When switching perspectives, all contribution-specific
// presentation and referral data change together.
//
// Store the selected contribution ID rather than its
// array index so refreshed server data cannot accidentally
// associate the selected perspective with another author.
//
// EDITORIAL PRESENTATION:
//
// Photography-led, borderless cards.
// Minimal metadata.
// Direct contributor profile navigation.
// Venue title doubles as the exploration link.
// Discreet controls for multiple perspectives.
//
// Owner-only management follows the active contribution.
// ============================================================

function CommunityVenuePerspectiveCard({
  group,
  editionId,
  ownedContributionIds,
  onContributionDeleted,
}: {
  group: CommunityVenueGroup
  editionId: string
  ownedContributionIds: ReadonlySet<string>
  onContributionDeleted: (
    contributionId: string,
  ) => void
}) {
  const perspectives =
    group.perspectives

  const [
    activeContributionId,
    setActiveContributionId,
  ] = useState<string | null>(null)

  const contribution =
    perspectives.find(
      (perspective) =>
        perspective.id ===
          activeContributionId,
    ) ??
    getInitialCommunityPerspective(
      perspectives,
    )

  if (!contribution) {
    return null
  }

  const activeIndex =
    perspectives.findIndex(
      (perspective) =>
        perspective.id === contribution.id,
    )

  const username =
    contribution.contributorUsername

  const hasMultiplePerspectives =
    perspectives.length > 1

  // ==========================================================
  // COMMUNITY'S EDITION — ACTIVE PERSPECTIVE OWNERSHIP
  //
  // Management controls are displayed only when the active
  // contribution appears in the verified ownership response.
  //
  // Never infer ownership from the displayed username.
  // ==========================================================

  const isOwnPerspective =
    ownedContributionIds.has(
      contribution.id,
    )

  // ==========================================================
  // COMMUNITY'S EDITION — PERSPECTIVE NAVIGATION
  //
  // Navigation is local presentation state only.
  //
  // Does not initiate Inspired Outings.
  // Does not modify contributions.
  // Does not issue database mutations.
  //
  // The selected contribution's existing signed referral
  // remains authoritative for venue exploration.
  // ==========================================================

  function navigatePerspective(
    direction: -1 | 1,
  ) {
    if (!hasMultiplePerspectives) {
      return
    }

    const nextIndex =
      (
        activeIndex +
        direction +
        perspectives.length
      ) % perspectives.length

    const nextPerspective =
      perspectives[nextIndex]

    if (nextPerspective) {
      setActiveContributionId(
        nextPerspective.id,
      )
    }
  }

  return (
    <article className="flex min-w-0 flex-col">
      {/* ==================================================

          COMMUNITY'S EDITION — ACTIVE PHOTOGRAPH

          Key photograph state by contribution identity.

          Switching perspectives resets image failure state
          and prevents one contributor's image from being
          carried into another contributor's observation.

          ================================================== */}

      <CommunityPerspectivePhotograph
        key={contribution.id}
        contribution={contribution}
      />

      {/* ==================================================

          COMMUNITY'S EDITION — RESTRAINED EDITORIAL CONTENT

          Preserve the existing venue identity, observation,
          contributor attribution, and editorial highlight.

          Remove repetitive Community Pick labeling,
          heavy card borders, and oversized action buttons.

          ================================================== */}

      <div className="flex flex-1 flex-col pt-4">
        {contribution.featuredAt && (
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-[#d2ab86]">
            Editor&apos;s Highlight
          </p>
        )}

        {/* ==================================================

            COMMUNITY'S EDITION — PRECISE SOURCE ATTRIBUTION

            The canonical venue title now serves as the
            existing Explore This Place destination.

            Always use the active contribution's signed
            venueHref. Never reconstruct or substitute its
            contribution-specific referral.

            Only the presentation of the link has changed.

            ================================================== */}

        <h4 className="min-w-0 font-serif text-2xl leading-tight tracking-[-0.035em] text-[#f5f3ef] sm:text-[1.75rem]">
          <Link
            href={contribution.venueHref}
            aria-label={`Explore ${contribution.venueName}`}
            className="group flex min-h-11 items-center justify-between gap-3 rounded-sm transition-colors hover:text-[#e7c5a5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]"
          >
            <span className="min-w-0 break-words">
              {contribution.venueName}
            </span>

            <ArrowUpRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[#d2ab86] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </Link>
        </h4>

        {contribution.venueCity && (
          <p className="text-[11px] leading-5 text-neutral-500">
            {contribution.venueCity}
          </p>
        )}

        {/* ==================================================

            COMMUNITY'S EDITION — MULTIPLE PERSPECTIVES

            Announce perspective changes without moving the
            reader away from the canonical venue card.

            ================================================== */}

        <div
          aria-live="polite"
          aria-atomic="true"
          className="flex flex-1 flex-col"
        >
          {hasMultiplePerspectives && (
            <span className="sr-only">
              Perspective {activeIndex + 1} of{' '}
              {perspectives.length}
            </span>
          )}

          <blockquote className="mt-3 flex-1 whitespace-pre-line break-words text-sm leading-6 text-[#d6cfc7]">
            {contribution.observation}
          </blockquote>

          {/* ================================================

              COMMUNITY'S EDITION — DISCOVERABLE AUTHORSHIP

              Every named recommendation links directly
              to the contributor's existing public profile.

              Anonymous contributors retain the original
              fallback attribution.

              Owner-only contribution management is rendered
              beside the attribution when appropriate.

              ================================================ */}

          {isOwnPerspective ? (
            <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
              <p className="min-w-0 text-xs leading-5 text-neutral-500">
                Recommended by{' '}

                <CommunityContributorLink
                  username={username}
                />
              </p>

              <CommunityPerspectiveManagement
                key={contribution.id}
                editionId={editionId}
                contribution={contribution}
                onDeleted={
                  onContributionDeleted
                }
              />
            </div>
          ) : (
            <p className="mt-3 text-xs leading-5 text-neutral-500">
              Recommended by{' '}

              <CommunityContributorLink
                username={username}
              />
            </p>
          )}
        </div>

        {/* ==================================================

            COMMUNITY'S EDITION — PERSPECTIVE CONTROLS

            Render navigation only when more than one visible
            contribution recommends this canonical venue.

            Replace the previous navigation panel and
            pagination dots with a compact arrow-and-counter
            treatment.

            Counts describe currently loaded perspectives,
            not an unverified Edition-wide database total.

            No voting, ratings, popularity scores, or
            contributor ranking are introduced.

            ================================================== */}

        {hasMultiplePerspectives && (
          <div
            role="group"
            aria-label={`Community perspectives for ${contribution.venueName}`}
            className="mt-3 flex items-center justify-between gap-3"
          >
            <span className="text-[11px] leading-5 text-neutral-500">
              {perspectives.length} perspectives shown
            </span>

            <div className="flex shrink-0 items-center">
              <button
                type="button"
                aria-label={`Previous perspective for ${contribution.venueName}`}
                onClick={() => {
                  navigatePerspective(-1)
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-[#d2ab86] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86]"
              >
                <ChevronLeft
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>

              <span className="min-w-8 text-center text-[11px] tabular-nums text-neutral-400">
                {activeIndex + 1}
                {' / '}
                {perspectives.length}
              </span>

              <button
                type="button"
                aria-label={`Next perspective for ${contribution.venueName}`}
                onClick={() => {
                  navigatePerspective(1)
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-[#d2ab86] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86]"
              >
                <ChevronRight
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

// ============================================================
// COMMUNITY'S EDITION — EDITION-SCOPED MANAGEMENT STATE
//
// Keep ownership information, successfully deleted IDs,
// and deletion feedback isolated to the current Edition.
//
// The exported component keys this instance by Edition ID
// so navigating between Editions cannot carry over another
// Edition's ownership or deletion state.
// ============================================================

function EditionCommunityAnswersContent({
  editionId,
  contributions,
}: EditionCommunityAnswersProps) {
  const router =
    useRouter()

  const {
    user,
    loading: authLoading,
  } = useUser()

  const authenticatedUserId =
    user?.id ?? null

  const [
    ownership,
    setOwnership,
  ] = useState<CommunityOwnershipState | null>(
    null,
  )

  const [
    deletedContributionIds,
    setDeletedContributionIds,
  ] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  )

  const [
    deletionFeedback,
    setDeletionFeedback,
  ] = useState<string | null>(
    null,
  )

  const hasContributions =
    contributions.length > 0

  // ==========================================================
  // COMMUNITY'S EDITION — FETCH VERIFIED OWNERSHIP
  //
  // Guests retain the existing public presentation without
  // performing an authenticated ownership request.
  //
  // Ownership failures must not prevent the public community
  // section from rendering.
  //
  // Hide management controls when authentication is loading
  // or the verified ownership response does not correspond
  // to the currently authenticated user and Edition.
  //
  // Refresh ownership when the server-provided contribution
  // collection changes, including after immediate publication.
  //
  // Abort obsolete requests when authentication, Edition,
  // or contribution data changes.
  //
  // Never trust client-side username comparisons.
  // ==========================================================

  useEffect(() => {
    if (
      authLoading ||
      !authenticatedUserId ||
      !hasContributions
    ) {
      setOwnership(null)

      return
    }

    const controller =
      new AbortController()

    const ownerId =
      authenticatedUserId

    async function loadOwnedContributions() {
      try {
        const response = await fetch(
          `/api/editions/${encodeURIComponent(
            editionId,
          )}/contributions/mine`,
          {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
          },
        )

        if (!response.ok) {
          throw new Error(
            'Contribution ownership unavailable.',
          )
        }

        const result: unknown =
          await response.json()

        if (
          !result ||
          typeof result !== 'object' ||
          !('contributionIds' in result) ||
          !Array.isArray(
            result.contributionIds,
          )
        ) {
          throw new Error(
            'Unexpected contribution ownership response.',
          )
        }

        const contributionIds =
          result.contributionIds.filter(
            (value): value is string =>
              typeof value === 'string',
          )

        if (
          controller.signal.aborted
        ) {
          return
        }

        setOwnership({
          editionId,
          userId: ownerId,

          contributionIds:
            new Set<string>(
              contributionIds,
            ),
        })
      } catch (error) {
        if (
          controller.signal.aborted
        ) {
          return
        }

        // Fail closed for management controls while
        // preserving the existing public presentation.

        setOwnership(null)

        console.warn(
          '[EditionCommunityAnswers] Contribution ownership unavailable:',
          error,
        )
      }
    }

    void loadOwnedContributions()

    return () => {
      controller.abort()
    }
  }, [
    editionId,
    authenticatedUserId,
    authLoading,
    hasContributions,
    contributions,
  ])

  // ==========================================================
  // COMMUNITY'S EDITION — SESSION-SCOPED OWNERSHIP
  //
  // Never render owner-only controls using an ownership
  // response belonging to a previous authenticated user
  // or a different Edition.
  //
  // This check is evaluated synchronously during rendering.
  // ==========================================================

  const ownedContributionIds =
    !authLoading &&
    authenticatedUserId &&
    ownership?.editionId === editionId &&
    ownership.userId === authenticatedUserId
      ? ownership.contributionIds
      : EMPTY_OWNED_CONTRIBUTION_IDS

  // ==========================================================
  // COMMUNITY'S EDITION — CONFIRMED DELETION
  //
  // Remove only the exact contribution successfully
  // deleted by the authenticated server endpoint.
  //
  // Do not optimistically remove an answer before the
  // database confirms deletion.
  //
  // Preserve a local deletion filter while refreshing the
  // server-rendered Edition to prevent a stale response
  // from temporarily restoring the deleted perspective.
  //
  // Update ownership state without mutating the existing
  // Set or server-provided contribution collection.
  //
  // The server remains authoritative for persisted content.
  // ==========================================================

  function handleContributionDeleted(
    contributionId: string,
  ) {
    setDeletedContributionIds(
      (previous) => {
        const next =
          new Set(previous)

        next.add(
          contributionId,
        )

        return next
      },
    )

    setOwnership(
      (previous) => {
        if (!previous) {
          return previous
        }

        const nextContributionIds =
          new Set(
            previous.contributionIds,
          )

        nextContributionIds.delete(
          contributionId,
        )

        return {
          ...previous,

          contributionIds:
            nextContributionIds,
        }
      },
    )

    setDeletionFeedback(
      'Your perspective has been removed.',
    )

    router.refresh()
  }

  // ==========================================================
  // COMMUNITY'S EDITION — REMAINING VISIBLE PERSPECTIVES
  //
  // Filter confirmed deletions before existing venue grouping.
  //
  // If a venue retains other perspectives, preserve its card.
  //
  // If its final perspective is deleted, remove only that
  // community venue card.
  //
  // Canonical venues and original Edition items are unaffected.
  // ==========================================================

  const visibleContributions =
    deletedContributionIds.size > 0
      ? contributions.filter(
          (contribution) =>
            !deletedContributionIds.has(
              contribution.id,
            ),
        )
      : contributions

  if (
    visibleContributions.length === 0
  ) {
    // Preserve the existing empty-state behavior except
    // when confirming a successfully completed deletion
    // of the final visible perspective.

    if (!deletionFeedback) {
      return null
    }

    return (
      <p
        role="status"
        className="mt-8 border-t border-white/[0.06] pt-6 text-xs leading-5 text-neutral-400 sm:mt-10 sm:pt-8"
      >
        {deletionFeedback}
      </p>
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — UNIQUE VENUE PRESENTATION
  //
  // Preserve the first occurrence of each canonical venue
  // in the existing server-provided contribution order.
  //
  // Multiple visible answers for the same venue now share
  // a single editorial card.
  //
  // Existing approved contribution data is not mutated.
  // ==========================================================

  const venueGroups =
    groupCommunityContributions(
      visibleContributions,
    )

  // ==========================================================
  // COMMUNITY'S EDITION — EDITORIAL SECTION REFINEMENT
  //
  // Complement the unified community introduction in
  // app/editions/[editionId]/page.tsx.
  //
  // The parent page already establishes the community
  // heading, editorial question, and Inspired Outings.
  //
  // Remove the redundant community eyebrow and descriptive
  // subtitle so Other Answers reads as a continuation of
  // the same editorial chapter.
  //
  // Retain the existing understated presentation and
  // discreet count of currently visible unique venues.
  //
  // Reduce vertical spacing and decorative separation.
  //
  // No changes to server retrieval, contribution eligibility,
  // grouping, photography, contributor profile navigation,
  // perspective selection, signed referrals, venue cards,
  // responsive grid, or the original Edition reader.
  //
  // Owner-only deletion controls and successful deletion
  // feedback are additive to the existing presentation.
  // ==========================================================

  return (
    <div className="mt-8 border-t border-white/[0.06] pt-6 sm:mt-10 sm:pt-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6">

        {/* ==================================================

            COMMUNITY'S EDITION — PUBLIC PRESENTATION COUNTS

            Display only the number of currently loaded
            unique venues.

            Do not represent this as an Edition-wide
            database total.

            ================================================== */}

        <span className="text-xs text-neutral-500">
          {venueGroups.length}{' '}
          {venueGroups.length === 1
            ? 'place'
            : 'places'}
          {' shown'}
        </span>

        {deletionFeedback && (
          <p
            role="status"
            className="text-xs leading-5 text-neutral-400"
          >
            {deletionFeedback}
          </p>
        )}
      </div>

      <div className="grid gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3 lg:gap-x-8">
        {venueGroups.map((group) => (
          <CommunityVenuePerspectiveCard
            key={group.venueId}
            group={group}
            editionId={editionId}
            ownedContributionIds={
              ownedContributionIds
            }
            onContributionDeleted={
              handleContributionDeleted
            }
          />
        ))}
      </div>
    </div>
  )
}

// ============================================================
// COMMUNITY'S EDITION — EDITION-SCOPED COMPONENT BOUNDARY
//
// Reset contribution management state when navigating
// between different Editions.
//
// The public component continues to receive approved
// contributions from its existing server-rendered parent.
// ============================================================

export default function EditionCommunityAnswers({
  editionId,
  contributions,
}: EditionCommunityAnswersProps) {
  return (
    <EditionCommunityAnswersContent
      key={editionId}
      editionId={editionId}
      contributions={contributions}
    />
  )
}
