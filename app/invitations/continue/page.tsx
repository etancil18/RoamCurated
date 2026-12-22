// app/invitations/continue/page.tsx

import 'server-only'

import type {
  Metadata,
} from 'next'

import type {
  ReactNode,
} from 'react'

import Link from 'next/link'

import RoamAuthForm from '@/components/auth/RoamAuthForm'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  readInvitationContinuationContext,
  matchesInvitationContinuationContext,
} from '@/lib/invitations/context.server'

import {
  resolveInvitationRecipientPage,
} from '@/lib/invitations/resolveInvitation.server'

import {
  prepareInvitationClaimConfirmation,
} from '@/lib/invitations/claimInvitation.server'

import type {
  InvitationClaimConfirmation,
} from '@/lib/invitations/claimInvitation.server'

import type {
  InvitationRecipientPageState,
  InvitationRecipientPreview,
  InvitationContinuationContext,
} from '@/lib/invitations/types'

import {
  claimInvitationAction,
  switchInvitationAccountAction,
} from './actions'
import ClaimSubmitButton from './ClaimSubmitButton'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title:
    'Make it yours | Roam',

  description:
    'Continue your private invitation to Roam.',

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

  referrer:
    'no-referrer',
}

type PageProps = {
  searchParams: Promise<
    Record<
      string,
      string | string[] | undefined
    >
  >
}

type UnavailableReason =
  Extract<
    InvitationRecipientPageState,
    {
      state: 'unavailable'
    }
  >['reason']

type ContinuationFeedback =
  | 'claim_failed'
  | 'confirmation_required'
  | 'context_changed'
  | 'account_switch_failed'
  | 'temporarily_unavailable'

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center border border-[#30352c] bg-[#30352c] px-7 py-3.5 text-sm font-medium tracking-[0.015em] text-[#f7f2e9] transition hover:border-[#444a3e] hover:bg-[#444a3e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f] focus-visible:ring-offset-4 focus-visible:ring-offset-[#f2ede4] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center border border-[#bdb3a2] px-7 py-3.5 text-sm font-medium text-[#514e44] transition hover:border-[#827b6c] hover:bg-[#e9e1d3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f] focus-visible:ring-offset-4 focus-visible:ring-offset-[#f2ede4] sm:w-auto'

const TEXT_ACTION_CLASS =
  'inline-flex min-h-10 items-center text-sm text-[#716a5d] underline decoration-[#bdb3a2] underline-offset-4 transition hover:text-[#30352c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f]'

const EYEBROW_CLASS =
  'text-[10px] font-medium uppercase tracking-[0.2em] text-[#827b6c]'

const CONTINUATION_FEEDBACK_MESSAGES: Record<
  ContinuationFeedback,
  string
> = {
  claim_failed:
    'We couldn’t confirm Collection ownership. Review the current invitation below before trying again.',

  confirmation_required:
    'Please confirm that you would like to establish ownership of this Collection.',

  context_changed:
    'Your invitation session has changed. Review the current correspondence before continuing.',

  account_switch_failed:
    'We couldn’t switch your Roam account. Please try again.',

  temporarily_unavailable:
    'Something interrupted your previous request. Review the current invitation before continuing.',
}

/* =========================================================
 * Presentation helpers
 * ======================================================= */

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

function ContinuationNotice({
  feedback,
}: {
  feedback:
    ContinuationFeedback | null
}) {
  if (!feedback) {
    return null
  }

  return (
    <div
      role="status"
      className="mb-7 border border-[#c9bda5] bg-[#eae2d3] px-4 py-3.5"
    >
      <p className="text-sm leading-7 text-[#655b49]">
        {
          CONTINUATION_FEEDBACK_MESSAGES[
            feedback
          ]
        }
      </p>
    </div>
  )
}

/* =========================================================
 * Invitation continuation shell
 * ======================================================= */

function ContinuationShell({
  children,
}: {
  children:
    ReactNode
}) {
  return (
    <section
      aria-label="Continue your private Roam invitation"
      className="min-h-[100svh] bg-[#f2ede4] text-[#292923]"
    >
      <div className="mx-auto w-full max-w-[880px] px-6 pb-12 pt-8 sm:px-12 sm:pb-16 sm:pt-12 lg:px-16">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-[#d1c6b5] pb-7">
          <span
            aria-label="Roam"
            className="font-serif text-4xl leading-none tracking-[-0.07em] text-[#30352c]"
          >
            roam.
          </span>

          <span className={EYEBROW_CLASS}>
            Private correspondence
          </span>
        </header>

        {children}

        <footer className="mt-16 flex flex-wrap items-center justify-between gap-4 border-t border-[#d1c6b5] pt-6 sm:mt-20">
          <p className="text-[11px] leading-5 text-[#827b6c]">
            Roam. A more intentional way to experience a city.
          </p>

          <span className="text-[10px] uppercase tracking-[0.16em] text-[#938a7a]">
            Personally considered.
          </span>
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
  eyebrow:
    string

  title:
    string

  description:
    string
}) {
  return (
    <header className="max-w-[650px]">
      <p className={EYEBROW_CLASS}>
        {eyebrow}
      </p>

      <h1 className="mt-5 break-words font-serif text-[clamp(2.6rem,6vw,4rem)] font-normal leading-[1.12] tracking-[-0.04em] text-[#30352c]">
        {title}
      </h1>

      <p className="mt-6 max-w-[590px] text-[16px] leading-8 text-[#49473f]">
        {description}
      </p>
    </header>
  )
}

/* =========================================================
 * Navigation actions
 * ======================================================= */

function BackToCorrespondenceAction() {
  return (
    <a
      href={
        INVITATION_ROUTES.welcome
      }
      referrerPolicy="no-referrer"
      className={TEXT_ACTION_CLASS}
    >
      <span
        aria-hidden="true"
        className="mr-3"
      >
        ←
      </span>

      Return to your invitation
    </a>
  )
}

function ExploreRoamAction() {
  return (
    <Link
      href="/"
      prefetch={false}
      referrerPolicy="no-referrer"
      className={SECONDARY_ACTION_CLASS}
    >
      Explore Roam
    </Link>
  )
}

function RetryContinuationAction({
  label = 'Continue again',
}: {
  label?: string
}) {
  return (
    <a
      href={
        INVITATION_ROUTES.continue
      }
      referrerPolicy="no-referrer"
      className={PRIMARY_ACTION_CLASS}
    >
      {label}

      <span
        aria-hidden="true"
        className="ml-5"
      >
        →
      </span>
    </a>
  )
}

function SwitchAccountAction() {
  return (
    <form
      action={
        switchInvitationAccountAction
      }
    >
      <button
        type="submit"
        className={SECONDARY_ACTION_CLASS}
      >
        Use a different account
      </button>
    </form>
  )
}

/* =========================================================
 * Proposed Collection summary
 * ======================================================= */

function CollectionSummary({
  preview,
  showPlaces = false,
}: {
  preview:
    InvitationRecipientPreview

  showPlaces?:
    boolean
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

  return (
    <section
      aria-labelledby="continuation-collection-title"
      className="border border-[#d1c6b5] bg-[#e9e1d3] px-6 py-7 sm:px-8 sm:py-9"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={EYEBROW_CLASS}>
          A Collection in the making
        </p>

        {cityLabel && (
          <span className="text-xs leading-5 text-[#716a5d]">
            {cityLabel}
          </span>
        )}
      </div>

      <h2
        id="continuation-collection-title"
        className="mt-5 break-words font-serif text-3xl font-normal leading-[1.15] tracking-[-0.035em] text-[#39382f] sm:text-4xl"
      >
        {collection.title}
      </h2>

      {collection.category && (
        <p className="mt-3 break-words text-xs leading-5 text-[#827b6c]">
          {collection.category}
        </p>
      )}

      {collection.description && (
        <div className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[#5b574d] sm:text-[15px] sm:leading-8">
          {collection.description}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#cfc4b2] pt-5">
        <span className="inline-flex items-center gap-2 text-xs text-[#655f53]">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-[#777e6a]"
          />

          Private Collection
        </span>

        <span className="text-xs text-[#827b6c]">
          {venueCount === 0
            ? 'Open starting point'
            : `${venueCount} suggested ${
                venueCount === 1
                  ? 'place'
                  : 'places'
              }`}
        </span>
      </div>

      {showPlaces &&
        venueCount > 0 && (
          <div className="mt-6 border-t border-[#cfc4b2] pt-6">
            <h3 className={EYEBROW_CLASS}>
              Your starting places
            </h3>

            <ol className="mt-3 divide-y divide-[#d5cbbb]">
              {collection.suggestedVenues.map(
                (venue, index) => (
                  <li
                    key={venue.id}
                    className="flex items-start gap-4 py-4"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-1.5 shrink-0 font-mono text-[11px] tabular-nums text-[#968c7b]"
                    >
                      {String(
                        index + 1
                      ).padStart(2, '0')}
                    </span>

                    <div className="min-w-0">
                      <p className="break-words font-serif text-xl leading-7 text-[#39382f]">
                        {venue.name}
                      </p>

                      {venue.category && (
                        <p className="mt-1 break-words text-xs leading-5 text-[#827b6c]">
                          {venue.category}
                        </p>
                      )}
                    </div>
                  </li>
                )
              )}
            </ol>

            <p className="mt-3 text-xs leading-6 text-[#827b6c]">
              You can change, remove or add places
              once the Collection belongs to you.
            </p>
          </div>
        )}
    </section>
  )
}

/* =========================================================
 * Authentication
 * ======================================================= */

function InvitationAuthentication({
  preview,
  recovery = false,
  feedback,
}: {
  preview?:
    InvitationRecipientPreview

  recovery?:
    boolean

  feedback:
    ContinuationFeedback | null
}) {
  return (
    <ContinuationShell>
      <div className="pt-10 sm:pt-14">
        {preview && (
          <div className="mb-8">
            <BackToCorrespondenceAction />
          </div>
        )}

        <ContinuationHeading
          eyebrow={
            recovery
              ? 'Your invitation'
              : 'Make it yours'
          }

          title={
            recovery
              ? 'Return to your Collection.'
              : 'A place for your perspective.'
          }

          description={
            recovery
              ? 'Continue using the Roam account associated with your original invitation.'
              : 'Establish your Roam account to make this Collection your own. Your perspective, your places and what you choose to share remain yours.'
          }
        />

        <div className="mt-10 grid items-start gap-8 sm:mt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          {preview ? (
            <div className="space-y-5">
              <CollectionSummary
                preview={preview}
              />

              <p className="px-1 text-xs leading-6 text-[#827b6c]">
                Use the email address associated
                with your original invitation.
                Nothing is published by creating
                or signing into your account.
              </p>
            </div>
          ) : (
            <div className="space-y-4 border border-[#d1c6b5] bg-[#e9e1d3] p-6">
              <p className={EYEBROW_CLASS}>
                Private correspondence
              </p>

              <h2 className="font-serif text-2xl leading-8 text-[#39382f]">
                Your perspective remains yours.
              </h2>

              <p className="text-sm leading-7 text-[#655f53]">
                We need to verify your account
                before retrieving the Collection
                associated with this invitation.
              </p>
            </div>
          )}

          <section
            aria-label="Roam account access"
            className="min-w-0 border border-[#d1c6b5] bg-[#faf7f1] p-5 sm:p-7"
          >
            <ContinuationNotice
              feedback={feedback}
            />

            <div className="mb-6">
              <p className={EYEBROW_CLASS}>
                Your Roam account
              </p>

              <p className="mt-3 text-sm leading-7 text-[#655f53]">
                Already part of Roam? Sign in.
                Otherwise, you can create an account
                using your invitation email.
              </p>
            </div>

            <RoamAuthForm
              mode="contextual"

              title="Continue to Roam"

              submitLabel="Continue"

              postAuthPath={
                INVITATION_ROUTES.continue
              }

              passwordResetPath={
                INVITATION_ROUTES.passwordRecoveryContinuation()
              }

              className="w-full"
            />

            <div className="mt-6 border-t border-[#d1c6b5] pt-5">
              <p className="text-xs leading-6 text-[#827b6c]">
                If email confirmation is required,
                verify your address and return to
                your original private invitation
                link to continue.
              </p>
            </div>
          </section>
        </div>
      </div>
    </ContinuationShell>
  )
}

/* =========================================================
 * Explicit ownership confirmation
 * ======================================================= */

function CollectionClaimConfirmation({
  preview,
  confirmation,
  feedback,
}: {
  preview:
    InvitationRecipientPreview

  confirmation:
    InvitationClaimConfirmation

  feedback:
    ContinuationFeedback | null
}) {
  // Bind the server-resolved recipient and continuation
  // revision rather than accepting them as editable fields.
  const claimAction =
    claimInvitationAction.bind(
      null,

      confirmation
    )

  return (
    <ContinuationShell>
      <div className="pt-10 sm:pt-14">
        <div className="mb-8">
          <BackToCorrespondenceAction />
        </div>

        <ContinuationHeading
          eyebrow="Make it yours"

          title="The perspective is yours."

          description="Your account is ready. Establish ownership of your private Collection and begin shaping it around the way you experience the city."
        />

        <div className="mt-9">
          <ContinuationNotice
            feedback={feedback}
          />

          <CollectionSummary
            preview={preview}
            showPlaces
          />
        </div>

        <section
          aria-labelledby="ownership-confirmation-heading"
          className="mt-10 border-t border-[#d1c6b5] pt-9 sm:mt-12"
        >
          <p className={EYEBROW_CLASS}>
            A beginning, on your terms
          </p>

          <h2
            id="ownership-confirmation-heading"
            className="mt-4 font-serif text-3xl font-normal leading-tight tracking-[-0.025em] text-[#30352c]"
          >
            Make this Collection your own.
          </h2>

          <p className="mt-4 max-w-[570px] text-[15px] leading-8 text-[#655f53]">
            Accepting your invitation creates a
            private Collection under your Roam
            account. You can revisit the creative
            premise, change the title and introduce
            the places that reflect your perspective.
          </p>

          <div className="mt-7 space-y-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-1 text-sm text-[#777e6a]"
              >
                ✓
              </span>

              <div>
                <p className="text-sm font-medium text-[#39382f]">
                  Private from the beginning
                </p>

                <p className="mt-1 text-xs leading-6 text-[#827b6c]">
                  Nothing is published automatically.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-1 text-sm text-[#777e6a]"
              >
                ✓
              </span>

              <div>
                <p className="text-sm font-medium text-[#39382f]">
                  Entirely yours to reinterpret
                </p>

                <p className="mt-1 text-xs leading-6 text-[#827b6c]">
                  Edit your Collection and its places
                  whenever you choose.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-1 text-sm text-[#777e6a]"
              >
                ✓
              </span>

              <div>
                <p className="text-sm font-medium text-[#39382f]">
                  No obligation to publish
                </p>

                <p className="mt-1 text-xs leading-6 text-[#827b6c]">
                  Sharing your perspective publicly
                  remains a separate decision.
                </p>
              </div>
            </div>
          </div>

          <form
            action={claimAction}
            className="mt-9 space-y-6"
          >
            <div className="border border-[#cfc4b2] bg-[#e9e1d3]/60 p-4 sm:p-5">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  name="confirm"
                  value="true"
                  required
                  aria-describedby="claim-confirmation-description"
                  className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[#30352c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f] focus-visible:ring-offset-2"
                />

                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-6 text-[#39382f]">
                    I would like to make this
                    Collection my own.
                  </span>

                  <span
                    id="claim-confirmation-description"
                    className="mt-1 block text-xs leading-6 text-[#716a5d]"
                  >
                    This establishes ownership of
                    one private Collection under
                    your current Roam account.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
              <ClaimSubmitButton
                className={PRIMARY_ACTION_CLASS}
              />

              <a
                href={
                  INVITATION_ROUTES.welcome
                }
                referrerPolicy="no-referrer"
                className={SECONDARY_ACTION_CLASS}
              >
                Not just yet
              </a>
            </div>
          </form>

          <p className="mt-5 max-w-[530px] text-xs leading-6 text-[#827b6c]">
            Once accepted, you will continue
            directly to your Collection editor.
            You do not need to publish anything
            or activate Creator Mode to begin.
          </p>

          <div className="mt-9 border-t border-[#d1c6b5] pt-6">
            <p className="mb-3 text-xs leading-6 text-[#827b6c]">
              Need to continue using another account?
            </p>

            <SwitchAccountAction />
          </div>
        </section>
      </div>
    </ContinuationShell>
  )
}

async function ReadyToClaim({
  preview,
  initialContext,
  feedback,
}: {
  preview:
    InvitationRecipientPreview

  initialContext:
    InvitationContinuationContext

  feedback:
    ContinuationFeedback | null
}) {
  try {
    const confirmation =
      await prepareInvitationClaimConfirmation()

    if (
      !matchesInvitationContinuationContext(
        initialContext,

        confirmation.expectedContext
      )
    ) {
      return (
        <ContinuationMessage
          eyebrow="Private correspondence"

          title="Review your invitation again."

          description="Your private invitation session has changed since the correspondence was retrieved."

          supportingText="Return to your original correspondence before establishing Collection ownership."

          actions={
            <a
              href={
                INVITATION_ROUTES.welcome
              }
              referrerPolicy="no-referrer"
              className={PRIMARY_ACTION_CLASS}
            >
              Review correspondence
            </a>
          }
        />
      )
    }

    return (
      <CollectionClaimConfirmation
        preview={preview}
        confirmation={confirmation}
        feedback={feedback}
      />
    )
  } catch {
    return (
      <ContinuationMessage
        eyebrow="Private correspondence"

        title="One moment before we begin."

        description="We couldn’t prepare the ownership confirmation for your current invitation."

        supportingText="Continue again to retrieve the latest invitation and account eligibility state. No Collection has been created by this page."

        actions={
          <>
            <RetryContinuationAction
              label="Continue again"
            />

            <BackToCorrespondenceAction />
          </>
        }
      />
    )
  }
}

/* =========================================================
 * Recipient eligibility presentations
 * ======================================================= */

function ContinuationMessage({
  eyebrow,
  title,
  description,
  supportingText,
  actions,
  feedback = null,
}: {
  eyebrow:
    string

  title:
    string

  description:
    string

  supportingText?:
    string

  actions?:
    ReactNode

  feedback?:
    ContinuationFeedback | null
}) {
  return (
    <ContinuationShell>
      <section className="max-w-[650px] pb-8 pt-16 sm:pb-12 sm:pt-24">
        <ContinuationNotice
          feedback={feedback}
        />

        <ContinuationHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
        />

        {supportingText && (
          <p className="mt-5 max-w-[570px] text-sm leading-7 text-[#827b6c]">
            {supportingText}
          </p>
        )}

        {actions && (
          <div className="mt-9 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
            {actions}
          </div>
        )}
      </section>
    </ContinuationShell>
  )
}

function EmailConfirmationRequired({
  feedback,
}: {
  feedback:
    ContinuationFeedback | null
}) {
  return (
    <ContinuationMessage
      eyebrow="Confirm your account"

      title="One small step before continuing."

      description="Confirm your email address before establishing ownership of your Collection."

      supportingText="Check your inbox for your Roam confirmation email. Once your address has been verified, return to your original private invitation link or continue again below."

      feedback={feedback}

      actions={
        <>
          <RetryContinuationAction
            label="I’ve confirmed my email"
          />

          <SwitchAccountAction />
        </>
      }
    />
  )
}

function RecipientIdentityMismatch({
  feedback,
}: {
  feedback:
    ContinuationFeedback | null
}) {
  return (
    <ContinuationMessage
      eyebrow="Private correspondence"

      title="This invitation is personal."

      description="The account you are currently using does not match the recipient associated with this invitation."

      supportingText="Continue using the account associated with your original invitation email. If you believe the invitation was addressed incorrectly, contact the person who invited you."

      feedback={feedback}

      actions={
        <>
          <SwitchAccountAction />

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function LegalAcceptanceRequired() {
  return (
    <ContinuationMessage
      eyebrow="Before continuing"

      title="A shared understanding."

      description="Before making this Collection your own, review and accept Roam’s current policies."

      supportingText="Once completed, you will return to your private invitation. Accepting Roam’s policies does not establish Collection ownership or publish anything."

      actions={
        <>
          <a
            href={
              INVITATION_ROUTES.legalContinuation()
            }
            referrerPolicy="no-referrer"
            className={PRIMARY_ACTION_CLASS}
          >
            Review Roam’s policies

            <span
              aria-hidden="true"
              className="ml-5"
            >
              →
            </span>
          </a>

          <BackToCorrespondenceAction />
        </>
      }
    />
  )
}

/* =========================================================
 * Historical claim recovery
 * ======================================================= */

function AlreadyClaimed({
  collectionId,
}: {
  collectionId:
    string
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
            referrerPolicy="no-referrer"
            className={PRIMARY_ACTION_CLASS}
          >
            Return to your Collection

            <span
              aria-hidden="true"
              className="ml-5"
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

      description="This invitation has already been accepted, but its original Collection is no longer available."

      supportingText="Your original invitation cannot establish ownership of a second Collection. You can continue exploring Roam and create another Collection independently."

      actions={
        <>
          <a
            href={
              INVITATION_ROUTES.collections
            }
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

/* =========================================================
 * Unavailable invitation states
 * ======================================================= */

function TemporarilyUnavailable() {
  return (
    <ContinuationMessage
      eyebrow="Private correspondence"

      title="We couldn’t continue your invitation."

      description="Your private invitation is temporarily unavailable."

      supportingText="Try continuing again, or reopen the original invitation link you received. Opening an invitation does not automatically establish Collection ownership."

      actions={
        <>
          <RetryContinuationAction />

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function UnavailableInvitation({
  reason,
  feedback,
}: {
  reason:
    UnavailableReason

  feedback:
    ContinuationFeedback | null
}) {
  switch (reason) {
    case 'temporarily_unavailable':
      return (
        <TemporarilyUnavailable />
      )

    case 'context_expired':
      return (
        <ContinuationMessage
          eyebrow="Private correspondence"

          title="Return to your original invitation."

          description="Your private invitation session has ended."

          supportingText="Reopen the original link you received to establish a new private session. You can continue using your existing Roam account."

          actions={
            <ExploreRoamAction />
          }
        />
      )

    case 'recipient_mismatch':
      return (
        <RecipientIdentityMismatch
          feedback={feedback}
        />
      )

    case 'account_unavailable':
      return (
        <ContinuationMessage
          eyebrow="Your Roam account"

          title="We couldn’t verify your account."

          description="Your current Roam account is unable to continue with this invitation."

          supportingText="Try the account associated with your original invitation email. If you believe this is unexpected, contact the person who invited you."

          actions={
            <>
              <SwitchAccountAction />

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'inventory_unavailable':
      return (
        <ContinuationMessage
          eyebrow="Before we begin"

          title="A moment before we continue."

          description="The proposed Collection is no longer available in its original form."

          supportingText="Contact the person who invited you so they can review the correspondence and its proposed places. No replacement Collection will be created automatically."

          actions={
            <>
              <BackToCorrespondenceAction />

              <ExploreRoamAction />
            </>
          }
        />
      )

    case 'invitation_unavailable':
    default:
      return (
        <ContinuationMessage
          eyebrow="Private correspondence"

          title="This invitation is unavailable."

          description="We couldn’t retrieve the private invitation needed to continue."

          supportingText="Return to the original link you received. If it is no longer available, contact the person who invited you to confirm that you have the current link."

          actions={
            <ExploreRoamAction />
          }
        />
      )
  }
}

/* =========================================================
 * Authoritative recipient state projection
 * ======================================================= */

function renderContinuationPage(
  page:
    InvitationRecipientPageState,

  initialContext:
    InvitationContinuationContext,

  feedback:
    ContinuationFeedback | null
): ReactNode {
  switch (page.state) {
    case 'correspondence':
    case 'authentication_required':
      return (
        <InvitationAuthentication
          preview={page.preview}
          feedback={feedback}
        />
      )

    case 'ready_to_claim':
      return (
        <ReadyToClaim
          preview={page.preview}
          initialContext={initialContext}
          feedback={feedback}
        />
      )

    case 'email_confirmation_required':
      return (
        <EmailConfirmationRequired
          feedback={feedback}
        />
      )

    case 'identity_mismatch':
      return (
        <RecipientIdentityMismatch
          feedback={feedback}
        />
      )

    case 'legal_acceptance_required':
      return (
        <LegalAcceptanceRequired />
      )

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
          reason={page.reason}
          feedback={feedback}
        />
      )

    default:
      return (
        <TemporarilyUnavailable />
      )
  }
}

/* =========================================================
 * Invitation continuation page
 * ======================================================= */

export default async function InvitationContinuePage({
  searchParams,
}: PageProps) {
  try {
    const parameters =
      await searchParams

    const feedback =
      getContinuationFeedback(
        parameters.state
      )

    const contextResult =
      await readInvitationContinuationContext()

    if (contextResult.ok === false) {
      return (
        <UnavailableInvitation
          reason={
            contextResult.reason === 'expired'
              ? 'context_expired'
              : 'invitation_unavailable'
          }
          feedback={null}
        />
      )
    }

    const resolution =
      await resolveInvitationRecipientPage(
        'continue'
      )

    if (
      resolution.kind ===
      'authentication_required_for_recovery'
    ) {
      return (
        <InvitationAuthentication
          recovery
          feedback={feedback}
        />
      )
    }

    // Query parameters provide presentation feedback only.
    // The resolver determines every authorization state.
    return renderContinuationPage(
      resolution.page,

      contextResult.context,

      feedback
    )
  } catch {
    console.error(
      '[invitations/continue] Recipient continuation could not be resolved.'
    )

    return (
      <TemporarilyUnavailable />
    )
  }
}