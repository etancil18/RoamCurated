// app/invite/campaign/[slug]/continue/page.tsx

import 'server-only'

import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'

import RoamAuthForm from '@/components/auth/RoamAuthForm'
import InvitationCampaignAnalytics from '@/components/invitations/campaigns/InvitationCampaignAnalytics'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  INVITATION_CAMPAIGN_ROUTES,
} from '@/lib/invitation-campaigns/constants'

import {
  invitationCampaignSlugSchema,
} from '@/lib/invitation-campaigns/schemas'

import {
  resolveInvitationCampaignRecipientPage,
} from '@/lib/invitation-campaigns/resolveCampaign.server'

import {
  prepareInvitationCampaignClaimConfirmation,
} from '@/lib/invitation-campaigns/claimCampaign.server'

import type {
  InvitationCampaignRecipientPageState,
  InvitationCampaignPublicPageState,
} from '@/lib/invitation-campaigns/types'

import {
  claimInvitationCampaignAction,
  switchInvitationCampaignAccountAction,
} from './actions'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title: 'Make it yours | Roam',

  description:
    'Continue your invitation to Roam and begin shaping a Collection of your own.',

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

  searchParams: Promise<
    Record<
      string,
      string | string[] | undefined
    >
  >
}

type PublicPreview =
  Extract<
    InvitationCampaignPublicPageState,
    {
      state: 'correspondence'
    }
  >['preview']

type UnavailableReason =
  Extract<
    InvitationCampaignRecipientPageState,
    {
      state: 'unavailable'
    }
  >['reason']

type ClaimConfirmation =
  Awaited<
    ReturnType<
      typeof prepareInvitationCampaignClaimConfirmation
    >
  >['confirmation']

type ContinuationFeedback =
  | 'claim_failed'
  | 'confirmation_required'
  | 'campaign_changed'
  | 'account_switch_failed'
  | 'temporarily_unavailable'

const EYEBROW_CLASS =
  'text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d2ab86]'

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-between gap-8 rounded-full border border-[#e1bd99] bg-[#e1bd99] px-7 py-4 text-sm font-semibold tracking-[0.01em] text-[#171512] transition-colors hover:border-[#f2d7ba] hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/20 px-7 py-3.5 text-sm font-medium text-[#f5f3ef] transition-colors hover:border-white/40 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto'

const TEXT_ACTION_CLASS =
  'inline-flex min-h-10 items-center rounded-sm text-sm text-[#d9c4af] underline decoration-[#d9c4af]/40 underline-offset-4 transition-colors hover:text-white hover:decoration-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]'

const DISCLOSURE_TEXT_LENGTH = 280

const CONTINUATION_FEEDBACK_MESSAGES: Record<
  ContinuationFeedback,
  string
> = {
  claim_failed:
    'We couldn’t establish Collection ownership. Review the current invitation below before trying again.',

  confirmation_required:
    'Please confirm that you would like to make this Collection your own.',

  campaign_changed:
    'This invitation or your current account has changed. Review the current correspondence before continuing.',

  account_switch_failed:
    'We couldn’t switch your Roam account. Please try again.',

  temporarily_unavailable:
    'Something interrupted your previous request. Review the current invitation before continuing.',
}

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

function getContinuationFeedback(
  value:
    | string
    | string[]
    | undefined
): ContinuationFeedback | null {
  if (
    typeof value !== 'string' ||
    !Object.prototype.hasOwnProperty.call(
      CONTINUATION_FEEDBACK_MESSAGES,

      value
    )
  ) {
    return null
  }

  return value as ContinuationFeedback
}

function getPasswordRecoveryPath(
  slug: string
): string {
  const parameters =
    new URLSearchParams({
      next:
        INVITATION_CAMPAIGN_ROUTES.continue(
          slug
        ),
    })

  return `/auth/update-password?${parameters.toString()}`
}

function ContinuationNotice({
  feedback,
}: {
  feedback: ContinuationFeedback | null
}) {
  if (!feedback) {
    return null
  }

  return (
    <div
      role="status"
      className="mb-6 rounded-xl border border-[#d2ab86]/30 bg-[#d2ab86]/[0.08] px-4 py-3.5"
    >
      <p className="text-sm leading-7 text-[#e1c9b1]">
        {
          CONTINUATION_FEEDBACK_MESSAGES[
            feedback
          ]
        }
      </p>
    </div>
  )
}

function ContinuationShell({
  children,
}: {
  children: ReactNode
}) {
  return (
    <section
      aria-label="Continue your invitation to Roam"
      data-invitation-analytics-scope="continuation"
      className="min-h-[100svh] bg-[#101113] text-[#f5f3ef]"
    >
      <div className="mx-auto w-full max-w-[960px] px-6 pb-10 pt-12 sm:px-12 sm:pb-14 sm:pt-16 lg:px-20">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-6 sm:pb-8">
          <span
            aria-label="Roam"
            className="font-serif text-[2.75rem] leading-none tracking-[-0.075em] text-[#f5f3ef]"
          >
            roam.
          </span>

          <span className={EYEBROW_CLASS}>
            Make it yours
          </span>
        </header>

        {children}

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-white/10 pt-5 sm:mt-20">
          <p className="max-w-[380px] text-xs leading-6 text-[#a8a39a]">
            Roam. A more intentional way to
            experience a city.
          </p>

          <Link
            href="/"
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

function ContinuationHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string

  title: string

  description: string
}) {
  return (
    <header className="max-w-[700px]">
      <p className={EYEBROW_CLASS}>
        {eyebrow}
      </p>

      <h1 className="mt-4 break-words font-serif text-[clamp(2.4rem,6vw,3.9rem)] font-normal leading-[1.08] tracking-[-0.045em] text-[#f5f3ef]">
        {title}
      </h1>

      <p className="mt-4 max-w-[620px] text-sm leading-7 text-[#d2cec6] sm:text-base sm:leading-8">
        {description}
      </p>
    </header>
  )
}

function BackToInvitationAction({
  slug,
}: {
  slug: string
}) {
  return (
    <a
      href={
        INVITATION_CAMPAIGN_ROUTES.publicInvitation(
          slug
        )
      }
      data-invitation-analytics-event="invitation_campaign_back_clicked"
      referrerPolicy="no-referrer"
      className={TEXT_ACTION_CLASS}
    >
      <span
        aria-hidden="true"
        className="mr-3"
      >
        ←
      </span>

      Return to the invitation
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

function RetryContinuationAction({
  slug,
  label = 'Continue again',
}: {
  slug: string

  label?: string
}) {
  return (
    <a
      href={
        INVITATION_CAMPAIGN_ROUTES.continue(
          slug
        )
      }
      data-invitation-analytics-event="invitation_campaign_retry_clicked"
      referrerPolicy="no-referrer"
      className={PRIMARY_ACTION_CLASS}
    >
      {label}

      <span
        aria-hidden="true"
        className="text-lg"
      >
        →
      </span>
    </a>
  )
}

function SwitchAccountAction({
  slug,
}: {
  slug: string
}) {
  const action =
    switchInvitationCampaignAccountAction.bind(
      null,

      slug
    )

  return (
    <form action={action}>
      <button
        type="submit"
        data-invitation-analytics-event="invitation_campaign_account_switch_clicked"
        className={SECONDARY_ACTION_CLASS}
      >
        Use a different account
      </button>
    </form>
  )
}

function CollectionSummary({
  preview,
  showPlaces = false,
}: {
  preview: PublicPreview

  showPlaces?: boolean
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
      aria-labelledby="continuation-collection-title"
      className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#15171a] px-5 py-6 sm:px-7 sm:py-7"
    >
      <p className={EYEBROW_CLASS}>
        Your starting Collection
      </p>

      <h2
        id="continuation-collection-title"
        className="mt-3 break-words font-serif text-[clamp(1.8rem,4.5vw,2.5rem)] font-normal leading-[1.15] tracking-[-0.035em] text-[#f5f3ef]"
      >
        {collection.title}
      </h2>

      {metadata && (
        <p className="mt-2 break-words text-xs leading-6 text-[#b2ada5]">
          {metadata}
        </p>
      )}

      <p className="mt-4 text-xs leading-6 text-[#b2ada5]">
        Private upon acceptance · {venueCountLabel}
      </p>

      {showPlaces &&
        collection.description && (
          collection.description.length <=
          DISCLOSURE_TEXT_LENGTH ? (
            <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[#c9c5be]">
              {collection.description}
            </p>
          ) : (
            <details
              data-invitation-analytics-disclosure="invitation_campaign_description_expanded"
              className="mt-4 rounded-xl border border-white/10 bg-white/[0.025]"
            >
              <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-medium leading-6 text-[#d9c4af] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]">
                Read the Collection description
              </summary>

              <p className="whitespace-pre-wrap break-words border-t border-white/10 px-4 pb-5 pt-4 text-sm leading-7 text-[#c9c5be]">
                {collection.description}
              </p>
            </details>
          )
        )}

      {showPlaces &&
        venueCount > 0 && (
          <details
            data-invitation-analytics-disclosure="invitation_campaign_places_expanded"
            className="mt-5 border-t border-white/10 pt-3"
          >
            <summary className="cursor-pointer rounded-sm py-2 text-sm font-medium text-[#d9c4af] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]">
              Review your starting places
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
              Keep, remove, rearrange or add
              places after accepting.
            </p>
          </details>
        )}
    </section>
  )
}

function ContinuationMessage({
  eyebrow,
  title,
  description,
  supportingText,
  actions,
  feedback = null,
  analyticsView,
}: {
  eyebrow: string

  title: string

  description: string

  supportingText?: string

  actions?: ReactNode

  feedback?: ContinuationFeedback | null

  analyticsView?: 'invitation_campaign_unavailable_viewed'
}) {
  return (
    <ContinuationShell>
      <section
        data-invitation-analytics-view={analyticsView}
        className="max-w-[680px] pb-8 pt-12 sm:pb-12 sm:pt-20"
      >
        <ContinuationNotice
          feedback={feedback}
        />

        <ContinuationHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
        />

        {supportingText && (
          <p className="mt-5 max-w-[570px] text-sm leading-7 text-[#b2ada5]">
            {supportingText}
          </p>
        )}

        {actions && (
          <div className="mt-7 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
            {actions}
          </div>
        )}
      </section>
    </ContinuationShell>
  )
}

function CampaignAuthentication({
  slug,
  preview,
  recovery = false,
  feedback,
}: {
  slug: string

  preview?: PublicPreview

  recovery?: boolean

  feedback: ContinuationFeedback | null
}) {
  return (
    <ContinuationShell>
      <div
        data-invitation-analytics-revision={preview?.revision}
        className="pt-7 sm:pt-10"
      >
        {preview && (
          <div className="mb-5">
            <BackToInvitationAction
              slug={slug}
            />
          </div>
        )}

        <ContinuationNotice
          feedback={feedback}
        />

        <ContinuationHeading
          eyebrow={
            recovery
              ? 'Your previously accepted invitation'
              : 'Your Roam account'
          }

          title={
            recovery
              ? 'Return to your Collection.'
              : 'Your Collection starts here.'
          }

          description={
            recovery
              ? 'Sign in using the Roam account that originally accepted this invitation.'
              : 'Sign in or create an account to continue.'
          }
        />

        <div
          className={
            preview
              ? 'mt-7 grid min-w-0 items-start gap-5 sm:mt-9 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-7'
              : 'mt-7 max-w-xl sm:mt-9'
          }
        >
          <section
            aria-label="Roam account access"
            data-invitation-analytics-submit="invitation_campaign_auth_started"
            className="min-w-0 rounded-2xl border border-[#34353a] bg-[#17181b] p-5 text-[#f2efe9] sm:p-7"
          >
            <RoamAuthForm
              mode="contextual"

              title="Continue to Roam"

              submitLabel="Continue"

              postAuthPath={
                INVITATION_CAMPAIGN_ROUTES.continue(
                  slug
                )
              }

              passwordResetPath={
                getPasswordRecoveryPath(
                  slug
                )
              }

              className="w-full"
            />

            <div className="mt-5 space-y-3 border-t border-[#34353a] pt-4">
              {recovery && (
                <p className="text-xs leading-6 text-[#a5a19a]">
                  Creating another account will not
                  recover a previously claimed Collection.
                </p>
              )}

              <p className="text-xs leading-6 text-[#a5a19a]">
                If email confirmation is required,
                verify your address and return
                to this invitation.
              </p>
            </div>
          </section>

          {preview && (
            <aside className="min-w-0 space-y-4">
              <CollectionSummary
                preview={preview}
              />

              <p className="px-1 text-xs leading-6 text-[#b2ada5]">
                Your account is only the first
                step. Nothing is created or
                published until you explicitly
                accept the invitation.
              </p>
            </aside>
          )}
        </div>
      </div>
    </ContinuationShell>
  )
}

function CampaignClaimConfirmation({
  slug,
  preview,
  confirmation,
  feedback,
}: {
  slug: string

  preview: PublicPreview

  confirmation: ClaimConfirmation

  feedback: ContinuationFeedback | null
}) {
  // The action revalidates campaign availability, revision,
  // recipient identity and explicit ownership confirmation.

  const claimAction =
    claimInvitationCampaignAction.bind(
      null,

      confirmation
    )

  return (
    <ContinuationShell>
      <div
        data-invitation-analytics-view="invitation_campaign_review_viewed"
        data-invitation-analytics-revision={preview.revision}
        className="mx-auto max-w-[680px] pt-7 sm:pt-10"
      >
        <div className="mb-5">
          <BackToInvitationAction
            slug={slug}
          />
        </div>

        <ContinuationNotice
          feedback={feedback}
        />

        <ContinuationHeading
          eyebrow="One final step"

          title="Let’s make it yours."

          description="Create your own private Collection and begin shaping it around the places that matter to you."
        />

        <div className="mt-7">
          <CollectionSummary
            preview={preview}
            showPlaces
          />
        </div>

        <section
          aria-labelledby="ownership-confirmation-heading"
          className="mt-6 rounded-2xl border border-white/10 bg-[#191816] px-5 py-6 sm:px-7 sm:py-7"
        >
          <h2
            id="ownership-confirmation-heading"
            className="font-serif text-2xl font-normal leading-tight tracking-[-0.025em] text-[#f5f3ef] sm:text-3xl"
          >
            Confirm your Collection
          </h2>

          <p className="mt-3 max-w-[610px] text-sm leading-7 text-[#d2cec6]">
            Accepting creates one independent
            private Collection under your current
            Roam account. You can change its title,
            edit its places and publish only if
            you choose.
          </p>

          <form
            action={claimAction}
            className="mt-5 space-y-5"
          >
            <div className="rounded-xl border border-white/15 bg-white/[0.035] p-4 sm:p-5">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  name="confirm"
                  value="true"
                  required
                  aria-describedby="campaign-claim-confirmation-description"
                  className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[#e1bd99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]"
                />

                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-6 text-[#f5f3ef]">
                    I would like to make this
                    Collection my own.
                  </span>

                  <span
                    id="campaign-claim-confirmation-description"
                    className="mt-1 block text-xs leading-6 text-[#b2ada5]"
                  >
                    This creates one private
                    Collection under your
                    current Roam account,
                    subject to the invitation’s
                    remaining availability.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
              <button
                type="submit"
                data-invitation-analytics-event="invitation_campaign_accept_clicked"
                className={PRIMARY_ACTION_CLASS}
              >
                Create my Collection

                <span
                  aria-hidden="true"
                  className="text-lg"
                >
                  →
                </span>
              </button>

              <a
                href={
                  INVITATION_CAMPAIGN_ROUTES.publicInvitation(
                    slug
                  )
                }
                data-invitation-analytics-event="invitation_campaign_back_clicked"
                referrerPolicy="no-referrer"
                className={TEXT_ACTION_CLASS}
              >
                Not just yet
              </a>
            </div>
          </form>

          <p className="mt-4 max-w-[570px] text-xs leading-6 text-[#b2ada5]">
            You’ll continue directly to your
            Collection editor. No publication
            or Creator Mode activation is
            required to begin.
          </p>
        </section>

        <div className="mt-6 border-t border-white/10 pt-5">
          <SwitchAccountAction
            slug={slug}
          />
        </div>
      </div>
    </ContinuationShell>
  )
}

async function ReadyToClaim({
  slug,
  preview,
  feedback,
}: {
  slug: string

  preview: PublicPreview

  feedback: ContinuationFeedback | null
}) {
  try {
    const {
      confirmation,
      preview: preparedPreview,
    } =
      await prepareInvitationCampaignClaimConfirmation(
        slug
      )

    if (
      confirmation.campaignId !==
        preview.id ||

      confirmation.campaignSlug !==
        slug ||

      confirmation.expectedRevision !==
        preview.revision ||

      preparedPreview.id !==
        preview.id ||

      preparedPreview.slug !==
        slug ||

      preparedPreview.revision !==
        preview.revision
    ) {
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="Review your invitation again."

          description="This campaign changed while your ownership confirmation was being prepared."

          supportingText="Retrieve the latest correspondence before establishing Collection ownership."

          actions={
            <>
              <RetryContinuationAction
                slug={slug}
                label="Review current invitation"
              />

              <BackToInvitationAction
                slug={slug}
              />
            </>
          }
        />
      )
    }

    return (
      <CampaignClaimConfirmation
        slug={slug}
        preview={preparedPreview}
        confirmation={confirmation}
        feedback={feedback}
      />
    )
  } catch {
    return (
      <ContinuationMessage
        analyticsView="invitation_campaign_unavailable_viewed"
        eyebrow="An invitation to Roam"

        title="One moment before we begin."

        description="We couldn’t prepare the ownership confirmation for your current account and invitation."

        supportingText="Continue again to retrieve the latest campaign availability and account eligibility. No Collection has been created by this page."

        actions={
          <>
            <RetryContinuationAction
              slug={slug}
            />

            <BackToInvitationAction
              slug={slug}
            />
          </>
        }
      />
    )
  }
}

function EmailConfirmationRequired({
  slug,
  feedback,
}: {
  slug: string

  feedback: ContinuationFeedback | null
}) {
  return (
    <ContinuationMessage
      eyebrow="Confirm your account"

      title="One small step before continuing."

      description="Confirm your Roam account email before establishing ownership of your Collection."

      supportingText="Check your inbox for the Roam confirmation email. Once your address has been verified, return to this invitation or continue again below."

      feedback={feedback}

      actions={
        <>
          <RetryContinuationAction
            slug={slug}
            label="I’ve confirmed my email"
          />

          <SwitchAccountAction
            slug={slug}
          />
        </>
      }
    />
  )
}

function LegalAcceptanceRequired({
  slug,
  feedback,
}: {
  slug: string

  feedback: ContinuationFeedback | null
}) {
  return (
    <ContinuationMessage
      eyebrow="Before continuing"

      title="A shared understanding."

      description="Before establishing ownership of your Collection, review and accept Roam’s current account agreements."

      supportingText="Once completed, you will return to this invitation. Accepting Roam’s agreements does not create a Collection or publish anything."

      feedback={feedback}

      actions={
        <>
          <a
            href={
              INVITATION_CAMPAIGN_ROUTES.legalContinuation(
                slug
              )
            }
            data-invitation-analytics-event="invitation_campaign_legal_review_clicked"
            referrerPolicy="no-referrer"
            className={PRIMARY_ACTION_CLASS}
          >
            Review Roam’s policies

            <span
              aria-hidden="true"
              className="text-lg"
            >
              →
            </span>
          </a>

          <SwitchAccountAction
            slug={slug}
          />

          <BackToInvitationAction
            slug={slug}
          />
        </>
      }
    />
  )
}

function AlreadyClaimed({
  collectionId,
}: {
  collectionId: string
}) {
  const editorPath =
    INVITATION_ROUTES.editCollection(
      collectionId
    )

  return (
    <ContinuationMessage
      eyebrow="Your Collection"

      title="The perspective is already yours."

      description="You have already accepted this invitation and established ownership of your Collection."

      supportingText="Return to your Collection whenever you are ready to continue shaping it. There is no need to accept the invitation again."

      actions={
        <>
          <a
            href={editorPath}
            data-invitation-analytics-event="invitation_campaign_recovery_clicked"
            referrerPolicy="no-referrer"
            className={PRIMARY_ACTION_CLASS}
          >
            Return to your Collection

            <span
              aria-hidden="true"
              className="text-lg"
            >
              →
            </span>
          </a>

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function ClaimedCollectionMissing() {
  return (
    <ContinuationMessage
      eyebrow="Your invitation"

      title="A different beginning."

      description="You have already accepted this invitation, but its original Collection is no longer available."

      supportingText="This campaign cannot establish a second Collection under the same account. You can continue using Roam and independently create another Collection."

      actions={
        <>
          <a
            href={
              INVITATION_ROUTES.collections
            }
            data-invitation-analytics-event="invitation_campaign_collections_clicked"
            referrerPolicy="no-referrer"
            className={PRIMARY_ACTION_CLASS}
          >
            View your Collections
          </a>

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function TemporarilyUnavailable({
  slug,
  feedback = null,
}: {
  slug: string | null

  feedback?: ContinuationFeedback | null
}) {
  return (
    <ContinuationMessage
      analyticsView="invitation_campaign_unavailable_viewed"
      eyebrow="An invitation to Roam"

      title="We couldn’t continue your invitation."

      description="Something interrupted the retrieval of your current invitation."

      supportingText="Try continuing again to retrieve the latest campaign and account state. Opening this page does not establish Collection ownership."

      feedback={feedback}

      actions={
        <>
          {slug && (
            <RetryContinuationAction
              slug={slug}
            />
          )}

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function UnavailableInvitation({
  slug,
  reason,
  feedback,
}: {
  slug: string | null

  reason: UnavailableReason

  feedback: ContinuationFeedback | null
}) {
  switch (reason) {
    case 'temporarily_unavailable':
      return (
        <TemporarilyUnavailable
          slug={slug}
          feedback={feedback}
        />
      )

    case 'account_unavailable':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="Your Roam account"

          title="We couldn’t verify your account."

          description="Your current Roam account is unable to continue with this invitation."

          supportingText="Try continuing with another eligible account, or return to Roam independently."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <SwitchAccountAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'collection_capacity_reached':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="Your Collections"

          title="A moment to revisit your Collections."

          description="Your current Roam account has reached its Collection capacity."

          supportingText="Review your existing Collections before returning to this invitation. Nothing has been automatically removed or replaced."

          feedback={feedback}

          actions={
            <>
              <a
                href={
                  INVITATION_ROUTES.collections
                }
                data-invitation-analytics-event="invitation_campaign_collections_clicked"
                referrerPolicy="no-referrer"
                className={PRIMARY_ACTION_CLASS}
              >
                View your Collections
              </a>

              {slug && (
                <BackToInvitationAction
                  slug={slug}
                />
              )}
            </>
          }
        />
      )

    case 'inventory_unavailable':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="Before we begin"

          title="A moment before we continue."

          description="The proposed Collection is no longer available in its original form."

          supportingText="The starting places associated with this campaign need to be reviewed. No replacement Collection will be created automatically."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <BackToInvitationAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'campaign_paused':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="A moment before we continue."

          description="This invitation is temporarily paused and cannot accept new participants at the moment."

          supportingText="Return to the invitation later to review its availability. Previously established Collection ownership remains unaffected."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <BackToInvitationAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'campaign_closed':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="This correspondence has concluded."

          description="This campaign has closed and is no longer accepting new participants."

          supportingText="You are always welcome to continue exploring Roam and developing your own Collections independently."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <SwitchAccountAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'campaign_expired':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="The moment for this invitation has passed."

          description="The period for accepting this invitation has ended."

          supportingText="Previously claimed Collections remain unaffected. If you already accepted this invitation through another account, switch to that account to recover it."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <SwitchAccountAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'capacity_reached':
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="A new chapter has begun."

          description="This campaign has reached its available participant capacity."

          supportingText="No additional Collections can currently be established through this invitation. You can continue exploring Roam independently."

          feedback={feedback}

          actions={
            <>
              {slug && (
                <SwitchAccountAction
                  slug={slug}
                />
              )}

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'campaign_unavailable':
    default:
      return (
        <ContinuationMessage
          analyticsView="invitation_campaign_unavailable_viewed"
          eyebrow="An invitation to Roam"

          title="This invitation is unavailable."

          description="We couldn’t retrieve an available invitation needed to continue."

          supportingText="Check that you are using the original invitation link, or continue exploring Roam independently."

          feedback={feedback}

          actions={
            <ExploreRoamAction />
          }
        />
      )
  }
}

async function renderContinuationPage(
  page: InvitationCampaignRecipientPageState,

  slug: string,

  feedback: ContinuationFeedback | null
): Promise<ReactNode> {
  switch (page.state) {
    case 'correspondence':
    case 'authentication_required':
      return (
        <CampaignAuthentication
          slug={slug}
          preview={page.preview}
          feedback={feedback}
        />
      )

    case 'email_confirmation_required':
      return (
        <EmailConfirmationRequired
          slug={slug}
          feedback={feedback}
        />
      )

    case 'legal_acceptance_required':
      return (
        <LegalAcceptanceRequired
          slug={slug}
          feedback={feedback}
        />
      )

    case 'ready_to_claim':
      return await ReadyToClaim({
        slug,

        preview:
          page.preview,

        feedback,
      })

    case 'already_claimed':
      return (
        <AlreadyClaimed
          collectionId={
            page.collectionId
          }
        />
      )

    case 'claimed_collection_missing':
      return (
        <ClaimedCollectionMissing />
      )

    case 'unavailable':
      return (
        <UnavailableInvitation
          slug={slug}
          reason={page.reason}
          feedback={feedback}
        />
      )

    default:
      return (
        <TemporarilyUnavailable
          slug={slug}
        />
      )
  }
}

/**
 * Nonvisual analytics boundary. Only a syntactically valid
 * campaign slug is passed to the browser tracker. The API
 * must independently resolve the campaign and current user.
 * No claim confirmation or authentication data is forwarded.
 */
function withContinuationAnalytics(
  campaignSlug: string,
  content: ReactNode
): ReactNode {
  return (
    <>
      <InvitationCampaignAnalytics
        campaignSlug={campaignSlug}
        pageType="continuation"
      />
      {content}
    </>
  )
}

export default async function InvitationCampaignContinuePage({
  params,
  searchParams,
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
        feedback={null}
      />
    )
  }

  const campaignSlug =
    parsedSlug.data

  try {
    const parameters =
      await searchParams

    const feedback =
      getContinuationFeedback(
        parameters.state
      )

    const resolution =
      await resolveInvitationCampaignRecipientPage(
        campaignSlug,

        'continue'
      )

    if (
      resolution.kind ===
      'authentication_required_for_recovery'
    ) {
      return withContinuationAnalytics(
        campaignSlug,
        <CampaignAuthentication
          slug={campaignSlug}
          recovery
          feedback={feedback}
        />
      )
    }

    // Query parameters provide presentation feedback only.
    // The authoritative resolver determines recipient state.

    return withContinuationAnalytics(
      campaignSlug,
      await renderContinuationPage(
        resolution.page,

        campaignSlug,

        feedback
      )
    )
  } catch {
    console.error(
      '[invite/campaign/continue] Recipient continuation could not be resolved.'
    )

    return withContinuationAnalytics(
      campaignSlug,
      <TemporarilyUnavailable
        slug={campaignSlug}
      />
    )
  }
}