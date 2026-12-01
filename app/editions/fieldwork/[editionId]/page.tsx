
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowUpRight } from 'lucide-react'
import { cache } from 'react'

import {
  getPublicEditionFieldwork,
  type PublicEditionFieldwork,
} from '@/lib/editorial/publicEditionFieldwork.server'

import { isFieldworkUuid } from '@/lib/editorial/editionFieldworkValidation'
import { getPublicEdition } from '@/lib/editorial/publicEditions'

import ShareEditionLink from '@/components/editorial/ShareEditionLink'
import EditionFieldworkSubmission from '@/components/editorial/EditionFieldworkSubmission'

export const dynamic = 'force-dynamic'

// ============================================================
// ROAM EDITIONS — PUBLIC FIELDWORK READER
//
// Independent public announcement experience for explicitly
// authorized, pre-publication editorial initiatives.
//
// Fieldwork allows Roamers to participate in an upcoming
// Edition without exposing its unpublished editorial content.
//
// This page does not:
//
// - Expose unpublished editorial slides
// - Expose private draft editorial descriptions
// - Expose private recommendations
// - Expose contributor or administrator identities
// - Change canonical Edition publication eligibility
// - Generate signed Edition referrals
// - Record Inspired Outings
// - Modify published Edition analytics
// - Create published community contributions
//
// Public announcement eligibility remains authoritative
// within the dedicated server-side Fieldwork read model.
// ============================================================

// ============================================================
// FIELDWORK — PAGE CONTRACT
//
// Next.js asynchronous route parameter convention.
// ============================================================

type PageProps = {
  params: Promise<{
    editionId: string
  }>
}

// ============================================================
// FIELDWORK — EDITORIAL COLOR ATMOSPHERE
//
// Match the deterministic presentation palettes used by
// EditionFieldworkCollection.
//
// These presentation-only palettes remain independent of
// canonical Edition design settings.
//
// A Fieldwork announcement maintains the same visual
// atmosphere between its collection card and public reader.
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

function getFieldworkPalette(editionId: string) {
  let hash = 0

  for (let index = 0; index < editionId.length; index += 1) {
    hash = (Math.imul(31, hash) + editionId.charCodeAt(index)) >>> 0
  }

  return (
    FIELDWORK_PALETTES[hash % FIELDWORK_PALETTES.length] ??
    FIELDWORK_PALETTES[0]
  )
}

// ============================================================
// FIELDWORK — PUBLIC PATH HELPERS
//
// Keep upcoming and published Edition destinations separate.
//
// Both destinations share the same canonical Edition UUID.
// ============================================================

function getFieldworkPath(editionId: string): string {
  return `/editions/fieldwork/${encodeURIComponent(editionId)}`
}

function getPublishedEditionPath(editionId: string): string {
  return `/editions/${encodeURIComponent(editionId)}`
}

// ============================================================
// FIELDWORK — ANNOUNCEMENT DATE
//
// Display the original public announcement month and year.
//
// Use UTC for consistent server-rendered presentation.
// ============================================================

function formatAnnouncementDate(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

// ============================================================
// FIELDWORK — PUBLIC ANNOUNCEMENT LOADER
//
// Share the same request-scoped lookup between metadata
// generation and page rendering.
//
// React cache() is request-scoped in the server rendering
// environment. It does not introduce persistent public
// announcement caching.
//
// Every new page request independently evaluates current
// Fieldwork visibility and canonical Edition eligibility.
// ============================================================

const loadPublicFieldwork = cache(
  async (editionId: string): Promise<PublicEditionFieldwork | null> => {
    if (!isFieldworkUuid(editionId)) {
      return null
    }

    return getPublicEditionFieldwork(editionId.toLowerCase())
  },
)

// ============================================================
// FIELDWORK — ANNOUNCEMENT METADATA
//
// Only explicitly authorized public announcement copy
// may be used for document metadata.
//
// Never derive metadata from unpublished canonical Edition
// descriptions, editorial slides, or administrative records.
//
// Missing or withdrawn announcements receive generic,
// non-indexable metadata.
// ============================================================

function buildMetadataDescription(
  announcement: PublicEditionFieldwork,
): string {
  const description = announcement.description
    .replace(/\s+/g, ' ')
    .trim()

  const characters = Array.from(description)

  if (characters.length <= 180) {
    return description
  }

  return `${characters.slice(0, 177).join('').trimEnd()}…`
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { editionId } = await params

  if (!isFieldworkUuid(editionId)) {
    return {
      title: 'Fieldwork | Roam Editions',
      robots: {
        index: false,
        follow: false,
      },
    }
  }

  const announcement = await loadPublicFieldwork(
    editionId.toLowerCase(),
  )

  if (!announcement) {
    return {
      title: 'Fieldwork | Roam Editions',
      robots: {
        index: false,
        follow: false,
      },
    }
  }

  const title = `${announcement.title} | Fieldwork — Roam Editions`
  const description = buildMetadataDescription(announcement)

  return {
    title,
    description,
    openGraph: {
      type: 'website',
      title,
      description,
      siteName: 'RoamCurated',
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
    robots: {
      index: true,
      follow: true,
    },
  }
}

// ============================================================
// FIELDWORK — PUBLIC RECOMMENDATION AVAILABILITY
//
// Closed recommendations do not hide an otherwise eligible
// public announcement.
//
// Availability is supplied by the authoritative server-side
// Fieldwork read model.
// ============================================================

function FieldworkAvailability({
  submissionsOpen,
}: {
  submissionsOpen: boolean
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em]',
        submissionsOpen ? 'text-[#d2ab86]' : 'text-neutral-400',
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'h-1.5 w-1.5 shrink-0 rounded-full',
          submissionsOpen ? 'bg-[#d2ab86]' : 'bg-neutral-500',
        ].join(' ')}
      />

      {submissionsOpen ? 'Open for submissions' : 'Submissions closed'}
    </span>
  )
}

// ============================================================
// FIELDWORK — EDITORIAL ANNOUNCEMENT COVER
//
// Match the portrait cover presentation established by
// EditionFieldworkCollection and the published Edition
// archive.
//
// Preserve the deterministic announcement palette and
// existing public Roam branding asset.
//
// This is an announcement cover, not a published venue
// reader. No unpublished editorial slides are retrieved
// or exposed.
//
// All displayed content originates from the explicitly
// authorized public announcement.
// ============================================================


function FieldworkAnnouncementCover({
  announcement,
}: {
  announcement: PublicEditionFieldwork
}) {
  const palette = getFieldworkPalette(announcement.editionId)

  return (
    <div
      className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-white/10 text-white shadow-[0_24px_70px_rgba(0,0,0,0.28)]"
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

      {/* Fieldwork publication identifier */}

      <div
        className="absolute right-5 top-6 z-10 text-[10px] font-bold uppercase tracking-[0.22em]"
        style={{ color: palette.accent }}
      >
        Fieldwork
      </div>

      {/* Existing decorative Roam branding */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-[24%] top-[9%] w-[108%] rotate-[-13deg] opacity-[0.19]"
      >
        <img
          src="/branding/logo-transparent.png"
          alt=""
          decoding="async"
          className="h-auto w-full select-none object-contain"
        />
      </div>

      {/* Editorial cover typography */}

      <div className="absolute bottom-[10%] left-[8%] right-[8%] z-10">
        <p
          className="mb-5 text-[10px] font-bold uppercase tracking-[0.22em]"
          style={{ color: palette.accent }}
        >
          {announcement.city}
        </p>

        <p className="line-clamp-3 max-w-[95%] break-words text-[clamp(28px,4.5vw,56px)] font-black leading-[0.98] tracking-[-0.055em]">
          {announcement.title}
        </p>

        {announcement.subtitle && (
          <p className="mt-5 line-clamp-3 max-w-[90%] break-words text-sm leading-relaxed text-white/75 sm:text-base">
            {announcement.subtitle}
          </p>
        )}

        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.19em] text-white/55">
          An upcoming Roam Edition
        </p>
      </div>
    </div>
  )
}

// ============================================================
// FIELDWORK — EDITORIAL QUESTION
//
// Match the published Edition community question treatment.
//
// The public question remains readable even when
// recommendations are closed.
//
// Keep the question directly beneath the participation
// heading rather than presenting a separate oversized
// editorial section.
// ============================================================

function FieldworkEditorialQuestion({
  announcement,
}: {
  announcement: PublicEditionFieldwork
}) {
  return (
    <p
      id="fieldwork-question-heading"
      className="mt-3 max-w-2xl break-words text-sm leading-7 text-[#d6cfc7] sm:text-base"
    >
      {announcement.question}
    </p>
  )
}

// ============================================================
// FIELDWORK — PARTICIPATION SECTION
//
// Permanent location and accessible heading for the
// authenticated recommendation submission component.
//
// The dedicated submission component manages authentication,
// Edition-scoped canonical venue discovery, observation
// validation, recommendation submission, and feedback.
//
// All persisted recommendation mutations are delegated to
// the protected Fieldwork submission endpoint.
//
// Closed announcements remain publicly readable.
// ============================================================

function FieldworkParticipation({
  announcement,
}: {
  announcement: PublicEditionFieldwork
}) {
  return (
    <section
      id="fieldwork-participation"
      aria-labelledby="fieldwork-participation-heading"
      aria-describedby="fieldwork-question-heading"
      className="min-w-0 scroll-mt-24"
    >
      {/* Match the published Edition community introduction. */}

      <div className="min-w-0">
        <h2
          id="fieldwork-participation-heading"
          className="mt-3 break-words font-serif text-[clamp(2.25rem,4.5vw,3.75rem)] font-normal leading-[1.05] tracking-[-0.045em] text-[#f5f3ef]"
        >
          Contribute a perspective.
        </h2>

        <FieldworkEditorialQuestion announcement={announcement} />
      </div>

      {/* ======================================================
          FIELDWORK — AUTHENTICATED SUBMISSION INTEGRATION

          Authentication, canonical venue discovery,
          recommendation validation, and submission feedback
          remain isolated within the dedicated component.

          Recommendations remain private editorial research
          and do not create published community contributions
          or Inspired Outings.
          ====================================================== */}

      {announcement.submissionsOpen ? (
        <EditionFieldworkSubmission
          editionId={announcement.editionId}
          submissionsOpen={announcement.submissionsOpen}
        />
      ) : (
        <div className="mt-5 border-l border-white/15 pl-4">
          <p className="text-sm font-medium text-neutral-300">
            Recommendations are currently closed.
          </p>

          <p className="mt-2 max-w-2xl text-sm leading-7 text-neutral-500">
            This Fieldwork announcement remains available to explore
            while Roam develops the upcoming editorial.
          </p>
        </div>
      )}
    </section>
  )
}

// ============================================================
// FIELDWORK — EDITORIAL PROCESS
//
// Explain the relationship between public participation,
// private editorial research, and the finished Edition.
//
// Do not expose submission counts or private
// recommendation details.
//
// Do not promise automatic attribution, publication,
// notifications, or inclusion.
// ============================================================

const FIELDWORK_PROCESS = [
  {
    number: '01',
    title: 'The question.',
    description:
      'Each Fieldwork initiative begins with an editorial question about how a city is experienced.',
  },
  {
    number: '02',
    title: 'Local perspectives.',
    description:
      'Roamers are invited to recommend places and share observations drawn from their own experiences.',
  },
  {
    number: '03',
    title: 'The Edition.',
    description:
      'Roam reviews recommendations privately as part of developing the finished editorial.',
  },
] as const

function FieldworkEditorialProcess() {
  return (
    <section
      aria-labelledby="fieldwork-process-heading"
      className="min-w-0 border-t border-white/[0.09] pt-8 lg:border-t-0 lg:pt-0"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="h-px w-5 shrink-0 bg-[#c68b67]/60"
        />

        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c68b67]">
          Behind the Edition
        </p>
      </div>

      <h2
        id="fieldwork-process-heading"
        className="mt-3 font-serif text-2xl font-normal tracking-[-0.025em] text-[#f5f3ef]"
      >
        How Fieldwork works.
      </h2>

      <div className="mt-6 divide-y divide-white/[0.07]">
        {FIELDWORK_PROCESS.map((step) => (
          <div
            key={step.number}
            className="flex items-start gap-4 py-5 first:pt-0 last:pb-0"
          >
            <span
              aria-hidden="true"
              className="mt-1 shrink-0 font-serif text-lg tabular-nums text-[#d2ab86]/70"
            >
              {step.number}
            </span>

            <div className="min-w-0">
              <h3 className="font-serif text-lg font-normal text-[#f5f3ef]">
                {step.title}
              </h3>

              <p className="mt-2 text-xs leading-6 text-neutral-400">
                {step.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ============================================================
// FIELDWORK — INDIVIDUAL PUBLIC READER
//
// Visibility behavior:
//
// 1. Invalid Edition UUID:
//    Return 404.
//
// 2. Eligible, explicitly announced Fieldwork:
//    Render its public announcement.
//
// 3. Announced Fieldwork with closed recommendations:
//    Render its public announcement without submission.
//
// 4. Fieldwork no longer publicly eligible, but canonical
//    Edition satisfies existing public publication rules:
//    Redirect to the finished Edition.
//
// 5. Missing, withdrawn, archived, or unpublished
//    announcement without a publicly readable Edition:
//    Return 404.
//
// Database retrieval errors are not silently converted into
// missing records.
//
// Never redirect visitors to a private or unpublished
// canonical Edition.
// ============================================================

export default async function EditionFieldworkPage({
  params,
}: PageProps) {
  const { editionId } = await params

  if (!isFieldworkUuid(editionId)) {
    notFound()
  }

  const normalizedEditionId = editionId.toLowerCase()
  const announcement = await loadPublicFieldwork(normalizedEditionId)

  // ==========================================================
  // FIELDWORK — PUBLICATION TRANSITION
  //
  // The existing database trigger automatically closes
  // Fieldwork when the canonical Edition is published.
  //
  // Previously shared Fieldwork URLs should continue leading
  // visitors to the finished editorial when it is publicly
  // readable.
  //
  // Reuse the established published Edition loader rather
  // than introducing independent publication rules.
  //
  // Temporary redirect is intentional: an administrator may
  // subsequently unpublish the finished Edition.
  // ==========================================================

  if (!announcement) {
    const publishedEdition = await getPublicEdition(normalizedEditionId)

    if (publishedEdition) {
      redirect(getPublishedEditionPath(publishedEdition.id))
    }

    notFound()
  }

  const announcementDate = formatAnnouncementDate(announcement.announcedAt)
  const publicPath = getFieldworkPath(announcement.editionId)

  return (
    <main className="relative min-h-[100dvh] overflow-x-clip bg-[#070809] pt-16 text-[#f5f3ef]">
      {/* ======================================================
          FIELDWORK — ROAM VISUAL ATMOSPHERE

          Match the published Edition reader's near-black
          editorial canvas and restrained champagne warmth.

          Decorative only. No interaction or logic changes.
          ====================================================== */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute left-[-18%] top-[-9rem] h-[30rem] w-[30rem] rounded-full bg-[#d2ab86]/[0.035] blur-[120px]" />

        <div className="absolute right-[-20%] top-[20rem] h-[34rem] w-[34rem] rounded-full bg-white/[0.015] blur-[130px]" />

        <div className="absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-white/[0.018] to-transparent" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 pb-24 pt-7 sm:px-8 lg:px-12 lg:pt-10">
        {/* ==================================================
            FIELDWORK — NAVIGATION AND PUBLIC SHARING

            Match the published Edition reader's navigation
            while retaining the dedicated Fieldwork URL and
            explicitly authorized announcement copy.
            ================================================== */}

        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.09] pb-5 lg:mb-14">
          <Link
            href="/editions"
            className="group inline-flex min-h-11 items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#d2ab86] transition hover:text-[#f1d0af] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]"
          >
            <span
              aria-hidden="true"
              className="text-lg font-normal transition-transform group-hover:-translate-x-1"
            >
              ←
            </span>

            The Editorial Collection
          </Link>

          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.23em] text-white/35 sm:inline">
              Fieldwork
            </span>

            <ShareEditionLink
              path={publicPath}
              title={`${announcement.title} | Roam Fieldwork`}
              description={buildMetadataDescription(announcement)}
            />
          </div>
        </header>

        {/* ==================================================
            FIELDWORK — THE LIVING EDITION

            Match the published reader's two-column layout.

            Editorial identity and authorized announcement
            copy occupy the left column.

            The portrait Fieldwork cover occupies the right
            column without exposing unpublished venue slides.
            ================================================== */}

        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)] lg:items-start lg:gap-14">
          {/* ==================================================
              LEFT COLUMN — EDITORIAL IDENTITY
              ================================================== */}

          <div className="min-w-0 lg:sticky lg:top-24">
            <h1 className="mt-7 max-w-2xl break-words font-serif text-[clamp(3.25rem,6vw,5.8rem)] font-normal leading-[0.96] tracking-[-0.055em] text-[#f5f3ef]">
              {announcement.title}
            </h1>

            {announcement.subtitle && (
              <p className="mt-6 max-w-lg break-words text-base leading-7 text-neutral-400 sm:text-lg sm:leading-8">
                {announcement.subtitle}
              </p>
            )}

            {/* ==================================================
                FIELDWORK — ANNOUNCEMENT METADATA

                Display the original announcement date,
                geographic market, and recommendation
                availability.

                Do not introduce publication dates, published
                venue counts, Inspired Outings, or soundtrack
                indicators.
                ================================================== */}

            <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-neutral-500">
              <span className="text-neutral-300">
                {announcement.city}
              </span>

              {announcementDate && (
                <>
                  <span
                    aria-hidden="true"
                    className="h-1 w-1 shrink-0 rounded-full bg-[#d2ab86]/50"
                  />

                  <span>Announced {announcementDate}</span>
                </>
              )}

              <FieldworkAvailability
                submissionsOpen={announcement.submissionsOpen}
              />
            </div>

            {/* ==================================================
                FIELDWORK — EDITORIAL DEVELOPMENT BYLINE

                Reuse the published Edition reader's concise
                attribution treatment without implying that
                the upcoming Edition has already been curated
                or published.
                ================================================== */}

            <div className="mt-9 border-t border-white/[0.1] pt-6">
              <div className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="mt-1 block h-8 w-px shrink-0 bg-[#d2ab86]/55"
                />

                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.19em] text-[#c68b67]">
                    In Development
                  </p>

                  <p className="mt-2 text-sm leading-6 text-[#e6ddd4]">
                    An upcoming Roam Edition
                  </p>
                </div>
              </div>
            </div>

            {/* ==================================================
                FIELDWORK — BEHIND THE STORY

                Match the published Edition reader's editorial
                description typography and positioning.

                Display only the explicitly authorized public
                Fieldwork announcement description.
                ================================================== */}

            <section
              aria-labelledby="fieldwork-about-heading"
              className="mt-8"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="h-px w-5 shrink-0 bg-[#c68b67]/60"
                />

                <h2
                  id="fieldwork-about-heading"
                  className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c68b67]"
                >
                  Behind the Story
                </h2>
              </div>

              <p className="mt-5 max-w-lg whitespace-pre-line break-words text-sm leading-7 text-neutral-400">
                {announcement.description}
              </p>
            </section>
          </div>

          {/* ==================================================
              RIGHT COLUMN — FIELDWORK ANNOUNCEMENT COVER

              Match the published reader's visual placement
              without introducing unpublished editorial slides,
              swipe controls, or published Edition analytics.
              ================================================== */}

          <div className="min-w-0">
            <FieldworkAnnouncementCover announcement={announcement} />
          </div>
        </div>

        {/* ==================================================
            FIELDWORK — COMMUNITY PARTICIPATION

            Match the published Edition community section's
            positioning beneath the primary editorial reader.

            The recommendation interface remains the primary
            interaction.

            The existing three-step Fieldwork process is
            retained as supporting editorial context:

            - Desktop: alongside the participation interface.
            - Mobile: below the participation interface.

            No changes to submission availability, validation,
            authentication, or private editorial review.
            ================================================== */}

        <div className="mx-auto mt-16 max-w-6xl border-t border-white/[0.09] pt-10 sm:mt-20 sm:pt-12">
          <div className="grid min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:items-start lg:gap-14">
            <FieldworkParticipation announcement={announcement} />

            {/* ==================================================
                FIELDWORK — EDITORIAL CONTEXT

                Preserve the complete three-step explanation.

                Keep it visually subordinate to the submission
                experience while allowing readers to understand
                how their recommendations inform the Edition.
                ================================================== */}

            <aside
              aria-labelledby="fieldwork-process-heading"
              className="min-w-0 lg:sticky lg:top-24 lg:border-l lg:border-white/[0.09] lg:pl-8"
            >
              <FieldworkEditorialProcess />
            </aside>
          </div>
        </div>

        {/* ==================================================
            FIELDWORK — EDITORIAL FOOTER

            Match the published Edition reader's return
            navigation and publication identity.
            ================================================== */}

        <footer className="mt-24 border-t border-white/[0.09] pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#d2ab86]">
              Roam Editions
            </span>

            <Link
              href="/editions"
              className="inline-flex min-h-11 items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] text-[#d2ab86] transition hover:text-[#f1d0af] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]"
            >
              Back to the Collection

              <ArrowUpRight
                aria-hidden="true"
                className="h-3.5 w-3.5"
              />
            </Link>
          </div>
        </footer>
      </div>
    </main>
  )
}
