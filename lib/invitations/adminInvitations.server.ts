// lib/invitations/adminInvitations.server.ts

import 'server-only'

import { z } from 'zod'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { getSupabaseAdmin } from '@/lib/supabase/admin'

import {
  normalizeCityKey,
  isSupportedCityKey,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_DATABASE,
  INVITATION_ROUTES,
  INVITATION_FIELD_LIMITS,
  INVITATION_CREDENTIAL_CONFIG,
} from './constants'

import {
  invitationIdSchema,
  invitationUserIdSchema,
  invitationCollectionIdSchema,
  invitationTimestampSchema,
  invitationStatusSchema,
  invitationCredentialVersionSchema,
  invitationDraftInputSchema,
  invitationAdminListQuerySchema,
  invitationAdminListDataSchema,
  invitationAdminListItemSchema,
  invitationAdminDetailDataSchema,
  invitationAdminDetailSchema,
  invitationAdminLifecycleEventSchema,
  invitationAdminCollectionStateSchema,
  invitationLifecycleEventDatabaseRowSchema,
  invitationSuggestedVenueIdsSchema,
  invitationVenuePreviewSchema,
  invitationHttpUrlSchema,
  validatedInvitationVenueSelectionSchema,
  updateInvitationDraftRequestSchema,
  issueInvitationRequestSchema,
  renewInvitationRequestSchema,
  revokeInvitationRequestSchema,
  saveInvitationDraftRpcArgsSchema,
  saveInvitationDraftRpcResultSchema,
  transitionInvitationRpcArgsSchema,
  issueInvitationRpcResultSchema,
  renewInvitationRpcResultSchema,
  revokeInvitationRpcResultSchema,
  issueInvitationDataSchema,
  renewInvitationDataSchema,
  revokeInvitationDataSchema,
  getInvitationDraftFieldErrors,
} from './schemas'

import {
  prepareInvitationCredential,
  InvitationCredentialError,
} from './tokens.server'

import type {
  InvitationId,
  InvitationUserId,
  InvitationStatus,
  InvitationEffectiveStatus,
  InvitationTimestamp,
  InvitationDraftInput,
  InvitationLifecycleOperation,
  InvitationLifecycleRequest,
  InvitationAdminListQuery,
  InvitationAdminListItem,
  InvitationAdminListData,
  InvitationAdminDetail,
  InvitationAdminDetailData,
  InvitationAdminLifecycleEvent,
  InvitationAdminCollectionState,
  InvitationVenuePreview,
  InvitationApiError,
  InvitationErrorCode,
  InvitationFieldValidationIssue,
  ValidatedInvitationVenueSelection,
  SaveInvitationDraftRpcArgs,
  SaveInvitationDraftRpcResult,
  TransitionInvitationRpcArgs,
  IssueInvitationData,
  RenewInvitationData,
  RevokeInvitationData,
} from './types'

type AdminClient =
  ReturnType<typeof getSupabaseAdmin>

type AuthorizedAdministrator = {
  userId: InvitationUserId
  email: string
  client: AdminClient
}

const LIFECYCLE_HISTORY_BATCH_SIZE = 100

const MAX_LIFECYCLE_HISTORY_RECORDS = 10_000

const DETAIL_READ_ATTEMPTS = 2

/* =========================================================
 * Application errors
 * ======================================================= */

export class AdminInvitationError extends Error {
  readonly code: InvitationErrorCode

  readonly status: number

  readonly fieldErrors?:
    InvitationFieldValidationIssue[]

  readonly retryAfterSeconds?: number

  constructor(
    code: InvitationErrorCode,
    message: string,
    status: number,
    options?: {
      fieldErrors?:
        InvitationFieldValidationIssue[]

      retryAfterSeconds?: number
    }
  ) {
    super(message)

    this.name = 'AdminInvitationError'
    this.code = code
    this.status = status
    this.fieldErrors = options?.fieldErrors
    this.retryAfterSeconds =
      options?.retryAfterSeconds
  }
}

export function toAdminInvitationApiError(
  error: unknown
): InvitationApiError {
  if (error instanceof AdminInvitationError) {
    return {
      code: error.code,

      message: error.message,

      ...(error.fieldErrors?.length
        ? {
            fieldErrors: error.fieldErrors,
          }
        : {}),

      ...(error.retryAfterSeconds !== undefined
        ? {
            retryAfterSeconds:
              error.retryAfterSeconds,
          }
        : {}),
    }
  }

  if (error instanceof InvitationCredentialError) {
    return {
      code: 'configuration_error',

      message:
        'Invitation credential delivery is temporarily unavailable.',
    }
  }

  return {
    code: 'internal_error',

    message:
      'The invitation operation could not be completed.',
  }
}

export function getAdminInvitationErrorStatus(
  error: unknown
): number {
  if (error instanceof AdminInvitationError) {
    return error.status
  }

  if (error instanceof InvitationCredentialError) {
    return 503
  }

  return 500
}

function invalidRequest(
  message = 'Invalid invitation request.'
): never {
  throw new AdminInvitationError(
    'invalid_request',
    message,
    400
  )
}

function invalidDatabaseResponse(): never {
  throw new AdminInvitationError(
    'database_error',
    'The invitation service returned an unexpected result.',
    500
  )
}

function databaseReadFailed(): never {
  throw new AdminInvitationError(
    'database_error',
    'Invitation information could not be retrieved.',
    503
  )
}

function staleInvitationState(): never {
  throw new AdminInvitationError(
    'stale_state',
    'This invitation has changed. Reload it before continuing.',
    409
  )
}

function invitationNotFound(): never {
  throw new AdminInvitationError(
    'invitation_not_found',
    'Invitation not found.',
    404
  )
}

function invalidInvitationState(
  message: string
): never {
  throw new AdminInvitationError(
    'invalid_state',
    message,
    409
  )
}

function parseDatabaseResult<
  TSchema extends z.ZodTypeAny,
>(
  schema: TSchema,
  value: unknown
): z.output<TSchema> {
  const result = schema.safeParse(value)

  if (!result.success) {
    invalidDatabaseResponse()
  }

  return result.data
}

function parseRequest<
  TSchema extends z.ZodTypeAny,
>(
  schema: TSchema,
  value: unknown,
  includeDraftFieldErrors = false
): z.output<TSchema> {
  const result = schema.safeParse(value)

  if (!result.success) {
    throw new AdminInvitationError(
      'validation_failed',
      'Review the invitation request and try again.',
      400,
      includeDraftFieldErrors
        ? {
            fieldErrors:
              getInvitationDraftFieldErrors(
                result.error
              ),
          }
        : undefined
    )
  }

  return result.data
}

type DatabaseOperationError = {
  code?: string | null
}

/**
 * Do not expose raw PostgREST messages, database constraint
 * names, correspondence or credential material.
 */
function throwMutationError(
  error: DatabaseOperationError,
  operation:
    | 'save_draft'
    | InvitationLifecycleOperation
): never {
  switch (error.code) {
    case 'P0002':
      invitationNotFound()

    case '40001':
      staleInvitationState()

    case '55000':
      invalidInvitationState(
        operation === 'save_draft'
          ? 'Only unissued invitation drafts can be edited.'
          : 'This invitation cannot perform the requested lifecycle operation.'
      )

    case '22023':
    case '22001':
    case '22P02':
    case '23502':
    case '23514':
      throw new AdminInvitationError(
        'validation_failed',
        'The invitation no longer satisfies its required validation rules.',
        400
      )

    case '23503':
      throw new AdminInvitationError(
        'invalid_venue_selection',
        'One or more selected records are no longer available.',
        409
      )

    case '23505':
      throw new AdminInvitationError(
        'stale_state',
        'The invitation operation encountered a conflicting record. Reload before continuing.',
        409
      )

    case '22003':
      throw new AdminInvitationError(
        'invalid_state',
        'The invitation has reached a supported lifecycle limit.',
        409
      )

    case '42501':
      throw new AdminInvitationError(
        'administrator_required',
        'This administrative operation is not authorized.',
        403
      )

    default:
      throw new AdminInvitationError(
        'database_error',
        'The invitation operation could not be confirmed. Reload its current state before trying again.',
        503
      )
  }
}

/* =========================================================
 * Administrative authorization
 * ======================================================= */

const administrativeAccountSchema = z
  .object({
    id:
      invitationUserIdSchema,

    email:
      z.string().nullable().optional(),

    email_confirmed_at:
      invitationTimestampSchema.nullable().optional(),

    banned_until:
      invitationTimestampSchema.nullable().optional(),

    deleted_at:
      invitationTimestampSchema.nullable().optional(),
  })
  .passthrough()

function normalizeEmail(
  value: string
): string {
  return value.trim().toLowerCase()
}

function parseTimestampMilliseconds(
  value: InvitationTimestamp
): number {
  return Date.parse(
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
  )
}

async function requireInvitationAdministrator():
  Promise<AuthorizedAdministrator> {
  const authorization =
    await requireVenueAdmin()

  if (authorization.ok === false) {
    const status =
      authorization.response.status

    if (status === 401) {
      throw new AdminInvitationError(
        'authentication_required',
        'Sign in to continue.',
        401
      )
    }

    if (status === 403) {
      throw new AdminInvitationError(
        'administrator_required',
        'Administrative access is required.',
        403
      )
    }

    throw new AdminInvitationError(
      'temporarily_unavailable',
      'Administrative authorization could not be verified.',
      503
    )
  }

  const identity =
    invitationUserIdSchema.safeParse(
      authorization.user.id
    )

  if (
    !identity.success ||
    typeof authorization.user.email !== 'string'
  ) {
    throw new AdminInvitationError(
      'administrator_required',
      'Administrative identity could not be verified.',
      403
    )
  }

  const email = normalizeEmail(
    authorization.user.email
  )

  if (!email) {
    throw new AdminInvitationError(
      'administrator_required',
      'Administrative identity could not be verified.',
      403
    )
  }

  let client: AdminClient

  try {
    client = getSupabaseAdmin()
  } catch {
    throw new AdminInvitationError(
      'configuration_error',
      'The invitation service is not available.',
      503
    )
  }

  const {
    data,
    error,
  } = await client.auth.admin.getUserById(
    identity.data
  )

  if (error) {
    if (error.status === 404) {
      throw new AdminInvitationError(
        'administrator_required',
        'The administrative account is unavailable.',
        403
      )
    }

    throw new AdminInvitationError(
      'temporarily_unavailable',
      'Administrative account eligibility could not be verified.',
      503
    )
  }

  const accountResult =
    administrativeAccountSchema.safeParse(
      data?.user
    )

  if (!accountResult.success) {
    throw new AdminInvitationError(
      'administrator_required',
      'The administrative account is unavailable.',
      403
    )
  }

  const account = accountResult.data

  if (
    account.id.toLowerCase() !==
      identity.data.toLowerCase() ||

    !account.email ||

    normalizeEmail(account.email) !== email ||

    !account.email_confirmed_at ||

    account.deleted_at
  ) {
    throw new AdminInvitationError(
      'administrator_required',
      'The administrative account is not eligible.',
      403
    )
  }

  if (account.banned_until) {
    const bannedUntil =
      parseTimestampMilliseconds(
        account.banned_until
      )

    if (
      !Number.isFinite(bannedUntil) ||
      bannedUntil > Date.now()
    ) {
      throw new AdminInvitationError(
        'administrator_required',
        'The administrative account is not eligible.',
        403
      )
    }
  }

  return {
    userId: identity.data,
    email,
    client,
  }
}

/* =========================================================
 * Restricted administrative database projections
 *
 * Credential hashes are intentionally not selected.
 * ======================================================= */

const INVITATION_LIST_SELECT = [
  'id',
  'recipient_name',
  'recipient_email',
  'recipient_handle',
  'bound_user_id',
  'collection_title',
  'collection_city',
  'collection_category',
  'suggested_venue_ids',
  'status',
  'credential_version',
  'campaign_source',
  'issued_at',
  'expires_at',
  'revoked_at',
  'claimed_at',
  'claimed_collection_id',
  'created_at',
  'updated_at',
].join(',')

const INVITATION_DETAIL_SELECT = [
  INVITATION_LIST_SELECT,
  'created_by',
  'personal_note',
  'creative_premise',
  'internal_notes',
  'collection_description',
  'revoked_by',
  'claimed_by',
].join(',')

const INVITATION_EVENT_SELECT = [
  'id',
  'invitation_id',
  'event_type',
  'actor_user_id',
  'credential_version',
  'previous_status',
  'resulting_status',
  'issued_at',
  'expires_at',
  'occurred_at',
].join(',')

const administrativeInvitationListRowSchema = z
  .object({
    id:
      invitationIdSchema,

    recipient_name:
      z.string(),

    recipient_email:
      z.string(),

    recipient_handle:
      z.string().nullable(),

    bound_user_id:
      invitationUserIdSchema.nullable(),

    collection_title:
      z.string(),

    collection_city:
      z.string(),

    collection_category:
      z.string().nullable(),

    suggested_venue_ids:
      invitationSuggestedVenueIdsSchema,

    status:
      invitationStatusSchema,

    credential_version:
      invitationCredentialVersionSchema,

    campaign_source:
      z.string().nullable(),

    issued_at:
      invitationTimestampSchema.nullable(),

    expires_at:
      invitationTimestampSchema.nullable(),

    revoked_at:
      invitationTimestampSchema.nullable(),

    claimed_at:
      invitationTimestampSchema.nullable(),

    claimed_collection_id:
      invitationCollectionIdSchema.nullable(),

    created_at:
      invitationTimestampSchema,

    updated_at:
      invitationTimestampSchema,
  })
  .strict()

const administrativeInvitationDetailRowSchema =
  administrativeInvitationListRowSchema
    .extend({
      created_by:
        invitationUserIdSchema,

      personal_note:
        z.string(),

      creative_premise:
        z.string(),

      internal_notes:
        z.string().nullable(),

      collection_description:
        z.string().nullable(),

      revoked_by:
        invitationUserIdSchema.nullable(),

      claimed_by:
        invitationUserIdSchema.nullable(),
    })

type AdministrativeInvitationListRow =
  z.infer<
    typeof administrativeInvitationListRowSchema
  >

type AdministrativeInvitationDetailRow =
  z.infer<
    typeof administrativeInvitationDetailRowSchema
  >

async function loadInvitationDetailRow(
  client: AdminClient,
  invitationId: InvitationId
): Promise<AdministrativeInvitationDetailRow> {
  const {
    data,
    error,
  } = await client
    .from(
      INVITATION_DATABASE.tables.invitations
    )
    .select(
      INVITATION_DETAIL_SELECT
    )
    .eq('id', invitationId)
    .maybeSingle()

  if (error) {
    databaseReadFailed()
  }

  if (!data) {
    invitationNotFound()
  }

  return parseDatabaseResult(
    administrativeInvitationDetailRowSchema,
    data
  )
}

function getEffectiveInvitationStatus(
  status: InvitationStatus,
  expiresAt: InvitationTimestamp | null,
  nowMilliseconds: number
): InvitationEffectiveStatus {
  if (status !== 'issued') {
    return status
  }

  if (expiresAt === null) {
    invalidDatabaseResponse()
  }

  const expiration =
    parseTimestampMilliseconds(
      expiresAt
    )

  if (!Number.isFinite(expiration)) {
    invalidDatabaseResponse()
  }

  return expiration <= nowMilliseconds
    ? 'expired'
    : 'issued'
}

function projectInvitationListItem(
  row: AdministrativeInvitationListRow,
  nowMilliseconds: number
): InvitationAdminListItem {
  const item: InvitationAdminListItem = {
    id:
      row.id,

    recipient: {
      name:
        row.recipient_name,

      email:
        row.recipient_email,

      handle:
        row.recipient_handle,

      boundUserId:
        row.bound_user_id,
    },

    collectionTitle:
      row.collection_title,

    collectionCity:
      row.collection_city,

    collectionCategory:
      row.collection_category,

    suggestedVenueCount:
      row.suggested_venue_ids.length,

    status:
      row.status,

    effectiveStatus:
      getEffectiveInvitationStatus(
        row.status,
        row.expires_at,
        nowMilliseconds
      ),

    credentialVersion:
      row.credential_version,

    campaignSource:
      row.campaign_source,

    issuedAt:
      row.issued_at,

    expiresAt:
      row.expires_at,

    revokedAt:
      row.revoked_at,

    claimedAt:
      row.claimed_at,

    claimedCollectionId:
      row.claimed_collection_id,

    createdAt:
      row.created_at,

    updatedAt:
      row.updated_at,
  }

  return parseDatabaseResult(
    invitationAdminListItemSchema,
    item
  )
}

/* =========================================================
 * Administrative search
 * ======================================================= */

/**
 * Escape LIKE metacharacters and quote the complete
 * PostgREST filter value before constructing an OR filter.
 */
function buildInvitationSearchFilter(
  search: string
): string {
  if (search.includes('*')) {
    invalidRequest(
      'Search cannot contain wildcard asterisks.'
    )
  }

  const escapedLike = search.replace(
    /[\\%_]/g,
    '\\$&'
  )

  const pattern =
    `%${escapedLike}%`

  const quotedPattern =
    `"${pattern
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')}"`

  return [
    `recipient_name.ilike.${quotedPattern}`,

    `recipient_email.ilike.${quotedPattern}`,

    `collection_title.ilike.${quotedPattern}`,
  ].join(',')
}

/* =========================================================
 * Canonical venue inventory
 * ======================================================= */

const canonicalVenueCityRowSchema = z
  .object({
    id:
      z.string().uuid(),

    city:
      z.string().nullable(),
  })
  .strict()

const canonicalVenuePreviewRowSchema =
  canonicalVenueCityRowSchema.extend({
    name:
      z.string(),

    category:
      z.string().nullable(),

    description:
      z.string().nullable(),

    cover_image_url:
      z.string().nullable(),
  })

function normalizeSupportedInvitationCity(
  value: string
): string {
  const normalized =
    normalizeCityKey(value)

  if (
    !normalized ||
    !isSupportedCityKey(normalized)
  ) {
    throw new AdminInvitationError(
      'unsupported_city',
      'Select a supported Roam city for this Collection.',
      400,
      {
        fieldErrors: [
          {
            field: 'collectionCity',

            message:
              'Select a supported Roam city.',
          },
        ],
      }
    )
  }

  return normalized
}

function invalidSuggestedVenueSelection(
  message: string
): never {
  throw new AdminInvitationError(
    'invalid_venue_selection',
    message,
    400,
    {
      fieldErrors: [
        {
          field: 'suggestedVenueIds',
          message,
        },
      ],
    }
  )
}

async function validateCanonicalVenueSelection(
  client: AdminClient,
  collectionCity: string,
  suggestedVenueIds: string[]
): Promise<ValidatedInvitationVenueSelection> {
  const normalizedCity =
    normalizeSupportedInvitationCity(
      collectionCity
    )

  const venueIds = parseRequest(
    invitationSuggestedVenueIdsSchema,
    suggestedVenueIds
  )

  if (venueIds.length === 0) {
    return parseDatabaseResult(
      validatedInvitationVenueSelectionSchema,
      {
        collectionCity:
          normalizedCity,

        venueIds: [],

        expectedVenueCities: [],
      }
    )
  }

  const {
    data,
    error,
  } = await client
    .from('venues')
    .select('id,city')
    .in('id', venueIds)

  if (error) {
    databaseReadFailed()
  }

  const rows = parseDatabaseResult(
    z.array(canonicalVenueCityRowSchema),
    data
  )

  const rowsById = new Map(
    rows.map((row) => [
      row.id.toLowerCase(),
      row,
    ])
  )

  const expectedVenueCities: string[] = []

  for (const venueId of venueIds) {
    const row =
      rowsById.get(
        venueId.toLowerCase()
      )

    if (
      !row ||
      typeof row.city !== 'string' ||
      row.city.trim().length === 0
    ) {
      invalidSuggestedVenueSelection(
        'One or more suggested places are no longer available.'
      )
    }

    const venueCity =
      normalizeCityKey(row.city)

    if (
      !venueCity ||
      !isSupportedCityKey(venueCity) ||
      venueCity !== normalizedCity
    ) {
      throw new AdminInvitationError(
        'venue_city_mismatch',
        'All suggested places must belong to the proposed Collection city.',
        400,
        {
          fieldErrors: [
            {
              field:
                'suggestedVenueIds',

              message:
                'Remove suggested places outside the selected city.',
            },
          ],
        }
      )
    }

    // Preserve the exact database city value and venue order.
    expectedVenueCities.push(
      row.city
    )
  }

  return parseDatabaseResult(
    validatedInvitationVenueSelectionSchema,
    {
      collectionCity:
        normalizedCity,

      venueIds,

      expectedVenueCities,
    }
  )
}

async function loadSuggestedVenuePreviews(
  client: AdminClient,
  venueIds: string[]
): Promise<{
  suggestedVenues: InvitationVenuePreview[]
  unavailableSuggestedVenueIds: string[]
}> {
  if (venueIds.length === 0) {
    return {
      suggestedVenues: [],
      unavailableSuggestedVenueIds: [],
    }
  }

  const {
    data,
    error,
  } = await client
    .from('venues')
    .select(`
      id,
      name,
      city,
      category:tier,
      description,
      cover_image_url:cover
    `)
    .in('id', venueIds)

  if (error) {
    databaseReadFailed()
  }

  const rows = parseDatabaseResult(
    z.array(canonicalVenuePreviewRowSchema),
    data
  )

  const rowsById = new Map(
    rows.map((row) => [
      row.id.toLowerCase(),
      row,
    ])
  )

  const suggestedVenues:
    InvitationVenuePreview[] = []

  const unavailableSuggestedVenueIds:
    string[] = []

  venueIds.forEach(
    (venueId, position) => {
      const row =
        rowsById.get(
          venueId.toLowerCase()
        )

      if (!row) {
        unavailableSuggestedVenueIds.push(
          venueId
        )

        return
      }

      const coverResult =
        invitationHttpUrlSchema.safeParse(
          row.cover_image_url
        )

      const venue: InvitationVenuePreview = {
        id:
          row.id,

        name:
          row.name,

        city:
          row.city,

        category:
          row.category,

        description:
          row.description,

        coverImageUrl:
          coverResult.success
            ? coverResult.data
            : null,

        position,
      }

      suggestedVenues.push(
        parseDatabaseResult(
          invitationVenuePreviewSchema,
          venue
        )
      )
    }
  )

  return {
    suggestedVenues,
    unavailableSuggestedVenueIds,
  }
}

/* =========================================================
 * Explicit recipient account binding
 * ======================================================= */

async function validateBoundRecipientAccount(
  client: AdminClient,
  draft: InvitationDraftInput
): Promise<void> {
  if (draft.boundUserId === null) {
    return
  }

  const {
    data,
    error,
  } = await client.auth.admin.getUserById(
    draft.boundUserId
  )

  if (error && error.status !== 404) {
    throw new AdminInvitationError(
      'temporarily_unavailable',
      'The selected recipient account could not be verified.',
      503
    )
  }

  const accountResult =
    administrativeAccountSchema.safeParse(
      data?.user
    )

  if (
    !accountResult.success ||
    accountResult.data.id.toLowerCase() !==
      draft.boundUserId.toLowerCase() ||

    !accountResult.data.email ||

    accountResult.data.deleted_at ||

    normalizeEmail(
      accountResult.data.email
    ) !== normalizeEmail(
      draft.recipientEmail
    )
  ) {
    throw new AdminInvitationError(
      'validation_failed',
      'The selected account does not match the invitation recipient.',
      400,
      {
        fieldErrors: [
          {
            field:
              'boundUserId',

            message:
              'Select an account matching the recipient email address.',
          },
        ],
      }
    )
  }

  // Email confirmation is mandatory at claim, not draft creation.
}

/* =========================================================
 * Current native Collection ownership
 * ======================================================= */

const claimedCollectionRowSchema = z
  .object({
    id:
      invitationCollectionIdSchema,

    user_id:
      invitationUserIdSchema,

    title:
      z.string(),

    slug:
      z.string(),

    city:
      z.string().nullable(),

    visibility:
      z.enum(['private', 'public']),

    updated_at:
      invitationTimestampSchema,
  })
  .strict()

const claimedCollectionOwnerRowSchema = z
  .object({
    id:
      invitationUserIdSchema,

    username:
      z.string().nullable(),

    creator_mode_enabled:
      z.boolean(),

    is_public:
      z.boolean().nullable(),

    deleted_at:
      invitationTimestampSchema.nullable(),
  })
  .strict()

async function loadClaimedCollectionState(
  client: AdminClient,
  invitation: AdministrativeInvitationDetailRow
): Promise<InvitationAdminCollectionState> {
  if (invitation.status !== 'claimed') {
    return {
      availability: 'not_claimed',
    }
  }

  const historicalCollectionId =
    invitation.claimed_collection_id

  const claimedBy =
    invitation.claimed_by

  if (
    historicalCollectionId === null ||
    claimedBy === null
  ) {
    invalidDatabaseResponse()
  }

  const unknownState:
    InvitationAdminCollectionState = {
      availability: 'unknown',
      historicalCollectionId,
    }

  const missingState:
    InvitationAdminCollectionState = {
      availability: 'missing',
      historicalCollectionId,
    }

  try {
    const collectionResult =
      await client
        .from('creator_collections')
        .select(`
          id,
          user_id,
          title,
          slug,
          city,
          visibility,
          updated_at
        `)
        .eq(
          'id',
          historicalCollectionId
        )
        .eq(
          'user_id',
          claimedBy
        )
        .maybeSingle()

    if (collectionResult.error) {
      return unknownState
    }

    if (!collectionResult.data) {
      return missingState
    }

    const parsedCollection =
      claimedCollectionRowSchema.safeParse(
        collectionResult.data
      )

    if (!parsedCollection.success) {
      return unknownState
    }

    const collection =
      parsedCollection.data

    if (
      collection.id.toLowerCase() !==
        historicalCollectionId.toLowerCase() ||

      collection.user_id.toLowerCase() !==
        claimedBy.toLowerCase()
    ) {
      return missingState
    }

    const profileResult =
      await client
        .from('profiles')
        .select(`
          id,
          username,
          creator_mode_enabled,
          is_public,
          deleted_at
        `)
        .eq(
          'id',
          claimedBy
        )
        .maybeSingle()

    if (
      profileResult.error ||
      !profileResult.data
    ) {
      return unknownState
    }

    const parsedProfile =
      claimedCollectionOwnerRowSchema.safeParse(
        profileResult.data
      )

    if (!parsedProfile.success) {
      return unknownState
    }

    const profile =
      parsedProfile.data

    if (
      profile.id.toLowerCase() !==
      claimedBy.toLowerCase()
    ) {
      return unknownState
    }

    const username =
      profile.username?.trim() || null

    const profileDeleted =
      profile.deleted_at !== null

    const publiclyEligible =
      collection.visibility === 'public' &&
      profile.creator_mode_enabled &&
      profile.is_public !== false &&
      !profileDeleted &&
      username !== null

    const publicationStatus =
      collection.visibility === 'private'
        ? 'private'
        : publiclyEligible
          ? 'publicly_eligible'
          : 'public_marked_not_eligible'

    const result =
      invitationAdminCollectionStateSchema.safeParse({
        availability:
          'available',

        collectionId:
          collection.id,

        ownerUserId:
          collection.user_id,

        title:
          collection.title,

        slug:
          collection.slug,

        city:
          collection.city,

        visibility:
          collection.visibility,

        creatorUsername:
          username,

        creatorModeEnabled:
          profile.creator_mode_enabled,

        creatorProfilePublic:
          profile.is_public,

        creatorProfileDeleted:
          profileDeleted,

        publicationStatus,

        publicCollectionPath:
          publiclyEligible && username !== null
            ? INVITATION_ROUTES.publicCollection(
                username,
                collection.slug
              )
            : null,

        updatedAt:
          collection.updated_at,
      })

    return result.success
      ? result.data
      : unknownState
  } catch {
    return unknownState
  }
}

/* =========================================================
 * Authoritative lifecycle history
 * ======================================================= */

async function loadInvitationLifecycleHistory(
  client: AdminClient,
  invitationId: InvitationId
): Promise<InvitationAdminLifecycleEvent[]> {
  const events:
    InvitationAdminLifecycleEvent[] = []

  let offset = 0

  while (
    offset < MAX_LIFECYCLE_HISTORY_RECORDS
  ) {
    const {
      data,
      error,
    } = await client
      .from(
        INVITATION_DATABASE.tables.lifecycleEvents
      )
      .select(
        INVITATION_EVENT_SELECT
      )
      .eq(
        'invitation_id',
        invitationId
      )
      .order(
        'occurred_at',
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
      .range(
        offset,

        offset +
          LIFECYCLE_HISTORY_BATCH_SIZE - 1
      )

    if (error) {
      databaseReadFailed()
    }

    const rows = parseDatabaseResult(
      z.array(
        invitationLifecycleEventDatabaseRowSchema
      ),
      data
    )

    for (const row of rows) {
      events.push(
        parseDatabaseResult(
          invitationAdminLifecycleEventSchema,
          {
            id:
              row.id,

            invitationId:
              row.invitation_id,

            eventType:
              row.event_type,

            actorUserId:
              row.actor_user_id,

            credentialVersion:
              row.credential_version,

            previousStatus:
              row.previous_status,

            resultingStatus:
              row.resulting_status,

            issuedAt:
              row.issued_at,

            expiresAt:
              row.expires_at,

            occurredAt:
              row.occurred_at,
          }
        )
      )
    }

    if (
      rows.length <
      LIFECYCLE_HISTORY_BATCH_SIZE
    ) {
      return events
    }

    offset += rows.length
  }

  throw new AdminInvitationError(
    'temporarily_unavailable',
    'The invitation history exceeds the supported detail view. A dedicated history query is required.',
    503
  )
}

/* =========================================================
 * Administrative detail projection
 * ======================================================= */

async function projectInvitationDetail(
  client: AdminClient,
  row: AdministrativeInvitationDetailRow
): Promise<InvitationAdminDetail> {
  const [
    venueProjection,
    collectionState,
  ] = await Promise.all([
    loadSuggestedVenuePreviews(
      client,

      row.suggested_venue_ids
    ),

    loadClaimedCollectionState(
      client,

      row
    ),
  ])

  const detail: InvitationAdminDetail = {
    id:
      row.id,

    recipient: {
      name:
        row.recipient_name,

      email:
        row.recipient_email,

      handle:
        row.recipient_handle,

      boundUserId:
        row.bound_user_id,
    },

    personalNote:
      row.personal_note,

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

      suggestedVenueIds:
        [...row.suggested_venue_ids],
    },

    suggestedVenues:
      venueProjection.suggestedVenues,

    unavailableSuggestedVenueIds:
      venueProjection.unavailableSuggestedVenueIds,

    status:
      row.status,

    effectiveStatus:
      getEffectiveInvitationStatus(
        row.status,
        row.expires_at,
        Date.now()
      ),

    credentialVersion:
      row.credential_version,

    createdBy:
      row.created_by,

    issuedAt:
      row.issued_at,

    expiresAt:
      row.expires_at,

    revokedAt:
      row.revoked_at,

    revokedBy:
      row.revoked_by,

    claimedAt:
      row.claimed_at,

    claimedBy:
      row.claimed_by,

    claimedCollectionId:
      row.claimed_collection_id,

    collectionState,

    campaignSource:
      row.campaign_source,

    createdAt:
      row.created_at,

    updatedAt:
      row.updated_at,
  }

  return parseDatabaseResult(
    invitationAdminDetailSchema,
    detail
  )
}

/* =========================================================
 * Administrative listing
 * ======================================================= */

export async function listAdminInvitations(
  input: unknown = {}
): Promise<InvitationAdminListData> {
  const administrator =
    await requireInvitationAdministrator()

  const query: InvitationAdminListQuery =
    parseRequest(
      invitationAdminListQuerySchema,
      input
    )

  const nowMilliseconds =
    Date.now()

  const now =
    new Date(
      nowMilliseconds
    ).toISOString()

  const offset =
    (query.page - 1) *
    query.pageSize

  let request =
    administrator.client
      .from(
        INVITATION_DATABASE.tables.invitations
      )
      .select(
        INVITATION_LIST_SELECT,
        {
          count: 'exact',
        }
      )

  switch (query.status) {
    case 'all':
      break

    case 'expired':
      request = request
        .eq(
          'status',
          'issued'
        )
        .lte(
          'expires_at',
          now
        )

      break

    case 'issued':
      request = request
        .eq(
          'status',
          'issued'
        )
        .gt(
          'expires_at',
          now
        )

      break

    default:
      request = request.eq(
        'status',

        query.status
      )
  }

  if (query.search !== null) {
    request = request.or(
      buildInvitationSearchFilter(
        query.search
      )
    )
  }

  const {
    data,
    error,
    count,
  } = await request
    .order(
      'created_at',
      {
        ascending: false,
      }
    )
    .order(
      'id',
      {
        ascending: false,
      }
    )
    .range(
      offset,

      offset + query.pageSize - 1
    )

  if (error) {
    databaseReadFailed()
  }

  if (
    count === null ||
    !Number.isSafeInteger(count) ||
    count < 0
  ) {
    invalidDatabaseResponse()
  }

  const rows = parseDatabaseResult(
    z.array(
      administrativeInvitationListRowSchema
    ),

    data
  )

  const totalPages =
    Math.ceil(
      count / query.pageSize
    )

  return parseDatabaseResult(
    invitationAdminListDataSchema,
    {
      invitations:
        rows.map((row) =>
          projectInvitationListItem(
            row,

            nowMilliseconds
          )
        ),

      pagination: {
        page:
          query.page,

        pageSize:
          query.pageSize,

        totalCount:
          count,

        totalPages,

        hasPreviousPage:
          query.page > 1,

        hasNextPage:
          query.page < totalPages,
      },
    }
  )
}

/* =========================================================
 * Administrative detail
 * ======================================================= */

export async function getAdminInvitation(
  invitationIdInput: unknown
): Promise<InvitationAdminDetailData> {
  const administrator =
    await requireInvitationAdministrator()

  const invitationId =
    parseRequest(
      invitationIdSchema,
      invitationIdInput
    ).toLowerCase()

  for (
    let attempt = 0;
    attempt < DETAIL_READ_ATTEMPTS;
    attempt += 1
  ) {
    const row =
      await loadInvitationDetailRow(
        administrator.client,

        invitationId
      )

    const [
      invitation,
      lifecycleEvents,
    ] = await Promise.all([
      projectInvitationDetail(
        administrator.client,

        row
      ),

      loadInvitationLifecycleHistory(
        administrator.client,

        invitationId
      ),
    ])

    const latestRow =
      await loadInvitationDetailRow(
        administrator.client,

        invitationId
      )

    // Avoid returning lifecycle history from a different
    // invitation revision than the administrative detail.
    if (
      latestRow.updated_at !== row.updated_at ||

      latestRow.status !== row.status ||

      latestRow.credential_version !==
        row.credential_version
    ) {
      continue
    }

    return parseDatabaseResult(
      invitationAdminDetailDataSchema,
      {
        invitation,
        lifecycleEvents,
      }
    )
  }

  staleInvitationState()
}

/* =========================================================
 * Draft persistence
 * ======================================================= */

async function prepareInvitationDraft(
  client: AdminClient,
  draft: InvitationDraftInput
): Promise<InvitationDraftInput> {
  const [
    venueSelection,
  ] = await Promise.all([
    validateCanonicalVenueSelection(
      client,

      draft.collectionCity,

      draft.suggestedVenueIds
    ),

    validateBoundRecipientAccount(
      client,

      draft
    ),
  ])

  return parseRequest(
    invitationDraftInputSchema,
    {
      ...draft,

      collectionCity:
        venueSelection.collectionCity,

      suggestedVenueIds:
        venueSelection.venueIds,
    },
    true
  )
}

async function executeSaveInvitationDraft(
  administrator: AuthorizedAdministrator,
  input: {
    invitationId: InvitationId | null

    expectedUpdatedAt:
      InvitationTimestamp | null

    draft: InvitationDraftInput
  }
): Promise<SaveInvitationDraftRpcResult> {
  const preparedDraft =
    await prepareInvitationDraft(
      administrator.client,

      input.draft
    )

  const args: SaveInvitationDraftRpcArgs =
    parseRequest(
      saveInvitationDraftRpcArgsSchema,
      {
        p_actor_user_id:
          administrator.userId,

        p_invitation_id:
          input.invitationId,

        p_expected_updated_at:
          input.expectedUpdatedAt,

        p_recipient_name:
          preparedDraft.recipientName,

        p_recipient_email:
          preparedDraft.recipientEmail,

        p_recipient_handle:
          preparedDraft.recipientHandle,

        p_bound_user_id:
          preparedDraft.boundUserId,

        p_personal_note:
          preparedDraft.personalNote,

        p_creative_premise:
          preparedDraft.creativePremise,

        p_internal_notes:
          preparedDraft.internalNotes,

        p_collection_title:
          preparedDraft.collectionTitle,

        p_collection_description:
          preparedDraft.collectionDescription,

        p_collection_city:
          preparedDraft.collectionCity,

        p_collection_category:
          preparedDraft.collectionCategory,

        p_suggested_venue_ids:
          preparedDraft.suggestedVenueIds,

        p_campaign_source:
          preparedDraft.campaignSource,
      }
    )

  const {
    data,
    error,
  } = await administrator.client.rpc(
    INVITATION_DATABASE.functions.saveDraft,

    args
  )

  if (error) {
    throwMutationError(
      error,
      'save_draft'
    )
  }

  const result = parseDatabaseResult(
    saveInvitationDraftRpcResultSchema,
    data
  )

  if (input.invitationId === null) {
    if (result.outcome !== 'created') {
      invalidDatabaseResponse()
    }
  } else if (
    result.outcome !== 'updated' ||

    result.invitationId.toLowerCase() !==
      input.invitationId.toLowerCase()
  ) {
    invalidDatabaseResponse()
  }

  return result
}

export async function createAdminInvitationDraft(
  input: unknown
): Promise<SaveInvitationDraftRpcResult> {
  const administrator =
    await requireInvitationAdministrator()

  const draft =
    parseRequest(
      invitationDraftInputSchema,

      input,

      true
    )

  return executeSaveInvitationDraft(
    administrator,
    {
      invitationId: null,

      expectedUpdatedAt: null,

      draft,
    }
  )
}

export async function updateAdminInvitationDraft(
  invitationIdInput: unknown,
  input: unknown
): Promise<SaveInvitationDraftRpcResult> {
  const administrator =
    await requireInvitationAdministrator()

  const invitationId =
    parseRequest(
      invitationIdSchema,

      invitationIdInput
    ).toLowerCase()

  const request =
    parseRequest(
      updateInvitationDraftRequestSchema,

      input,

      true
    )

  return executeSaveInvitationDraft(
    administrator,
    {
      invitationId,

      expectedUpdatedAt:
        request.expectedUpdatedAt,

      draft:
        request.draft,
    }
  )
}

/* =========================================================
 * Administrative lifecycle validation
 * ======================================================= */

function assertExpectedInvitationState(
  row: AdministrativeInvitationDetailRow,
  request: InvitationLifecycleRequest
): void {
  if (
    row.credential_version !==
      request.expectedCredentialVersion ||

    row.updated_at !==
      request.expectedUpdatedAt
  ) {
    staleInvitationState()
  }
}

function assertInvitationOperationAllowed(
  row: AdministrativeInvitationDetailRow,
  operation: InvitationLifecycleOperation
): void {
  switch (operation) {
    case 'issue':
      if (
        row.status !== 'draft' ||
        row.credential_version !== 0
      ) {
        invalidInvitationState(
          'Only an unissued draft can be issued.'
        )
      }

      break

    case 'rotate':
      if (
        row.status !== 'issued' ||
        row.credential_version < 1
      ) {
        invalidInvitationState(
          'Only an issued invitation can be renewed or have its link replaced.'
        )
      }

      if (
        row.credential_version >=
        INVITATION_CREDENTIAL_CONFIG.maxVersion
      ) {
        invalidInvitationState(
          'The invitation has reached its credential version limit.'
        )
      }

      break

    case 'revoke':
      if (
        row.status !== 'issued' ||
        row.credential_version < 1
      ) {
        invalidInvitationState(
          'Only an issued invitation can be withdrawn.'
        )
      }

      break
  }
}

function draftFromInvitationRow(
  row: AdministrativeInvitationDetailRow
): InvitationDraftInput {
  return parseDatabaseResult(
    invitationDraftInputSchema,
    {
      recipientName:
        row.recipient_name,

      recipientEmail:
        row.recipient_email,

      recipientHandle:
        row.recipient_handle,

      boundUserId:
        row.bound_user_id,

      personalNote:
        row.personal_note,

      creativePremise:
        row.creative_premise,

      internalNotes:
        row.internal_notes,

      collectionTitle:
        row.collection_title,

      collectionDescription:
        row.collection_description,

      collectionCity:
        row.collection_city,

      collectionCategory:
        row.collection_category,

      suggestedVenueIds:
        row.suggested_venue_ids,

      campaignSource:
        row.campaign_source,
    }
  )
}

async function validateCredentialDeliveryEligibility(
  client: AdminClient,
  row: AdministrativeInvitationDetailRow
): Promise<void> {
  const draft =
    draftFromInvitationRow(
      row
    )

  const [
    venueSelection,
  ] = await Promise.all([
    validateCanonicalVenueSelection(
      client,

      draft.collectionCity,

      draft.suggestedVenueIds
    ),

    validateBoundRecipientAccount(
      client,

      draft
    ),
  ])

  if (
    venueSelection.collectionCity !==
    row.collection_city
  ) {
    throw new AdminInvitationError(
      'unsupported_city',
      'The saved Collection city is not in canonical form. Prepare a valid draft before issuing this invitation.',
      409
    )
  }
}

/* =========================================================
 * Restricted lifecycle execution
 * ======================================================= */

async function executeInvitationTransition(
  administrator: AuthorizedAdministrator,
  argsInput: TransitionInvitationRpcArgs
): Promise<unknown> {
  const args =
    parseRequest(
      transitionInvitationRpcArgsSchema,

      argsInput
    )

  const {
    data,
    error,
  } = await administrator.client.rpc(
    INVITATION_DATABASE.functions.transition,

    args
  )

  if (error) {
    throwMutationError(
      error,

      args.p_operation
    )
  }

  return data
}

function assertTransitionIdentity(
  result: {
    invitationId: InvitationId
    credentialVersion: number
  },
  invitationId: InvitationId,
  expectedVersion: number
): void {
  if (
    result.invitationId.toLowerCase() !==
      invitationId.toLowerCase() ||

    result.credentialVersion !==
      expectedVersion
  ) {
    invalidDatabaseResponse()
  }
}

/* =========================================================
 * Invitation issuance
 * ======================================================= */

export async function issueAdminInvitation(
  invitationIdInput: unknown,
  input: unknown
): Promise<IssueInvitationData> {
  const administrator =
    await requireInvitationAdministrator()

  const invitationId =
    parseRequest(
      invitationIdSchema,

      invitationIdInput
    ).toLowerCase()

  const request =
    parseRequest(
      issueInvitationRequestSchema,

      input
    )

  const row =
    await loadInvitationDetailRow(
      administrator.client,

      invitationId
    )

  assertExpectedInvitationState(
    row,

    request
  )

  assertInvitationOperationAllowed(
    row,

    'issue'
  )

  await validateCredentialDeliveryEligibility(
    administrator.client,

    row
  )

  // Prepare the complete private link before committing
  // the authoritative credential transition.
  const credential =
    prepareInvitationCredential()

  const rawResult =
    await executeInvitationTransition(
      administrator,
      {
        p_invitation_id:
          invitationId,

        p_actor_user_id:
          administrator.userId,

        p_operation:
          'issue',

        p_expected_credential_version:
          request.expectedCredentialVersion,

        p_expected_updated_at:
          request.expectedUpdatedAt,

        p_new_token_hash:
          credential.tokenHash,
      }
    )

  const transition =
    parseDatabaseResult(
      issueInvitationRpcResultSchema,

      rawResult
    )

  assertTransitionIdentity(
    transition,

    invitationId,

    INVITATION_CREDENTIAL_CONFIG
      .firstIssuedVersion
  )

  return parseDatabaseResult(
    issueInvitationDataSchema,
    {
      transition,

      delivery: {
        invitationId:
          transition.invitationId,

        invitationUrl:
          credential.invitationUrl,

        credentialVersion:
          transition.credentialVersion,

        issuedAt:
          transition.issuedAt,

        expiresAt:
          transition.expiresAt,
      },
    }
  )
}

/* =========================================================
 * Credential rotation and expired invitation renewal
 * ======================================================= */

export async function renewAdminInvitation(
  invitationIdInput: unknown,
  input: unknown
): Promise<RenewInvitationData> {
  const administrator =
    await requireInvitationAdministrator()

  const invitationId =
    parseRequest(
      invitationIdSchema,

      invitationIdInput
    ).toLowerCase()

  const request =
    parseRequest(
      renewInvitationRequestSchema,

      input
    )

  const row =
    await loadInvitationDetailRow(
      administrator.client,

      invitationId
    )

  assertExpectedInvitationState(
    row,

    request
  )

  assertInvitationOperationAllowed(
    row,

    'rotate'
  )

  await validateCredentialDeliveryEligibility(
    administrator.client,

    row
  )

  const credential =
    prepareInvitationCredential()

  const rawResult =
    await executeInvitationTransition(
      administrator,
      {
        p_invitation_id:
          invitationId,

        p_actor_user_id:
          administrator.userId,

        p_operation:
          'rotate',

        p_expected_credential_version:
          request.expectedCredentialVersion,

        p_expected_updated_at:
          request.expectedUpdatedAt,

        p_new_token_hash:
          credential.tokenHash,
      }
    )

  const transition =
    parseDatabaseResult(
      renewInvitationRpcResultSchema,

      rawResult
    )

  assertTransitionIdentity(
    transition,

    invitationId,

    request.expectedCredentialVersion + 1
  )

  return parseDatabaseResult(
    renewInvitationDataSchema,
    {
      transition,

      delivery: {
        invitationId:
          transition.invitationId,

        invitationUrl:
          credential.invitationUrl,

        credentialVersion:
          transition.credentialVersion,

        issuedAt:
          transition.issuedAt,

        expiresAt:
          transition.expiresAt,
      },
    }
  )
}

/* =========================================================
 * Terminal invitation revocation
 * ======================================================= */

export async function revokeAdminInvitation(
  invitationIdInput: unknown,
  input: unknown
): Promise<RevokeInvitationData> {
  const administrator =
    await requireInvitationAdministrator()

  const invitationId =
    parseRequest(
      invitationIdSchema,

      invitationIdInput
    ).toLowerCase()

  const request =
    parseRequest(
      revokeInvitationRequestSchema,

      input
    )

  const row =
    await loadInvitationDetailRow(
      administrator.client,

      invitationId
    )

  assertExpectedInvitationState(
    row,

    request
  )

  assertInvitationOperationAllowed(
    row,

    'revoke'
  )

  // Revocation must remain available even when previously
  // suggested venues or recipient accounts no longer exist.
  const rawResult =
    await executeInvitationTransition(
      administrator,
      {
        p_invitation_id:
          invitationId,

        p_actor_user_id:
          administrator.userId,

        p_operation:
          'revoke',

        p_expected_credential_version:
          request.expectedCredentialVersion,

        p_expected_updated_at:
          request.expectedUpdatedAt,

        p_new_token_hash:
          null,
      }
    )

  const transition =
    parseDatabaseResult(
      revokeInvitationRpcResultSchema,

      rawResult
    )

  assertTransitionIdentity(
    transition,

    invitationId,

    request.expectedCredentialVersion
  )

  return parseDatabaseResult(
    revokeInvitationDataSchema,
    {
      transition,
    }
  )
}