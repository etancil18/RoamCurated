
import Link from 'next/link'

import type {
  PublicEditionFieldwork,
} from '@/lib/editorial/publicEditionFieldwork.server'

// ============================================================
// ROAM EDITIONS — FIELDWORK COLLECTION
//
// Public presentation of explicitly announced upcoming
// editorial initiatives.
//
// Fieldwork invites Roamers to help shape an Edition before
// its canonical editorial content is published.
//
// This component does not:
//
// - Retrieve unpublished editorial content
// - Retrieve private recommendations
// - Perform database mutations
// - Change canonical Edition publication eligibility
// - Generate signed Edition referrals
// - Record Inspired Outings
// - Modify published Edition selection analytics
// - Require an authenticated session
//
// All public announcement eligibility is established by the
// dedicated server-side Fieldwork read model.
//
// This component is presentation-only and does not perform
// additional database queries.
// ============================================================

// ============================================================
// FIELDWORK — COMPONENT CONTRACT
// ============================================================

type Props = {
  announcements: readonly PublicEditionFieldwork[]
}

// ============================================================
// FIELDWORK — EDITORIAL COLOR ATMOSPHERE
//
// Restrained, market-independent announcement palettes.
//
// These are presentation-only treatments for Fieldwork cards.
// They do not modify canonical Edition design settings or
// determine the eventual published Edition's cover palette.
//
// Use the existing Roam editorial visual language without
// introducing dependencies on the published archive's private
// cover implementation.
// ============================================================

const FIELDWORK_PALETTES = [
  {
    background:
      'radial-gradient(ellipse at 80% 10%, #4b6154 0%, #263c32 42%, #14231d 100%)',
    accent: '#dfc7a6',
  },
  {
    background:
      'radial-gradient(ellipse at 80% 10%, #49647d 0%, #20384e 42%, #101e30 100%)',
    accent: '#bed9e9',
  },
  {
    background:
      'radial-gradient(ellipse at 80% 10%, #70534f 0%, #3c292b 42%, #24191c 100%)',
    accent: '#e6b99c',
  },
  {
    background:
      'radial-gradient(ellipse at 80% 10%, #756458 0%, #41362e 42%, #27211d 100%)',
    accent: '#e2c5a4',
  },
  {
    background:
      'radial-gradient(ellipse at 80% 10%, #5f5859 0%, #302c31 42%, #19171b 100%)',
    accent: '#d2ab86',
  },
] as const

// ============================================================
// FIELDWORK — STABLE COVER PALETTE
//
// Derive the announcement's presentation palette from its
// permanent Edition identity.
//
// Adding, withdrawing, or reordering other announcements
// does not change an existing Fieldwork card's colors.
//
// No random values, browser state, or hydration dependencies.
// ============================================================

function getFieldworkPalette(editionId: string) {
  let hash = 0

  for (let index = 0; index < editionId.length; index += 1) {
    hash = (
      Math.imul(31, hash) +
      editionId.charCodeAt(index)
    ) >>> 0
  }

  return FIELDWORK_PALETTES[
    hash % FIELDWORK_PALETTES.length
  ] ?? FIELDWORK_PALETTES[0]
}

// ============================================================
// FIELDWORK — PUBLIC ANNOUNCEMENT DESTINATION
//
// Use the dedicated Fieldwork reader route.
//
// Never link an upcoming initiative directly to the existing
// published Edition reader.
// ============================================================

function getFieldworkHref(editionId: string): string {
  return `/editions/fieldwork/${encodeURIComponent(
    editionId,
  )}`
}

// ============================================================
// FIELDWORK — RECOMMENDATION AVAILABILITY
//
// Closed recommendations do not hide an explicitly announced
// Fieldwork initiative.
//
// Both open and closed announcements remain readable through
// their dedicated public Fieldwork destination.
// ============================================================

function FieldworkAvailability({
  submissionsOpen,
}: {
  submissionsOpen: boolean
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.13em]',
        submissionsOpen
          ? 'text-[#d2ab86]'
          : 'text-neutral-400',
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'h-1.5 w-1.5 shrink-0 rounded-full',
          submissionsOpen
            ? 'bg-[#d2ab86]'
            : 'bg-neutral-500',
        ].join(' ')}
      />

      {submissionsOpen
        ? 'Open for submissions'
        : 'Submissions closed'}
    </span>
  )
}

// ============================================================
// FIELDWORK — ANNOUNCEMENT COVER
//
// Match the existing published Edition cover presentation:
//
// - Portrait 4:5 aspect ratio
// - Oversized Roam logo watermark
// - Bold editorial title typography
// - Consistent subtitle and credit positioning
// - Existing cover hover treatment
//
// Retain Fieldwork-specific palettes and identifiers.
//
// Full announcement descriptions and editorial questions
// remain exclusively on the individual Fieldwork reader.
// ============================================================

function FieldworkCover({
  announcement,
}: {
  announcement: PublicEditionFieldwork
}) {
  const palette = getFieldworkPalette(announcement.editionId)

  return (
    <div
      className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-white/10 text-white shadow-[0_24px_70px_rgba(0,0,0,0.28)] transition duration-500 group-hover:-translate-y-1 group-hover:shadow-[0_30px_85px_rgba(0,0,0,0.4)]"
      style={{ background: palette.background }}
    >
      {/* Custom cover photograph — existing gradient remains as fallback. */}
      {announcement.coverImageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage: `url("${announcement.coverImageUrl}")`,
          }}
        />
      )}

      <div
        className="absolute right-5 top-5 z-10 text-[10px] font-bold uppercase tracking-[0.22em]"
        style={{ color: palette.accent }}
      >
        Fieldwork
      </div>

      {/* ====================================================
          FIELDWORK — DECORATIVE EDITORIAL LOGO

          Match the existing published Edition cover's
          watermark positioning, scale, and opacity.
          ===================================================== */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-[24%] top-[9%] w-[108%] rotate-[-13deg] opacity-[0.19]"
      >
        <img
          src="/branding/logo-transparent.png"
          alt=""
          loading="lazy"
          decoding="async"
          className="h-auto w-full select-none object-contain"
        />
      </div>

      {/* ====================================================
          FIELDWORK — PUBLIC ANNOUNCEMENT TITLE
          ===================================================== */}

      <div className="absolute bottom-[10%] left-[8%] right-[8%] z-10">
        <h3 className="line-clamp-3 max-w-[95%] break-words text-[clamp(28px,4vw,52px)] font-black leading-[0.98] tracking-[-0.055em]">
          {announcement.title}
        </h3>

        {announcement.subtitle && (
          <p className="mt-5 line-clamp-3 max-w-[90%] break-words text-sm leading-relaxed text-white/75">
            {announcement.subtitle}
          </p>
        )}

        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
          An upcoming Roam Edition
        </p>
      </div>
    </div>
  )
}

// ============================================================
// FIELDWORK — ANNOUNCEMENT CARD
//
// A single semantic link provides the complete interactive
// destination for each announcement.
//
// Match the published Edition card hierarchy:
//
// - Editorial cover
// - Geographic and development metadata
// - Understated recommendation availability indicator
//
// Full announcement descriptions, editorial questions, and
// contribution controls remain on the individual reader.
//
// Do not add published Edition analytics attributes here.
// Fieldwork participation and published editorial selection
// are distinct engagement events.
// ============================================================

function FieldworkAnnouncementCard({
  announcement,
}: {
  announcement: PublicEditionFieldwork
}) {
  const href = getFieldworkHref(announcement.editionId)

  return (
    <article className="min-w-0">
      <Link
        href={href}
        aria-label={
          announcement.submissionsOpen
            ? `Contribute a perspective to ${announcement.title}`
            : `Explore Fieldwork: ${announcement.title}`
        }
        className="group block min-w-0 focus-visible:rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]"
      >
        <FieldworkCover announcement={announcement} />

        {/* ==================================================
            FIELDWORK — ANNOUNCEMENT METADATA
            =================================================== */}

        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-400">
          <span>{announcement.city}</span>

          <span aria-hidden="true">·</span>

          <span>In development</span>
        </div>

        {/* ==================================================
            FIELDWORK — PUBLIC AVAILABILITY
            =================================================== */}

        <div className="mt-3 flex items-center gap-2">
          <FieldworkAvailability
            submissionsOpen={announcement.submissionsOpen}
          />
        </div>
      </Link>
    </article>
  )
}

// ============================================================
// FIELDWORK — PUBLIC EDITORIAL COLLECTION
//
// Intended placement:
//
// app/editions/page.tsx
//
// Immediately after the published Browse the Issues section
// and before the existing editorial library footer.
//
// Render nothing when no explicitly announced Fieldwork
// initiatives are available.
//
// Preserve the existing published archive's:
//
// - Edition counts
// - Ordering
// - Cover presentation
// - Soundtrack indicators
// - Sharing
// - Selection analytics
//
// This component does not own the published archive and
// does not retrieve or mutate its data.
// ============================================================

export default function EditionFieldworkCollection({
  announcements,
}: Props) {
  if (announcements.length === 0) {
    return null
  }

  return (
    <section
      aria-labelledby="fieldwork-heading"
      className="mt-16 border-t border-white/[0.09] pt-12 sm:mt-20 sm:pt-16"
    >
      {/* ====================================================
          FIELDWORK — SECTION MASTHEAD
          ===================================================== */}

      <div className="mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-white/[0.07] pb-5">
        <div className="min-w-0">
          <h2
            id="fieldwork-heading"
            className="mt-3 font-serif text-3xl font-normal tracking-[-0.035em] text-[#f5f3ef] sm:text-4xl"
          >
            Fieldwork.
          </h2>
        </div>

        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-500">
          {announcements.length}{' '}
          {announcements.length === 1
            ? 'Upcoming Edition'
            : 'Upcoming Editions'}
        </p>
      </div>

      {/* ====================================================
          FIELDWORK — UPCOMING EDITORIAL INITIATIVES

          Preserve the ordering established by the
          authoritative server-side read model.

          Responsive layout:

          - Native horizontal carousel on mobile
          - Consistent portrait cover widths
          - Partial visibility of the next Edition
          - Horizontal scroll snapping
          - Two columns on small screens and above
          - Three columns on large screens
          - Four columns on extra-large screens

          Match the published archive's desktop grid.

          No carousel dependencies, automatic rotation,
          client-side state, or hardcoded announcement data.
          ===================================================== */}

      <div
        className="
          -mx-5 flex snap-x snap-mandatory items-start gap-4
          overflow-x-auto overscroll-x-contain scroll-px-5
          px-5 pb-4 pt-2
          [scrollbar-width:none] [&::-webkit-scrollbar]:hidden
          sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2
          sm:gap-x-7 sm:gap-y-12 sm:overflow-visible
          sm:p-0 lg:grid-cols-3 xl:grid-cols-4
        "
      >
        {announcements.map((announcement) => (
          <div
            key={announcement.editionId}
            className="w-[72%] min-w-0 shrink-0 snap-start sm:w-auto"
          >
            <FieldworkAnnouncementCard
              announcement={announcement}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
