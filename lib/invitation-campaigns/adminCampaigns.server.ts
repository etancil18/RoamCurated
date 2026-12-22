// lib/invitation-campaigns/adminCampaigns.server.ts

import 'server-only'

import { z } from 'zod'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_ROUTES,
  INVITATION_CAMPAIGN_RPCS,
  INVITATION_CAMPAIGN_STATUSES_BY_OPERATION,
  INVITATION_CAMPAIGN_TABLES,
} from './constants'

import {
  InvitationCampaignInventoryError,
  loadInvitationCampaignVenuePreviews,
  normalizeInvitationCampaignCity,
  validateInvitationCampaignInventory,
} from './inventory.server'

import {
  InvitationCampaignFeaturedCollectionError,
  assertInvitationCampaignFeaturedCollectionEligible,
  loadInvitationCampaignFeaturedCollectionPreview,
} from './featuredCollection.server'

import {
  formatInvitationCampaignValidationError,
  invitationCampaignAdminListQuerySchema,
  invitationCampaignClaimRowSchema,
  invitationCampaignDraftSchema,
  invitationCampaignEventRowSchema,
  invitationCampaignIdSchema,
  invitationCampaignOperationSchema,
  invitationCampaignPaginationQuerySchema,
  invitationCampaignRevisionSchema,
  invitationCampaignRowSchema,
  saveInvitationCampaignDraftV2RpcArgsSchema,
  saveInvitationCampaignDraftRpcResultSchema,
  transitionInvitationCampaignRpcArgsSchema,
  transitionInvitationCampaignRpcResultSchema,
} from './schemas'

import type {
  InvitationCampaignAdminClaim,
  InvitationCampaignAdminClaimListResult,
  InvitationCampaignAdminDetail,
  InvitationCampaignAdminDetailResult,
  InvitationCampaignAdminEvent,
  InvitationCampaignAdminEventListResult,
  InvitationCampaignAdminListQuery,
  InvitationCampaignAdminListResult,
  InvitationCampaignAdminSummary,
  InvitationCampaignApiErrorCode,
  InvitationCampaignAvailability,
  InvitationCampaignCapacity,
  InvitationCampaignClaimRow,
  InvitationCampaignEffectiveStatus,
  InvitationCampaignEventRow,
  InvitationCampaignOperation,
  InvitationCampaignPagination,
  InvitationCampaignRow,
  InvitationCampaignStatus,
  InvitationCampaignValidationIssue,
  InvitationCampaignVenuePreview,
  SaveInvitationCampaignDraftOptions,
  SaveInvitationCampaignDraftResult,
  SaveInvitationCampaignDraftV2RpcArgs,
  TransitionInvitationCampaignOptions,
  TransitionInvitationCampaignResult,
  TransitionInvitationCampaignRpcArgs,
} from './types'

const CAMPAIGN_COLUMNS = `
  id,
  created_by,
  campaign_name,
  slug,
  introductory_note,
  creative_premise,
  internal_notes,
  collection_title,
  collection_description,
  collection_city,
  collection_category,
  suggested_venue_ids,
  campaign_source,
  max_claims,
  status,
  revision,
  activated_at,
  expires_at,
  closed_at,
  closed_by,
  created_at,
  updated_at,
  featured_collection_id
`

const CLAIM_COLUMNS = `
  id,
  campaign_id,
  recipient_user_id,
  collection_id,
  campaign_revision,
  claimed_at
`

const EVENT_COLUMNS = `
  id,
  campaign_id,
  claim_id,
  event_type,
  actor_user_id,
  campaign_revision,
  previous_status,
  resulting_status,
  occurred_at
`

const CAMPAIGN_SCAN_BATCH_SIZE = 100

const COUNT_QUERY_CONCURRENCY = 8

const MAX_QUERY_OFFSET =
  2_147_483_647 -
  INVITATION_CAMPAIGN_LIMITS.maxPageSize

const campaignRowsSchema =
  z.array(
    invitationCampaignRowSchema
  )

const campaignClaimRowsSchema =
  z.array(
    invitationCampaignClaimRowSchema
  )

const campaignEventRowsSchema =
  z.array(
    invitationCampaignEventRowSchema
  )

type CampaignDatabaseError = {
  code?: string | null
  message?: string | null
}

type CampaignMutationContext =
  | 'save_draft'
  | 'transition'

type CampaignPageInput = {
  page: number
  pageSize: number
}

type CampaignHistoryOptions =
  CampaignPageInput & {
    campaignId: string
  }

export class InvitationCampaignAdminError extends Error {
  readonly code: InvitationCampaignApiErrorCode

  readonly status: number

  readonly details?: InvitationCampaignValidationIssue[]

  constructor({
    message,
    code,
    status,
    details,
  }: {
    message: string
    code: InvitationCampaignApiErrorCode
    status: number
    details?: InvitationCampaignValidationIssue[]
  }) {
    super(message)

    this.name =
      'InvitationCampaignAdminError'

    this.code = code

    this.status = status

    this.details = details
  }
}

/* Administrative authorization */

async function assertCampaignAdministrator(
  expectedActorUserId?: string
): Promise<string> {
  const auth =
    await requireVenueAdmin()

  if (auth.ok === false) {
    const status =
      auth.response.status === 401
        ? 401
        : 403

    throw new InvitationCampaignAdminError({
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

  const actorUserId =
    parseInput(
      invitationCampaignIdSchema,
      auth.user.id
    )

  if (
    expectedActorUserId !== undefined
  ) {
    const expected =
      parseInput(
        invitationCampaignIdSchema,
        expectedActorUserId
      )

    if (
      expected !== actorUserId
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Administrative account changed. Retry the request.',

        code:
          'ACCOUNT_CHANGED',

        status: 403,
      })
    }
  }

  return actorUserId
}

/* Validation and error handling */

function parseInput<T>(
  schema: z.ZodType<T>,
  value: unknown
): T {
  const parsed =
    schema.safeParse(value)

  if (!parsed.success) {
    throw new InvitationCampaignAdminError({
      message:
        'Invalid invitation campaign request.',

      code:
        'INVALID_REQUEST',

      status: 400,

      details:
        formatInvitationCampaignValidationError(
          parsed.error
        ),
    })
  }

  return parsed.data
}

function parseDatabasePayload<T>(
  schema: z.ZodType<T>,
  value: unknown,
  context: string
): T {
  const parsed =
    schema.safeParse(value)

  if (!parsed.success) {
    console.error(
      '[invitation-campaigns/admin] Invalid database projection:',
      context
    )

    throw new InvitationCampaignAdminError({
      message:
        'Campaign data could not be verified.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

  return parsed.data
}

function throwDatabaseError(
  error: CampaignDatabaseError,
  context: string
): never {
  console.error(
    '[invitation-campaigns/admin] Database operation failed:',
    {
      context,
      code:
        error.code ?? null,
    }
  )

  throw new InvitationCampaignAdminError({
    message:
      'The invitation campaign operation could not be completed.',

    code:
      'DATABASE_ERROR',

    status: 500,
  })
}

function throwMutationError(
  error: CampaignDatabaseError,
  context: CampaignMutationContext
): never {
  const message =
    error.message ?? ''

  if (
    context === 'save_draft' &&
    error.code === '22023' &&
    message.includes(
      'Featured campaign collection is unavailable or not eligible.'
    )
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'The selected featured Collection is unavailable or is not eligible.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  switch (error.code) {
    case '42501':
      throw new InvitationCampaignAdminError({
        message:
          'Administrative access could not be verified.',

        code:
          'FORBIDDEN',

        status: 403,
      })

    case 'P0002':
      throw new InvitationCampaignAdminError({
        message:
          'Invitation campaign not found.',

        code:
          'NOT_FOUND',

        status: 404,
      })

    case '22023':
    case '22007':
    case '22P02':
    case '23502':
    case '23514':
      throw new InvitationCampaignAdminError({
        message:
          'The campaign contains invalid configuration.',

        code:
          'INVALID_REQUEST',

        status: 400,
      })

    case '23505':
      if (
        context === 'save_draft' &&
        message.includes(
          'tastemaker_campaign_slug_unique'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'This public invitation slug is already in use.',

          code:
            'SLUG_CONFLICT',

          status: 409,
        })
      }

      throw new InvitationCampaignAdminError({
        message:
          'Campaign state changed. Reload before continuing.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '23503':
      if (
        context === 'save_draft' &&
        message.includes(
          'tastemaker_campaign_featured_collection_fkey'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'The selected featured Collection is no longer available. Review the campaign selection.',

          code:
            'CAMPAIGN_CHANGED',

          status: 409,
        })
      }

      if (
        message.includes(
          'suggested campaign venue'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'One or more suggested campaign venues are unavailable.',

          code:
            'INVENTORY_UNAVAILABLE',

          status: 409,
        })
      }

      return throwDatabaseError(
        error,
        context
      )

    case '40001':
      if (
        message.includes(
          'Suggested venue inventory changed'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'Campaign venue inventory changed. Review the suggested venues.',

          code:
            'INVENTORY_CHANGED',

          status: 409,
        })
      }

      throw new InvitationCampaignAdminError({
        message:
          'Campaign state changed. Reload before continuing.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '40P01':
      throw new InvitationCampaignAdminError({
        message:
          'A concurrent campaign operation interrupted this request. Reload and retry.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '55000':
      if (
        message.includes(
          'participation capacity'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'Campaign participation capacity has been reached.',

          code:
            'CAMPAIGN_CAPACITY_REACHED',

          status: 409,
        })
      }

      if (
        message.includes(
          'future campaign expiration'
        )
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'A future expiration date is required to activate or resume this campaign.',

          code:
            'INVALID_REQUEST',

          status: 400,
        })
      }

      if (
        context === 'save_draft'
      ) {
        throw new InvitationCampaignAdminError({
          message:
            'Only draft campaigns can be edited.',

          code:
            'CAMPAIGN_NOT_DRAFT',

          status: 409,
        })
      }

      throw new InvitationCampaignAdminError({
        message:
          'This campaign cannot perform the requested lifecycle transition.',

        code:
          'INVALID_TRANSITION',

        status: 409,
      })

    default:
      return throwDatabaseError(
        error,
        context
      )
  }
}

function rethrowInventoryError(
  error: unknown
): never {
  if (
    error instanceof
    InvitationCampaignInventoryError
  ) {
    throw new InvitationCampaignAdminError({
      message:
        error.message,

      code:
        error.code,

      status:
        error.status,
    })
  }

  throw error
}

function rethrowFeaturedCollectionError(
  error: unknown
): never {
  if (
    error instanceof
    InvitationCampaignFeaturedCollectionError
  ) {
    throw new InvitationCampaignAdminError({
      message:
        error.message,

      code:
        error.code,

      status:
        error.status,
    })
  }

  throw error
}

/* Availability and capacity */

export function calculateInvitationCampaignCapacity(
  maxClaims: number | null,
  claimCount: number
): InvitationCampaignCapacity {
  if (
    !Number.isSafeInteger(claimCount) ||
    claimCount < 0 ||
    (
      maxClaims !== null &&
      (
        !Number.isSafeInteger(maxClaims) ||
        maxClaims <
          INVITATION_CAMPAIGN_LIMITS.minClaims ||
        maxClaims >
          INVITATION_CAMPAIGN_LIMITS.maxClaims
      )
    )
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Campaign participation capacity could not be verified.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

  const remainingClaims =
    maxClaims === null
      ? null
      : Math.max(
          0,
          maxClaims - claimCount
        )

  return {
    maxClaims,
    claimCount,
    remainingClaims,

    capacityReached:
      remainingClaims === 0,
  }
}

export function calculateInvitationCampaignAvailability(
  row: Pick<
    InvitationCampaignRow,
    | 'status'
    | 'activated_at'
    | 'expires_at'
    | 'closed_at'
  >,
  capacity: InvitationCampaignCapacity,
  now = Date.now()
): InvitationCampaignAvailability {
  let effectiveStatus:
    InvitationCampaignEffectiveStatus =
      row.status

  if (
    row.status === 'active'
  ) {
    const activatedAt =
      row.activated_at === null
        ? Number.NaN
        : Date.parse(
            row.activated_at
          )

    const expiresAt =
      row.expires_at === null
        ? Number.NaN
        : Date.parse(
            row.expires_at
          )

    if (
      !Number.isFinite(now) ||
      !Number.isFinite(activatedAt) ||
      !Number.isFinite(expiresAt) ||
      activatedAt > now ||
      expiresAt <= activatedAt
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Campaign availability could not be verified.',

        code:
          'DATABASE_ERROR',

        status: 500,
      })
    }

    if (
      expiresAt <= now
    ) {
      effectiveStatus =
        'expired'
    } else if (
      capacity.capacityReached
    ) {
      effectiveStatus =
        'capacity_reached'
    }
  }

  return {
    status:
      row.status,

    effectiveStatus,

    activatedAt:
      row.activated_at,

    expiresAt:
      row.expires_at,

    closedAt:
      row.closed_at,

    acceptingClaims:
      effectiveStatus === 'active',
  }
}

/* Pagination */

function getPageOffset(
  input: CampaignPageInput
): number {
  const offset =
    (input.page - 1) *
    input.pageSize

  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > MAX_QUERY_OFFSET
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'The requested campaign page is outside the supported range.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  return offset
}

function buildPagination({
  page,
  pageSize,
  totalCount,
}: CampaignPageInput & {
  totalCount: number
}): InvitationCampaignPagination {
  if (
    !Number.isSafeInteger(totalCount) ||
    totalCount < 0
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Campaign pagination could not be verified.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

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
      totalCount > 0,
  }
}

function requireDatabaseCount(
  count: number | null,
  context: string
): number {
  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0
  ) {
    console.error(
      '[invitation-campaigns/admin] Invalid database count:',
      context
    )

    throw new InvitationCampaignAdminError({
      message:
        'Campaign records could not be counted.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

  return count
}

async function mapWithConcurrency<T, R>(
  values: readonly T[],
  callback: (
    value: T
  ) => Promise<R>
): Promise<R[]> {
  const results: R[] = []

  for (
    let index = 0;
    index < values.length;
    index += COUNT_QUERY_CONCURRENCY
  ) {
    const batch =
      values.slice(
        index,
        index + COUNT_QUERY_CONCURRENCY
      )

    const resolved =
      await Promise.all(
        batch.map(callback)
      )

    results.push(
      ...resolved
    )
  }

  return results
}

/* Database loading */

async function loadCampaignRow(
  campaignId: string
): Promise<InvitationCampaignRow> {
  const {
    data,
    error,
  } = await supabaseAdmin
    .from(
      INVITATION_CAMPAIGN_TABLES.campaigns
    )
    .select(
      CAMPAIGN_COLUMNS
    )
    .eq(
      'id',
      campaignId
    )
    .maybeSingle()

  if (error) {
    return throwDatabaseError(
      error,
      'load_campaign'
    )
  }

  if (!data) {
    throw new InvitationCampaignAdminError({
      message:
        'Invitation campaign not found.',

      code:
        'NOT_FOUND',

      status: 404,
    })
  }

  return parseDatabasePayload(
    invitationCampaignRowSchema,
    data,
    'load_campaign'
  )
}

async function countCampaignClaims(
  campaignId: string
): Promise<number> {
  const {
    count,
    error,
  } = await supabaseAdmin
    .from(
      INVITATION_CAMPAIGN_TABLES.claims
    )
    .select('id', {
      count: 'exact',
      head: true,
    })
    .eq(
      'campaign_id',
      campaignId
    )

  if (error) {
    return throwDatabaseError(
      error,
      'count_campaign_claims'
    )
  }

  return requireDatabaseCount(
    count,
    'count_campaign_claims'
  )
}

/* Administrative projections */

function buildCampaignSummary(
  row: InvitationCampaignRow,
  claimCount: number,
  now: number
): InvitationCampaignAdminSummary {
  const capacity =
    calculateInvitationCampaignCapacity(
      row.max_claims,
      claimCount
    )

  const availability =
    calculateInvitationCampaignAvailability(
      row,
      capacity,
      now
    )

  return {
    ...capacity,
    ...availability,

    id:
      row.id,

    campaignName:
      row.campaign_name,

    slug:
      row.slug,

    collectionTitle:
      row.collection_title,

    collectionCity:
      row.collection_city,

    collectionCategory:
      row.collection_category,

    suggestedVenueCount:
      row.suggested_venue_ids.length,

    campaignSource:
      row.campaign_source,

    revision:
      row.revision,

    createdAt:
      row.created_at,

    updatedAt:
      row.updated_at,

    publicPath:
      row.status === 'draft'
        ? null
        : INVITATION_CAMPAIGN_ROUTES.publicInvitation(
            row.slug
          ),
  }
}

async function loadCampaignSummary(
  row: InvitationCampaignRow,
  now: number
): Promise<InvitationCampaignAdminSummary> {
  const claimCount =
    await countCampaignClaims(
      row.id
    )

  return buildCampaignSummary(
    row,
    claimCount,
    now
  )
}

function isCampaignInventoryAvailable(
  row: InvitationCampaignRow,
  venues: InvitationCampaignVenuePreview[]
): boolean {
  if (
    venues.length !==
    row.suggested_venue_ids.length
  ) {
    return false
  }

  try {
    const collectionCity =
      normalizeInvitationCampaignCity(
        row.collection_city
      )

    return venues.every(
      (venue, index) =>
        venue.id ===
          row.suggested_venue_ids[index] &&
        typeof venue.city === 'string' &&
        normalizeInvitationCampaignCity(
          venue.city
        ) === collectionCity
    )
  } catch (error) {
    if (
      error instanceof
      InvitationCampaignInventoryError
    ) {
      return false
    }

    throw error
  }
}

async function loadCampaignDetail(
  campaignId: string
): Promise<InvitationCampaignAdminDetail> {
  const row =
    await loadCampaignRow(
      campaignId
    )

  let venues:
    InvitationCampaignVenuePreview[]

  let claimCount:
    number

  try {
    [
      venues,
      claimCount,
    ] = await Promise.all([
      loadInvitationCampaignVenuePreviews(
        row.suggested_venue_ids
      ),

      countCampaignClaims(
        row.id
      ),
    ])
  } catch (error) {
    return rethrowInventoryError(
      error
    )
  }

  // Showcase resolution is optional and independent of
  // campaign inventory, capacity and mutation success.

  const featuredCollection =
    await loadInvitationCampaignFeaturedCollectionPreview(
      row.featured_collection_id
    )

  const summary =
    buildCampaignSummary(
      row,
      claimCount,
      Date.now()
    )

  return {
    ...summary,

    createdBy:
      row.created_by,

    introductoryNote:
      row.introductory_note,

    creativePremise:
      row.creative_premise,

    internalNotes:
      row.internal_notes,

    collection: {
      title:
        row.collection_title,

      description:
        row.collection_description,

      city:
        row.collection_city,

      category:
        row.collection_category,

      suggestedVenues:
        venues,
    },

    suggestedVenueIds: [
      ...row.suggested_venue_ids,
    ],

    inventoryAvailable:
      isCampaignInventoryAvailable(
        row,
        venues
      ),

    closedBy:
      row.closed_by,

    featuredCollectionId:
      row.featured_collection_id,

    featuredCollection,
  }
}

function mapCampaignClaim(
  row: InvitationCampaignClaimRow
): InvitationCampaignAdminClaim {
  return {
    id:
      row.id,

    campaignId:
      row.campaign_id,

    recipientUserId:
      row.recipient_user_id,

    collectionId:
      row.collection_id,

    campaignRevision:
      row.campaign_revision,

    claimedAt:
      row.claimed_at,
  }
}

function mapCampaignEvent(
  row: InvitationCampaignEventRow
): InvitationCampaignAdminEvent {
  return {
    id:
      row.id,

    campaignId:
      row.campaign_id,

    claimId:
      row.claim_id,

    eventType:
      row.event_type,

    actorUserId:
      row.actor_user_id,

    campaignRevision:
      row.campaign_revision,

    previousStatus:
      row.previous_status,

    resultingStatus:
      row.resulting_status,

    occurredAt:
      row.occurred_at,
  }
}

/* Administrative campaign listing */

function getStoredStatusFilter(
  status: InvitationCampaignEffectiveStatus | null
): InvitationCampaignStatus | null {
  switch (status) {
    case 'expired':
    case 'capacity_reached':
      return 'active'

    default:
      return status
  }
}

function requiresEffectiveStatusFiltering(
  status: InvitationCampaignEffectiveStatus | null
): boolean {
  return (
    status === 'active' ||
    status === 'expired' ||
    status === 'capacity_reached'
  )
}

function matchesCampaignSearch(
  row: InvitationCampaignRow,
  search: string | null
): boolean {
  if (!search) {
    return true
  }

  const normalizedSearch =
    search.toLowerCase()

  const searchableValues = [
    row.campaign_name,
    row.slug,
    row.collection_title,
    row.collection_city,
    row.collection_category,
    row.campaign_source,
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

async function listDirectCampaignPage(
  query: InvitationCampaignAdminListQuery
): Promise<InvitationCampaignAdminListResult> {
  const offset =
    getPageOffset(query)

  const storedStatus =
    getStoredStatusFilter(
      query.status
    )

  let countQuery =
    supabaseAdmin
      .from(
        INVITATION_CAMPAIGN_TABLES.campaigns
      )
      .select('id', {
        count: 'exact',
        head: true,
      })

  if (storedStatus) {
    countQuery =
      countQuery.eq(
        'status',
        storedStatus
      )
  }

  const {
    count,
    error: countError,
  } = await countQuery

  if (countError) {
    return throwDatabaseError(
      countError,
      'count_campaigns'
    )
  }

  const totalCount =
    requireDatabaseCount(
      count,
      'count_campaigns'
    )

  const pagination =
    buildPagination({
      page:
        query.page,

      pageSize:
        query.pageSize,

      totalCount,
    })

  if (
    offset >= totalCount
  ) {
    return {
      campaigns: [],
      pagination,
    }
  }

  let pageQuery =
    supabaseAdmin
      .from(
        INVITATION_CAMPAIGN_TABLES.campaigns
      )
      .select(
        CAMPAIGN_COLUMNS
      )

  if (storedStatus) {
    pageQuery =
      pageQuery.eq(
        'status',
        storedStatus
      )
  }

  const {
    data,
    error,
  } = await pageQuery
    .order('updated_at', {
      ascending: false,
    })
    .order('id', {
      ascending: false,
    })
    .range(
      offset,
      offset + query.pageSize - 1
    )

  if (error) {
    return throwDatabaseError(
      error,
      'list_campaigns'
    )
  }

  const rows =
    parseDatabasePayload(
      campaignRowsSchema,
      data,
      'list_campaigns'
    )

  const now =
    Date.now()

  const campaigns =
    await mapWithConcurrency(
      rows,
      (row) =>
        loadCampaignSummary(
          row,
          now
        )
    )

  return {
    campaigns,
    pagination,
  }
}

async function listFilteredCampaignPage(
  query: InvitationCampaignAdminListQuery
): Promise<InvitationCampaignAdminListResult> {
  const offset =
    getPageOffset(query)

  const endOffset =
    offset + query.pageSize

  const storedStatus =
    getStoredStatusFilter(
      query.status
    )

  const filterEffectiveStatus =
    requiresEffectiveStatusFiltering(
      query.status
    )

  const now =
    Date.now()

  let totalCount = 0

  let scanOffset = 0

  const campaigns:
    InvitationCampaignAdminSummary[] =
      []

  // Effective status depends on expiration and claim count.
  // Filter before pagination without loading recipient records.

  while (true) {
    let scanQuery =
      supabaseAdmin
        .from(
          INVITATION_CAMPAIGN_TABLES.campaigns
        )
        .select(
          CAMPAIGN_COLUMNS
        )

    if (storedStatus) {
      scanQuery =
        scanQuery.eq(
          'status',
          storedStatus
        )
    }

    const {
      data,
      error,
    } = await scanQuery
      .order('updated_at', {
        ascending: false,
      })
      .order('id', {
        ascending: false,
      })
      .range(
        scanOffset,
        scanOffset +
          CAMPAIGN_SCAN_BATCH_SIZE -
          1
      )

    if (error) {
      return throwDatabaseError(
        error,
        'scan_campaigns'
      )
    }

    const rows =
      parseDatabasePayload(
        campaignRowsSchema,
        data,
        'scan_campaigns'
      )

    if (
      rows.length === 0
    ) {
      break
    }

    const candidates =
      rows.filter(
        (row) =>
          matchesCampaignSearch(
            row,
            query.search
          )
      )

    if (
      filterEffectiveStatus
    ) {
      const summaries =
        await mapWithConcurrency(
          candidates,
          (row) =>
            loadCampaignSummary(
              row,
              now
            )
        )

      for (
        const summary of summaries
      ) {
        if (
          summary.effectiveStatus !==
          query.status
        ) {
          continue
        }

        if (
          totalCount >= offset &&
          totalCount < endOffset
        ) {
          campaigns.push(
            summary
          )
        }

        totalCount += 1
      }
    } else {
      const selectedRows:
        InvitationCampaignRow[] =
          []

      for (
        const row of candidates
      ) {
        if (
          totalCount >= offset &&
          totalCount < endOffset
        ) {
          selectedRows.push(
            row
          )
        }

        totalCount += 1
      }

      const summaries =
        await mapWithConcurrency(
          selectedRows,
          (row) =>
            loadCampaignSummary(
              row,
              now
            )
        )

      campaigns.push(
        ...summaries
      )
    }

    if (
      rows.length <
      CAMPAIGN_SCAN_BATCH_SIZE
    ) {
      break
    }

    scanOffset += rows.length

    if (
      scanOffset >
      MAX_QUERY_OFFSET
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Campaign listing exceeded the supported query range.',

        code:
          'DATABASE_ERROR',

        status: 500,
      })
    }
  }

  return {
    campaigns,

    pagination:
      buildPagination({
        page:
          query.page,

        pageSize:
          query.pageSize,

        totalCount,
      }),
  }
}

export async function listInvitationCampaigns(
  input: InvitationCampaignAdminListQuery
): Promise<InvitationCampaignAdminListResult> {
  await assertCampaignAdministrator()

  const query =
    parseInput(
      invitationCampaignAdminListQuerySchema,
      input
    )

  if (
    query.search ||
    requiresEffectiveStatusFiltering(
      query.status
    )
  ) {
    return listFilteredCampaignPage(
      query
    )
  }

  return listDirectCampaignPage(
    query
  )
}

export async function getInvitationCampaign(
  campaignId: string
): Promise<InvitationCampaignAdminDetailResult> {
  await assertCampaignAdministrator()

  const normalizedCampaignId =
    parseInput(
      invitationCampaignIdSchema,
      campaignId
    )

  return {
    campaign:
      await loadCampaignDetail(
        normalizedCampaignId
      ),
  }
}

/* Administrative mutations */

async function reloadCampaignAfterMutation(
  campaignId: string
): Promise<InvitationCampaignAdminDetail> {
  try {
    return await loadCampaignDetail(
      campaignId
    )
  } catch {
    // The RPC has already committed successfully.
    // Do not imply that the mutation was rolled back.

    console.error(
      '[invitation-campaigns/admin] Campaign saved but detail reload failed.'
    )

    throw new InvitationCampaignAdminError({
      message:
        'The campaign operation succeeded, but the updated campaign could not be loaded. Refresh the workspace before retrying.',

      code:
        'DATABASE_ERROR',

      status: 503,
    })
  }
}

export async function saveInvitationCampaignDraft(
  options: SaveInvitationCampaignDraftOptions
): Promise<SaveInvitationCampaignDraftResult> {
  const actorUserId =
    await assertCampaignAdministrator(
      options.actorUserId
    )

  const campaignId =
    parseInput(
      invitationCampaignIdSchema.nullable(),
      options.campaignId
    )

  const expectedRevision =
    parseInput(
      invitationCampaignRevisionSchema.nullable(),
      options.expectedRevision
    )

  const input =
    parseInput(
      invitationCampaignDraftSchema,
      options.input
    )

  if (
    (
      campaignId === null &&
      expectedRevision !== null
    ) ||
    (
      campaignId !== null &&
      expectedRevision === null
    )
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Campaign identity and expected revision are inconsistent.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  let existingFeaturedCollectionId:
    string | null =
      null

  if (
    campaignId !== null
  ) {
    const existing =
      await loadCampaignRow(
        campaignId
      )

    if (
      existing.status !== 'draft'
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Only draft campaigns can be edited.',

        code:
          'CAMPAIGN_NOT_DRAFT',

        status: 409,
      })
    }

    if (
      existing.revision !==
      expectedRevision
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Campaign draft changed. Reload before saving.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })
    }

    existingFeaturedCollectionId =
      existing.featured_collection_id
  }

  const shouldSetFeaturedCollection =
    input.featuredCollectionId !== undefined

  const selectedFeaturedCollectionId =
    input.featuredCollectionId ?? null

  // Verify newly selected or replacement Collections.
  // An existing unavailable showcase must not prevent
  // unrelated draft updates or removal of the selection.

  if (
    shouldSetFeaturedCollection &&
    selectedFeaturedCollectionId !== null &&
    selectedFeaturedCollectionId !==
      existingFeaturedCollectionId
  ) {
    try {
      await assertInvitationCampaignFeaturedCollectionEligible(
        selectedFeaturedCollectionId
      )
    } catch (error) {
      return rethrowFeaturedCollectionError(
        error
      )
    }
  }

  let args:
    SaveInvitationCampaignDraftV2RpcArgs

  try {
    const collectionCity =
      normalizeInvitationCampaignCity(
        input.collectionCity
      )

    const inventory =
      await validateInvitationCampaignInventory({
        collectionCity,

        suggestedVenueIds:
          input.suggestedVenueIds,
      })

    args =
      parseInput(
        saveInvitationCampaignDraftV2RpcArgsSchema,
        {
          p_actor_user_id:
            actorUserId,

          p_campaign_id:
            campaignId,

          p_expected_revision:
            expectedRevision,

          p_campaign_name:
            input.campaignName,

          p_slug:
            input.slug,

          p_introductory_note:
            input.introductoryNote,

          p_creative_premise:
            input.creativePremise,

          p_internal_notes:
            input.internalNotes,

          p_collection_title:
            input.collectionTitle,

          p_collection_description:
            input.collectionDescription,

          p_collection_city:
            collectionCity,

          p_collection_category:
            input.collectionCategory,

          p_suggested_venue_ids:
            inventory.venueIds,

          p_expected_venue_cities:
            inventory.expectedVenueCities,

          p_campaign_source:
            input.campaignSource,

          p_max_claims:
            input.maxClaims,

          p_expires_at:
            input.expiresAt,

          p_featured_collection_id:
            selectedFeaturedCollectionId,

          p_set_featured_collection:
            shouldSetFeaturedCollection,
        }
      )
  } catch (error) {
    return rethrowInventoryError(
      error
    )
  }

  const {
    data,
    error,
  } = await supabaseAdmin.rpc(
    INVITATION_CAMPAIGN_RPCS.saveDraftV2,
    args
  )

  if (error) {
    return throwMutationError(
      error,
      'save_draft'
    )
  }

  const mutation =
    parseDatabasePayload(
      saveInvitationCampaignDraftRpcResultSchema,
      data,
      'save_campaign_draft_result'
    )

  const expectedResultRevision =
    expectedRevision === null
      ? 0
      : expectedRevision + 1

  if (
    (
      campaignId !== null &&
      mutation.campaignId !== campaignId
    ) ||
    mutation.slug !== input.slug ||
    mutation.revision !==
      expectedResultRevision ||
    mutation.outcome !==
      (
        campaignId === null
          ? 'created'
          : 'updated'
      )
  ) {
    console.error(
      '[invitation-campaigns/admin] Unexpected campaign draft result.'
    )

    throw new InvitationCampaignAdminError({
      message:
        'The campaign operation returned an unexpected result. Refresh the workspace before retrying.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

  const campaign =
    await reloadCampaignAfterMutation(
      mutation.campaignId
    )

  return {
    mutation,
    campaign,
  }
}

function assertLifecycleTransitionAllowed(
  row: InvitationCampaignRow,
  operation: InvitationCampaignOperation
): void {
  const allowedStatuses:
    readonly InvitationCampaignStatus[] =
      INVITATION_CAMPAIGN_STATUSES_BY_OPERATION[
        operation
      ]

  if (
    !allowedStatuses.includes(
      row.status
    )
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'This campaign cannot perform the requested lifecycle transition.',

      code:
        'INVALID_TRANSITION',

      status: 409,
    })
  }
}

export async function transitionInvitationCampaign(
  options: TransitionInvitationCampaignOptions
): Promise<TransitionInvitationCampaignResult> {
  const actorUserId =
    await assertCampaignAdministrator(
      options.actorUserId
    )

  const campaignId =
    parseInput(
      invitationCampaignIdSchema,
      options.campaignId
    )

  const expectedRevision =
    parseInput(
      invitationCampaignRevisionSchema,
      options.expectedRevision
    )

  const operation =
    parseInput(
      invitationCampaignOperationSchema,
      options.operation
    )

  const row =
    await loadCampaignRow(
      campaignId
    )

  if (
    row.revision !==
    expectedRevision
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Campaign state changed. Reload before continuing.',

      code:
        'CAMPAIGN_CHANGED',

      status: 409,
    })
  }

  assertLifecycleTransitionAllowed(
    row,
    operation
  )

  let expectedVenueCities:
    string[] | null =
      null

  if (
    operation === 'activate' ||
    operation === 'resume'
  ) {
    if (
      !row.expires_at ||
      Date.parse(
        row.expires_at
      ) <= Date.now()
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'A future campaign expiration is required.',

        code:
          row.activated_at === null
            ? 'INVALID_REQUEST'
            : 'CAMPAIGN_EXPIRED',

        status:
          row.activated_at === null
            ? 400
            : 409,
      })
    }

    const claimCount =
      await countCampaignClaims(
        row.id
      )

    const capacity =
      calculateInvitationCampaignCapacity(
        row.max_claims,
        claimCount
      )

    if (
      capacity.capacityReached
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Campaign participation capacity has been reached.',

        code:
          'CAMPAIGN_CAPACITY_REACHED',

        status: 409,
      })
    }

    try {
      const inventory =
        await validateInvitationCampaignInventory({
          collectionCity:
            row.collection_city,

          suggestedVenueIds:
            row.suggested_venue_ids,
        })

      expectedVenueCities =
        inventory.expectedVenueCities
    } catch (error) {
      return rethrowInventoryError(
        error
      )
    }
  }

  const args:
    TransitionInvitationCampaignRpcArgs =
      parseInput(
        transitionInvitationCampaignRpcArgsSchema,
        {
          p_actor_user_id:
            actorUserId,

          p_campaign_id:
            campaignId,

          p_operation:
            operation,

          p_expected_revision:
            expectedRevision,

          p_expected_venue_cities:
            expectedVenueCities,
        }
      )

  const {
    data,
    error,
  } = await supabaseAdmin.rpc(
    INVITATION_CAMPAIGN_RPCS.transition,
    args
  )

  if (error) {
    return throwMutationError(
      error,
      'transition'
    )
  }

  const mutation =
    parseDatabasePayload(
      transitionInvitationCampaignRpcResultSchema,
      data,
      'transition_campaign_result'
    )

  const expectedOutcomes = {
    activate: 'activated',
    pause: 'paused',
    resume: 'resumed',
    close: 'closed',
  } as const

  if (
    mutation.campaignId !==
      campaignId ||
    mutation.slug !==
      row.slug ||
    mutation.revision !==
      expectedRevision + 1 ||
    mutation.outcome !==
      expectedOutcomes[operation]
  ) {
    console.error(
      '[invitation-campaigns/admin] Unexpected campaign transition result.'
    )

    throw new InvitationCampaignAdminError({
      message:
        'The campaign operation returned an unexpected result. Refresh the workspace before retrying.',

      code:
        'DATABASE_ERROR',

      status: 500,
    })
  }

  const campaign =
    await reloadCampaignAfterMutation(
      mutation.campaignId
    )

  return {
    mutation,
    campaign,
  }
}

/* Administrative participation history */

async function loadCampaignHistoryPage<T>({
  campaignId,
  page,
  pageSize,
  table,
  columns,
  orderColumn,
  schema,
}: CampaignHistoryOptions & {
  table: string

  columns: string

  orderColumn: string

  schema: z.ZodType<T[]>
}): Promise<{
  rows: T[]
  pagination: InvitationCampaignPagination
}> {
  const normalizedCampaignId =
    parseInput(
      invitationCampaignIdSchema,
      campaignId
    )

  const paginationInput =
    parseInput(
      invitationCampaignPaginationQuerySchema,
      {
        page,
        pageSize,
      }
    )

  const offset =
    getPageOffset(
      paginationInput
    )

  await loadCampaignRow(
    normalizedCampaignId
  )

  const {
    count,
    error: countError,
  } = await supabaseAdmin
    .from(table)
    .select('id', {
      count: 'exact',
      head: true,
    })
    .eq(
      'campaign_id',
      normalizedCampaignId
    )

  if (countError) {
    return throwDatabaseError(
      countError,
      'count_campaign_history'
    )
  }

  const totalCount =
    requireDatabaseCount(
      count,
      'count_campaign_history'
    )

  const pagination =
    buildPagination({
      ...paginationInput,

      totalCount,
    })

  if (
    offset >= totalCount
  ) {
    return {
      rows: [],
      pagination,
    }
  }

  const {
    data,
    error,
  } = await supabaseAdmin
    .from(table)
    .select(columns)
    .eq(
      'campaign_id',
      normalizedCampaignId
    )
    .order(
      orderColumn,
      {
        ascending: false,
      }
    )
    .order('id', {
      ascending: false,
    })
    .range(
      offset,
      offset +
        paginationInput.pageSize -
        1
    )

  if (error) {
    return throwDatabaseError(
      error,
      'load_campaign_history'
    )
  }

  const rows =
    parseDatabasePayload(
      schema,
      data,
      'load_campaign_history'
    )

  return {
    rows,
    pagination,
  }
}

export async function listInvitationCampaignClaims(
  options: CampaignHistoryOptions
): Promise<InvitationCampaignAdminClaimListResult> {
  await assertCampaignAdministrator()

  const {
    rows,
    pagination,
  } = await loadCampaignHistoryPage({
    ...options,

    table:
      INVITATION_CAMPAIGN_TABLES.claims,

    columns:
      CLAIM_COLUMNS,

    orderColumn:
      'claimed_at',

    schema:
      campaignClaimRowsSchema,
  })

  return {
    claims:
      rows.map(
        mapCampaignClaim
      ),

    pagination,
  }
}

export async function listInvitationCampaignEvents(
  options: CampaignHistoryOptions
): Promise<InvitationCampaignAdminEventListResult> {
  await assertCampaignAdministrator()

  const {
    rows,
    pagination,
  } = await loadCampaignHistoryPage({
    ...options,

    table:
      INVITATION_CAMPAIGN_TABLES.events,

    columns:
      EVENT_COLUMNS,

    orderColumn:
      'occurred_at',

    schema:
      campaignEventRowsSchema,
  })

  return {
    events:
      rows.map(
        mapCampaignEvent
      ),

    pagination,
  }
}