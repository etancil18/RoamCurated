// app/profile/creator/collections/[collectionId]/page.tsx

import type { Metadata } from 'next'

import {
  notFound,
  redirect,
} from 'next/navigation'

import { revalidatePath } from 'next/cache'

import { z } from 'zod'

import CollectionEditorWorkspace from '@/components/profile/creator/collections/CollectionEditorWorkspace'

import type {
  CollectionItemListItem,
} from '@/components/profile/creator/collections/CollectionItemList'

import type {
  UpdateCreatorCollectionResult,
} from '../actions'

import {
  suggestCreatorVenueAction,
} from '../suggestVenueAction'

import {
  getCreatorCollectionMediaPublicUrl,
  type CreatorCollectionMediaRecord,
} from '@/lib/creator/collectionMedia'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  normalizeCityKey,
  isSupportedCityKey,
} from '@/lib/cities/normalizeCity'

import {
  safelyRefreshCreatorReputation,
} from '@/lib/reputation/safelyRefreshCreatorReputation'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title:
    'Manage Creator Collection | Roam',
  description:
    'Edit, publish, feature, and manage a Roam creator collection.',
  robots: {
    index: false,
    follow: false,
  },
}

/* =========================================================
 * Page contracts
 * ======================================================= */

type Props = {
  params: Promise<{
    collectionId: string
  }>

  searchParams?: Promise<{
    status?: string
    message?: string
  }>
}

type ProfileRow = {
  id: string
  username: string | null
  creator_mode_enabled:
    | boolean
    | null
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
  visibility:
    | 'public'
    | 'private'
  featured: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

/**
 * Unified editorial presentation record.
 *
 * The ID is creator_collection_items.id, never the
 * creator_collection_venues relationship ID.
 */
type CreatorCollectionPresentationRow = {
  id: string
  collection_id: string
  source_type:
    | 'venue'
    | 'venue_submission'
  source_id: string
  custom_title: string | null
  creator_note: string | null
  image_url: string | null
  sort_order: number
  created_at: string
}

type VenueRow = {
  id: string
  name: string
  slug: string | null
  city: string | null
  category: string | null
  description: string | null
  cover_image_url: string | null
  created_at: string | null
}

type CreatorVenueSubmissionRow = {
  id: string
  creator_id: string
  venue_name: string
  city: string
  address: string | null
  category: string | null
  creator_note: string | null
  created_at: string
}

type CollectionPageData = {
  profile: ProfileRow

  collection:
    CreatorCollectionRow

  media:
    CreatorCollectionMediaRecord[]

  selectedVenues:
    CollectionItemListItem[]
}

/* =========================================================
 * Page
 *
 * Authentication, ownership verification and authoritative
 * data retrieval remain server-side.
 *
 * CollectionEditorWorkspace owns the interactive editing
 * experience, including media, places, preview, publishing
 * and secondary Collection management controls.
 * ======================================================= */

export default async function CreatorCollectionPage({
  params,
  searchParams,
}: Props) {
  const {
    collectionId:
      rawCollectionId,
  } = await params

  const resolvedSearchParams =
    searchParams
      ? await searchParams
      : undefined

  const collectionId =
    normalizeCollectionId(
      rawCollectionId
    )

  if (!collectionId) {
    notFound()
  }

  const pageData =
    await loadCollectionPageData(
      collectionId
    )

  if (
    pageData.status ===
    'unauthenticated'
  ) {
    const nextPath =
      `/profile/creator/collections/${encodeURIComponent(
        collectionId
      )}`

    redirect(
      `/login?next=${encodeURIComponent(
        nextPath
      )}`
    )
  }

  if (
    pageData.status ===
    'not-found'
  ) {
    notFound()
  }

  const {
    profile,
    collection,
    media,
    selectedVenues,
  } = pageData.data

  const feedback =
    normalizeActionFeedback({
      status:
        resolvedSearchParams
          ?.status,

      message:
        resolvedSearchParams
          ?.message,
    })

  const coverPreviewUrl =
    resolveCollectionCoverPreview({
      collection,
      media,
    })

  return (
    <main className="min-h-screen w-full overflow-x-clip bg-black px-4 pb-16 pt-[calc(4rem+env(safe-area-inset-top)+1rem)] text-white sm:px-6">
      <div className="mx-auto w-full min-w-0 max-w-4xl">
        <CollectionEditorWorkspace
          key={collection.id}
          initialCollection={
            collection
          }
          initialItems={
            selectedVenues
          }
          initialMedia={
            media
          }
          username={
            profile.username
          }
          creatorModeEnabled={
            profile.creator_mode_enabled ===
            true
          }
          coverPreviewUrl={
            coverPreviewUrl
          }
          initialFeedback={
            feedback ?? undefined
          }
          saveDetailsAction={
            saveCollectionDetailsAction
          }
          suggestPlaceAction={
            suggestCreatorVenueAction
          }
        />
      </div>
    </main>
  )
}

/* =========================================================
 * Collection cover preview
 *
 * Explicit media-based covers are resolved only from
 * the owner-scoped media records already loaded above.
 *
 * Legacy cover_image_url remains part of the Collection
 * record and is handled by the workspace.
 *
 * No additional Storage access or publication permissions
 * are established by resolving this presentation URL.
 * ======================================================= */

function resolveCollectionCoverPreview({
  collection,
  media,
}: {
  collection:
    CreatorCollectionRow

  media:
    CreatorCollectionMediaRecord[]
}): string | null {
  if (
    !collection.cover_media_id
  ) {
    return null
  }

  const coverMedia =
    media.find(
      (item) =>
        item.id ===
          collection.cover_media_id &&
        item.collection_id ===
          collection.id &&
        item.user_id ===
          collection.user_id &&
        item.media_type ===
          'image'
    )

  if (
    !coverMedia
  ) {
    return null
  }

  const supabaseUrl =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL

  if (!supabaseUrl) {
    return null
  }

  return getCreatorCollectionMediaPublicUrl({
    supabaseUrl,

    storagePath:
      coverMedia.storage_path,
  })
}

/* =========================================================
 * Details-only editing
 *
 * The shared Collection workspace separates creative
 * editing from visibility and featured placement.
 *
 * This action cannot change:
 *
 *   - Collection ownership
 *   - Collection slug
 *   - Publication visibility
 *   - Featured placement
 *   - Collection sort order
 *   - Explicit media cover selection
 *
 * Existing publication, featured, deletion, media and
 * venue actions remain authoritative for those mutations.
 * ======================================================= */

const collectionDetailsExpectedSchema =
  z.object({
    title:
      z.string(),

    description:
      z.string().nullable(),

    cover_image_url:
      z.string().nullable(),

    city:
      z.string().nullable(),

    category:
      z.string().nullable(),
  }).strict()

const collectionDetailsValuesSchema =
  z.object({
    title:
      z.string()
        .transform(
          (value) =>
            value
              .trim()
              .replace(/\s+/g, ' ')
        )
        .pipe(
          z.string()
            .min(
              1,
              'Collection title is required.'
            )
            .max(
              160,
              'Collection title must be 160 characters or fewer.'
            )
        ),

    description:
      createNullableCollectionDetailsSchema(
        1_000,
        'Description'
      ),

    cover_image_url:
      createNullableCollectionDetailsSchema(
        2_048,
        'Cover image URL'
      ),

    city:
      createNullableCollectionDetailsSchema(
        160,
        'City'
      ),

    category:
      createNullableCollectionDetailsSchema(
        120,
        'Category'
      ),
  }).strict()

const saveCollectionDetailsSchema =
  z.object({
    collectionId:
      z.string()
        .trim()
        .uuid(
          'Collection ID is invalid.'
        ),

    expected:
      collectionDetailsExpectedSchema,

    values:
      collectionDetailsValuesSchema,
  }).strict()

function createNullableCollectionDetailsSchema(
  maximumLength: number,
  fieldLabel: string
) {
  return z
    .string()
    .nullable()
    .transform(
      (value) =>
        normalizeNullableText(
          value
        )
    )
    .pipe(
      z.string()
        .max(
          maximumLength,
          `${fieldLabel} must be ${maximumLength} characters or fewer.`
        )
        .nullable()
    )
}

/* =========================================================
 * Authoritative Collection projection
 * ======================================================= */

const COLLECTION_DETAILS_SELECT = `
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
`

/* =========================================================
 * Details-only server action
 * ======================================================= */

async function saveCollectionDetailsAction(
  input: unknown
): Promise<UpdateCreatorCollectionResult> {
  'use server'

  const parsed =
    saveCollectionDetailsSchema.safeParse(
      input
    )

  if (
    !parsed.success
  ) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        'One or more collection fields are invalid.',
    }
  }

  const {
    collectionId,
    expected,
    values,
  } = parsed.data

  const city =
    normalizeDetailsCity(
      values.city
    )

  if (
    city &&
    !isSupportedCityKey(
      city
    )
  ) {
    return {
      success: false,
      error:
        'Select a supported city.',
      fieldErrors: {
        city: [
          'Select a supported city.',
        ],
      },
    }
  }

  const supabase =
    await createServerClient()

  const {
    data: {
      user,
    },
    error:
      authError,
  } =
    await supabase.auth.getUser()

  if (
    authError ||
    !user
  ) {
    return {
      success: false,
      error:
        'You must be signed in to edit this collection.',
    }
  }

  /*
   * Revalidate ownership on every invocation.
   *
   * The client-provided Collection identifier and expected
   * details do not establish authorization.
   */
  const existingResult =
    await supabase
      .from(
        'creator_collections'
      )
      .select(
        COLLECTION_DETAILS_SELECT
      )
      .eq(
        'id',
        collectionId
      )
      .eq(
        'user_id',
        user.id
      )
      .maybeSingle()

  if (
    existingResult.error
  ) {
    console.error(
      '[creator collection page] Details ownership query failed:',
      {
        collectionId,
        error:
          existingResult.error,
      }
    )

    return {
      success: false,
      error:
        'The collection could not be loaded. Please try again.',
    }
  }

  if (
    !existingResult.data
  ) {
    return {
      success: false,
      error:
        'The collection was not found or you no longer have permission to edit it.',
    }
  }

  const existing =
    normalizeCollectionRow(
      existingResult.data,
      user.id,
      collectionId
    )

  if (
    !existing
  ) {
    return {
      success: false,
      error:
        'The current collection could not be verified. Refresh the page and try again.',
    }
  }

  /*
   * Reject stale details rather than overwriting another
   * editor's changes.
   *
   * Visibility, featured placement and explicit media cover
   * selection are deliberately excluded from this comparison.
   * Those properties belong to independent mutation paths.
   */
  if (
    normalizeRequiredText(
      expected.title
    ) !==
      existing.title ||

    normalizeNullableText(
      expected.description
    ) !==
      existing.description ||

    normalizeNullableText(
      expected.cover_image_url
    ) !==
      existing.cover_image_url ||

    normalizeDetailsCity(
      expected.city
    ) !==
      normalizeDetailsCity(
        existing.city
      ) ||

    normalizeNullableText(
      expected.category
    ) !==
      existing.category
  ) {
    return {
      success: false,
      error:
        'This collection changed while you were editing. Refresh the page before saving again.',
    }
  }

  /*
   * Retain an unchanged legacy cover URL without forcing
   * unrelated details edits to replace it.
   *
   * New or changed URLs must pass the existing public-image
   * URL restrictions.
   */
  let coverImageUrl =
    existingResult.data
      .cover_image_url

  if (
    values.cover_image_url !==
    existing.cover_image_url
  ) {
    if (
      values.cover_image_url ===
      null
    ) {
      coverImageUrl =
        null
    } else {
      const validation =
        validateDetailsCoverImageUrl(
          values.cover_image_url
        )

      if (
        !validation.valid
      ) {
        return {
          success: false,
          error:
            validation.error,
          fieldErrors: {
            cover_image_url: [
              validation.error,
            ],
          },
        }
      }

      coverImageUrl =
        validation.normalizedUrl
    }
  }

  const rawCollection =
    existingResult.data

  if (
    typeof rawCollection.title !==
    'string'
  ) {
    return {
      success: false,
      error:
        'The current collection could not be verified.',
    }
  }

  const now =
    new Date().toISOString()

  /*
   * The update payload intentionally contains only
   * Collection details.
   */
  let updateQuery =
    supabase
      .from(
        'creator_collections'
      )
      .update({
        title:
          values.title,

        description:
          values.description,

        cover_image_url:
          coverImageUrl,

        city,

        category:
          values.category,

        updated_at:
          now,
      })
      .eq(
        'id',
        collectionId
      )
      .eq(
        'user_id',
        user.id
      )
      .eq(
        'title',
        rawCollection.title
      )

  /*
   * Apply the authoritative pre-update field values to the
   * UPDATE itself.
   *
   * This closes the gap between reading the previous values
   * and executing the update.
   */
  updateQuery =
    rawCollection.description === null
      ? updateQuery.is(
          'description',
          null
        )
      : updateQuery.eq(
          'description',
          rawCollection.description
        )

  updateQuery =
    rawCollection.cover_image_url === null
      ? updateQuery.is(
          'cover_image_url',
          null
        )
      : updateQuery.eq(
          'cover_image_url',
          rawCollection.cover_image_url
        )

  updateQuery =
    rawCollection.city === null
      ? updateQuery.is(
          'city',
          null
        )
      : updateQuery.eq(
          'city',
          rawCollection.city
        )

  updateQuery =
    rawCollection.category === null
      ? updateQuery.is(
          'category',
          null
        )
      : updateQuery.eq(
          'category',
          rawCollection.category
        )

  const updateResult =
    await updateQuery
      .select(
        COLLECTION_DETAILS_SELECT
      )
      .maybeSingle()

  if (
    updateResult.error
  ) {
    console.error(
      '[creator collection page] Collection details update failed:',
      {
        collectionId,
        error:
          updateResult.error,
      }
    )

    return {
      success: false,
      error:
        'The collection details could not be saved. Please try again.',
    }
  }

  if (
    !updateResult.data
  ) {
    return {
      success: false,
      error:
        'This collection changed before your edits could be saved. Refresh the page and try again.',
    }
  }

  const collection =
    normalizeCollectionRow(
      updateResult.data,
      user.id,
      collectionId
    )

  if (
    !collection
  ) {
    console.error(
      '[creator collection page] Updated collection returned an invalid response:',
      {
        collectionId,
      }
    )

    return {
      success: false,
      error:
        'The collection was updated but its response was invalid. Refresh the page.',
    }
  }

  /*
   * Preserve profile, Collection and public route
   * revalidation behavior.
   */
  const profileResult =
    await supabase
      .from('profiles')
      .select('username')
      .eq(
        'id',
        user.id
      )
      .maybeSingle()

  if (
    profileResult.error
  ) {
    console.error(
      '[creator collection page] Owner username query failed:',
      profileResult.error
    )
  }

  const username =
    normalizeNullableText(
      profileResult.data
        ?.username
    )

  revalidateCollectionDetailsPaths({
    collectionId,
    username,

    previousSlug:
      existing.slug,

    currentSlug:
      collection.slug,
  })

  /*
   * Preserve the existing public-Collection reputation
   * refresh behavior.
   */
  if (
    existing.visibility ===
      'public' ||
    collection.visibility ===
      'public'
  ) {
    await safelyRefreshCreatorReputation(
      user.id,
      {
        mutation:
          'creator_collection_updated',

        rankingRefreshMode:
          'affected',

        calculatedAt:
          now,
      }
    )
  }

  return {
    success: true,

    data: {
      collection: {
        id:
          collection.id,

        title:
          collection.title,

        slug:
          collection.slug,

        description:
          collection.description,

        cover_image_url:
          collection.cover_image_url,

        city:
          collection.city,

        category:
          collection.category,

        visibility:
          collection.visibility,

        featured:
          collection.featured,

        sort_order:
          collection.sort_order,

        created_at:
          collection.created_at,

        updated_at:
          collection.updated_at,
      },
    },
  }
}

/* =========================================================
 * Details cache revalidation
 * ======================================================= */

function revalidateCollectionDetailsPaths({
  collectionId,
  username,
  previousSlug,
  currentSlug,
}: {
  collectionId: string
  username: string | null
  previousSlug: string
  currentSlug: string
}): void {
  revalidatePath(
    '/profile'
  )

  revalidatePath(
    '/profile/creator'
  )

  revalidatePath(
    '/profile/creator/collections'
  )

  revalidatePath(
    `/profile/creator/collections/${encodeURIComponent(
      collectionId
    )}`
  )

  if (
    !username
  ) {
    return
  }

  const encodedUsername =
    encodeURIComponent(
      username
    )

  revalidatePath(
    `/u/${encodedUsername}`
  )

  revalidatePath(
    `/u/${encodedUsername}/collections`
  )

  const slugs =
    new Set([
      previousSlug,
      currentSlug,
    ])

  for (
    const slug of slugs
  ) {
    revalidatePath(
      `/u/${encodedUsername}/collections/${encodeURIComponent(
        slug
      )}`
    )
  }
}

/* =========================================================
 * Details city normalization
 * ======================================================= */

function normalizeDetailsCity(
  value: string | null
): string | null {
  if (
    !value
  ) {
    return null
  }

  const normalized =
    normalizeCityKey(
      value
    )

  return normalized.length > 0
    ? normalized
    : null
}

/* =========================================================
 * Legacy cover image URL validation
 *
 * Mirrors the existing Collection update action's
 * public-image URL restrictions.
 * ======================================================= */

type DetailsCoverImageUrlValidation =
  | {
      valid: true
      normalizedUrl: string
    }
  | {
      valid: false
      error: string
    }

function validateDetailsCoverImageUrl(
  value: string
): DetailsCoverImageUrlValidation {
  try {
    const parsed =
      new URL(value)

    if (
      parsed.protocol !==
        'https:' &&
      parsed.protocol !==
        'http:'
    ) {
      return {
        valid: false,
        error:
          'Cover image URL must begin with https:// or http://.',
      }
    }

    if (
      parsed.username ||
      parsed.password
    ) {
      return {
        valid: false,
        error:
          'Cover image URLs containing credentials are not allowed.',
      }
    }

    const hostname =
      parsed.hostname
        .trim()
        .toLowerCase()
        .replace(/^\[|\]$/g, '')
        .replace(/\.$/, '')

    if (
      !hostname
    ) {
      return {
        valid: false,
        error:
          'Cover image URL must include a valid hostname.',
      }
    }

    if (
      isPrivateOrLocalDetailsHostname(
        hostname
      )
    ) {
      return {
        valid: false,
        error:
          'Local and private-network image URLs are not allowed.',
      }
    }

    parsed.hash =
      ''

    if (
      parsed.protocol ===
        'https:' &&
      parsed.port ===
        '443'
    ) {
      parsed.port =
        ''
    }

    if (
      parsed.protocol ===
        'http:' &&
      parsed.port ===
        '80'
    ) {
      parsed.port =
        ''
    }

    return {
      valid: true,
      normalizedUrl:
        parsed.toString(),
    }
  } catch {
    return {
      valid: false,
      error:
        'Enter a valid cover image URL.',
    }
  }
}

function isPrivateOrLocalDetailsHostname(
  hostname: string
): boolean {
  const normalized =
    hostname
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '')

  if (
    !normalized ||
    normalized ===
      'localhost' ||
    normalized.endsWith(
      '.localhost'
    ) ||
    normalized.endsWith(
      '.local'
    )
  ) {
    return true
  }

  if (
    /^10\./.test(
      normalized
    ) ||
    /^127\./.test(
      normalized
    ) ||
    /^169\.254\./.test(
      normalized
    ) ||
    /^192\.168\./.test(
      normalized
    ) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(
      normalized
    )
  ) {
    return true
  }

  if (
    normalized ===
      '::1' ||
    normalized.startsWith(
      'fc'
    ) ||
    normalized.startsWith(
      'fd'
    ) ||
    normalized.startsWith(
      'fe80'
    )
  ) {
    return true
  }

  return false
}

/* =========================================================
 * Page loader
 * ======================================================= */

type CollectionPageLoadResult =
  | {
      status: 'success'
      data: CollectionPageData
    }
  | {
      status:
        'unauthenticated'
    }
  | {
      status: 'not-found'
    }

async function loadCollectionPageData(
  collectionId: string
): Promise<CollectionPageLoadResult> {
  const supabase =
    await createServerClient()

  const {
    data: { user },
    error: authError,
  } =
    await supabase.auth.getUser()

  if (
    authError
  ) {
    console.error(
      '[creator collection page] Authentication failed:',
      authError
    )

    return {
      status:
        'unauthenticated',
    }
  }

  if (
    !user
  ) {
    return {
      status:
        'unauthenticated',
    }
  }

  const [
    profileResult,
    collectionResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(`
        id,
        username,
        creator_mode_enabled
      `)
      .eq(
        'id',
        user.id
      )
      .maybeSingle(),

    supabase
      .from(
        'creator_collections'
      )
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
      .eq(
        'id',
        collectionId
      )
      .eq(
        'user_id',
        user.id
      )
      .maybeSingle(),
  ])

  if (
    profileResult.error
  ) {
    console.error(
      '[creator collection page] Profile query failed:',
      profileResult.error
    )

    throw new Error(
      'The creator profile could not be loaded.'
    )
  }

  if (
    collectionResult.error
  ) {
    console.error(
      '[creator collection page] Collection query failed:',
      collectionResult.error
    )

    throw new Error(
      'The creator collection could not be loaded.'
    )
  }

  if (
    !profileResult.data ||
    !collectionResult.data
  ) {
    return {
      status:
        'not-found',
    }
  }

  const profile =
    normalizeProfileRow(
      profileResult.data,
      user.id
    )

  const collection =
    normalizeCollectionRow(
      collectionResult.data,
      user.id,
      collectionId
    )

  if (
    !profile ||
    !collection
  ) {
    return {
      status:
        'not-found',
    }
  }

  const [
    media,
    venueLayer,
  ] = await Promise.all([
    loadCollectionMediaLayer({
      supabase,
      collection,
      userId:
        user.id,
    }),

    loadCollectionVenueLayer({
      supabase,
      collection,
      userId:
        user.id,
    }),
  ])

  return {
    status:
      'success',

    data: {
      profile,
      collection,
      media,

      selectedVenues:
        venueLayer.selectedVenues,
    },
  }
}

/* =========================================================
 * Focused media loader
 * ======================================================= */

async function loadCollectionMediaLayer({
  supabase,
  collection,
  userId,
}: {
  supabase:
    SupabaseServerClient

  collection:
    CreatorCollectionRow

  userId: string
}): Promise<
  CreatorCollectionMediaRecord[]
> {
  const mediaResult =
    await supabase
      .from(
        'creator_collection_media'
      )
      .select(`
        id,
        collection_id,
        user_id,
        media_type,
        storage_path,
        poster_path,
        caption,
        alt_text,
        venue_id,
        width,
        height,
        duration_seconds,
        sort_order,
        created_at,
        updated_at
      `)
      .eq(
        'collection_id',
        collection.id
      )
      .eq(
        'user_id',
        userId
      )
      .order(
        'sort_order',
        {
          ascending: true,
        }
      )
      .order(
        'created_at',
        {
          ascending: true,
        }
      )

  if (
    mediaResult.error
  ) {
    console.error(
      '[creator collection page] Collection media query failed:',
      {
        userId,

        collectionId:
          collection.id,

        error:
          mediaResult.error,
      }
    )

    throw new Error(
      'Collection media could not be loaded.'
    )
  }

  return normalizeCollectionMediaRows(
    mediaResult.data,
    collection.id,
    userId
  )
}

/* =========================================================
 * Unified collection presentation loader
 *
 * creator_collection_items is the editorial ordering
 * source for canonical and suggested places.
 *
 * Canonical Roam venue relationships remain exclusively
 * in creator_collection_venues.
 * ======================================================= */

async function loadCollectionVenueLayer({
  supabase,
  collection,
  userId,
}: {
  supabase:
    SupabaseServerClient

  collection:
    CreatorCollectionRow

  userId: string
}): Promise<{
  selectedVenues:
    CollectionItemListItem[]
}> {
  const itemsResult =
    await supabase
      .from(
        'creator_collection_items'
      )
      .select(`
        id,
        collection_id,
        source_type,
        source_id,
        custom_title,
        creator_note,
        image_url,
        sort_order,
        created_at
      `)
      .eq(
        'collection_id',
        collection.id
      )
      .order(
        'sort_order',
        {
          ascending: true,
        }
      )
      .order(
        'created_at',
        {
          ascending: true,
        }
      )
      .order(
        'id',
        {
          ascending: true,
        }
      )

  if (
    itemsResult.error
  ) {
    console.error(
      '[creator collection page] Presentation items query failed:',
      {
        userId,

        collectionId:
          collection.id,

        error:
          itemsResult.error,
      }
    )

    throw new Error(
      'Collection items could not be loaded.'
    )
  }

  const rawItems =
    itemsResult.data ??
    []

  /**
   * Do not silently omit unsupported item types.
   * The reorder RPC validates the complete item list,
   * and dropping items from this projection would
   * make successful reordering impossible.
   */
  if (
    rawItems.some(
      (item) =>
        item.source_type !==
          'venue' &&
        item.source_type !==
          'venue_submission'
    )
  ) {
    throw new Error(
      'This collection contains an unsupported item type.'
    )
  }

  const items =
    normalizeCollectionPresentationRows(
      rawItems,
      collection.id
    )

  if (
    items.length !==
    rawItems.length
  ) {
    throw new Error(
      'Some collection presentation records are invalid.'
    )
  }

  const canonicalVenueIds = [
    ...new Set(
      items
        .filter(
          (item) =>
            item.source_type ===
            'venue'
        )
        .map(
          (item) =>
            item.source_id
        )
    ),
  ]

  const submissionIds = [
    ...new Set(
      items
        .filter(
          (item) =>
            item.source_type ===
            'venue_submission'
        )
        .map(
          (item) =>
            item.source_id
        )
    ),
  ]

  const [
    selectedVenueResult,
    submissionsResult,
  ] = await Promise.all([
    canonicalVenueIds.length > 0
      ? supabase
          .from('venues')
          .select(`
            id,
            name,
            slug,
            city,
            description,
            cover_image_url:cover
          `)
          .in(
            'id',
            canonicalVenueIds
          )
      : Promise.resolve({
          data: [],
          error: null,
        }),

    submissionIds.length > 0
      ? supabase
          .from(
            'creator_venue_submissions'
          )
          .select(`
            id,
            creator_id,
            venue_name,
            city,
            address,
            category,
            creator_note,
            created_at
          `)
          .eq(
            'creator_id',
            userId
          )
          .in(
            'id',
            submissionIds
          )
      : Promise.resolve({
          data: [],
          error: null,
        }),
  ])

  if (
    selectedVenueResult.error
  ) {
    console.error(
      '[creator collection page] Selected venue query failed:',
      {
        userId,

        collectionId:
          collection.id,

        error:
          selectedVenueResult.error,
      }
    )

    throw new Error(
      'Selected collection venues could not be loaded.'
    )
  }

  if (
    submissionsResult.error
  ) {
    console.error(
      '[creator collection page] Suggested place query failed:',
      {
        userId,

        collectionId:
          collection.id,

        error:
          submissionsResult.error,
      }
    )

    throw new Error(
      'Suggested collection places could not be loaded.'
    )
  }

  const selectedVenueRows =
    normalizeVenueRows(
      selectedVenueResult.data
    )

  const selectedVenueById =
    new Map(
      selectedVenueRows.map(
        (venue) => [
          venue.id,
          venue,
        ] as const
      )
    )

  const submissionRows =
    normalizeCreatorVenueSubmissionRows(
      submissionsResult.data,
      userId
    )

  const submissionById =
    new Map(
      submissionRows.map(
        (submission) => [
          submission.id,
          submission,
        ] as const
      )
    )

  /**
   * Presentation IDs are authoritative for both
   * removal and transactional reordering.
   *
   * The canonical venue's venues.id is kept separately
   * as item_id for venue profile links and the picker.
   */
  const selectedVenues =
    items.map(
      (
        item
      ): CollectionItemListItem => {
        if (
          item.source_type ===
          'venue'
        ) {
          const venue =
            selectedVenueById.get(
              item.source_id
            )

          if (
            !venue
          ) {
            throw new Error(
              'A canonical collection venue could not be resolved.'
            )
          }

          return {
            id:
              item.id,

            collection_id:
              collection.id,

            item_type:
              'venue',

            item_id:
              venue.id,

            title:
              venue.name,

            subtitle:
              venue.category,

            description:
              item.creator_note ??
              venue.description,

            image_url:
              item.image_url ??
              venue.cover_image_url,

            href:
              buildVenueProfileHref(
                venue
              ),

            city:
              venue.city,

            sort_order:
              item.sort_order,

            created_at:
              item.created_at,

            updated_at:
              null,
          }
        }

        const submission =
          submissionById.get(
            item.source_id
          )

        if (
          !submission
        ) {
          throw new Error(
            'A suggested collection place could not be resolved.'
          )
        }

        return {
          id:
            item.id,

          collection_id:
            collection.id,

          item_type:
            'venue_submission',

          /**
           * Submission UUID, not venues.id.
           * This must never become a Flow venue ID.
           */
          item_id:
            submission.id,

          title:
            item.custom_title ??
            submission.venue_name,

          subtitle:
            submission.category ??
            submission.address,

          description:
            item.creator_note ??
            submission.creator_note,

          image_url:
            item.image_url,

          /**
           * Suggested places are editorial entries.
           * No canonical venue profile is fabricated.
           */
          href:
            null,

          city:
            submission.city,

          sort_order:
            item.sort_order,

          created_at:
            item.created_at,

          updated_at:
            null,
        }
      }
    )

  return {
    selectedVenues,
  }
}

/* =========================================================
 * Feedback normalization
 * ======================================================= */

function normalizeActionFeedback({
  status,
  message,
}: {
  status: unknown
  message: unknown
}):
  | {
      status:
        | 'success'
        | 'error'
      message: string
    }
  | null {
  if (
    status !== 'success' &&
    status !== 'error'
  ) {
    return null
  }

  return {
    status,

    message:
      normalizeFeedbackMessage(
        message
      ) ??
      (
        status === 'success'
          ? 'Collection updated successfully.'
          : 'The requested collection change could not be completed.'
      ),
  }
}

function normalizeFeedbackMessage(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const normalized =
    value
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 300)

  return normalized.length > 0
    ? normalized
    : null
}

/* =========================================================
 * Row normalization
 * ======================================================= */

function normalizeProfileRow(
  value: unknown,
  expectedUserId: string
): ProfileRow | null {
  if (
    !isRecord(value)
  ) {
    return null
  }

  if (
    value.id !==
    expectedUserId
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

function normalizeCollectionRow(
  value: unknown,
  expectedUserId: string,
  expectedCollectionId: string
): CreatorCollectionRow | null {
  if (
    !isRecord(value)
  ) {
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

  const visibility =
    value.visibility ===
      'public' ||
    value.visibility ===
      'private'
      ? value.visibility
      : null

  const createdAt =
    normalizeIsoDate(
      value.created_at
    )

  const updatedAt =
    normalizeIsoDate(
      value.updated_at
    )

  if (
    id !==
      expectedCollectionId ||
    userId !==
      expectedUserId ||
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

    user_id:
      userId,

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
      normalizeUuid(
        value.cover_media_id
      ),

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

    created_at:
      createdAt,

    updated_at:
      updatedAt,
  }
}

function normalizeCollectionMediaRows(
  value: unknown,
  expectedCollectionId: string,
  expectedUserId: string
): CreatorCollectionMediaRecord[] {
  if (
    !Array.isArray(value)
  ) {
    return []
  }

  return value
    .map(
      (
        row
      ): CreatorCollectionMediaRecord | null => {
        if (
          !isRecord(row)
        ) {
          return null
        }

        const id =
          normalizeUuid(
            row.id
          )

        const collectionId =
          normalizeUuid(
            row.collection_id
          )

        const userId =
          normalizeUuid(
            row.user_id
          )

        const mediaType =
          row.media_type ===
            'image' ||
          row.media_type ===
            'video'
            ? row.media_type
            : null

        const storagePath =
          normalizeStoragePath(
            row.storage_path
          )

        const createdAt =
          normalizeIsoDate(
            row.created_at
          )

        const updatedAt =
          normalizeIsoDate(
            row.updated_at
          )

        if (
          !id ||
          collectionId !==
            expectedCollectionId ||
          userId !==
            expectedUserId ||
          !mediaType ||
          !storagePath ||
          !createdAt ||
          !updatedAt
        ) {
          return null
        }

        return {
          id,

          collection_id:
            collectionId,

          user_id:
            userId,

          media_type:
            mediaType,

          storage_path:
            storagePath,

          poster_path:
            normalizeStoragePath(
              row.poster_path
            ),

          caption:
            normalizeNullableText(
              row.caption
            ),

          alt_text:
            normalizeNullableText(
              row.alt_text
            ),

          venue_id:
            normalizeUuid(
              row.venue_id
            ),

          width:
            normalizePositiveInteger(
              row.width
            ),

          height:
            normalizePositiveInteger(
              row.height
            ),

          duration_seconds:
            normalizeNonNegativeNumber(
              row.duration_seconds
            ),

          sort_order:
            normalizeNonNegativeInteger(
              row.sort_order
            ),

          created_at:
            createdAt,

          updated_at:
            updatedAt,
        }
      }
    )
    .filter(
      (
        row
      ): row is CreatorCollectionMediaRecord =>
        row !== null
    )
    .sort(
      (
        first,
        second
      ) => {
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
          Date.parse(
            first.created_at
          ) -
          Date.parse(
            second.created_at
          )

        if (
          createdComparison !== 0 &&
          !Number.isNaN(
            createdComparison
          )
        ) {
          return createdComparison
        }

        return first.id.localeCompare(
          second.id
        )
      }
    )
}

/**
 * Validate presentation records without silently
 * dropping invalid IDs from the ordered sequence.
 *
 * This is important because the reorder RPC requires
 * the complete set of presentation-item UUIDs.
 */
function normalizeCollectionPresentationRows(
  value: unknown,
  expectedCollectionId: string
): CreatorCollectionPresentationRow[] {
  if (
    !Array.isArray(value)
  ) {
    return []
  }

  const rows =
    value.map(
      (
        row
      ): CreatorCollectionPresentationRow | null => {
        if (
          !isRecord(row)
        ) {
          return null
        }

        const id =
          normalizeUuid(
            row.id
          )

        const collectionId =
          normalizeUuid(
            row.collection_id
          )

        const sourceType =
          row.source_type ===
            'venue' ||
          row.source_type ===
            'venue_submission'
            ? row.source_type
            : null

        const sourceId =
          normalizeUuid(
            row.source_id
          )

        const createdAt =
          normalizeIsoDate(
            row.created_at
          )

        if (
          !id ||
          collectionId !==
            expectedCollectionId ||
          !sourceType ||
          !sourceId ||
          !createdAt
        ) {
          return null
        }

        return {
          id,

          collection_id:
            collectionId,

          source_type:
            sourceType,

          source_id:
            sourceId,

          custom_title:
            normalizeNullableText(
              row.custom_title
            ),

          creator_note:
            normalizeNullableText(
              row.creator_note
            ),

          image_url:
            normalizeNullableText(
              row.image_url
            ),

          sort_order:
            normalizeNonNegativeInteger(
              row.sort_order
            ),

          created_at:
            createdAt,
        }
      }
    )

  /**
   * The caller compares lengths and refuses to render
   * a partial collection if a record is invalid.
   */
  return rows.filter(
    (
      row
    ): row is CreatorCollectionPresentationRow =>
      row !== null
  )
}

/**
 * Normalize creator-suggested places from the existing
 * owner-scoped submission table.
 *
 * No administrative review metadata is needed here.
 */
function normalizeCreatorVenueSubmissionRows(
  value: unknown,
  expectedCreatorId: string
): CreatorVenueSubmissionRow[] {
  if (
    !Array.isArray(value)
  ) {
    return []
  }

  return value
    .map(
      (
        row
      ): CreatorVenueSubmissionRow | null => {
        if (
          !isRecord(row)
        ) {
          return null
        }

        const id =
          normalizeUuid(
            row.id
          )

        const creatorId =
          normalizeUuid(
            row.creator_id
          )

        const venueName =
          normalizeRequiredText(
            row.venue_name
          )

        const city =
          normalizeRequiredText(
            row.city
          )

        const createdAt =
          normalizeIsoDate(
            row.created_at
          )

        if (
          !id ||
          creatorId !==
            expectedCreatorId ||
          !venueName ||
          !city ||
          !createdAt
        ) {
          return null
        }

        return {
          id,

          creator_id:
            creatorId,

          venue_name:
            venueName,

          city,

          address:
            normalizeNullableText(
              row.address
            ),

          category:
            normalizeNullableText(
              row.category
            ),

          creator_note:
            normalizeNullableText(
              row.creator_note
            ),

          created_at:
            createdAt,
        }
      }
    )
    .filter(
      (
        row
      ): row is CreatorVenueSubmissionRow =>
        row !== null
    )
}

function normalizeVenueRows(
  value: unknown
): VenueRow[] {
  if (
    !Array.isArray(value)
  ) {
    return []
  }

  const byId =
    new Map<
      string,
      VenueRow
    >()

  for (
    const rawRow of value
  ) {
    if (
      !isRecord(rawRow)
    ) {
      continue
    }

    const id =
      normalizeUuid(
        rawRow.id
      )

    const name =
      normalizeRequiredText(
        rawRow.name
      )

    if (
      !id ||
      !name
    ) {
      continue
    }

    byId.set(
      id,
      {
        id,
        name,

        slug:
          normalizeNullableText(
            rawRow.slug
          ),

        city:
          normalizeNullableText(
            rawRow.city
          ),

        category:
          null,

        description:
          normalizeNullableText(
            rawRow.description
          ),

        cover_image_url:
          normalizeNullableText(
            rawRow.cover_image_url
          ),

        created_at:
          null,
      }
    )
  }

  return [
    ...byId.values(),
  ].sort(
    (
      first,
      second
    ) =>
      first.name.localeCompare(
        second.name,
        undefined,
        {
          sensitivity:
            'base',
        }
      )
  )
}

/* =========================================================
 * Venue helpers
 * ======================================================= */

function buildVenueProfileHref(
  venue: VenueRow
): string {
  const identifier =
    venue.slug ??
    venue.id

  return `/venues/${encodeURIComponent(
    identifier
  )}`
}

/* =========================================================
 * Primitive helpers
 * ======================================================= */

type SupabaseServerClient =
  Awaited<
    ReturnType<
      typeof createServerClient
    >
  >

function normalizeCollectionId(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const normalized =
    value.trim()

  if (
    !normalized ||
    !isUuid(
      normalized
    )
  ) {
    return null
  }

  return normalized
}

function normalizeUuid(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const normalized =
    value.trim()

  return isUuid(
    normalized
  )
    ? normalized
    : null
}

function isUuid(
  value: string
): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  )
}

function normalizeRequiredText(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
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
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const normalized =
    value
      .trim()
      .replace(/\s+/g, ' ')

  return normalized.length > 0
    ? normalized
    : null
}

function normalizeStoragePath(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const normalized =
    value.trim()

  if (
    !normalized ||
    normalized.startsWith(
      '/'
    ) ||
    normalized.includes(
      '..'
    )
  ) {
    return null
  }

  return normalized
}

function normalizePositiveInteger(
  value: unknown
): number | null {
  if (
    typeof value !==
      'number' ||
    !Number.isFinite(
      value
    )
  ) {
    return null
  }

  const normalized =
    Math.trunc(
      value
    )

  return normalized > 0
    ? normalized
    : null
}

function normalizeNonNegativeInteger(
  value: unknown
): number {
  if (
    typeof value !==
      'number' ||
    !Number.isFinite(
      value
    )
  ) {
    return 0
  }

  return Math.max(
    0,
    Math.trunc(
      value
    )
  )
}

function normalizeNonNegativeNumber(
  value: unknown
): number | null {
  if (
    typeof value !==
      'number' ||
    !Number.isFinite(
      value
    ) ||
    value < 0
  ) {
    return null
  }

  return value
}

function normalizeIsoDate(
  value: unknown
): string | null {
  if (
    typeof value !==
    'string'
  ) {
    return null
  }

  const timestamp =
    Date.parse(
      value
    )

  if (
    Number.isNaN(
      timestamp
    )
  ) {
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
    typeof value ===
      'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}