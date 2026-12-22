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
  title: 'An invitation to Roam | Roam',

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

const EYEBROW_CLASS =
  'text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d2ab86]'

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-between gap-8 rounded-full border border-[#e1bd99] bg-[#e1bd99] px-7 py-4 text-sm font-semibold tracking-[0.01em] text-[#171512] transition-colors hover:border-[#f2d7ba] hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/20 px-7 py-3.5 text-sm font-medium text-[#f5f3ef] transition-colors hover:border-white/40 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] sm:w-auto'

const TEXT_ACTION_CLASS =
  'inline-flex min-h-10 items-center rounded-sm text-sm text-[#d9c4af] underline decoration-[#d9c4af]/40 underline-offset-4 transition-colors hover:text-white hover:decoration-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]'

const DISCLOSURE_TEXT_LENGTH = 280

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

function InvitationShell({
  children,
  campaignSlug,
  campaignRevision,
}: {
  children: ReactNode
  campaignSlug: string | null
  campaignRevision?: number
}) {
  return (
    <section
      aria-label="An invitation to Roam"
      className="min-h-[100svh] bg-[#101113] text-[#f5f3ef]"
      data-invitation-analytics-scope="public_invitation"
      data-invitation-analytics-revision={campaignRevision}
    >
      {campaignSlug && (
        <InvitationCampaignAnalytics
          campaignSlug={campaignSlug}
          pageType="public_invitation"
        />
      )}

      <div className="mx-auto w-full max-w-[1120px] px-6 pb-10 pt-12 sm:px-12 sm:pb-14 sm:pt-16 lg:px-20">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-6 sm:pb-8">
          <span
            aria-label="Roam"
            className="font-serif text-[2.75rem] leading-none tracking-[-0.075em] text-[#f5f3ef]"
          >
            roam.
          </span>

          <span className={EYEBROW_CLASS}>
            An invitation
          </span>
        </header>

        {children}

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-white/10 pt-5 sm:mt-20">
          <p className="max-w-[380px] text-xs leading-6 text-[#a8a39a]">
            Roam. A more intentional way to
            experience a city.
          </p>

          <a
            href="/explore"
            data-invitation-analytics-event="invitation_campaign_explore_clicked"
            referrerPolicy="no-referrer"
            className={TEXT_ACTION_CLASS}
          >
            Explore Roam
          </a>
        </footer>
      </div>
    </section>
  )
}

function ContinueInvitationAction({
  slug,
  label = 'Continue with invitation',
  analyticsEvent = 'invitation_campaign_continue_clicked',
}: {
  slug: string
  label?: string
  analyticsEvent?:
    | 'invitation_campaign_continue_clicked'
    | 'invitation_campaign_recovery_clicked'
}) {
  return (
    <a
      href={
        INVITATION_CAMPAIGN_ROUTES.continue(
          slug
        )
      }
      referrerPolicy="no-referrer"
      className={PRIMARY_ACTION_CLASS}
      data-invitation-analytics-event={analyticsEvent}
    >
      <span>
        {label}
      </span>

      <span
        aria-hidden="true"
        className="text-lg leading-none"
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
      className="rounded-xl border border-white/10 bg-white/[0.025]"
      data-invitation-analytics-disclosure={analyticsEvent}
    >
      <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-medium leading-6 text-[#d9c4af] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]">
        {disclosureLabel}
      </summary>

      <p className="whitespace-pre-wrap break-words border-t border-white/10 px-4 pb-5 pt-4 text-sm leading-7 text-[#c9c5be] sm:text-base">
        {text}
      </p>
    </details>
  )
}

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
      className="pb-9 pt-10 sm:pb-12 sm:pt-14"
    >
      {cityLabel && (
        <p className={EYEBROW_CLASS}>
          {cityLabel}
        </p>
      )}

      <h1
        id="invitation-introduction-heading"
        className="mt-4 max-w-[800px] font-serif text-[clamp(2.9rem,8vw,5.5rem)] font-normal leading-[1.02] tracking-[-0.06em] text-[#f5f3ef]"
      >
        A city is never finished.
      </h1>

      <p className="mt-5 max-w-[600px] text-lg leading-8 text-[#d2cec6] sm:text-xl sm:leading-9">
        Bring the places that shape your city
        into a Collection of your own.
      </p>

      <div className="mt-7 max-w-[580px] space-y-2">
        <ContinueInvitationAction
          slug={preview.slug}
        />

        <p className="text-xs leading-5 text-[#b2ada5]">
          Sign in or create an account to review.
          No Collection is created until you accept.
        </p>
      </div>

      <div className="mt-7 max-w-[640px]">
        <CampaignText
          text={preview.introductoryNote}
          disclosureLabel="Read the invitation note"
          analyticsEvent="invitation_campaign_note_expanded"
        />
      </div>

      <div className="mt-8 grid min-w-0 items-start gap-6 sm:mt-10 sm:gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10">
        <CreativePremise
          premise={
            preview.creativePremise
          }
        />

        <CollectionPreview
          preview={preview}
        />
      </div>
    </section>
  )
}

function CreativePremise({
  premise,
}: {
  premise: string
}) {
  return (
    <section
      aria-labelledby="creative-premise-heading"
      className="space-y-4"
    >
      <h2
        id="creative-premise-heading"
        className="font-serif text-3xl font-normal leading-tight tracking-[-0.035em] text-[#f5f3ef] sm:text-4xl"
      >
        Your perspective.
      </h2>

      <CampaignText
        text={premise}
        disclosureLabel="Read the creative premise"
        analyticsEvent="invitation_campaign_premise_expanded"
      />
    </section>
  )
}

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
      className="min-w-0 rounded-2xl border border-white/10 bg-[#15171a] px-6 py-7 sm:px-8 sm:py-9"
    >
      <p className={EYEBROW_CLASS}>
        Your Collection proposal
      </p>

      <h2
        id="collection-preview-title"
        className="mt-4 break-words font-serif text-[clamp(1.9rem,4.5vw,2.8rem)] font-normal leading-[1.12] tracking-[-0.04em] text-[#f5f3ef]"
      >
        {collection.title}
      </h2>

      {metadata && (
        <p className="mt-3 break-words text-xs leading-6 text-[#b2ada5]">
          {metadata}
        </p>
      )}

      {collection.description && (
        <div className="mt-4">
          <CampaignText
            text={collection.description}
            disclosureLabel="Read the Collection description"
            analyticsEvent="invitation_campaign_description_expanded"
          />
        </div>
      )}

      <p className="mt-5 text-xs leading-6 text-[#b2ada5]">
        Private upon acceptance · {venueCountLabel}
      </p>

      {venueCount > 0 && (
        <details
          className="mt-5 border-t border-white/10 pt-3"
          data-invitation-analytics-disclosure="invitation_campaign_places_expanded"
        >
          <summary className="cursor-pointer rounded-sm py-2 text-sm font-medium text-[#d9c4af] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]">
            See suggested places
          </summary>

          <ul className="mt-2 divide-y divide-white/10">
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
    </section>
  )
}

function InvitationCorrespondence({
  preview,
  featuredCollection,
}: {
  preview: PublicPreview
  featuredCollection: FeaturedCollection
}) {
  return (
    <InvitationShell
      campaignSlug={preview.slug}
      campaignRevision={preview.revision}
    >
      <InvitationIntroduction
        preview={preview}
      />

      <FeaturedCollectionShowcase
        collection={featuredCollection}
      />
    </InvitationShell>
  )
}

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