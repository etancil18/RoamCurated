// app/invite/campaign/[slug]/page.tsx

import 'server-only'

import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'

import FeaturedCollectionShowcase from '@/components/invitations/campaigns/FeaturedCollectionShowcase'
import InvitationCampaignAnalytics from '@/components/invitations/campaigns/InvitationCampaignAnalytics'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_CAMPAIGN_ROUTES,
} from '@/lib/invitation-campaigns/constants'

import {
  invitationCampaignSlugSchema,
} from '@/lib/invitation-campaigns/schemas'

import {
  resolveInvitationCampaignPublicPage,
} from '@/lib/invitation-campaigns/resolveCampaign.server'

import type {
  InvitationCampaignPublicPageState,
} from '@/lib/invitation-campaigns/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title: 'An invitation to curate | Roam',

  description:
    'An invitation to share your perspective on the city and begin shaping a Collection of your own.',

  robots: {
    index: false,

    follow: false,

    nocache: true,

    googleBot: {
      index: false,

      follow: false,

      noimageindex: true,

      'max-snippet': 0,

      'max-image-preview': 'none',

      'max-video-preview': 0,
    },
  },

  referrer: 'no-referrer',
}

type PageProps = {
  params: Promise<{
    slug: string
  }>
}

type CorrespondenceState =
  Extract<
    InvitationCampaignPublicPageState,
    {
      state: 'correspondence'
    }
  >

type PublicPreview =
  CorrespondenceState['preview']

type FeaturedCollection =
  CorrespondenceState['featuredCollection']

type UnavailableReason =
  Extract<
    InvitationCampaignPublicPageState,
    {
      state: 'unavailable'
    }
  >['reason']

type EditorialAnalyticsEvent =
  | 'invitation_campaign_note_expanded'
  | 'invitation_campaign_premise_expanded'

// ============================================================
// PUBLIC INVITATION — VISUAL SYSTEM
//
// Consumer-facing tastemaker acquisition experience.
//
// Preserve Roam's editorial identity while establishing
// clearer recognition, creative ownership and participation.
//
// Presentation-only configuration.
// ============================================================

const EYEBROW_CLASS =
  'text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d2ab86]'

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-between gap-8 rounded-full border border-[#e1bd99] bg-[#e1bd99] px-7 py-4 text-sm font-semibold tracking-[0.01em] text-[#171512] transition-colors hover:border-[#f2d7ba] hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/20 px-7 py-3.5 text-sm font-medium text-[#f5f3ef] transition-colors hover:border-white/40 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] sm:w-auto'

const TEXT_ACTION_CLASS =
  'inline-flex min-h-10 items-center rounded-sm text-sm text-[#d9c4af] underline decoration-[#d9c4af]/40 underline-offset-4 transition-colors hover:text-white hover:decoration-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]'

const EDITORIAL_BODY_CLASS =
  'whitespace-pre-wrap break-words text-[15px] leading-[1.85] text-[#c5c1ba] sm:text-base sm:leading-[1.9]'

const EDITORIAL_LEAD_CLASS =
  'whitespace-pre-wrap break-words text-base leading-[1.85] text-[#e0dcd5] sm:text-[17px] sm:leading-[1.85]'

const DISCLOSURE_ACTION_CLASS =
  'group flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-sm text-sm font-medium leading-6 text-[#d2ab86] transition-colors hover:text-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] [&::-webkit-details-marker]:hidden'

const DISCLOSURE_TEXT_LENGTH = 280

// Ordinary correspondence remains visible.
//
// Progressive disclosure is reserved for exceptionally
// long, multi-paragraph correspondence.

const EDITORIAL_DISCLOSURE_LENGTH = 1200

function getCityLabel(
  value: string | null
): string | null {
  if (!value) {
    return null
  }

  const normalized =
    normalizeCityKey(value)

  const city =
    SUPPORTED_CITIES.find(
      (candidate) =>
        candidate.value === normalized
    )

  return city?.label ?? value
}

// ============================================================
// EDITORIAL PRESENTATION HELPERS
//
// Preserve all administrator-authored correspondence.
//
// Paragraph separation affects presentation only and never
// updates the underlying campaign definition.
// ============================================================

function getEditorialParagraphs(
  text: string
): string[] {
  return text
    .split(/\r?\n[ \t]*\r?\n+/)
    .map((paragraph) =>
      paragraph.trim()
    )
    .filter(Boolean)
}

function DisclosureIndicator() {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-6 w-6 shrink-0 items-center justify-center"
    >
      <span className="absolute h-px w-3 bg-current" />

      <span className="absolute h-3 w-px bg-current transition-transform group-open:scale-y-0 motion-reduce:transition-none" />
    </span>
  )
}

// ============================================================
// INVITATION SHELL
//
// Active correspondence receives the refined editorial canvas.
//
// Unavailable invitations retain their existing shell layout.
//
// Analytics scope, canonical campaign identity, revision,
// navigation and metadata behavior remain unchanged.
// ============================================================

function InvitationShell({
  children,
  campaignSlug,
  campaignRevision,
  editorial = false,
}: {
  children: ReactNode
  campaignSlug: string | null
  campaignRevision?: number
  editorial?: boolean
}) {
  return (
    <section
      aria-label="An invitation to Roam"
      className={
        editorial
          ? 'relative min-h-[100svh] overflow-x-clip bg-[#101113] text-[#f5f3ef]'
          : 'min-h-[100svh] bg-[#101113] text-[#f5f3ef]'
      }
      data-invitation-analytics-scope="public_invitation"
      data-invitation-analytics-revision={campaignRevision}
    >
      {campaignSlug && (
        <InvitationCampaignAnalytics
          campaignSlug={campaignSlug}
          pageType="public_invitation"
        />
      )}

      {editorial && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[520px] overflow-hidden"
        >
          <div className="absolute -left-40 -top-64 h-[38rem] w-[38rem] rounded-full bg-[#d2ab86]/[0.035] blur-[120px]" />

          <div className="absolute inset-x-0 top-0 h-full bg-gradient-to-b from-white/[0.012] to-transparent" />
        </div>
      )}

      <div
        className={
          editorial
            ? 'relative mx-auto w-full max-w-[1200px] px-5 pb-8 pt-7 sm:px-10 sm:pb-12 sm:pt-10 lg:px-14 lg:pt-12'
            : 'mx-auto w-full max-w-[1120px] px-6 pb-10 pt-12 sm:px-12 sm:pb-14 sm:pt-16 lg:px-20'
        }
      >
        <header
          className={
            editorial
              ? 'flex min-w-0 items-center justify-between gap-5 border-b border-white/[0.09] pb-5 sm:pb-6'
              : 'flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-6 sm:pb-8'
          }
        >
          <span
            aria-label="Roam"
            className="shrink-0 font-serif text-[2.75rem] leading-none tracking-[-0.075em] text-[#f5f3ef]"
          >
            roam.
          </span>

          <span
            className={`${EYEBROW_CLASS} text-right`}
          >
            An invitation
          </span>
        </header>

        {children}

        <footer
          className={
            editorial
              ? 'mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/[0.09] pt-5 sm:mt-16 sm:flex-row sm:items-center sm:gap-6 sm:pt-6'
              : 'mt-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-white/10 pt-5 sm:mt-20'
          }
        >
          <p className="max-w-[380px] text-xs leading-6 text-[#a8a39a]">
            Roam. A more intentional way to
            experience a city.
          </p>

          <Link
            href="/explore"
            prefetch={false}
            data-invitation-analytics-event="invitation_campaign_explore_clicked"
            referrerPolicy="no-referrer"
            className={TEXT_ACTION_CLASS}
          >
            Explore Roam
          </Link>
        </footer>
      </div>
    </section>
  )
}

// ============================================================
// INVITATION ACTIONS
//
// Existing destinations and analytics classifications.
//
// Visual and label variations do not establish ownership.
// Acceptance remains entirely within the existing
// continuation and claim architecture.
// ============================================================

function ContinueInvitationAction({
  slug,
  label = 'Continue with invitation',
  analyticsEvent = 'invitation_campaign_continue_clicked',
  fullWidth = false,
  editorial = false,
}: {
  slug: string
  label?: string
  analyticsEvent?:
    | 'invitation_campaign_continue_clicked'
    | 'invitation_campaign_recovery_clicked'
  fullWidth?: boolean
  editorial?: boolean
}) {
  const actionClass =
    editorial
      ? 'group inline-flex min-h-[54px] w-full items-center justify-between gap-6 rounded-full border border-[#e1bd99] bg-[#e1bd99] px-7 py-3.5 text-[15px] font-semibold leading-6 text-[#171512] transition-colors hover:border-[#f2d7ba] hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99]'
      : PRIMARY_ACTION_CLASS

  return (
    <a
      href={
        INVITATION_CAMPAIGN_ROUTES.continue(
          slug
        )
      }
      referrerPolicy="no-referrer"
      className={
        fullWidth
          ? `${actionClass} sm:w-full`
          : `${actionClass} sm:w-auto`
      }
      data-invitation-analytics-event={analyticsEvent}
    >
      <span>
        {label}
      </span>

      <span
        aria-hidden="true"
        className={
          editorial
            ? 'shrink-0 text-xl font-normal leading-none transition-transform motion-safe:group-hover:translate-x-1'
            : 'text-lg leading-none'
        }
      >
        →
      </span>
    </a>
  )
}

function ExploreRoamAction() {
  return (
    <Link
      href="/"
      prefetch={false}
      data-invitation-analytics-event="invitation_campaign_explore_clicked"
      referrerPolicy="no-referrer"
      className={SECONDARY_ACTION_CLASS}
    >
      Explore Roam
    </Link>
  )
}

// ============================================================
// COLLECTION DESCRIPTION DISCLOSURE
//
// Preserve the existing description disclosure threshold
// and analytics classification.
//
// Collection description behavior is independent of the
// editorial correspondence presentation.
// ============================================================

function CampaignText({
  text,
  disclosureLabel,
  analyticsEvent,
}: {
  text: string
  disclosureLabel: string
  analyticsEvent:
    | 'invitation_campaign_note_expanded'
    | 'invitation_campaign_premise_expanded'
    | 'invitation_campaign_description_expanded'
}) {
  if (
    text.length <=
    DISCLOSURE_TEXT_LENGTH
  ) {
    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#c9c5be] sm:text-base">
        {text}
      </p>
    )
  }

  return (
    <details
      className="min-w-0 rounded-xl border border-white/[0.09] bg-white/[0.025]"
      data-invitation-analytics-disclosure={analyticsEvent}
    >
      <summary
        className={`${DISCLOSURE_ACTION_CLASS} px-4 py-2`}
      >
        {disclosureLabel}

        <DisclosureIndicator />
      </summary>

      <p className="whitespace-pre-wrap break-words border-t border-white/[0.09] px-4 pb-5 pt-4 text-sm leading-7 text-[#c9c5be] sm:text-base">
        {text}
      </p>
    </details>
  )
}

// ============================================================
// OPEN EDITORIAL COPY
//
// Ordinary invitation correspondence remains visible
// without requiring an additional interaction.
//
// Exceptionally long multi-paragraph correspondence retains
// progressive disclosure and its original analytics event.
//
// The underlying administrator-authored text is preserved.
// ============================================================

function EditorialCopy({
  text,
  analyticsEvent,
  disclosureLabel,
}: {
  text: string
  analyticsEvent: EditorialAnalyticsEvent
  disclosureLabel: string
}) {
  const paragraphs =
    getEditorialParagraphs(text)

  if (
    paragraphs.length === 0
  ) {
    return null
  }

  const useProgressiveDisclosure =
    text.length >
      EDITORIAL_DISCLOSURE_LENGTH &&
    paragraphs.length > 2

  const visibleParagraphs =
    useProgressiveDisclosure
      ? paragraphs.slice(0, 2)
      : paragraphs

  const remainingParagraphs =
    useProgressiveDisclosure
      ? paragraphs.slice(2)
      : []

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {visibleParagraphs.map(
        (paragraph, index) => (
          <p
            key={index}
            className={
              index === 0
                ? EDITORIAL_LEAD_CLASS
                : EDITORIAL_BODY_CLASS
            }
          >
            {paragraph}
          </p>
        )
      )}

      {remainingParagraphs.length > 0 && (
        <details
          className="min-w-0"
          data-invitation-analytics-disclosure={
            analyticsEvent
          }
        >
          <summary
            className={DISCLOSURE_ACTION_CLASS}
          >
            {disclosureLabel}

            <DisclosureIndicator />
          </summary>

          <div className="space-y-4 pt-3 sm:space-y-5">
            {remainingParagraphs.map(
              (paragraph, index) => (
                <p
                  key={index}
                  className={EDITORIAL_BODY_CLASS}
                >
                  {paragraph}
                </p>
              )
            )}
          </div>
        </details>
      )}
    </div>
  )
}

// ============================================================
// PUBLIC INVITATION — ACQUISITION HERO
//
// Lead with recognition of existing taste and cultural
// knowledge rather than conventional creator recruitment.
//
// Campaign city remains database-managed.
//
// "Start curating" is the single primary invitation CTA.
//
// The CTA remains a presentation change only and still
// navigates to the original continuation route.
// ============================================================

function InvitationIntroduction({
  preview,
}: {
  preview: PublicPreview
}) {
  const cityLabel =
    getCityLabel(
      preview.collection.city
    )

  return (
    <section
      aria-labelledby="invitation-introduction-heading"
      className="relative min-w-0 pb-10 pt-9 sm:pb-12 sm:pt-12 lg:pb-14 lg:pt-14"
    >
      <div className="max-w-[860px]">
        {cityLabel && (
          <p className={EYEBROW_CLASS}>
            {cityLabel}
          </p>
        )}

        <h1
          id="invitation-introduction-heading"
          className="mt-4 max-w-[850px] break-words font-serif text-[clamp(2.95rem,7.8vw,6.1rem)] font-normal leading-[0.99] tracking-[-0.06em] text-[#f5f3ef] sm:mt-5"
        >
          You're the person
          <span className="block text-[#d2ab86]">
            people ask.
          </span>
        </h1>

        <div className="mt-6 max-w-[640px] space-y-3 sm:mt-7 sm:space-y-4">
          <p className="text-lg leading-8 text-[#e0dcd5] sm:text-[22px] sm:leading-[1.65]">
            Where to go. Where to eat.
            Where to end the night.
          </p>
        </div>

        <div className="mt-7 flex max-w-[520px] flex-col items-start gap-3 sm:mt-8">
          <ContinueInvitationAction
            slug={preview.slug}
            label="Start curating"
            editorial
          />

          <p className="max-w-[430px] text-xs leading-6 text-[#a8a49d]">
            Sign in or create an account to review.
            Your Collection is created privately
            only when you accept.
          </p>
        </div>
      </div>
    </section>
  )
}

// ============================================================
// FEATURED COLLECTION — EARLY PRODUCT DEMONSTRATION
//
// Preserve the existing showcase as the tangible example
// of what a recipient can create.
//
// The showcase already provides its own identification.
// No redundant introductory heading is rendered.
//
// Featured Collection resolution and ownership remain
// entirely independent of the recipient's claim.
// ============================================================

function InvitationFeaturedExample({
  featuredCollection,
}: {
  featuredCollection: FeaturedCollection
}) {
  if (!featuredCollection) {
    return null
  }

  return (
    <div className="min-w-0 border-t border-white/[0.09] py-8 sm:py-10 lg:py-11">
      <FeaturedCollectionShowcase
        collection={featuredCollection}
      />
    </div>
  )
}

// ============================================================
// OPTIONAL CREATIVE PROMPT
//
// The administrator-authored creative premise is preserved
// without introducing an independent "Your perspective"
// section or another editorial heading.
//
// The entire premise remains accessible through one
// native disclosure within the invitation note.
//
// Existing premise expansion analytics remain intact.
// ============================================================

function CreativePremiseDisclosure({
  premise,
}: {
  premise: string
}) {
  const paragraphs =
    getEditorialParagraphs(premise)

  if (
    paragraphs.length === 0
  ) {
    return null
  }

  return (
    <details
      className="min-w-0"
      data-invitation-analytics-disclosure="invitation_campaign_premise_expanded"
    >
      <summary
        className={DISCLOSURE_ACTION_CLASS}
      >
        Read the creative prompt

        <DisclosureIndicator />
      </summary>

      <div className="space-y-4 border-l border-[#d2ab86]/35 pb-2 pl-4 pt-3 sm:space-y-5 sm:pl-5">
        {paragraphs.map(
          (paragraph, index) => (
            <p
              key={index}
              className={
                index === 0
                  ? EDITORIAL_LEAD_CLASS
                  : EDITORIAL_BODY_CLASS
              }
            >
              {paragraph}
            </p>
          )
        )}
      </div>
    </details>
  )
}

// ============================================================
// INVITATION NOTE — UNIFIED CORRESPONDENCE
//
// One concise editorial section.
//
// The introductory note remains visible by default.
// The creative premise becomes optional supplementary copy.
//
// If an introductory note is not present, the existing
// creative premise can serve as the primary correspondence.
//
// No reconfiguration of campaign fields is required.
// ============================================================

function InvitationNote({
  note,
  premise,
}: {
  note: string
  premise: string
}) {
  const hasNote =
    Boolean(note.trim())

  const hasPremise =
    Boolean(premise.trim())

  if (
    !hasNote &&
    !hasPremise
  ) {
    return null
  }

  return (
    <section
      aria-labelledby="invitation-note-heading"
      className="min-w-0"
    >
      <h2
        id="invitation-note-heading"
        className={EYEBROW_CLASS}
      >
        A note from Roam
      </h2>

      <div className="mt-5 sm:mt-6">
        {hasNote ? (
          <EditorialCopy
            text={note}
            disclosureLabel="Continue reading the invitation"
            analyticsEvent="invitation_campaign_note_expanded"
          />
        ) : (
          <EditorialCopy
            text={premise}
            disclosureLabel="Continue reading the creative prompt"
            analyticsEvent="invitation_campaign_premise_expanded"
          />
        )}
      </div>

      {hasNote &&
        hasPremise && (
          <div className="mt-4 sm:mt-5">
            <CreativePremiseDisclosure
              premise={premise}
            />
          </div>
        )}
    </section>
  )
}

// ============================================================
// COLLECTION — OPEN STARTING POINT
//
// A tangible explanation of an empty starting Collection.
//
// These are noninteractive creative prompts, not actual
// venues, saved Collection items or inventory records.
//
// Only rendered when the campaign has no suggested venues.
// ============================================================

function OpenCollectionStartingPoint() {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-[#d2ab86]/25 bg-[#d2ab86]/[0.035] p-4">
      <p className="text-sm font-medium leading-6 text-[#e7d2bd]">
        Start with the places you know.
      </p>

      <ul className="mt-3 space-y-2">
        {[
          'Your regular spot',
          'A place worth crossing town for',
          'Your latest discovery',
        ].map(
          (prompt) => (
            <li
              key={prompt}
              className="flex items-start gap-3"
            >
              <span
                aria-hidden="true"
                className="mt-[9px] block h-1 w-1 shrink-0 rounded-full bg-[#d2ab86]/65"
              />

              <span className="text-[13px] leading-6 text-[#c5b8aa]">
                {prompt}
              </span>
            </li>
          )
        )}
      </ul>

      <p className="mt-4 border-t border-[#d2ab86]/10 pt-3 text-xs leading-6 text-[#a8a49d]">
        Shape it as you go.
      </p>
    </div>
  )
}

// ============================================================
// COLLECTION PREVIEW
//
// Present the proposed Collection as a personal creative
// asset rather than a configuration summary.
//
// Existing dynamic title, city, category, description,
// suggested venues and ownership defaults remain intact.
//
// The Collection proposal remains informational.
// The duplicate continuation CTA has been removed.
//
// No native Collection is created or mutated here.
// ============================================================

function CollectionPreview({
  preview,
}: {
  preview: PublicPreview
}) {
  const {
    collection,
  } = preview

  const cityLabel =
    getCityLabel(
      collection.city
    )

  const venueCount =
    collection.suggestedVenues.length

  const metadata =
    [
      cityLabel,
      collection.category,
    ]
      .filter(Boolean)
      .join(' · ')

  const venueCountLabel =
    venueCount === 0
      ? 'Open starting point'
      : `${venueCount} suggested ${
          venueCount === 1
            ? 'place'
            : 'places'
        }`

  return (
    <section
      aria-labelledby="collection-preview-title"
      className="relative min-w-0 overflow-hidden rounded-[24px] border border-white/[0.11] bg-[#181a1d]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d2ab86]/55 to-transparent"
      />

      <div className="p-5 sm:p-7">
        <p className={EYEBROW_CLASS}>
          Your Collection
        </p>

        <h2
          id="collection-preview-title"
          className="mt-4 break-words font-serif text-[clamp(2.15rem,4.2vw,3.15rem)] font-normal leading-[1.08] tracking-[-0.045em] text-[#f5f3ef]"
        >
          {collection.title}
        </h2>

        {metadata && (
          <p className="mt-3 break-words text-[13px] leading-6 text-[#b2ada5]">
            {metadata}
          </p>
        )}

        {collection.description && (
          <div className="mt-5">
            <CampaignText
              text={collection.description}
              disclosureLabel="Read the Collection description"
              analyticsEvent="invitation_campaign_description_expanded"
            />
          </div>
        )}

        {venueCount === 0 && (
          <OpenCollectionStartingPoint />
        )}

        <div className="mt-6 space-y-3 border-t border-white/[0.09] pt-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <span className="text-xs leading-5 text-[#a8a49d]">
              Visibility
            </span>

            <span className="text-right text-xs font-medium leading-5 text-[#e0dcd5]">
              Private upon acceptance
            </span>
          </div>

          <div className="flex min-w-0 items-start justify-between gap-3">
            <span className="text-xs leading-5 text-[#a8a49d]">
              Starting places
            </span>

            <span className="text-right text-xs font-medium leading-5 text-[#e0dcd5]">
              {venueCountLabel}
            </span>
          </div>
        </div>

        {venueCount > 0 && (
          <details
            className="mt-5 border-t border-white/[0.09] pt-2"
            data-invitation-analytics-disclosure="invitation_campaign_places_expanded"
          >
            <summary
              className={DISCLOSURE_ACTION_CLASS}
            >
              See suggested places

              <DisclosureIndicator />
            </summary>

            <ul className="mt-2 divide-y divide-white/[0.08]">
              {collection.suggestedVenues.map(
                (venue) => (
                  <li
                    key={venue.id}
                    className="py-3"
                  >
                    <p className="break-words text-sm font-medium leading-6 text-[#f5f3ef]">
                      {venue.name}
                    </p>

                    {venue.category && (
                      <p className="mt-1 break-words text-xs leading-5 text-[#b2ada5]">
                        {venue.category}
                      </p>
                    )}
                  </li>
                )
              )}
            </ul>

            <p className="mt-3 text-xs leading-6 text-[#b2ada5]">
              Keep, remove, rearrange or add places
              after accepting.
            </p>
          </details>
        )}

        <p className="mt-5 border-t border-white/[0.09] pt-4 text-xs leading-5 text-[#a8a49d]">
          Nothing is published until you choose.
        </p>
      </div>
    </section>
  )
}

// ============================================================
// PUBLIC INVITATION — STREAMLINED RECIPIENT EXPERIENCE
//
// Presentation sequence:
//
// 1. Immediate acquisition hook
// 2. Existing featured Collection
// 3. Unified invitation correspondence
// 4. Independently owned Collection proposal
//
// Remove redundant editorial headings, the standalone
// creative premise section and the closing statement.
//
// The existing database-managed creative premise remains
// available within the unified invitation note.
//
// Responsive DOM order remains consistent.
//
// No campaign, authentication, eligibility or claim logic
// is introduced into the presentation layer.
// ============================================================

function InvitationCorrespondence({
  preview,
  featuredCollection,
}: {
  preview: PublicPreview
  featuredCollection: FeaturedCollection
}) {
  const hasInvitationNote =
    Boolean(
      preview.introductoryNote.trim()
    )

  const hasCreativePremise =
    Boolean(
      preview.creativePremise.trim()
    )

  const hasCorrespondence =
    hasInvitationNote ||
    hasCreativePremise

  return (
    <InvitationShell
      campaignSlug={preview.slug}
      campaignRevision={preview.revision}
      editorial
    >
      {/* Immediate acquisition hook */}

      <InvitationIntroduction
        preview={preview}
      />

      {/* Tangible example of existing Collection ownership */}

      <InvitationFeaturedExample
        featuredCollection={featuredCollection}
      />

      {/* Unified correspondence and Collection proposal */}

      <div
        className={
          hasCorrespondence
            ? 'grid min-w-0 items-start gap-9 border-t border-white/[0.09] pt-9 sm:gap-11 sm:pt-11 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)] lg:gap-16 lg:pt-12'
            : 'min-w-0 border-t border-white/[0.09] pt-9 sm:pt-11 lg:pt-12'
        }
      >
        {hasCorrespondence && (
          <div className="min-w-0 max-w-[65ch]">
            <InvitationNote
              note={
                preview.introductoryNote
              }
              premise={
                preview.creativePremise
              }
            />
          </div>
        )}

        <div
          className={
            hasCorrespondence
              ? 'min-w-0'
              : 'min-w-0 max-w-[480px]'
          }
        >
          <CollectionPreview
            preview={preview}
          />
        </div>
      </div>
    </InvitationShell>
  )
}

// ============================================================
// CAMPAIGN UNAVAILABILITY
//
// Existing availability reasons, supporting text,
// recovery eligibility and retry authorization preserved.
// ============================================================

function getUnavailablePresentation(
  reason: UnavailableReason
): {
  title: string
  description: string
  supportingText: string
  allowRecovery: boolean
  allowRetry: boolean
} {
  switch (reason) {
    case 'campaign_paused':
      return {
        title:
          'A moment before we continue.',

        description:
          'This invitation is temporarily paused and is not currently accepting new participants.',

        supportingText:
          'You may return to this invitation later. If you have already accepted it, your existing Collection remains yours.',

        allowRecovery: true,

        allowRetry: false,
      }

    case 'campaign_closed':
      return {
        title:
          'This correspondence has concluded.',

        description:
          'This invitation is no longer accepting new participants.',

        supportingText:
          'Previously established Collections remain under the ownership of their respective creators. You are always welcome to continue exploring Roam.',

        allowRecovery: true,

        allowRetry: false,
      }

    case 'campaign_expired':
      return {
        title:
          'The moment for this invitation has passed.',

        description:
          'The period for accepting this invitation has ended.',

        supportingText:
          'If you have already accepted the invitation, you can continue to your original Collection. Otherwise, you can explore Roam independently.',

        allowRecovery: true,

        allowRetry: false,
      }

    case 'capacity_reached':
      return {
        title:
          'A new chapter has begun.',

        description:
          'This invitation has reached its available participant capacity.',

        supportingText:
          'New participants can no longer accept this invitation. Previously established Collections remain available to their respective owners.',

        allowRecovery: true,

        allowRetry: false,
      }

    case 'inventory_unavailable':
      return {
        title:
          'A moment before we begin.',

        description:
          'The proposed Collection is not currently available in its original form.',

        supportingText:
          'We cannot establish new Collection ownership through this invitation at the moment. If you previously accepted it, you may still continue to your existing Collection.',

        allowRecovery: true,

        allowRetry: false,
      }

    case 'temporarily_unavailable':
      return {
        title:
          'We couldn’t retrieve your invitation.',

        description:
          'Something interrupted the retrieval of this correspondence.',

        supportingText:
          'Try opening the invitation again. No Collection has been created by visiting this page.',

        allowRecovery: true,

        allowRetry: true,
      }

    case 'campaign_unavailable':
    default:
      return {
        title:
          'This invitation is unavailable.',

        description:
          'We couldn’t retrieve an available invitation at this address.',

        supportingText:
          'Check that you are using the original link you received, or continue exploring Roam independently.',

        allowRecovery: false,

        allowRetry: false,
      }
  }
}

function UnavailableInvitation({
  slug,
  reason,
}: {
  slug: string | null
  reason: UnavailableReason
}) {
  const presentation =
    getUnavailablePresentation(
      reason
    )

  return (
    <InvitationShell
      campaignSlug={slug}
    >
      <section
        aria-labelledby="unavailable-invitation-heading"
        data-invitation-analytics-view="invitation_campaign_unavailable_viewed"
        className="max-w-[680px] pb-8 pt-16 sm:pb-12 sm:pt-24"
      >
        <p className={EYEBROW_CLASS}>
          An invitation to Roam
        </p>

        <h1
          id="unavailable-invitation-heading"
          className="mt-6 font-serif text-[clamp(2.6rem,6vw,4.3rem)] font-normal leading-[1.12] tracking-[-0.045em] text-[#f5f3ef]"
        >
          {presentation.title}
        </h1>

        <p className="mt-7 max-w-[580px] text-[16px] leading-8 text-[#d2cec6]">
          {presentation.description}
        </p>

        <p className="mt-5 max-w-[560px] text-sm leading-7 text-[#b2ada5]">
          {presentation.supportingText}
        </p>

        <div className="mt-9 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
          {slug &&
            presentation.allowRetry && (
              <a
                href={
                  INVITATION_CAMPAIGN_ROUTES.publicInvitation(
                    slug
                  )
                }
                referrerPolicy="no-referrer"
                className={PRIMARY_ACTION_CLASS}
                data-invitation-analytics-event="invitation_campaign_retry_clicked"
              >
                Try again

                <span
                  aria-hidden="true"
                  className="text-lg"
                >
                  →
                </span>
              </a>
            )}

          {slug &&
            presentation.allowRecovery && (
              <ContinueInvitationAction
                slug={slug}
                label="Return to your Collection"
                analyticsEvent="invitation_campaign_recovery_clicked"
              />
            )}

          <ExploreRoamAction />
        </div>
      </section>
    </InvitationShell>
  )
}

// ============================================================
// PUBLIC INVITATION CAMPAIGN PAGE
//
// Original authoritative resolution logic preserved.
//
// - Campaign slug validation
// - Server-side campaign resolution
// - Availability enforcement
// - Existing error handling
// - Existing public preview contract
// - Existing featured Collection contract
//
// No authentication, mutation or ownership changes.
// ============================================================

export default async function PublicInvitationCampaignPage({
  params,
}: PageProps) {
  const {
    slug,
  } = await params

  const parsedSlug =
    invitationCampaignSlugSchema.safeParse(
      slug
    )

  if (
    parsedSlug.success === false
  ) {
    return (
      <UnavailableInvitation
        slug={null}
        reason="campaign_unavailable"
      />
    )
  }

  const campaignSlug =
    parsedSlug.data

  let page: InvitationCampaignPublicPageState

  try {
    page =
      await resolveInvitationCampaignPublicPage(
        campaignSlug
      )
  } catch {
    console.error(
      '[invite/campaign] Public invitation campaign could not be resolved.'
    )

    return (
      <UnavailableInvitation
        slug={campaignSlug}
        reason="temporarily_unavailable"
      />
    )
  }

  if (page.state === 'unavailable') {
    return (
      <UnavailableInvitation
        slug={campaignSlug}
        reason={page.reason}
      />
    )
  }

  return (
    <InvitationCorrespondence
      preview={page.preview}
      featuredCollection={page.featuredCollection}
    />
  )
}