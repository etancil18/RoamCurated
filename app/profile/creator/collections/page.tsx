// app/profile/creator/collections/page.tsx

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Globe2,
  ImageIcon,
  Lock,
  Plus,
  Star,
} from 'lucide-react'

import { reorderCreatorCollectionsAction } from './actions'
import { createServerClient } from '@/lib/supabase/server'
import { getCityLabel } from '@/lib/cities/normalizeCity'
import { CREATOR_COLLECTION_MEDIA_BUCKET } from '@/lib/creator/collectionMedia'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Creator Collections | Roam',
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
    status?: string
    message?: string
    reorder?: string
  }>
}

type ProfileRow = {
  id: string
  username: string | null
  creator_mode_enabled: boolean | null
}

type CreatorCollectionRow = {
  id: string
  user_id: string
  title: string
  slug: string
  description: string | null
  cover_image_url: string | null
  cover_media_id: string | null
  city: string | null
  category: string | null
  visibility: 'public' | 'private'
  featured: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

type CollectionVenueCountMap =
  Record<string, number>

type CollectionsPageData = {
  userId: string
  profile: ProfileRow
  collections: CreatorCollectionRow[]
  venueCountsByCollectionId:
    CollectionVenueCountMap
  coverUrlsByCollectionId: Record<string, string | null>
}

/* =========================================================
 * Collections library
 * ======================================================= */

const COLLECTIONS_HREF = '/profile/creator/collections'
const NEW_COLLECTION_HREF = `${COLLECTIONS_HREF}/new`
const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-black'
const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-700 px-4 py-2.5 text-sm font-medium text-neutral-200 transition hover:border-neutral-500 hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70'

export default async function CreatorCollectionsPage({
  searchParams,
}: Props) {
  const resolvedSearchParams =
    searchParams ? await searchParams : undefined

  const pageData = await loadCreatorCollectionsPage()

  if (!pageData) {
    redirect(
      `/login?next=${encodeURIComponent(COLLECTIONS_HREF)}`
    )
  }

  const {
    profile,
    collections,
    venueCountsByCollectionId,
    coverUrlsByCollectionId,
  } = pageData

  const reorderMode =
    resolvedSearchParams?.reorder === '1' &&
    collections.length > 1

  const publicProfileHref =
    profile.username
      ? `/u/${encodeURIComponent(profile.username)}`
      : null

  const orderedIds = collections.map((collection) => collection.id)

  return (
    <main className="min-h-screen w-full overflow-x-clip bg-black px-4 pb-16 pt-[calc(4rem+env(safe-area-inset-top)+1rem)] text-white sm:px-6">
      <div className="mx-auto w-full min-w-0 max-w-2xl">
        <header className="flex min-w-0 items-center justify-between gap-3 border-b border-neutral-800 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/profile/creator"
              aria-label="Back to creator settings"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <ArrowLeft aria-hidden="true" className="h-5 w-5" />
            </Link>

            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                Collections
              </h1>
              <p className="mt-1 text-xs text-neutral-400">
                {collections.length.toLocaleString()}{' '}
                {collections.length === 1 ? 'collection' : 'collections'}
              </p>
            </div>
          </div>

          {collections.length > 0 && (
            <Link href={NEW_COLLECTION_HREF} className={PRIMARY_BUTTON_CLASS}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              New collection
            </Link>
          )}
        </header>

        <div className="space-y-5 pt-5 sm:pt-7">
          <ActionFeedback
            status={resolvedSearchParams?.status}
            message={resolvedSearchParams?.message}
          />

          {!profile.creator_mode_enabled || !profile.username?.trim() ? (
            <details className="rounded-xl border border-neutral-800 bg-neutral-950 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-neutral-300">
                Public profile setup
              </summary>

              {!profile.creator_mode_enabled && (
                <div className="mt-3 text-xs leading-5 text-neutral-400">
                  You can build collections now. Enable Creator Mode
                  when you are ready to share them.
                  <Link
                    href="/profile/creator"
                    className="ml-2 font-medium text-white underline underline-offset-4"
                  >
                    Creator settings
                  </Link>
                </div>
              )}

              {!profile.username?.trim() && (
                <div className="mt-3 text-xs leading-5 text-neutral-400">
                  Add a username to share your public profile.
                  <Link
                    href="/profile"
                    className="ml-2 font-medium text-white underline underline-offset-4"
                  >
                    Profile settings
                  </Link>
                </div>
              )}
            </details>
          ) : null}

          {collections.length === 0 ? (
            <section className="flex flex-col items-center rounded-2xl border border-dashed border-neutral-700 px-5 py-12 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-900 text-neutral-400">
                <ImageIcon aria-hidden="true" className="h-6 w-6" />
              </span>
              <h2 className="mt-5 text-lg font-semibold text-white">
                Start with a place you love.
              </h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-neutral-400">
                Bring your favorite places together in a collection.
              </p>
              <Link href={NEW_COLLECTION_HREF} className={`${PRIMARY_BUTTON_CLASS} mt-5`}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Create a collection
              </Link>
            </section>
          ) : (
            <section aria-label="Your collections">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
                {publicProfileHref ? (
                  <Link
                    href={publicProfileHref}
                    className="inline-flex min-h-11 items-center gap-2 text-sm text-neutral-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-md"
                  >
                    View public profile
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                ) : <span />}

                {collections.length > 1 && (
                  <Link
                    href={reorderMode ? COLLECTIONS_HREF : `${COLLECTIONS_HREF}?reorder=1`}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {reorderMode ? 'Done' : 'Reorder'}
                  </Link>
                )}
              </div>

              <ul className="divide-y divide-neutral-800">
                {collections.map((collection, index) => (
                  <li key={collection.id} className="flex min-w-0 items-center gap-2 py-3">
                    <CollectionLibraryRow
                      collection={collection}
                      coverUrl={coverUrlsByCollectionId[collection.id] ?? null}
                      venueCount={venueCountsByCollectionId[collection.id] ?? 0}
                      publicProfileHref={publicProfileHref}
                    />

                    {reorderMode && (
                      <div className="flex shrink-0 flex-col gap-1">
                        <CollectionMoveForm
                          collectionId={collection.id}
                          collectionTitle={collection.title}
                          orderedIds={orderedIds}
                          direction="up"
                          disabled={index === 0}
                        />
                        <CollectionMoveForm
                          collectionId={collection.id}
                          collectionTitle={collection.title}
                          orderedIds={orderedIds}
                          direction="down"
                          disabled={index === collections.length - 1}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}

function CollectionLibraryRow({
  collection,
  coverUrl,
  venueCount,
  publicProfileHref,
}: {
  collection: CreatorCollectionRow
  coverUrl: string | null
  venueCount: number
  publicProfileHref: string | null
}) {
  const href =
    `${COLLECTIONS_HREF}/${encodeURIComponent(collection.id)}`

  const publicHref =
    publicProfileHref && collection.visibility === 'public'
      ? `${publicProfileHref}/collections/${encodeURIComponent(collection.slug)}`
      : null

  const isPublic = collection.visibility === 'public'

  return (
    <article className="min-w-0 flex-1">
      <Link
        href={href}
        aria-label={`Edit ${collection.title}`}
        className="group flex min-w-0 items-center gap-3 rounded-xl py-1 transition hover:bg-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:gap-4"
      >
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 sm:h-28 sm:w-28">
          <ImageIcon aria-hidden="true" className="h-6 w-6 text-neutral-500" />
          {coverUrl && (
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${JSON.stringify(coverUrl)})` }}
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 break-words text-base font-semibold tracking-tight text-white">
            {collection.title}
          </h2>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-400">
            {collection.city && (
              <span>{getCityLabel(collection.city) ?? collection.city}</span>
            )}
            {collection.city && <span aria-hidden="true">·</span>}
            <span>
              {venueCount.toLocaleString()}{' '}
              {venueCount === 1 ? 'venue' : 'venues'}
            </span>
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
            <span className="inline-flex items-center gap-1.5">
              {isPublic ? (
                <Globe2 aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <Lock aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              {isPublic ? 'Public' : 'Private'}
            </span>

            {collection.featured && (
              <span className="inline-flex items-center gap-1.5">
                <Star aria-hidden="true" className="h-3.5 w-3.5" />
                Featured
              </span>
            )}
          </div>
        </div>

        <ChevronRight
          aria-hidden="true"
          className="h-5 w-5 shrink-0 text-neutral-500 transition group-hover:text-white"
        />
      </Link>

      {publicHref && (
        <Link
          href={publicHref}
          className="ml-[6.75rem] inline-flex min-h-10 items-center gap-1.5 text-xs text-neutral-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-md sm:ml-32"
        >
          View public collection
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      )}
    </article>
  )
}

function ActionFeedback({
  status,
  message,
}: {
  status?: string
  message?: string
}) {
  const normalizedMessage =
    normalizeNullableText(message)

  if (
    status !== 'success' &&
    status !== 'error'
  ) {
    return null
  }

  if (status === 'success') {
    return (
      <div
        role="status"
        className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3"
      >
        <p className="text-sm font-semibold text-emerald-200">
          Collection settings updated
        </p>

        <p className="mt-1 text-xs leading-5 text-emerald-300/80">
          {normalizedMessage ??
            'Your creator collections were saved successfully.'}
        </p>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3"
    >
      <p className="text-sm font-semibold text-red-200">
        Collection update failed
      </p>

      <p className="mt-1 text-xs leading-5 text-red-300/80">
        {normalizedMessage ??
          'The requested collection change could not be completed.'}
      </p>
    </div>
  )
}

function CollectionMoveForm({
  collectionId,
  collectionTitle,
  orderedIds,
  direction,
  disabled,
}: {
  collectionId: string
  collectionTitle: string
  orderedIds: string[]
  direction: 'up' | 'down'
  disabled: boolean
}) {
  return (
    <form
      action={
        moveCollectionFormAction
      }
    >
      <input
        type="hidden"
        name="collectionId"
        value={collectionId}
      />

      <input
        type="hidden"
        name="direction"
        value={direction}
      />

      <input
        type="hidden"
        name="orderedIds"
        value={JSON.stringify(
          orderedIds
        )}
      />

      <button
        type="submit"
        disabled={disabled}
        aria-label={`Move ${collectionTitle} ${direction}`}
        title={`Move ${direction}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-neutral-800 bg-black/30 text-sm text-neutral-400 transition hover:border-neutral-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
      >
        {direction === 'up'
          ? '↑'
          : '↓'}
      </button>
    </form>
  )
}

async function moveCollectionFormAction(
  formData: FormData
): Promise<void> {
  'use server'

  const collectionId =
    getFormString(
      formData,
      'collectionId'
    )

  const direction =
    getFormString(
      formData,
      'direction'
    )

  const orderedIds =
    parseCollectionIds(
      formData.get(
        'orderedIds'
      )
    )

  if (
    !collectionId ||
    (
      direction !== 'up' &&
      direction !== 'down'
    ) ||
    orderedIds.length === 0
  ) {
    redirectToCollections({
      status: 'error',
      reorder: true,
      message:
        'The requested collection move was invalid.',
    })
  }

  const currentIndex =
    orderedIds.indexOf(
      collectionId
    )

  const targetIndex =
    direction === 'up'
      ? currentIndex - 1
      : currentIndex + 1

  if (
    currentIndex < 0 ||
    targetIndex < 0 ||
    targetIndex >=
      orderedIds.length
  ) {
    redirectToCollections({
      status: 'error',
      reorder: true,
      message:
        'The collection could not be moved in that direction.',
    })
  }

  const nextOrder = [
    ...orderedIds,
  ]

  const [
    movedCollectionId,
  ] = nextOrder.splice(
    currentIndex,
    1
  )

  if (!movedCollectionId) {
    redirectToCollections({
      status: 'error',
      reorder: true,
      message:
        'The collection order could not be updated.',
    })
  }

  nextOrder.splice(
    targetIndex,
    0,
    movedCollectionId
  )

  const result =
    await reorderCreatorCollectionsAction(
      {
        collectionIds:
          nextOrder,
      }
    )

  redirectWithActionResult({
    result,
    reorder: true,
    successMessage:
      'Collection order updated.',
  })
}

async function loadCreatorCollectionsPage(): Promise<
  CollectionsPageData | null
> {
  const supabase =
    await createServerClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError) {
    console.error(
      '[creator collections page] Authentication failed:',
      authError
    )

    return null
  }

  if (!user) {
    return null
  }

  const [
    profileResult,
    collectionsResult,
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
      .select(`
        id,
        user_id,
        title,
        slug,
        description,
        cover_image_url,
        cover_media_id,
        city,
        category,
        visibility,
        featured,
        sort_order,
        created_at,
        updated_at
      `)
      .eq('user_id', user.id)
      .order('sort_order', {
        ascending: true,
      })
      .order('created_at', {
        ascending: true,
      }),
  ])

  if (profileResult.error) {
    console.error(
      '[creator collections page] Profile query failed:',
      profileResult.error
    )

    throw new Error(
      'Creator collection profile could not be loaded.'
    )
  }

  if (!profileResult.data) {
    throw new Error(
      'The authenticated user has no profile row.'
    )
  }

  if (collectionsResult.error) {
    console.error(
      '[creator collections page] Collection query failed:',
      collectionsResult.error
    )

    throw new Error(
      'Creator collections could not be loaded.'
    )
  }

  const profile =
    normalizeProfileRow(
      profileResult.data,
      user.id
    )

  if (!profile) {
    throw new Error(
      'Creator collection profile data is invalid.'
    )
  }

  const collections =
    normalizeCollectionRows(
      collectionsResult.data,
      user.id
    )

  const [venueCountsByCollectionId, coverUrlsByCollectionId] =
    await Promise.all([
      loadCollectionVenueCounts({
        supabase,
        collections,
        userId: user.id,
      }),
      loadCollectionCoverUrls({
        supabase,
        collections,
        userId: user.id,
      }),
    ])

  return {
    userId: user.id,
    profile,
    collections,
    venueCountsByCollectionId,
    coverUrlsByCollectionId,
  }
}

/* =========================================================
 * Focused venue-layer loader
 * ======================================================= */

type SupabaseServerClient =
  Awaited<
    ReturnType<
      typeof createServerClient
    >
  >

async function loadCollectionVenueCounts({
  supabase,
  collections,
  userId,
}: {
  supabase: SupabaseServerClient
  collections: CreatorCollectionRow[]
  userId: string
}): Promise<CollectionVenueCountMap> {
  const counts:
    CollectionVenueCountMap = {}

  for (const collection of collections) {
    counts[collection.id] = 0
  }

  if (collections.length === 0) {
    return counts
  }

  const collectionIds =
    collections.map(
      (collection) =>
        collection.id
    )

  const result =
    await supabase
      .from(
        'creator_collection_venues'
      )
      .select('collection_id')
      .in(
        'collection_id',
        collectionIds
      )

  if (result.error) {
    console.error(
      '[creator collections page] Venue-count query failed:',
      {
        userId,
        collectionIds,
        error: result.error,
      }
    )

    return counts
  }

  const validCollectionIds =
    new Set(collectionIds)

  for (
    const row of
      result.data ?? []
  ) {
    const collectionId =
      normalizeRequiredText(
        row.collection_id
      )

    if (
      !collectionId ||
      !validCollectionIds.has(
        collectionId
      )
    ) {
      continue
    }

    counts[collectionId] =
      (counts[collectionId] ??
        0) + 1
  }

  return counts
}

async function loadCollectionCoverUrls({
  supabase,
  collections,
  userId,
}: {
  supabase: SupabaseServerClient
  collections: CreatorCollectionRow[]
  userId: string
}): Promise<Record<string, string | null>> {
  const covers: Record<string, string | null> = {}

  // Match the editor's explicit cover precedence.
  for (const collection of collections) {
    covers[collection.id] = collection.cover_media_id
      ? null
      : normalizeCoverUrl(collection.cover_image_url)
  }

  const selectedCollections =
    collections.filter((collection) => collection.cover_media_id !== null)

  if (selectedCollections.length === 0) return covers

  const collectionById = new Map(
    selectedCollections.map((collection) => [collection.id, collection] as const)
  )

  const { data, error } = await supabase
    .from('creator_collection_media')
    .select('id, collection_id, user_id, media_type, storage_path')
    .eq('user_id', userId)
    .eq('media_type', 'image')
    .in('collection_id', selectedCollections.map((collection) => collection.id))
    .in('id', selectedCollections.map((collection) => collection.cover_media_id!))

  if (error) {
    console.error('[creator collections page] Cover query failed:', { userId, error })
    return covers
  }

  for (const media of data ?? []) {
    const collection = collectionById.get(media.collection_id)

    if (
      !collection ||
      collection.cover_media_id !== media.id ||
      media.user_id !== userId ||
      media.media_type !== 'image' ||
      typeof media.storage_path !== 'string' ||
      !media.storage_path ||
      media.storage_path.includes('\\') ||
      media.storage_path.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      continue
    }

    // Uses the same existing Storage bucket as CollectionMediaManager.
    // No new public access or bucket policy is introduced.
    const { data: storage } = supabase.storage
      .from(CREATOR_COLLECTION_MEDIA_BUCKET)
      .getPublicUrl(media.storage_path)

    covers[collection.id] = normalizeCoverUrl(storage.publicUrl)
  }

  return covers
}

function normalizeCoverUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const normalized = value.trim()

  if (!normalized || /[\u0000-\u001f\u007f\\]/.test(normalized)) {
    return null
  }

  if (normalized.startsWith('/') && !normalized.startsWith('//')) {
    return normalized
  }

  try {
    const parsed = new URL(normalized)
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      parsed.username ||
      parsed.password
    ) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function redirectWithActionResult({
  result,
  successMessage,
  reorder = false,
}: {
  result:
    | {
        success: true
      }
    | {
        success: false
        error: string
      }
  successMessage: string
  reorder?: boolean
}): never {
  if (result.success) {
    redirectToCollections({
      status: 'success',
      reorder,
      message: successMessage,
    })
  }

  redirectToCollections({
    status: 'error',
    reorder,
    message:
      result.error,
  })
}

function redirectToCollections({
  status,
  message,
  reorder = false,
}: {
  status: 'success' | 'error'
  message: string
  reorder?: boolean
}): never {
  const query =
    new URLSearchParams({
      status,
      message: message.slice(
        0,
        300
      ),
    })

  if (reorder) query.set('reorder', '1')

  redirect(
    `/profile/creator/collections?${query.toString()}`
  )
}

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
    id: expectedUserId,

    username:
      normalizeNullableText(
        value.username
      ),

    creator_mode_enabled:
      value.creator_mode_enabled ===
      true,
  }
}

function normalizeCollectionRows(
  value: unknown,
  expectedUserId: string
): CreatorCollectionRow[] {
  if (!Array.isArray(value)) {
    return []
  }

  const collections =
    value
      .map((row) =>
        normalizeCollectionRow(
          row,
          expectedUserId
        )
      )
      .filter(
        (
          collection
        ): collection is CreatorCollectionRow =>
          collection !== null
      )

  return collections.sort(
    compareCollections
  )
}

function normalizeCollectionRow(
  value: unknown,
  expectedUserId: string
): CreatorCollectionRow | null {
  if (!isRecord(value)) {
    return null
  }

  const id =
    normalizeRequiredText(
      value.id
    )

  const userId =
    normalizeRequiredText(
      value.user_id
    )

  const title =
    normalizeRequiredText(
      value.title
    )

  const slug =
    normalizeRequiredText(
      value.slug
    )

  const createdAt =
    normalizeIsoDate(
      value.created_at
    )

  const updatedAt =
    normalizeIsoDate(
      value.updated_at
    )

  const visibility =
    value.visibility === 'public' ||
    value.visibility === 'private'
      ? value.visibility
      : null

  if (
    !id ||
    userId !== expectedUserId ||
    !title ||
    !slug ||
    !visibility ||
    !createdAt ||
    !updatedAt
  ) {
    return null
  }

  return {
    id,
    user_id: userId,
    title,
    slug,

    description:
      normalizeNullableText(
        value.description
      ),

    cover_image_url:
      normalizeNullableText(
        value.cover_image_url
      ),

    cover_media_id:
      normalizeNullableText(value.cover_media_id),

    city:
      normalizeNullableText(
        value.city
      ),

    category:
      normalizeNullableText(
        value.category
      ),

    visibility,

    featured:
      value.featured === true,

    sort_order:
      normalizeNonNegativeInteger(
        value.sort_order
      ),

    created_at: createdAt,
    updated_at: updatedAt,
  }
}

function compareCollections(
  first: CreatorCollectionRow,
  second: CreatorCollectionRow
): number {
  if (
    first.sort_order !==
    second.sort_order
  ) {
    return (
      first.sort_order -
      second.sort_order
    )
  }

  const createdComparison =
    Date.parse(first.created_at) -
    Date.parse(second.created_at)

  if (createdComparison !== 0) {
    return createdComparison
  }

  return first.id.localeCompare(
    second.id
  )
}

function parseCollectionIds(
  value: FormDataEntryValue | null
): string[] {
  if (typeof value !== 'string') {
    return []
  }

  try {
    const parsed =
      JSON.parse(value)

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed
      .filter(
        (
          item
        ): item is string =>
          typeof item === 'string' &&
          item.trim().length > 0
      )
      .map((item) =>
        item.trim()
      )
  } catch {
    return []
  }
}

function getFormString(
  formData: FormData,
  key: string
): string | null {
  const value =
    formData.get(key)

  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  return normalized.length > 0
    ? normalized
    : null
}

function normalizeRequiredText(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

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

function normalizeNonNegativeInteger(
  value: unknown
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return 0
  }

  return Math.max(
    0,
    Math.trunc(value)
  )
}

function normalizeIsoDate(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const timestamp =
    Date.parse(value)

  if (Number.isNaN(timestamp)) {
    return null
  }

  return new Date(
    timestamp
  ).toISOString()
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