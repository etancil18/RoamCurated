// app/invitations/welcome/page.tsx

import 'server-only'

import type {
  Metadata,
} from 'next'

import type {
  ReactNode,
} from 'react'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  resolveInvitationRecipientPage,
} from '@/lib/invitations/resolveInvitation.server'

import type {
  InvitationRecipientPageState,
  InvitationRecipientPreview,
  InvitationVenuePreview,
} from '@/lib/invitations/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title: 'A personal invitation | Roam',

  description:
    'Private correspondence from Roam.',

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

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center border border-[#30352c] bg-[#30352c] px-7 py-3.5 text-sm font-medium tracking-[0.015em] text-[#f7f2e9] transition hover:border-[#444a3e] hover:bg-[#444a3e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f] focus-visible:ring-offset-4 focus-visible:ring-offset-[#f2ede4] sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center border border-[#bdb3a2] px-7 py-3.5 text-sm font-medium text-[#514e44] transition hover:border-[#827b6c] hover:bg-[#e9e1d3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#696e5f] focus-visible:ring-offset-4 focus-visible:ring-offset-[#f2ede4] sm:w-auto'

const EYEBROW_CLASS =
  'text-[10px] font-medium uppercase tracking-[0.2em] text-[#827b6c]'

const INVITATION_HOME_PATH =
  '/'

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

function formatInvitationExpiration(
  value: string
): string | null {
  const normalized =
    value
      .replace(' ', 'T')
      .replace(
        /([+-]\d{2})$/,
        '$1:00'
      )
      .replace(
        /([+-]\d{2})(\d{2})$/,
        '$1:$2'
      )

  const date =
    new Date(normalized)

  if (
    !Number.isFinite(
      date.getTime()
    )
  ) {
    return null
  }

  return new Intl.DateTimeFormat(
    'en-US',
    {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }
  ).format(date)
}

function isTemporaryFailurePresentation(
  value: string | string[] | undefined
): boolean {
  return (
    typeof value === 'string' &&
    value === 'temporarily_unavailable'
  )
}

/* =========================================================
 * Invitation presentation shell
 * ======================================================= */

function InvitationShell({
  children,
}: {
  children: ReactNode
}) {
  return (
    <section
      aria-label="Private Roam correspondence"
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

/* =========================================================
 * Editorial correspondence
 * ======================================================= */

function SuggestedPlaces({
  venues,
}: {
  venues:
    InvitationVenuePreview[]
}) {
  if (venues.length === 0) {
    return null
  }

  return (
    <section
      aria-labelledby="suggested-places-heading"
      className="mt-9 border-t border-[#cfc4b2] pt-7"
    >
      <h3
        id="suggested-places-heading"
        className={EYEBROW_CLASS}
      >
        A few places to begin
      </h3>

      <p className="mt-3 max-w-xl text-sm leading-7 text-[#655f53]">
        A starting point, rather than a prescribed
        selection. Keep what resonates and make
        the rest your own.
      </p>

      <ol className="mt-5 divide-y divide-[#d5cbbb]">
        {venues.map(
          (venue, index) => (
            <li
              key={venue.id}
              className="flex items-start gap-4 py-5 sm:gap-6"
            >
              <span
                aria-hidden="true"
                className="mt-1.5 shrink-0 font-mono text-[11px] tabular-nums text-[#968c7b]"
              >
                {String(
                  index + 1
                ).padStart(2, '0')}
              </span>

              <div className="min-w-0 flex-1">
                <h4 className="break-words font-serif text-xl leading-7 text-[#39382f] sm:text-2xl">
                  {venue.name}
                </h4>

                {venue.category && (
                  <p className="mt-1 break-words text-xs leading-5 text-[#827b6c]">
                    {venue.category}
                  </p>
                )}

                {venue.description && (
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-[#655f53]">
                    {venue.description}
                  </p>
                )}
              </div>
            </li>
          )
        )}
      </ol>
    </section>
  )
}

function ProposedCollection({
  collection,
}: {
  collection:
    InvitationRecipientPreview['collection']
}) {
  const cityLabel =
    getCityLabel(
      collection.city
    )

  return (
    <section
      aria-labelledby="proposed-collection-heading"
      className="border border-[#d1c6b5] bg-[#e9e1d3] px-6 py-8 sm:px-10 sm:py-10"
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
        id="proposed-collection-heading"
        className="mt-6 break-words font-serif text-3xl font-normal leading-[1.15] tracking-[-0.035em] text-[#39382f] sm:text-4xl lg:text-5xl"
      >
        {collection.title}
      </h2>

      {collection.category && (
        <p className="mt-3 break-words text-xs leading-5 text-[#827b6c]">
          {collection.category}
        </p>
      )}

      {collection.description && (
        <div className="mt-6 whitespace-pre-wrap break-words text-[15px] leading-8 text-[#5b574d]">
          {collection.description}
        </div>
      )}

      <SuggestedPlaces
        venues={
          collection.suggestedVenues
        }
      />
    </section>
  )
}

function PrivateCorrespondence({
  preview,
}: {
  preview:
    InvitationRecipientPreview
}) {
  const expiration =
    formatInvitationExpiration(
      preview.expiresAt
    )

  return (
    <InvitationShell>
      <article>
        <header className="border-b border-[#d1c6b5] pb-10 pt-14 sm:pb-12 sm:pt-20">
          <p className={EYEBROW_CLASS}>
            A personal invitation
          </p>

          <h1 className="mt-5 max-w-[650px] font-serif text-[clamp(2.9rem,7vw,4.9rem)] font-normal leading-[1.06] tracking-[-0.045em] text-[#30352c]">
            A city, through your eyes.
          </h1>
        </header>

        <section
          aria-label="Personal correspondence"
          className="py-10 sm:py-14"
        >
          <p className="break-words font-serif text-2xl leading-9 text-[#39382f]">
            Dear {preview.recipientName},
          </p>

          <div className="mt-6 whitespace-pre-wrap break-words text-[16px] leading-8 text-[#49473f] sm:text-[17px] sm:leading-9">
            {preview.personalNote}
          </div>
        </section>

        <section
          aria-labelledby="creative-premise-heading"
          className="border-t border-[#d1c6b5] py-10 sm:py-12"
        >
          <h2
            id="creative-premise-heading"
            className={EYEBROW_CLASS}
          >
            An idea to explore
          </h2>

          <div className="mt-5 whitespace-pre-wrap break-words font-serif text-[24px] leading-[1.5] tracking-[-0.015em] text-[#39382f] sm:text-[28px]">
            {preview.creativePremise}
          </div>
        </section>

        <ProposedCollection
          collection={
            preview.collection
          }
        />

        <section
          aria-labelledby="invitation-continuation-heading"
          className="pt-12 sm:pt-14"
        >
          <h2
            id="invitation-continuation-heading"
            className="font-serif text-3xl font-normal leading-tight tracking-[-0.025em] text-[#30352c] sm:text-4xl"
          >
            The perspective is yours.
          </h2>

          <p className="mt-4 max-w-xl text-[15px] leading-8 text-[#655f53]">
            This is a beginning, not a finished Collection.
            Reinterpret it, introduce your own places
            and shape it around how you experience
            the city.
          </p>

          <div className="mt-8">
            <a
              href={
                INVITATION_ROUTES.continue
              }
              referrerPolicy="no-referrer"
              className={PRIMARY_ACTION_CLASS}
            >
              Make it yours

              <span
                aria-hidden="true"
                className="ml-5 text-base"
              >
                →
              </span>
            </a>
          </div>

          <p className="mt-5 max-w-lg text-xs leading-6 text-[#827b6c]">
            Your Collection will begin privately.
            Nothing is published until you choose
            to share it.
          </p>

          {expiration && (
            <p className="mt-4 text-[11px] leading-5 text-[#938a7a]">
              Invitation available until{' '}
              {expiration}.
            </p>
          )}
        </section>
      </article>
    </InvitationShell>
  )
}

/* =========================================================
 * Recipient continuation states
 * ======================================================= */

function InvitationMessage({
  eyebrow,
  title,
  description,
  supportingText,
  actions,
}: {
  eyebrow: string

  title: string

  description: string

  supportingText?: string

  actions?: ReactNode
}) {
  return (
    <InvitationShell>
      <section
        aria-labelledby="invitation-state-heading"
        className="max-w-[620px] pb-8 pt-16 sm:pb-12 sm:pt-24"
      >
        <p className={EYEBROW_CLASS}>
          {eyebrow}
        </p>

        <h1
          id="invitation-state-heading"
          className="mt-5 break-words font-serif text-4xl font-normal leading-[1.15] tracking-[-0.035em] text-[#30352c] sm:text-5xl"
        >
          {title}
        </h1>

        <p className="mt-6 text-[16px] leading-8 text-[#49473f]">
          {description}
        </p>

        {supportingText && (
          <p className="mt-4 text-sm leading-7 text-[#827b6c]">
            {supportingText}
          </p>
        )}

        {actions && (
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {actions}
          </div>
        )}
      </section>
    </InvitationShell>
  )
}

function ExploreRoamAction() {
  return (
    <a
      href={INVITATION_HOME_PATH}
      referrerPolicy="no-referrer"
      className={SECONDARY_ACTION_CLASS}
    >
      Explore Roam
    </a>
  )
}

function ContinueInvitationAction({
  label = 'Continue',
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

function AuthenticationRequiredForRecovery() {
  return (
    <InvitationMessage
      eyebrow="Private correspondence"

      title="Continue with your Roam account."

      description="Sign in using the account associated with this invitation to continue."

      supportingText="Your personal correspondence and Collection ownership remain protected."

      actions={
        <>
          <ContinueInvitationAction
            label="Continue securely"
          />

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function EmailConfirmationRequired() {
  return (
    <InvitationMessage
      eyebrow="Confirm your account"

      title="One small step before continuing."

      description="Confirm your email address before making this Collection your own."

      supportingText="If you recently created a Roam account, check your inbox for the confirmation email. Once your address is verified, return to your original invitation link."

      actions={
        <>
          <ContinueInvitationAction
            label="Continue"
          />

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function RecipientIdentityMismatch() {
  return (
    <InvitationMessage
      eyebrow="Private correspondence"

      title="This invitation is personal."

      description="The Roam account you are currently using does not match the recipient associated with this invitation."

      supportingText="Continue using the account associated with your original invitation email. If you believe the invitation was addressed incorrectly, contact the person who invited you."

      actions={
        <>
          <ContinueInvitationAction
            label="Continue to account options"
          />

          <ExploreRoamAction />
        </>
      }
    />
  )
}

function LegalAcceptanceRequired() {
  return (
    <InvitationMessage
      eyebrow="Before continuing"

      title="A shared understanding."

      description="Before establishing ownership of your Collection, review and accept Roam’s current policies."

      supportingText="Once completed, you can return to your invitation and continue where you left off."

      actions={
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
      }
    />
  )
}

function AlreadyClaimed({
  collectionId,
}: {
  collectionId: string
}) {
  const collectionEditorPath =
    INVITATION_ROUTES.editCollection(
      collectionId
    )

  return (
    <InvitationMessage
      eyebrow="Your Collection"

      title="The perspective is already yours."

      description="You have already accepted this invitation and established ownership of your Collection."

      supportingText="Return to your Collection whenever you are ready to continue shaping it."

      actions={
        <>
          <a
            href={collectionEditorPath}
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
    <InvitationMessage
      eyebrow="Your invitation"

      title="A different beginning."

      description="This invitation has already been accepted, but its original Collection is no longer available."

      supportingText="Your original invitation cannot create a second Collection. You can continue exploring Roam and prepare a new Collection independently."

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
 * Unavailable invitation presentation
 * ======================================================= */

function TemporarilyUnavailable() {
  return (
    <InvitationMessage
      eyebrow="Private correspondence"

      title="We couldn’t open your invitation."

      description="Your private correspondence is temporarily unavailable."

      supportingText="Please reopen your original invitation link in a little while. Opening it again will not create a duplicate Collection or redeem the invitation automatically."

      actions={
        <ExploreRoamAction />
      }
    />
  )
}

function UnavailableInvitation({
  reason,
}: {
  reason:
    UnavailableReason
}) {
  switch (reason) {
    case 'temporarily_unavailable':
      return (
        <TemporarilyUnavailable />
      )

    case 'context_expired':
      return (
        <InvitationMessage
          eyebrow="Private correspondence"

          title="Return to your original invitation."

          description="Your private invitation session has ended."

          supportingText="Reopen the original link you received to establish a new private session."

          actions={
            <ExploreRoamAction />
          }
        />
      )

    case 'account_unavailable':
      return (
        <InvitationMessage
          eyebrow="Private correspondence"

          title="We couldn’t verify your account."

          description="Your Roam account is currently unable to continue with this invitation."

          supportingText="If you believe this is unexpected, contact the person who invited you."

          actions={
            <ExploreRoamAction />
          }
        />
      )

    case 'recipient_mismatch':
      return (
        <RecipientIdentityMismatch />
      )

    case 'inventory_unavailable':
      return (
        <InvitationMessage
          eyebrow="Private correspondence"

          title="A moment before we begin."

          description="The proposed Collection is no longer available in its original form."

          supportingText="Contact the person who invited you so they can review the invitation and its proposed places."

          actions={
            <ExploreRoamAction />
          }
        />
      )

    case 'invitation_unavailable':
    default:
      return (
        <InvitationMessage
          eyebrow="Private correspondence"

          title="This invitation is unavailable."

          description="We couldn’t open the private correspondence associated with this link."

          supportingText="If you received a personal invitation to Roam, contact the person who invited you to confirm that you have the current link."

          actions={
            <ExploreRoamAction />
          }
        />
      )
  }
}

/* =========================================================
 * Recipient state projection
 * ======================================================= */

function renderRecipientPage(
  page: InvitationRecipientPageState
): ReactNode {
  switch (page.state) {
    case 'correspondence':
    case 'authentication_required':
    case 'ready_to_claim':
      return (
        <PrivateCorrespondence
          preview={page.preview}
        />
      )

    case 'email_confirmation_required':
      return (
        <EmailConfirmationRequired />
      )

    case 'identity_mismatch':
      return (
        <RecipientIdentityMismatch />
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
        />
      )

    default:
      return (
        <TemporarilyUnavailable />
      )
  }
}

/* =========================================================
 * Private correspondence page
 * ======================================================= */

export default async function InvitationWelcomePage({
  searchParams,
}: PageProps) {
  const parameters =
    await searchParams

  try {
    const resolution =
      await resolveInvitationRecipientPage(
        'welcome'
      )

    if (
      resolution.kind ===
      'authentication_required_for_recovery'
    ) {
      return (
        <AuthenticationRequiredForRecovery />
      )
    }

    const {
      page,
    } = resolution

    // The query parameter may select failure presentation,
    // but must never override a successfully resolved context.
    if (
      page.state === 'unavailable' &&

      isTemporaryFailurePresentation(
        parameters.state
      )
    ) {
      return (
        <TemporarilyUnavailable />
      )
    }

    return renderRecipientPage(
      page
    )
  } catch {
    console.error(
      '[invitations/welcome] Recipient presentation could not be resolved.'
    )

    return (
      <TemporarilyUnavailable />
    )
  }
}