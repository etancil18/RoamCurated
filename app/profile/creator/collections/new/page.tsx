// app/profile/creator/collections/new/page.tsx

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import {
  ArrowLeft,
  ArrowRight,
  LockKeyhole,
} from 'lucide-react'

import {
  createCreatorCollectionAction,
  type CollectionActionFailure,
} from '../actions'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'New Creator Collection | Roam',
  description:
    'Create a collection of places and experiences that reflects your perspective.',
  robots: {
    index: false,
    follow: false,
  },
}

/* =========================================================
 * Page contracts
 * ======================================================= */

type Props = {
  searchParams?: Promise<{
    error?: string
  }>
}

type ProfileRow = {
  id: string
  username: string | null
  creator_mode_enabled: boolean | null
}

type CollectionSortOrderRow = {
  sort_order: number | null
}

/* =========================================================
 * Page
 *
 * Collection creation is intentionally lightweight.
 *
 * Establish a private Collection first, then continue
 * directly into the unified Collection editing workspace.
 *
 * Creator Mode activation, public profile configuration,
 * media, detailed metadata and publication are independent
 * of establishing Collection ownership.
 * ======================================================= */

export default async function NewCreatorCollectionPage({
  searchParams,
}: Props) {
  const resolvedSearchParams =
    searchParams
      ? await searchParams
      : undefined

  const pageData =
    await loadNewCollectionPageData()

  if (!pageData) {
    redirect(
      `/login?next=${encodeURIComponent(
        '/profile/creator/collections/new'
      )}`
    )
  }

  const {
    profile,
    nextSortOrder,
  } = pageData

  const errorMessage =
    normalizeFeedbackMessage(
      resolvedSearchParams?.error
    )

  return (
    <main className="min-h-screen w-full overflow-x-clip bg-black px-5 pb-16 pt-[calc(4rem+env(safe-area-inset-top)+1rem)] text-white sm:px-6">
      <div className="mx-auto w-full min-w-0 max-w-xl">
        <PageHeader />

        {errorMessage ? (
          <div className="mt-6">
            <ErrorFeedback
              message={
                errorMessage
              }
            />
          </div>
        ) : null}

        <div className="mt-8 sm:mt-10">
          <NewCollectionForm
            nextSortOrder={
              nextSortOrder
            }
          />
        </div>

        <CollectionAccountContext
          profile={
            profile
          }
        />
      </div>
    </main>
  )
}

/* =========================================================
 * Header
 * ======================================================= */

function PageHeader() {
  return (
    <header className="w-full min-w-0">
      <nav
        aria-label="Collection navigation"
      >
        <Link
          href="/profile/creator/collections"
          className="inline-flex min-h-11 items-center gap-2 rounded-full text-sm font-medium text-neutral-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
        >
          <ArrowLeft
            aria-hidden="true"
            className="h-4 w-4"
          />

          Collections
        </Link>
      </nav>

      <div className="mt-5 min-w-0 sm:mt-8">
        <h1 className="text-3xl font-semibold tracking-[-0.035em] text-white sm:text-4xl">
          Create a Collection
        </h1>

        <p className="mt-3 max-w-md text-sm leading-7 text-neutral-400 sm:text-base">
          A collection of places worth
          sharing, from your perspective.
        </p>
      </div>
    </header>
  )
}

/* =========================================================
 * Error feedback
 * ======================================================= */

function ErrorFeedback({
  message,
}: {
  message: string
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-500/25 bg-red-500/[0.06] px-4 py-3.5"
    >
      <p className="text-sm font-semibold text-red-200">
        Collection could not be created
      </p>

      <p className="mt-1 break-words text-sm leading-6 text-red-300/80">
        {message}
      </p>
    </div>
  )
}

/* =========================================================
 * Lightweight account context
 *
 * Creator Mode and username configuration remain
 * available without interrupting private creation.
 *
 * The Collection workspace handles these considerations
 * in greater detail when the creator chooses to publish.
 * ======================================================= */

function CollectionAccountContext({
  profile,
}: {
  profile: ProfileRow
}) {
  const publicProfileHref =
    profile.username
      ? `/u/${encodeURIComponent(
          profile.username
        )}`
      : null

  const needsCreatorMode =
    !profile.creator_mode_enabled

  const needsUsername =
    !profile.username

  return (
    <footer className="mt-10 border-t border-neutral-900 pt-5 sm:mt-12">
      {needsCreatorMode ||
      needsUsername ? (
        <div className="mb-4">
          <p className="max-w-md text-xs leading-6 text-neutral-500">
            You can start your Collection
            now and configure your public
            creator profile whenever
            you are ready.
          </p>
        </div>
      ) : null}

      
    </footer>
  )
}

/* =========================================================
 * Lightweight Collection creation form
 *
 * Required:
 *   - Title
 *
 * Optional:
 *   - City
 *
 * Deferred to the Collection workspace:
 *   - Description
 *   - Category
 *   - Cover image
 *   - Photos and videos
 *   - Collection places
 *   - Visibility
 *   - Featured placement
 *
 * A creator should be able to begin building without
 * completing their entire Collection configuration.
 * ======================================================= */

function NewCollectionForm({
  nextSortOrder,
}: {
  nextSortOrder: number
}) {
  return (
    <section
      aria-label="Start a new Collection"
      className="w-full min-w-0"
    >
      <form
        action={
          createCollectionFormAction
        }
        className="space-y-6"
      >
        <input
          type="hidden"
          name="sort_order"
          value={
            nextSortOrder
          }
        />

        <FormField
          id="collection-title"
          label="Collection name"
        >
          <input
            id="collection-title"
            name="title"
            type="text"
            required
            autoComplete="off"
            maxLength={160}
            placeholder="Give your Collection a name"
            className={[
              inputClassName,
              'font-medium',
            ].join(' ')}
          />
        </FormField>

        <FormField
          id="collection-city"
          label="City"
          optional
          description="Choose a city to start adding places right away."
        >
          <select
            id="collection-city"
            name="city"
            defaultValue=""
            className={[
              inputClassName,

              'appearance-auto',

              '[color-scheme:dark]',
            ].join(' ')}
          >
            <option value="">
              Select a city
            </option>

            {SUPPORTED_CITIES.map(
              (city) => (
                <option
                  key={
                    city.value
                  }
                  value={
                    city.value
                  }
                >
                  {
                    city.label
                  }
                </option>
              )
            )}
          </select>
        </FormField>

        <CreationDisclosure />

        <div className="pt-2">
          <button
            type="submit"
            className={[
              'inline-flex min-h-14 w-full items-center justify-between gap-4',

              'rounded-full bg-white px-6 py-4',

              'text-sm font-semibold text-black',

              'transition-colors hover:bg-neutral-200 active:bg-neutral-300',

              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',

              'focus-visible:ring-offset-4 focus-visible:ring-offset-black',
            ].join(' ')}
          >
            <span className="flex-1 text-center">
              Create Collection
            </span>

            <ArrowRight
              aria-hidden="true"
              className="h-5 w-5 shrink-0"
            />
          </button>
        </div>
      </form>
    </section>
  )
}

/* =========================================================
 * Creation disclosure
 *
 * Creating a Collection does not publish it.
 *
 * The user explicitly decides whether to make it public
 * from within the Collection workspace.
 * ======================================================= */

function CreationDisclosure() {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl bg-neutral-900/60 px-4 py-3.5">
      <LockKeyhole
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
      />

      <div className="min-w-0">
        <p className="text-sm font-medium text-neutral-200">
          Private until you publish
        </p>

        <p className="mt-1 text-xs leading-5 text-neutral-500">
          Add places, photos and your
          own details before deciding
          whether to share it.
        </p>
      </div>
    </div>
  )
}

/* =========================================================
 * Form field
 * ======================================================= */

function FormField({
  id,
  label,
  optional = false,
  description,
  children,
}: {
  id: string
  label: string
  optional?: boolean
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="text-sm font-medium text-neutral-200"
      >
        {label}

        {optional ? (
          <span className="ml-2 text-xs font-normal text-neutral-500">
            Optional
          </span>
        ) : null}
      </label>

      <div className="mt-2.5">
        {children}
      </div>

      {description ? (
        <p className="mt-2 text-xs leading-5 text-neutral-500">
          {description}
        </p>
      ) : null}
    </div>
  )
}

const inputClassName = [
  'min-h-14 w-full min-w-0 rounded-xl',

  'border border-neutral-800 bg-neutral-900/60',

  'px-4 py-3.5 text-base text-white',

  'outline-none transition-colors',

  'placeholder:text-neutral-500',

  'hover:border-neutral-700',

  'focus:border-neutral-500',

  'focus-visible:ring-2 focus-visible:ring-white/20',
].join(' ')

/* =========================================================
 * Server form action
 *
 * Preserve the existing authoritative Collection creation
 * action and its validation, authentication, persistence,
 * capacity, slug-allocation and reputation behavior.
 *
 * The new creation surface establishes a private,
 * unfeatured Collection.
 *
 * These initial visibility and featured values are
 * assigned server-side rather than accepted from
 * manipulable hidden form inputs.
 * ======================================================= */

async function createCollectionFormAction(
  formData: FormData
): Promise<void> {
  'use server'

  const result =
    await createCreatorCollectionAction({
      title:
        formData.get(
          'title'
        ),

      description:
        null,

      cover_image_url:
        null,

      city:
        formData.get(
          'city'
        ),

      category:
        null,

      visibility:
        'private',

      featured:
        false,

      sort_order:
        formData.get(
          'sort_order'
        ),
    })

  if (
    !result.success
  ) {
    redirectToNewCollectionError(
      result
    )
  }

  /*
   * Use the authoritative Collection identifier returned
   * by the successful creation action.
   *
   * Do not derive the destination from the title,
   * generated slug or client-provided identifiers.
   */
  const collectionId =
    result.data.collection.id

  const query =
    new URLSearchParams({
      status:
        'success',

      message:
        'Collection created successfully.',
    })

  /*
   * Continue directly into the shared Collection workspace.
   *
   * The creator can immediately add places, upload photos,
   * edit their details and choose when to publish.
   */
  redirect(
    `/profile/creator/collections/${encodeURIComponent(
      collectionId
    )}?${query.toString()}`
  )
}

/* =========================================================
 * Page loader
 * ======================================================= */

async function loadNewCollectionPageData(): Promise<{
  profile: ProfileRow
  nextSortOrder: number
} | null> {
  const supabase =
    await createServerClient()

  const {
    data: { user },
    error: authError,
  } =
    await supabase.auth.getUser()

  if (authError) {
    console.error(
      '[new creator collection page] Authentication failed:',
      authError
    )

    return null
  }

  if (!user) {
    return null
  }

  const [
    profileResult,
    sortOrderResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(`
        id,
        username,
        creator_mode_enabled
      `)
      .eq('id', user.id)
      .maybeSingle(),

    supabase
      .from('creator_collections')
      .select('sort_order')
      .eq('user_id', user.id)
      .order('sort_order', {
        ascending: false,
      })
      .limit(1)
      .maybeSingle<CollectionSortOrderRow>(),
  ])

  if (profileResult.error) {
    console.error(
      '[new creator collection page] Profile query failed:',
      profileResult.error
    )

    throw new Error(
      'The creator profile could not be loaded.'
    )
  }

  if (!profileResult.data) {
    throw new Error(
      'The authenticated user has no profile row.'
    )
  }

  if (sortOrderResult.error) {
    console.error(
      '[new creator collection page] Sort-order query failed:',
      sortOrderResult.error
    )

    throw new Error(
      'The collection order could not be loaded.'
    )
  }

  const profile =
    normalizeProfileRow(
      profileResult.data,
      user.id
    )

  if (!profile) {
    throw new Error(
      'The creator profile data is invalid.'
    )
  }

  return {
    profile,

    nextSortOrder:
      getNextSortOrder(
        sortOrderResult.data
      ),
  }
}

/* =========================================================
 * Error redirects
 * ======================================================= */

function redirectToNewCollectionError(
  result: CollectionActionFailure
): never {
  const fieldMessage =
    getFirstFieldError(
      result.fieldErrors
    )

  const message =
    normalizeFeedbackMessage(
      fieldMessage
    ) ??
    normalizeFeedbackMessage(
      result.error
    ) ??
    'The collection could not be created.'

  const query =
    new URLSearchParams({
      error: message.slice(
        0,
        300
      ),
    })

  redirect(
    `/profile/creator/collections/new?${query.toString()}`
  )
}

function getFirstFieldError(
  fieldErrors:
    | CollectionActionFailure['fieldErrors']
    | undefined
): string | null {
  if (!fieldErrors) {
    return null
  }

  const preferredOrder = [
    'title',
    'description',
    'cover_image_url',
    'city',
    'category',
    'visibility',
    'featured',
    'sort_order',
  ] as const

  for (
    const field of preferredOrder
  ) {
    const message =
      fieldErrors[field]?.[0]

    if (message) {
      return message
    }
  }

  for (
    const messages of Object.values(
      fieldErrors
    )
  ) {
    const message =
      messages?.[0]

    if (message) {
      return message
    }
  }

  return null
}

/* =========================================================
 * Normalization
 * ======================================================= */

function normalizeProfileRow(
  value: unknown,
  expectedUserId: string
): ProfileRow | null {
  if (!isRecord(value)) {
    return null
  }

  if (
    value.id !== expectedUserId
  ) {
    return null
  }

  return {
    id:
      expectedUserId,

    username:
      normalizeNullableText(
        value.username
      ),

    creator_mode_enabled:
      value.creator_mode_enabled ===
      true,
  }
}

function getNextSortOrder(
  value:
    | CollectionSortOrderRow
    | null
    | undefined
): number {
  const currentSortOrder =
    value?.sort_order

  if (
    typeof currentSortOrder !==
      'number' ||
    !Number.isFinite(
      currentSortOrder
    )
  ) {
    return 0
  }

  const normalized =
    Math.max(
      0,
      Math.trunc(
        currentSortOrder
      )
    )

  if (
    normalized >=
    Number.MAX_SAFE_INTEGER
  ) {
    return Number.MAX_SAFE_INTEGER
  }

  return normalized + 1
}

function normalizeFeedbackMessage(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 300)

  return normalized.length > 0
    ? normalized
    : null
}

function normalizeNullableText(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')

  return normalized.length > 0
    ? normalized
    : null
}

function isRecord(
  value: unknown
): value is Record<
  string,
  unknown
> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}