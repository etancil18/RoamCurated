import type {
  Metadata,
} from 'next'

import Link from 'next/link'

import {
  redirect,
} from 'next/navigation'

import CreatorModeForm from '@/components/profile/creator/CreatorModeForm'

import CreatorKnowledgeAnswersEditor from '@/components/profile/creator/CreatorKnowledgeAnswersEditor'

import SignaturePlacesEditor from '@/components/profile/signaturePlaces/SignaturePlacesEditor'

import {
  CreatorSettingsLoadError,
  getCreatorSettings,
} from '@/lib/creator/getCreatorSettings'

import {
  CREATOR_ROUTES,
} from '@/lib/creator/constants'

import {
  CreatorOnboardingLoadError,
  getPrivateCreatorOnboarding,
} from '@/lib/creator-onboarding/getCreatorOnboarding'

import {
  getOwnSignaturePlaces,
  SignaturePlacesLoadError,
  type OwnSignaturePlacesData,
} from '@/lib/profile/signaturePlaces/queries'

import {
  createServerClient,
} from '@/lib/supabase/server'

import type {
  CreatorOnboardingState,
} from '@/lib/creator-onboarding/types'

export const dynamic =
  'force-dynamic'

export const metadata: Metadata = {
  title:
    'Creator Mode | Roam',

  description:
    'Build and manage your Roam creator profile, social links, collaboration availability, public exploration map, and collections.',

  robots: {
    index:
      false,

    follow:
      false,
  },
}

/* =========================================================
 * Creator workspace visual system
 *
 * Mobile-first, Collection-led creator experience.
 * Inactive creators receive a focused activation journey.
 * Active creators receive a creative workspace rather
 * than an extended onboarding questionnaire.
 *
 * Presentation only.
 * ======================================================= */

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-[50px] w-full items-center justify-center gap-3 rounded-full bg-[#e1bd99] px-6 py-3 text-sm font-semibold text-[#171512] transition-colors hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-white/15 px-5 py-3 text-sm font-medium text-[#e0dcd5] transition-colors hover:border-white/30 hover:bg-white/[0.04] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] sm:w-auto'

const TEXT_ACTION_CLASS =
  'inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-[#bdb9b2] transition-colors hover:text-[#f5f3ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]'

const DISCLOSURE_ACTION_CLASS =
  'flex min-h-[72px] cursor-pointer list-none items-center justify-between gap-4 rounded-sm px-5 py-4 transition-colors hover:bg-white/[0.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#d2ab86] sm:px-6 [&::-webkit-details-marker]:hidden'

type LoadedCreatorSettings =
  NonNullable<
    Awaited<
      ReturnType<
        typeof getCreatorSettings
      >
    >
  >

/* =========================================================
 * Page
 * ======================================================= */

export default async function CreatorSettingsPage() {
  let settings:
    Awaited<
      ReturnType<
        typeof getCreatorSettings
      >
    >

  try {
    settings =
      await getCreatorSettings()
  } catch (error) {
    if (
      error instanceof
      CreatorSettingsLoadError
    ) {
      console.error(
        '[app/profile/creator/page] Creator settings failed to load:',
        {
          code:
            error.code,

          message:
            error.message,
        }
      )

      return (
        <CreatorSettingsLoadFailure
          message={
            error.message
          }
        />
      )
    }

    throw error
  }

  if (!settings) {
    redirect(
      `/login?next=${encodeURIComponent(
        CREATOR_ROUTES.settings
      )}`
    )
  }

  const {
    userId,
    baseProfile,
  } =
    settings

  let creatorOnboarding:
    CreatorOnboardingState | null =
      null

  try {
    const supabase =
      await createServerClient()

    creatorOnboarding =
      await getPrivateCreatorOnboarding({
        supabase,
        creatorUserId:
          userId,
      })
  } catch (error) {
    if (
      error instanceof
      CreatorOnboardingLoadError
    ) {
      console.error(
        '[app/profile/creator/page] Creator knowledge failed to load:',
        {
          code:
            error.code,

          message:
            error.message,
        }
      )
    } else {
      console.error(
        '[app/profile/creator/page] Unexpected creator knowledge load failure:',
        error
      )
    }
  }

  /* =======================================================
   * Signature places
   *
   * Independent of Creator Mode activation and
   * creator knowledge state.
   *
   * A failed load must never be interpreted as an
   * empty list of saved selections.
   * ===================================================== */

  let signaturePlaces:
    OwnSignaturePlacesData | null =
      null

  try {
    const supabase =
      await createServerClient()

    signaturePlaces =
      await getOwnSignaturePlaces({
        supabase,
      })
  } catch (error) {
    if (
      error instanceof
      SignaturePlacesLoadError
    ) {
      console.error(
        '[app/profile/creator/page] Signature places failed to load:',
        {
          code:
            error.code,

          message:
            error.message,
        }
      )
    } else {
      console.error(
        '[app/profile/creator/page] Unexpected signature places load failure:',
        error
      )
    }
  }

  const creatorModeEnabled =
    baseProfile
      .creator_mode_enabled ===
    true

  /**
   * Fail closed.
   *
   * The exploration map is considered public only when
   * both Creator Mode and the explicit map opt-in are
   * enabled.
   */

  const showPublicExplorationMap =
    creatorModeEnabled &&
    baseProfile
      .show_public_exploration_map ===
      true

  const publicProfileHref =
    baseProfile.username
      ? CREATOR_ROUTES
          .publicProfile(
            baseProfile.username
          )
      : null

  /*
   * Profile readiness is no longer represented through
   * an artificial completion score.
   *
   * Social links, supporting profile details and
   * reputation activity are not treated as additional
   * Creator Mode activation requirements.
   *
   * The former reputation lookup was used only by that
   * removed presentation-level readiness checklist.
   */

  return (
    <main className="relative min-h-[100svh] w-full overflow-x-clip bg-[#101113] text-[#f5f3ef]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden"
      >
        <div className="absolute -left-48 -top-72 h-[36rem] w-[36rem] rounded-full bg-[#d2ab86]/[0.025] blur-[120px]" />
      </div>

      <div
        className={[
          'relative mx-auto w-full min-w-0 px-5 pb-[calc(env(safe-area-inset-bottom)+3rem)] pt-[calc(4rem+env(safe-area-inset-top)+1rem)] sm:px-8 sm:pb-16 sm:pt-[calc(4rem+env(safe-area-inset-top)+2rem)]',

          creatorModeEnabled
            ? 'max-w-[1000px]'
            : 'max-w-[680px]',
        ].join(' ')}
      >
        <CreatorSettingsHeader
          creatorModeEnabled={
            creatorModeEnabled
          }
          showPublicExplorationMap={
            showPublicExplorationMap
          }
          publicProfileHref={
            publicProfileHref
          }
          username={
            baseProfile.username
          }
        />

        {creatorModeEnabled ? (
          <div className="mt-8 min-w-0 sm:mt-11">
            <CreatorCollectionsSection
              creatorModeEnabled={
                true
              }
            />
          </div>
        ) : null}

        {/* Independent signature places editor */}

        <div
          id="signature-places"
          className="mt-7 min-w-0 scroll-mt-32 sm:mt-10"
        >
          {signaturePlaces ? (
            <SignaturePlacesEditor
              initialItems={
                signaturePlaces.items
              }
              canDisplayPublicly={
                signaturePlaces.canDisplayPublicly
              }
            />
          ) : (
            <SignaturePlacesLoadFailure />
          )}
        </div>

        {creatorModeEnabled ? (
          <CreatorWorkspace
            settings={
              settings
            }
            creatorOnboarding={
              creatorOnboarding
            }
          />
        ) : (
          <CreatorActivationExperience
            settings={
              settings
            }
            creatorOnboarding={
              creatorOnboarding
            }
          />
        )}
      </div>
    </main>
  )
}

/* =========================================================
 * Page header
 *
 * Account and profile navigation remain available.
 * Publication status is informational, not a completion
 * score or additional eligibility requirement.
 * ======================================================= */

function CreatorSettingsHeader({
  creatorModeEnabled,
  showPublicExplorationMap,
  publicProfileHref,
  username,
}: {
  creatorModeEnabled:
    boolean

  showPublicExplorationMap:
    boolean

  publicProfileHref:
    string | null

  username:
    string | null
}) {
  return (
    <header
      id="creator-overview"
      className="w-full min-w-0"
    >
      <nav
        aria-label="Creator settings actions"
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1"
      >
        <Link
          href="/profile"
          className={
            TEXT_ACTION_CLASS
          }
        >
          <span
            aria-hidden="true"
            className="text-base"
          >
            ←
          </span>

          My profile
        </Link>

        {publicProfileHref ? (
          <Link
            href={
              publicProfileHref
            }
            className={
              TEXT_ACTION_CLASS
            }
          >
            View profile

            <span
              aria-hidden="true"
              className="text-base"
            >
              ↗
            </span>
          </Link>
        ) : null}
      </nav>

      <div className="mt-6 min-w-0 sm:mt-9">
        <h1
          id="creator-overview-title"
          className="max-w-[760px] break-words font-serif text-[clamp(2.5rem,6vw,4rem)] font-normal leading-[1.06] tracking-[-0.045em] text-[#f5f3ef]"
        >
          {creatorModeEnabled
            ? 'Your creator profile'
            : 'Create your creator profile'}
        </h1>

        {creatorModeEnabled ? (
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {username && (
              <span className="min-w-0 break-words text-sm text-[#bdb9b2]">
                @{username}
              </span>
            )}

            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#a8a39d]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
              />

              Creator Mode enabled
            </span>
          </div>
        ) : (
          <p className="mt-4 max-w-[480px] text-sm leading-7 text-[#bdb9b2] sm:text-base">
            Set up your creator profile to share
            the places and experiences you love.
          </p>
        )}

        {creatorModeEnabled && (
          <p className="mt-3 text-xs leading-5 text-[#a8a39d]">
            Exploration map:{' '}

            <span className="font-medium text-[#d2cec6]">
              {showPublicExplorationMap
                ? 'Public'
                : 'Private'}
            </span>
          </p>
        )}
      </div>
    </header>
  )
}

/* =========================================================
 * First-time creator / reactivation experience
 *
 * The existing CreatorModeForm owns the activation action.
 *
 * Optional creator information remains progressively
 * disclosed within that form.
 *
 * Collections and creator knowledge remain accessible
 * without introducing additional activation requirements.
 * ======================================================= */

function CreatorActivationExperience({
  settings,
  creatorOnboarding,
}: {
  settings:
    LoadedCreatorSettings

  creatorOnboarding:
    CreatorOnboardingState | null
}) {
  return (
    <div className="mt-7 min-w-0 sm:mt-9">
      <section
        id="creator-profile"
        aria-labelledby="creator-settings-form-title"
        className="min-w-0 border-t border-white/[0.09]"
      >
        <h2
          id="creator-settings-form-title"
          className="sr-only"
        >
          Creator profile details
        </h2>

        <CreatorModeForm
          settings={
            settings
          }
        />
      </section>

      <div className="mt-10 space-y-6 border-t border-white/[0.09] pt-8 sm:mt-12 sm:space-y-7 sm:pt-10">
        <CreatorCollectionsSection
          creatorModeEnabled={
            false
          }
        />

        <CreatorKnowledgeSection
          creatorOnboarding={
            creatorOnboarding
          }
        />
      </div>
    </div>
  )
}

/* =========================================================
 * Active creator workspace
 *
 * Collections take precedence over account configuration.
 *
 * The active Collections section is rendered at page
 * level, followed by independent signature places.
 *
 * Creator settings and knowledge remain independently
 * accessible through native progressive disclosure.
 *
 * Refreshing after a successful activation automatically
 * presents this workspace using the existing server state.
 * ======================================================= */

function CreatorWorkspace({
  settings,
  creatorOnboarding,
}: {
  settings:
    LoadedCreatorSettings

  creatorOnboarding:
    CreatorOnboardingState | null
}) {
  return (
    <div className="mt-8 min-w-0 space-y-7 sm:mt-11 sm:space-y-10">
      <div className="min-w-0 overflow-hidden rounded-[20px] border border-white/10 bg-[#151618] sm:rounded-[24px]">
        <CreatorProfileSettingsSection
          settings={
            settings
          }
        />

        <CreatorKnowledgeSection
          creatorOnboarding={
            creatorOnboarding
          }
          integrated
        />
      </div>
    </div>
  )
}

/* =========================================================
 * Collections
 *
 * Collection creation becomes the primary action for
 * active creators.
 *
 * Existing Collection management access remains available
 * to both active and inactive creators.
 *
 * Existing Collection routes, permissions, ownership
 * and visibility behavior are not modified.
 * ======================================================= */

function CreatorCollectionsSection({
  creatorModeEnabled,
}: {
  creatorModeEnabled:
    boolean
}) {
  if (!creatorModeEnabled) {
    return (
      <section
        id="creator-collections"
        aria-labelledby="creator-collections-title"
        className="min-w-0"
      >
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2
              id="creator-collections-title"
              className="text-base font-medium text-[#f5f3ef]"
            >
              Collections
            </h2>

            <p className="mt-2 max-w-[380px] text-xs leading-6 text-[#a8a39d] sm:text-sm">
              You can build now. Your Collections
              will stay private until Creator
              Mode is active.
            </p>
          </div>

          <Link
            href={
              CREATOR_ROUTES.collections
            }
            className={
              SECONDARY_ACTION_CLASS
            }
          >
            Manage Collections

            <span
              aria-hidden="true"
              className="text-base"
            >
              →
            </span>
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section
      id="creator-collections"
      aria-labelledby="creator-collections-title"
      className="min-w-0"
    >
      <div className="relative min-w-0 overflow-hidden rounded-[24px] border border-white/[0.11] bg-[#181a1c] px-5 py-7 sm:px-8 sm:py-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d2ab86]/40 to-transparent"
        />

        <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
          <div className="min-w-0">
            <h2
              id="creator-collections-title"
              className="font-serif text-[clamp(2rem,4.5vw,3rem)] font-normal leading-[1.1] tracking-[-0.04em] text-[#f5f3ef]"
            >
              Your Collections
            </h2>

            <p className="mt-3 max-w-[460px] text-sm leading-7 text-[#bdb9b2] sm:text-base">
              Bring the places you love together
              and give others a way to experience
              them.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Link
              href={`${CREATOR_ROUTES.collections}/new`}
              className={
                PRIMARY_ACTION_CLASS
              }
            >
              <span
                aria-hidden="true"
                className="text-xl font-normal leading-none"
              >
                +
              </span>

              Create Collection
            </Link>

            <Link
              href={
                CREATOR_ROUTES.collections
              }
              className={
                SECONDARY_ACTION_CLASS
              }
            >
              Manage Collections

              <span
                aria-hidden="true"
                className="text-base"
              >
                →
              </span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

/* =========================================================
 * Creator profile settings
 *
 * Existing creator configuration is retained without
 * occupying the primary workspace.
 *
 * The form remains mounted inside native disclosure.
 *
 * Its existing save action, client state, validation,
 * privacy controls and deactivation confirmation remain
 * managed exclusively by CreatorModeForm.
 * ======================================================= */

function CreatorProfileSettingsSection({
  settings,
}: {
  settings:
    LoadedCreatorSettings
}) {
  return (
    <section
      id="creator-profile"
      aria-labelledby="creator-settings-form-title"
      className="min-w-0 border-b border-white/[0.08]"
    >
      <details className="group min-w-0">
        <summary
          className={
            DISCLOSURE_ACTION_CLASS
          }
        >
          <div className="min-w-0">
            <h2
              id="creator-settings-form-title"
              className="text-sm font-medium text-[#f5f3ef] sm:text-base"
            >
              Profile settings
            </h2>

            <p className="mt-1 text-xs leading-5 text-[#a8a39d]">
              Edit your profile, links and visibility.
            </p>
          </div>

          <DisclosureIndicator />
        </summary>

        <div className="min-w-0 border-t border-white/[0.08] px-5 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-6">
          <CreatorModeForm
            settings={
              settings
            }
          />
        </div>
      </details>
    </section>
  )
}

/* =========================================================
 * Creator knowledge
 *
 * Preserve the existing private onboarding editor and
 * canonical loader.
 *
 * Creator knowledge remains accessible without appearing
 * as a blocking continuation of profile activation.
 * ======================================================= */

function CreatorKnowledgeSection({
  creatorOnboarding,
  integrated = false,
}: {
  creatorOnboarding:
    CreatorOnboardingState | null

  integrated?:
    boolean
}) {
  return (
    <section
      id="creator-knowledge"
      aria-labelledby="creator-knowledge-title"
      className={[
        'min-w-0',

        integrated
          ? ''
          : 'overflow-hidden rounded-[20px] border border-white/10 bg-[#151618]',
      ].join(' ')}
    >
      <details className="group min-w-0">
        <summary
          className={
            DISCLOSURE_ACTION_CLASS
          }
        >
          <div className="min-w-0">
            <h2
              id="creator-knowledge-title"
              className="text-sm font-medium text-[#f5f3ef] sm:text-base"
            >
              Creator knowledge
            </h2>

            <p className="mt-1 text-xs leading-5 text-[#a8a39d]">
              Manage your creator knowledge answers.
            </p>
          </div>

          <DisclosureIndicator />
        </summary>

        <div className="min-w-0 border-t border-white/[0.08] px-4 pb-5 pt-4 sm:px-6 sm:pb-6 sm:pt-6">
          <CreatorKnowledgeAnswersEditor
            initialOnboarding={
              creatorOnboarding
            }
          />
        </div>
      </details>
    </section>
  )
}

/* =========================================================
 * Shared disclosure indicator
 * ======================================================= */

function DisclosureIndicator() {
  return (
    <span
      aria-hidden="true"
      className="relative flex h-8 w-8 shrink-0 items-center justify-center text-[#a8a39d] transition-colors group-open:text-[#d2ab86]"
    >
      <span className="absolute h-px w-3 bg-current" />

      <span className="absolute h-3 w-px bg-current transition-transform group-open:scale-y-0 motion-reduce:transition-none" />
    </span>
  )
}

/* =========================================================
 * Signature places load failure
 *
 * Isolated from existing creator settings error handling.
 *
 * Do not mount an empty editable list when the owner's
 * persisted selections could not be loaded.
 * ======================================================= */

function SignaturePlacesLoadFailure() {
  return (
    <section
      role="alert"
      aria-labelledby="signature-places-error-title"
      className="w-full min-w-0 rounded-[1.75rem] border border-[#e1bd99]/15 bg-[#e1bd99]/[0.025] p-5 sm:p-6"
    >
      <h2
        id="signature-places-error-title"
        className="font-serif text-xl text-[#f5f3ef] sm:text-2xl"
      >
        If you know me, you know these places.
      </h2>

      <p className="mt-2 text-sm leading-6 text-[#bdb9b2]">
        Your saved places could not be loaded.
        Please try again.
      </p>

      <a
        href={
          CREATOR_ROUTES.settings
        }
        className={`mt-4 ${SECONDARY_ACTION_CLASS}`}
      >
        Try again
      </a>
    </section>
  )
}

/* =========================================================
 * Safe loader failure state
 *
 * Existing error presentation and recovery destinations
 * remain unchanged.
 * ======================================================= */

function CreatorSettingsLoadFailure({
  message,
}: {
  message:
    string
}) {
  return (
    <main className="min-h-screen w-full overflow-x-clip bg-black px-4 pb-16 pt-[calc(4rem+env(safe-area-inset-top)+1rem)] text-white sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <section
          role="alert"
          className="rounded-[1.75rem] border border-red-900/60 bg-red-950/20 p-5 sm:rounded-[2rem] sm:p-6"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-red-400">
            Creator Mode
          </p>

          <h1 className="mt-2 text-2xl font-semibold text-white">
            Creator settings unavailable
          </h1>

          <p className="mt-3 text-sm leading-6 text-red-200/80">
            {message}
          </p>

          <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
            <Link
              href={
                CREATOR_ROUTES
                  .settings
              }
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-400"
            >
              Try again
            </Link>

            <Link
              href="/profile"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-950 px-4 py-2.5 text-sm font-medium text-neutral-300 transition hover:border-neutral-500 hover:text-white"
            >
              Back to profile
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}