// lib/invitation-campaigns/featuredCollection.server.ts

import 'server-only'

import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

import {
  isAuthorizedVenueAdminEmail,
  requireVenueAdmin,
} from '@/lib/admin/requireVenueAdmin'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  normalizeCityKey,
  isSupportedCityKey,
} from '@/lib/cities/normalizeCity'

import {
  CREATOR_COLLECTION_MEDIA_LIMITS,
  type CreatorCollectionMediaRecord,
} from '@/lib/creator/collectionMedia'

import {
  resolveCollectionCover,
} from '@/lib/creator/resolveCollectionCover'

import {
  creatorCollectionCoverImageUrlSchema,
  creatorCollectionItemImageUrlSchema,
  nullablePublicUrlSchema,
} from '@/lib/creator/schemas'

import {
  INVITATION_CAMPAIGN_LIMITS,
} from './constants'

import {
  invitationCampaignIdSchema,
  invitationCampaignTimestampSchema,
  invitationCampaignFeaturedCollectionUsernameSchema,
  invitationCampaignFeaturedCollectionSlugSchema,
  invitationCampaignFeaturedCollectionSummarySchema,
  invitationCampaignFeaturedCollectionPreviewSchema,
  invitationCampaignFeaturedCollectionItemPreviewSchema,
  invitationCampaignFeaturedCollectionSearchQuerySchema,
  invitationCampaignFeaturedCollectionSearchResultSchema,
} from './schemas'

import type {
  InvitationCampaignApiErrorCode,
  InvitationCampaignFeaturedCollectionSummary,
  InvitationCampaignFeaturedCollectionPreview,
  InvitationCampaignFeaturedCollectionItemPreview,
  InvitationCampaignFeaturedCollectionSearchQuery,
  InvitationCampaignFeaturedCollectionSearchResult,
  InvitationCampaignPagination,
} from './types'

const COLLECTION_COLUMNS = `
  id,
  user_id,
  title,
  slug,
  description,
  city,
  category,
  visibility,
  cover_image_url,
  cover_media_id,
  created_at,
  updated_at,
  creator:profiles!creator_collections_user_id_fkey!inner(
    id,
    username,
    full_name,
    avatar_url,
    is_public,
    creator_mode_enabled,
    deleted_at
  )
`

const COLLECTION_MEDIA_COLUMNS = `
  id,
  collection_id,
  user_id,
  media_type,
  storage_path,
  sort_order,
  created_at,
  updated_at
`

const COLLECTION_ITEM_COLUMNS = `
  id,
  collection_id,
  source_type,
  source_id,
  image_url
`

const DISCOVERY_BATCH_SIZE = 100

const DISCOVERY_CONCURRENCY = 8

const MAX_DISCOVERY_CANDIDATES = 10_000

const PREVIEW_ITEM_SCAN_LIMIT = 40

const profileRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    username:
      z.string().nullable(),

    full_name:
      z.string().nullable(),

    avatar_url:
      z.string().nullable(),

    is_public:
      z.boolean().nullable(),

    creator_mode_enabled:
      z.boolean(),

    deleted_at:
      invitationCampaignTimestampSchema.nullable(),
  })

const collectionRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    user_id:
      invitationCampaignIdSchema,

    title:
      z.string(),

    slug:
      invitationCampaignFeaturedCollectionSlugSchema,

    description:
      z.string().nullable(),

    city:
      z.string().nullable(),

    category:
      z.string().nullable(),

    visibility:
      z.literal('public'),

    cover_image_url:
      z.string().nullable(),

    cover_media_id:
      invitationCampaignIdSchema.nullable(),

    created_at:
      invitationCampaignTimestampSchema,

    updated_at:
      invitationCampaignTimestampSchema,

    creator:
      profileRowSchema,
  })

const collectionMediaRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    collection_id:
      invitationCampaignIdSchema,

    user_id:
      invitationCampaignIdSchema,

    media_type:
      z.literal('image'),

    storage_path:
      z.string().min(1),

    sort_order:
      z.number().int().min(0),

    created_at:
      invitationCampaignTimestampSchema,

    updated_at:
      invitationCampaignTimestampSchema,
  })

const collectionItemRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    collection_id:
      invitationCampaignIdSchema,

    source_type:
      z.literal('venue'),

    source_id:
      invitationCampaignIdSchema,

    image_url:
      z.string().nullable(),
  })

const venueRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    name:
      z.string().trim().min(1),

    cover:
      z.string().nullable(),
  })

const authorizedAccountSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    email:
      z.string().nullable().optional(),

    email_confirmed_at:
      z.string().nullable().optional(),

    deleted_at:
      z.string().nullable().optional(),

    banned_until:
      z.string().nullable().optional(),
  })

type FeaturedCollectionRow =
  z.infer<typeof collectionRowSchema>

type FeaturedCollectionMediaRow =
  z.infer<typeof collectionMediaRowSchema>

type FeaturedCollectionItemRow =
  z.infer<typeof collectionItemRowSchema>

type PublicVenueRow =
  z.infer<typeof venueRowSchema>

type AuthorizationCache =
  Map<string, Promise<boolean>>

type FeaturedCollectionDiscoveryCandidate = {
  row: FeaturedCollectionRow
  summary: InvitationCampaignFeaturedCollectionSummary
}

type DatabaseError = {
  code?: string | null
}

export class InvitationCampaignFeaturedCollectionError
  extends Error {
  readonly code: InvitationCampaignApiErrorCode

  readonly status: number

  constructor({
    message,
    code,
    status,
  }: {
    message: string
    code: InvitationCampaignApiErrorCode
    status: number
  }) {
    super(message)

    this.name =
      'InvitationCampaignFeaturedCollectionError'

    this.code = code

    this.status = status
  }
}

/* Public data access */

function createFeaturedCollectionPublicClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL
      ?.trim()

  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ?.trim()

  if (
    !supabaseUrl ||
    !supabaseAnonKey
  ) {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Featured Collection services are not configured.',

      code:
        'CONFIGURATION_ERROR',

      status: 500,
    })
  }

  let projectUrl: URL

  try {
    projectUrl =
      new URL(supabaseUrl)

    if (
      (
        projectUrl.protocol !== 'https:' &&
        !(
          process.env.NODE_ENV !== 'production' &&
          projectUrl.protocol === 'http:'
        )
      ) ||
      projectUrl.username ||
      projectUrl.password ||
      projectUrl.search ||
      projectUrl.hash ||
      projectUrl.pathname !== '/'
    ) {
      throw new Error(
        'Invalid Supabase project URL.'
      )
    }
  } catch {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Featured Collection services are not configured.',

      code:
        'CONFIGURATION_ERROR',

      status: 500,
    })
  }

  // Always resolve showcase content through the anonymous
  // public visibility contract, including for signed-in admins.

  const supabase =
    createClient(
      projectUrl.origin,
      supabaseAnonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },

        global: {
          fetch: (
            input,
            init
          ) =>
            fetch(input, {
              ...init,
              cache: 'no-store',
            }),
        },
      }
    )

  return {
    supabase,
    supabaseUrl:
      projectUrl.origin,
  }
}

type FeaturedCollectionPublicClient =
  ReturnType<
    typeof createFeaturedCollectionPublicClient
  >['supabase']

function reportDatabaseError(
  operation: string,
  error: DatabaseError
): void {
  console.error(
    '[invitation-campaigns/featured-collection]',
    operation,
    {
      code:
        error.code ?? null,
    }
  )
}

function throwDatabaseError(
  operation: string,
  error: DatabaseError
): never {
  reportDatabaseError(
    operation,
    error
  )

  throw new InvitationCampaignFeaturedCollectionError({
    message:
      'Could not retrieve featured Collections.',

    code:
      'DATABASE_ERROR',

    status: 503,
  })
}

function throwUnavailableCollection(): never {
  throw new InvitationCampaignFeaturedCollectionError({
    message:
      'The selected featured Collection is unavailable or is not eligible.',

    code:
      'INVALID_REQUEST',

    status: 400,
  })
}

/* Administrative authorization */

async function assertFeaturedCollectionAdministrator(): Promise<void> {
  const authorization =
    await requireVenueAdmin()

  if (authorization.ok === false) {
    const status =
      authorization.response.status === 401
        ? 401
        : 403

    throw new InvitationCampaignFeaturedCollectionError({
      message:
        status === 401
          ? 'You must be signed in.'
          : 'Admin access required.',

      code:
        status === 401
          ? 'UNAUTHORIZED'
          : 'FORBIDDEN',

      status,
    })
  }
}

async function resolveAuthorizedCollectionOwner(
  userId: string
): Promise<boolean> {
  const parsedUserId =
    invitationCampaignIdSchema.safeParse(
      userId
    )

  if (!parsedUserId.success) {
    return false
  }

  const {
    data,
    error,
  } =
    await supabaseAdmin.auth.admin.getUserById(
      parsedUserId.data
    )

  if (error) {
    if (error.status === 404) {
      return false
    }

    console.error(
      '[invitation-campaigns/featured-collection] Owner authorization lookup failed.',
      {
        code:
          error.code ?? null,
      }
    )

    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Collection owner authorization could not be verified.',

      code:
        'DATABASE_ERROR',

      status: 503,
    })
  }

  if (!data.user) {
    return false
  }

  const parsedAccount =
    authorizedAccountSchema.safeParse(
      data.user
    )

  if (!parsedAccount.success) {
    return false
  }

  const account =
    parsedAccount.data

  if (
    account.id !== parsedUserId.data ||
    account.deleted_at ||
    !account.email_confirmed_at ||
    !Number.isFinite(
      Date.parse(
        account.email_confirmed_at
      )
    ) ||
    !isAuthorizedVenueAdminEmail(
      account.email
    )
  ) {
    return false
  }

  if (account.banned_until) {
    const bannedUntil =
      Date.parse(
        account.banned_until
      )

    if (
      !Number.isFinite(bannedUntil) ||
      bannedUntil > Date.now()
    ) {
      return false
    }
  }

  return true
}

function verifyCollectionOwner(
  userId: string,
  cache?: AuthorizationCache
): Promise<boolean> {
  if (!cache) {
    return resolveAuthorizedCollectionOwner(
      userId
    )
  }

  const existing =
    cache.get(userId)

  if (existing) {
    return existing
  }

  const authorization =
    resolveAuthorizedCollectionOwner(
      userId
    )

  cache.set(
    userId,
    authorization
  )

  return authorization
}

/* Public Collection eligibility */

function normalizeOptionalText(
  value: unknown,
  maximumLength?: number
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (
    normalized.length === 0 ||
    /[\u0000-\u001f\u007f-\u009f]/.test(
      normalized
    )
  ) {
    return null
  }

  if (
    maximumLength !== undefined &&
    normalized.length > maximumLength
  ) {
    return null
  }

  return normalized
}

function normalizeCreatorUsername(
  value: string | null
): string | null {
  if (!value) {
    return null
  }

  const normalized =
    value
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')

  const parsed =
    invitationCampaignFeaturedCollectionUsernameSchema.safeParse(
      normalized
    )

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

function normalizeCoverImageUrl(
  value: unknown
): string | null {
  const parsed =
    creatorCollectionCoverImageUrlSchema.safeParse(
      value
    )

  return parsed.success
    ? parsed.data
    : null
}

function normalizeItemImageUrl(
  value: unknown
): string | null {
  const parsed =
    creatorCollectionItemImageUrlSchema.safeParse(
      value
    )

  return parsed.success
    ? parsed.data
    : null
}

function normalizeAvatarUrl(
  value: unknown
): string | null {
  const parsed =
    nullablePublicUrlSchema.safeParse(
      value
    )

  return parsed.success
    ? parsed.data
    : null
}

function parsePublicCollectionRow(
  value: unknown
): FeaturedCollectionRow | null {
  const parsed =
    collectionRowSchema.safeParse(
      value
    )

  if (!parsed.success) {
    return null
  }

  const row =
    parsed.data

  if (
    row.visibility !== 'public' ||
    row.creator.id !== row.user_id ||
    row.creator.is_public === false ||
    row.creator.creator_mode_enabled !== true ||
    row.creator.deleted_at !== null ||
    !normalizeCreatorUsername(
      row.creator.username
    )
  ) {
    return null
  }

  return row
}

function buildPublicCollectionPath({
  username,
  slug,
}: {
  username: string
  slug: string
}): string | null {
  try {
    return `/u/${encodeURIComponent(
      username
    )}/collections/${encodeURIComponent(
      slug
    )}`
  } catch {
    return null
  }
}

function buildFeaturedCollectionSummary(
  row: FeaturedCollectionRow,
  coverImageUrl: string | null =
    normalizeCoverImageUrl(
      row.cover_image_url
    )
): InvitationCampaignFeaturedCollectionSummary | null {
  const username =
    normalizeCreatorUsername(
      row.creator.username
    )

  if (!username) {
    return null
  }

  const publicPath =
    buildPublicCollectionPath({
      username,
      slug: row.slug,
    })

  if (!publicPath) {
    return null
  }

  const parsed =
    invitationCampaignFeaturedCollectionSummarySchema.safeParse({
      id:
        row.id,

      title:
        row.title,

      slug:
        row.slug,

      description:
        row.description,

      city:
        row.city,

      category:
        row.category,

      coverImageUrl,

      creator: {
        username,

        displayName:
          normalizeOptionalText(
            row.creator.full_name,
            160
          ),

        avatarUrl:
          normalizeAvatarUrl(
            row.creator.avatar_url
          ),
      },

      publicPath,
    })

  return parsed.success
    ? parsed.data
    : null
}

async function loadEligibleCollectionRow({
  supabase,
  collectionId,
  authorizationCache,
}: {
  supabase: FeaturedCollectionPublicClient
  collectionId: string
  authorizationCache?: AuthorizationCache
}): Promise<FeaturedCollectionRow | null> {
  const parsedId =
    invitationCampaignIdSchema.safeParse(
      collectionId
    )

  if (!parsedId.success) {
    return null
  }

  const {
    data,
    error,
  } =
    await supabase
      .from('creator_collections')
      .select(
        COLLECTION_COLUMNS
      )
      .eq(
        'id',
        parsedId.data
      )
      .eq(
        'visibility',
        'public'
      )
      .eq(
        'creator.creator_mode_enabled',
        true
      )
      .is(
        'creator.deleted_at',
        null
      )
      .maybeSingle()

  if (error) {
    throwDatabaseError(
      'Collection lookup failed.',
      error
    )
  }

  const row =
    parsePublicCollectionRow(
      data
    )

  if (
    !row ||
    row.id !== parsedId.data
  ) {
    return null
  }

  const ownerAuthorized =
    await verifyCollectionOwner(
      row.user_id,
      authorizationCache
    )

  if (!ownerAuthorized) {
    return null
  }

  if (
    !buildFeaturedCollectionSummary(row)
  ) {
    return null
  }

  return row
}

function collectionMatchesSearch({
  row,
  search,
  city,
}: {
  row: FeaturedCollectionRow
  search: string | null
  city: string | null
}): boolean {
  if (
    city !== null &&
    normalizeCityKey(row.city) !== city
  ) {
    return false
  }

  if (search === null) {
    return true
  }

  const normalizedSearch =
    search
      .trim()
      .toLowerCase()

  const normalizedUsername =
    normalizeCreatorUsername(
      row.creator.username
    )

  const searchableValues = [
    row.title,
    row.slug,
    normalizedUsername,
    normalizedUsername
      ? `@${normalizedUsername}`
      : null,
    row.creator.full_name,
  ]

  return searchableValues.some(
    (value) =>
      typeof value === 'string' &&
      value
        .toLowerCase()
        .includes(
          normalizedSearch
        )
  )
}

/* Cover media resolution */

function isCanonicalImageStoragePath(
  media: FeaturedCollectionMediaRow
): boolean {
  const expectedPrefix =
    `${media.user_id}/${media.collection_id}/${media.id}/`

  if (
    !media.storage_path.startsWith(
      expectedPrefix
    )
  ) {
    return false
  }

  const filename =
    media.storage_path.slice(
      expectedPrefix.length
    )

  return /^original\.(jpg|png|webp|avif)$/.test(
    filename
  )
}

function toCollectionMediaRecord(
  media: FeaturedCollectionMediaRow
): CreatorCollectionMediaRecord {
  return {
    id:
      media.id,

    collection_id:
      media.collection_id,

    user_id:
      media.user_id,

    media_type:
      'image',

    storage_path:
      media.storage_path,

    poster_path:
      null,

    caption:
      null,

    alt_text:
      null,

    venue_id:
      null,

    width:
      null,

    height:
      null,

    duration_seconds:
      null,

    sort_order:
      media.sort_order,

    created_at:
      media.created_at,

    updated_at:
      media.updated_at,
  }
}

async function loadFeaturedCollectionCoverMedia({
  supabase,
  collection,
}: {
  supabase: FeaturedCollectionPublicClient
  collection: FeaturedCollectionRow
}): Promise<CreatorCollectionMediaRecord[]> {
  const {
    data,
    error,
  } =
    await supabase
      .from(
        'creator_collection_media'
      )
      .select(
        COLLECTION_MEDIA_COLUMNS
      )
      .eq(
        'collection_id',
        collection.id
      )
      .eq(
        'user_id',
        collection.user_id
      )
      .eq(
        'media_type',
        'image'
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
      .limit(
        CREATOR_COLLECTION_MEDIA_LIMITS.maximumItems
      )

  if (error) {
    reportDatabaseError(
      'Collection cover media lookup failed.',
      error
    )

    return []
  }

  const records:
    CreatorCollectionMediaRecord[] = []

  for (
    const value of data ?? []
  ) {
    const parsed =
      collectionMediaRowSchema.safeParse(
        value
      )

    if (!parsed.success) {
      continue
    }

    const media =
      parsed.data

    if (
      media.collection_id !== collection.id ||
      media.user_id !== collection.user_id ||
      !isCanonicalImageStoragePath(
        media
      )
    ) {
      continue
    }

    records.push(
      toCollectionMediaRecord(
        media
      )
    )
  }

  return records
}

async function loadFeaturedCollectionCover({
  supabase,
  supabaseUrl,
  collection,
}: {
  supabase: FeaturedCollectionPublicClient
  supabaseUrl: string
  collection: FeaturedCollectionRow
}): Promise<string | null> {
  const legacyCover =
    normalizeCoverImageUrl(
      collection.cover_image_url
    )

  const media =
    await loadFeaturedCollectionCoverMedia({
      supabase,
      collection,
    })

  const resolvedCover =
    resolveCollectionCover({
      supabaseUrl,

      coverMediaId:
        collection.cover_media_id,

      coverImageUrl:
        legacyCover,

      media,
    })

  return (
    normalizeCoverImageUrl(
      resolvedCover
    ) ??
    legacyCover
  )
}

/* Public editorial venue previews */

async function loadFeaturedCollectionItems({
  supabase,
  collectionId,
}: {
  supabase: FeaturedCollectionPublicClient
  collectionId: string
}): Promise<
  InvitationCampaignFeaturedCollectionItemPreview[]
> {
  const {
    data,
    error,
  } =
    await supabase
      .from(
        'creator_collection_items'
      )
      .select(
        COLLECTION_ITEM_COLUMNS
      )
      .eq(
        'collection_id',
        collectionId
      )
      .eq(
        'source_type',
        'venue'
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
      .limit(
        PREVIEW_ITEM_SCAN_LIMIT
      )

  if (error) {
    reportDatabaseError(
      'Collection item lookup failed.',
      error
    )

    return []
  }

  const collectionItems:
    FeaturedCollectionItemRow[] = []

  for (
    const value of data ?? []
  ) {
    const parsed =
      collectionItemRowSchema.safeParse(
        value
      )

    if (
      !parsed.success ||
      parsed.data.collection_id !== collectionId
    ) {
      continue
    }

    collectionItems.push(
      parsed.data
    )
  }

  if (
    collectionItems.length === 0
  ) {
    return []
  }

  const venueIds = [
    ...new Set(
      collectionItems.map(
        (item) => item.source_id
      )
    ),
  ]

  const venueResult =
    await supabase
      .from('venues')
      .select(
        'id, name, cover'
      )
      .in(
        'id',
        venueIds
      )

  if (venueResult.error) {
    reportDatabaseError(
      'Featured Collection venue lookup failed.',
      venueResult.error
    )

    return []
  }

  const venuesById =
    new Map<
      string,
      PublicVenueRow
    >()

  const requestedVenueIds =
    new Set(venueIds)

  for (
    const value of
      venueResult.data ?? []
  ) {
    const parsed =
      venueRowSchema.safeParse(
        value
      )

    if (
      !parsed.success ||
      !requestedVenueIds.has(
        parsed.data.id
      )
    ) {
      continue
    }

    venuesById.set(
      parsed.data.id,
      parsed.data
    )
  }

  const items:
    InvitationCampaignFeaturedCollectionItemPreview[] =
      []

  const seenItemIds =
    new Set<string>()

  const seenVenueIds =
    new Set<string>()

  for (
    const item of collectionItems
  ) {
    if (
      items.length >=
      INVITATION_CAMPAIGN_LIMITS.featuredCollectionPreviewItems
    ) {
      break
    }

    if (
      seenItemIds.has(item.id) ||
      seenVenueIds.has(item.source_id)
    ) {
      continue
    }

    const venue =
      venuesById.get(
        item.source_id
      )

    if (!venue) {
      continue
    }

    const parsed =
      invitationCampaignFeaturedCollectionItemPreviewSchema.safeParse({
        id:
          item.id,

        sourceType:
          'venue',

        title:
          venue.name,

        imageUrl:
          normalizeItemImageUrl(
            item.image_url
          ) ??
          normalizeItemImageUrl(
            venue.cover
          ),
      })

    if (!parsed.success) {
      continue
    }

    seenItemIds.add(
      item.id
    )

    seenVenueIds.add(
      item.source_id
    )

    items.push(
      parsed.data
    )
  }

  return items
}

/* Administrative discovery */

function normalizeDiscoveryQuery(
  input: unknown
): InvitationCampaignFeaturedCollectionSearchQuery {
  const parsed =
    invitationCampaignFeaturedCollectionSearchQuerySchema.safeParse(
      input
    )

  if (!parsed.success) {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Invalid featured Collection search request.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  const query =
    parsed.data

  if (query.city === null) {
    return query
  }

  const normalizedCity =
    normalizeCityKey(
      query.city
    )

  if (
    !isSupportedCityKey(
      normalizedCity
    )
  ) {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Select a supported Roam city.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  return {
    ...query,

    city:
      normalizedCity,
  }
}

async function mapInBatches<
  T,
  R
>(
  values: readonly T[],
  mapper: (
    value: T
  ) => Promise<R>
): Promise<R[]> {
  const results: R[] = []

  for (
    let offset = 0;
    offset < values.length;
    offset += DISCOVERY_CONCURRENCY
  ) {
    const batch =
      values.slice(
        offset,
        offset + DISCOVERY_CONCURRENCY
      )

    results.push(
      ...(
        await Promise.all(
          batch.map(
            mapper
          )
        )
      )
    )
  }

  return results
}

function compareDiscoveryCandidates(
  a: FeaturedCollectionDiscoveryCandidate,
  b: FeaturedCollectionDiscoveryCandidate
): number {
  const createdAtComparison =
    Date.parse(
      b.row.created_at
    ) -
    Date.parse(
      a.row.created_at
    )

  if (
    createdAtComparison !== 0
  ) {
    return createdAtComparison
  }

  return a.row.id.localeCompare(
    b.row.id
  )
}

async function discoverAuthorizedCollections({
  supabase,
  query,
}: {
  supabase: FeaturedCollectionPublicClient
  query: InvitationCampaignFeaturedCollectionSearchQuery
}): Promise<
  FeaturedCollectionDiscoveryCandidate[]
> {
  const authorizationCache:
    AuthorizationCache =
      new Map()

  const candidates:
    FeaturedCollectionDiscoveryCandidate[] =
      []

  let cursor:
    string | null = null

  let scannedCount = 0

  // Eligibility must be evaluated before pagination.
  // Owner authorization is memoized for this request only.

  while (true) {
    let collectionQuery =
      supabase
        .from(
          'creator_collections'
        )
        .select(
          COLLECTION_COLUMNS
        )
        .eq(
          'visibility',
          'public'
        )
        .eq(
          'creator.creator_mode_enabled',
          true
        )
        .is(
          'creator.deleted_at',
          null
        )
        .order(
          'id',
          {
            ascending: true,
          }
        )
        .limit(
          DISCOVERY_BATCH_SIZE
        )

    if (cursor !== null) {
      collectionQuery =
        collectionQuery.gt(
          'id',
          cursor
        )
    }

    const {
      data,
      error,
    } =
      await collectionQuery

    if (error) {
      throwDatabaseError(
        'Featured Collection discovery failed.',
        error
      )
    }

    const rows =
      data ?? []

    if (rows.length === 0) {
      break
    }

    scannedCount += rows.length

    if (
      scannedCount >
      MAX_DISCOVERY_CANDIDATES
    ) {
      throw new InvitationCampaignFeaturedCollectionError({
        message:
          'Featured Collection discovery is temporarily unavailable.',

        code:
          'INTERNAL_ERROR',

        status: 503,
      })
    }

    const lastRow =
      rows[rows.length - 1]

    const parsedCursor =
      invitationCampaignIdSchema.safeParse(
        lastRow?.id
      )

    if (
      !parsedCursor.success ||
      (
        cursor !== null &&
        parsedCursor.data <= cursor
      )
    ) {
      throw new InvitationCampaignFeaturedCollectionError({
        message:
          'Featured Collection discovery returned an invalid result.',

        code:
          'DATABASE_ERROR',

        status: 503,
      })
    }

    cursor =
      parsedCursor.data

    const matchingRows:
      FeaturedCollectionRow[] = []

    for (
      const value of rows
    ) {
      const row =
        parsePublicCollectionRow(
          value
        )

      if (
        !row ||
        !collectionMatchesSearch({
          row,
          search:
            query.search,
          city:
            query.city,
        })
      ) {
        continue
      }

      matchingRows.push(
        row
      )
    }

    const batchCandidates =
      await mapInBatches(
        matchingRows,
        async (
          row
        ): Promise<
          FeaturedCollectionDiscoveryCandidate | null
        > => {
          const summary =
            buildFeaturedCollectionSummary(
              row
            )

          if (!summary) {
            return null
          }

          const ownerAuthorized =
            await verifyCollectionOwner(
              row.user_id,
              authorizationCache
            )

          if (!ownerAuthorized) {
            return null
          }

          return {
            row,
            summary,
          }
        }
      )

    for (
      const candidate of batchCandidates
    ) {
      if (candidate !== null) {
        candidates.push(
          candidate
        )
      }
    }
  }

  return candidates.sort(
    compareDiscoveryCandidates
  )
}

function buildDiscoveryPagination({
  page,
  pageSize,
  totalCount,
}: {
  page: number
  pageSize: number
  totalCount: number
}): InvitationCampaignPagination {
  const totalPages =
    Math.ceil(
      totalCount / pageSize
    )

  return {
    page,

    pageSize,

    totalCount,

    totalPages,

    hasNextPage:
      page < totalPages,

    hasPreviousPage:
      page > 1 &&
      totalPages > 0,
  }
}

/**
 * Discover public Collections owned by authorized Roam
 * accounts. Eligibility is applied before pagination.
 */
export async function searchInvitationCampaignFeaturedCollections(
  input: unknown
): Promise<
  InvitationCampaignFeaturedCollectionSearchResult
> {
  await assertFeaturedCollectionAdministrator()

  const query =
    normalizeDiscoveryQuery(
      input
    )

  const {
    supabase,
    supabaseUrl,
  } =
    createFeaturedCollectionPublicClient()

  const candidates =
    await discoverAuthorizedCollections({
      supabase,
      query,
    })

  const pagination =
    buildDiscoveryPagination({
      page:
        query.page,

      pageSize:
        query.pageSize,

      totalCount:
        candidates.length,
    })

  const offset =
    (
      query.page - 1
    ) *
    query.pageSize

  if (
    !Number.isSafeInteger(offset) ||
    offset >= candidates.length
  ) {
    return invitationCampaignFeaturedCollectionSearchResultSchema.parse({
      collections: [],

      pagination,
    })
  }

  const pageCandidates =
    candidates.slice(
      offset,
      offset + query.pageSize
    )

  const pageAuthorizationCache:
    AuthorizationCache =
      new Map()

  const resolvedCollections =
    await mapInBatches(
      pageCandidates,
      async ({
        row,
      }): Promise<
        InvitationCampaignFeaturedCollectionSummary | null
      > => {
        const currentRow =
          await loadEligibleCollectionRow({
            supabase,

            collectionId:
              row.id,

            authorizationCache:
              pageAuthorizationCache,
          })

        if (
          !currentRow ||
          currentRow.user_id !== row.user_id ||
          !collectionMatchesSearch({
            row:
              currentRow,

            search:
              query.search,

            city:
              query.city,
          })
        ) {
          return null
        }

        const coverImageUrl =
          await loadFeaturedCollectionCover({
            supabase,
            supabaseUrl,

            collection:
              currentRow,
          })

        return buildFeaturedCollectionSummary(
          currentRow,
          coverImageUrl
        )
      }
    )

  const collections =
    resolvedCollections.filter(
      (
        collection
      ): collection is
        InvitationCampaignFeaturedCollectionSummary =>
        collection !== null
    )

  const parsedResult =
    invitationCampaignFeaturedCollectionSearchResultSchema.safeParse({
      collections,

      pagination,
    })

  if (!parsedResult.success) {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Featured Collection discovery returned an invalid result.',

      code:
        'INTERNAL_ERROR',

      status: 500,
    })
  }

  return parsedResult.data
}

/* Administrative selection verification */

/**
 * Strict verification for new or replacement campaign
 * showcase selections. Presentation media is optional.
 */
export async function assertInvitationCampaignFeaturedCollectionEligible(
  collectionId: string
): Promise<void> {
  await assertFeaturedCollectionAdministrator()

  const parsedId =
    invitationCampaignIdSchema.safeParse(
      collectionId
    )

  if (!parsedId.success) {
    throw new InvitationCampaignFeaturedCollectionError({
      message:
        'Invalid featured Collection ID.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  const {
    supabase,
  } =
    createFeaturedCollectionPublicClient()

  const eligibleCollection =
    await loadEligibleCollectionRow({
      supabase,

      collectionId:
        parsedId.data,
    })

  if (!eligibleCollection) {
    throwUnavailableCollection()
  }
}

/* Public and administrative showcase resolution */

/**
 * Optional editorial showcase resolution.
 *
 * Missing, private, unauthorized or unavailable Collections
 * must never invalidate an otherwise usable invitation.
 */
export async function loadInvitationCampaignFeaturedCollectionPreview(
  collectionId: string | null
): Promise<
  InvitationCampaignFeaturedCollectionPreview | null
> {
  if (collectionId === null) {
    return null
  }

  const parsedId =
    invitationCampaignIdSchema.safeParse(
      collectionId
    )

  if (!parsedId.success) {
    return null
  }

  try {
    const {
      supabase,
      supabaseUrl,
    } =
      createFeaturedCollectionPublicClient()

    const collection =
      await loadEligibleCollectionRow({
        supabase,

        collectionId:
          parsedId.data,
      })

    if (!collection) {
      return null
    }

    const [
      coverImageUrl,
      items,
    ] =
      await Promise.all([
        loadFeaturedCollectionCover({
          supabase,
          supabaseUrl,
          collection,
        }),

        loadFeaturedCollectionItems({
          supabase,

          collectionId:
            collection.id,
        }),
      ])

    // Recheck current visibility and owner authorization
    // after resolving the optional presentation content.

    const currentCollection =
      await loadEligibleCollectionRow({
        supabase,

        collectionId:
          collection.id,
      })

    if (
      !currentCollection ||
      currentCollection.user_id !== collection.user_id ||
      currentCollection.updated_at !== collection.updated_at
    ) {
      return null
    }

    const summary =
      buildFeaturedCollectionSummary(
        currentCollection,
        coverImageUrl
      )

    if (!summary) {
      return null
    }

    const parsedPreview =
      invitationCampaignFeaturedCollectionPreviewSchema.safeParse({
        ...summary,

        items,
      })

    if (!parsedPreview.success) {
      console.error(
        '[invitation-campaigns/featured-collection] Invalid showcase projection.'
      )

      return null
    }

    return parsedPreview.data

  } catch (error) {
    console.error(
      '[invitation-campaigns/featured-collection] Showcase resolution failed.',
      {
        code:
          error instanceof
            InvitationCampaignFeaturedCollectionError
            ? error.code
            : 'INTERNAL_ERROR',
      }
    )

    return null
  }
}