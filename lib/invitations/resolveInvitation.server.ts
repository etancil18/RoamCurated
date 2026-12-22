// lib/invitations/resolveInvitation.server.ts

import 'server-only'

import { z } from 'zod'

import { createServerClient } from '@/lib/supabase/server'
import { getSupabaseAdmin } from '@/lib/supabase/admin'

import {
  normalizeCityKey,
  isSupportedCityKey,
} from '@/lib/cities/normalizeCity'

import {
  getLegalAcceptanceStatus,
} from '@/lib/legal/getLegalAcceptanceStatus'

import {
  INVITATION_DATABASE,
  INVITATION_ROUTES,
} from './constants'

import {
  invitationIdSchema,
  invitationUserIdSchema,
  invitationCollectionIdSchema,
  invitationTimestampSchema,
  invitationContinuationContextSchema,
  invitationRecordSchema,
  invitationAuthenticatedRecipientSchema,
  invitationRecipientEligibilitySchema,
  invitationRecipientPreviewSchema,
  invitationRecipientPageStateSchema,
  invitationSuggestedVenueIdsSchema,
  invitationVenuePreviewSchema,
  invitationHttpUrlSchema,
  validatedInvitationVenueSelectionSchema,
} from './schemas'

import {
  tryHashInvitationToken,
  compareInvitationTokenHashes,
} from './tokens.server'

import {
  readInvitationContinuationContext,
  matchesInvitationCredentialVersion,
} from './context.server'

import type {
  InvitationId,
  InvitationRecord,
  IssuedInvitationRecord,
  ClaimedInvitationRecord,
  ResolvableInvitationRecord,
  InvitationContinuationContext,
  InvitationResolutionResult,
  InvitationRecipientEligibility,
  InvitationRecipientPreview,
  InvitationRecipientPageState,
  InvitationRecipientUnavailableReason,
  InvitationVenuePreview,
  ValidatedInvitationVenueSelection,
  InvitationContextFailureReason,
  InvitationResolutionFailureReason,
  InvitationApiError,
  InvitationErrorCode,
} from './types'

type AdminClient =
  ReturnType<typeof getSupabaseAdmin>

const INVITATION_RECORD_SELECT = [
  'id',
  'created_by',
  'recipient_name',
  'recipient_email',
  'recipient_handle',
  'bound_user_id',
  'personal_note',
  'creative_premise',
  'internal_notes',
  'collection_title',
  'collection_description',
  'collection_city',
  'collection_category',
  'suggested_venue_ids',
  'token_hash',
  'credential_version',
  'status',
  'issued_at',
  'expires_at',
  'revoked_at',
  'revoked_by',
  'claimed_at',
  'claimed_by',
  'claimed_collection_id',
  'campaign_source',
  'created_at',
  'updated_at',
].join(',')

/* =========================================================
 * Resolution errors
 * ======================================================= */

export class InvitationResolutionError extends Error {
  readonly code: InvitationErrorCode

  readonly status: number

  constructor(
    code: InvitationErrorCode,
    message: string,
    status: number
  ) {
    super(message)

    this.name = 'InvitationResolutionError'
    this.code = code
    this.status = status
  }
}

export function toInvitationResolutionApiError(
  error: unknown
): InvitationApiError {
  if (
    error instanceof InvitationResolutionError
  ) {
    return {
      code: error.code,
      message: error.message,
    }
  }

  return {
    code: 'temporarily_unavailable',

    message:
      'Invitation information is temporarily unavailable.',
  }
}

export function getInvitationResolutionErrorStatus(
  error: unknown
): number {
  return error instanceof InvitationResolutionError
    ? error.status
    : 503
}

function databaseReadFailed(): never {
  throw new InvitationResolutionError(
    'database_error',

    'Invitation information could not be retrieved.',

    503
  )
}

function invalidDatabaseResponse(): never {
  throw new InvitationResolutionError(
    'database_error',

    'Invitation information could not be verified.',

    503
  )
}

function getInvitationAdminClient(): AdminClient {
  try {
    return getSupabaseAdmin()
  } catch {
    throw new InvitationResolutionError(
      'configuration_error',

      'The invitation service is temporarily unavailable.',

      503
    )
  }
}

function parseDatabaseResult<
  TSchema extends z.ZodTypeAny,
>(
  schema: TSchema,
  value: unknown
): z.output<TSchema> {
  const parsed =
    schema.safeParse(value)

  if (!parsed.success) {
    invalidDatabaseResponse()
  }

  return parsed.data
}

/* =========================================================
 * Timestamp and identity utilities
 * ======================================================= */

function parseTimestampMilliseconds(
  value: string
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

function normalizeEmail(
  value: string
): string {
  return value.trim().toLowerCase()
}

function identifiersMatch(
  left: string,
  right: string
): boolean {
  return (
    left.toLowerCase() ===
    right.toLowerCase()
  )
}

function isIssuedInvitationExpired(
  invitation: IssuedInvitationRecord,
  nowMilliseconds = Date.now()
): boolean {
  const expiresAt =
    parseTimestampMilliseconds(
      invitation.expires_at
    )

  if (!Number.isFinite(expiresAt)) {
    invalidDatabaseResponse()
  }

  return expiresAt <= nowMilliseconds
}

/* =========================================================
 * Authoritative invitation record loading
 *
 * These records contain confidential fields and must
 * never be returned directly to a Client Component.
 * ======================================================= */

async function loadInvitationRecordByTokenHash(
  client: AdminClient,
  tokenHash: string
): Promise<InvitationRecord | null> {
  const {
    data,
    error,
  } = await client
    .from(
      INVITATION_DATABASE.tables.invitations
    )
    .select(
      INVITATION_RECORD_SELECT
    )
    .eq(
      'token_hash',
      tokenHash
    )
    .maybeSingle()

  if (error) {
    databaseReadFailed()
  }

  if (!data) {
    return null
  }

  return parseDatabaseResult(
    invitationRecordSchema,
    data
  )
}

async function loadInvitationRecordById(
  client: AdminClient,
  invitationId: InvitationId
): Promise<InvitationRecord | null> {
  const {
    data,
    error,
  } = await client
    .from(
      INVITATION_DATABASE.tables.invitations
    )
    .select(
      INVITATION_RECORD_SELECT
    )
    .eq(
      'id',
      invitationId
    )
    .maybeSingle()

  if (error) {
    databaseReadFailed()
  }

  if (!data) {
    return null
  }

  return parseDatabaseResult(
    invitationRecordSchema,
    data
  )
}

function evaluateInvitationAvailability(
  invitation: InvitationRecord
): InvitationResolutionResult {
  switch (invitation.status) {
    case 'draft':
      return {
        ok: false,
        reason: 'not_issued',
      }

    case 'revoked':
      return {
        ok: false,
        reason: 'revoked',
      }

    case 'issued':
      if (
        isIssuedInvitationExpired(
          invitation
        )
      ) {
        return {
          ok: false,
          reason: 'expired',
        }
      }

      return {
        ok: true,
        invitation,
      }

    case 'claimed':
      return {
        ok: true,
        invitation,
      }
  }
}

/* =========================================================
 * Original credential resolution
 * ======================================================= */

export async function resolveInvitationFromToken(
  rawToken: unknown
): Promise<InvitationResolutionResult> {
  const tokenHash =
    tryHashInvitationToken(
      rawToken
    )

  if (tokenHash === null) {
    return {
      ok: false,
      reason: 'invalid_credential',
    }
  }

  const invitation =
    await loadInvitationRecordByTokenHash(
      getInvitationAdminClient(),

      tokenHash
    )

  if (invitation === null) {
    return {
      ok: false,
      reason: 'not_found',
    }
  }

  if (
    invitation.token_hash === null ||

    !compareInvitationTokenHashes(
      tokenHash,

      invitation.token_hash
    )
  ) {
    return {
      ok: false,
      reason: 'invalid_credential',
    }
  }

  return evaluateInvitationAvailability(
    invitation
  )
}

/* =========================================================
 * Protected continuation resolution
 * ======================================================= */

export type InvitationContinuationResolutionResult =
  | {
      ok: true

      context:
        InvitationContinuationContext

      invitation:
        ResolvableInvitationRecord
    }
  | {
      ok: false

      reason:
        | InvitationContextFailureReason
        | InvitationResolutionFailureReason
    }

/**
 * Always authenticate the actual request cookie here.
 * A caller-provided context object is not proof of
 * credential possession.
 */
export async function resolveInvitationFromContinuation():
  Promise<InvitationContinuationResolutionResult> {
  const contextResult =
    await readInvitationContinuationContext()

  if (contextResult.ok === false) {
    return {
      ok: false,

      reason:
        contextResult.reason,
    }
  }

  const context =
    parseDatabaseResult(
      invitationContinuationContextSchema,

      contextResult.context
    )

  const invitation =
    await loadInvitationRecordById(
      getInvitationAdminClient(),

      context.invitationId
    )

  if (invitation === null) {
    return {
      ok: false,
      reason: 'not_found',
    }
  }

  if (
    invitation.credential_version !==
    context.credentialVersion
  ) {
    return {
      ok: false,
      reason: 'credential_rotated',
    }
  }

  const availability =
    evaluateInvitationAvailability(
      invitation
    )

  if (availability.ok === false) {
    return availability
  }

  if (
    !matchesInvitationCredentialVersion(
      context,

      availability.invitation
    )
  ) {
    return {
      ok: false,
      reason: 'invalid_context',
    }
  }

  if (
    context.expiresAt <=
    Math.floor(Date.now() / 1000)
  ) {
    return {
      ok: false,
      reason: 'expired',
    }
  }

  return {
    ok: true,

    context,

    invitation:
      availability.invitation,
  }
}

/* =========================================================
 * Recipient authentication and account eligibility
 * ======================================================= */

const authenticatedAccountSchema = z
  .object({
    id:
      invitationUserIdSchema,

    email:
      z.string().nullable().optional(),

    created_at:
      invitationTimestampSchema,

    email_confirmed_at:
      invitationTimestampSchema
        .nullable()
        .optional(),

    banned_until:
      invitationTimestampSchema
        .nullable()
        .optional(),

    deleted_at:
      invitationTimestampSchema
        .nullable()
        .optional(),
  })
  .passthrough()

const recipientProfileStateSchema = z
  .object({
    id:
      invitationUserIdSchema,

    deleted_at:
      invitationTimestampSchema.nullable(),
  })
  .strict()

type AuthenticatedAccount =
  z.infer<
    typeof authenticatedAccountSchema
  >

type RecipientSessionResult =
  | {
      status: 'anonymous'
    }
  | {
      status: 'authenticated'

      account:
        AuthenticatedAccount
    }
  | {
      status: 'unavailable'
    }

function isMissingAuthenticationError(
  error: unknown
): boolean {
  if (
    typeof error !== 'object' ||
    error === null
  ) {
    return false
  }

  const candidate = error as {
    name?: unknown
    code?: unknown
    status?: unknown
  }

  return (
    candidate.name ===
      'AuthSessionMissingError' ||

    candidate.code ===
      'session_not_found' ||

    candidate.code ===
      'refresh_token_not_found' ||

    candidate.code ===
      'refresh_token_already_used' ||

    candidate.code ===
      'bad_jwt' ||

    candidate.code ===
      'user_not_found' ||

    candidate.status === 401
  )
}

async function loadCurrentRecipientSession():
  Promise<RecipientSessionResult> {
  const supabase =
    await createServerClient()

  const {
    data,
    error,
  } = await supabase.auth.getUser()

  if (error) {
    if (
      isMissingAuthenticationError(
        error
      )
    ) {
      return {
        status: 'anonymous',
      }
    }

    throw new InvitationResolutionError(
      'temporarily_unavailable',

      'Your account could not be verified. Please try again.',

      503
    )
  }

  if (!data?.user) {
    return {
      status: 'anonymous',
    }
  }

  const result =
    authenticatedAccountSchema.safeParse(
      data.user
    )

  if (!result.success) {
    return {
      status: 'unavailable',
    }
  }

  return {
    status: 'authenticated',

    account:
      result.data,
  }
}

async function loadAuthoritativeRecipientAccount(
  client: AdminClient,
  sessionAccount: AuthenticatedAccount
): Promise<AuthenticatedAccount | null> {
  const {
    data,
    error,
  } = await client.auth.admin.getUserById(
    sessionAccount.id
  )

  if (error) {
    if (error.status === 404) {
      return null
    }

    throw new InvitationResolutionError(
      'temporarily_unavailable',

      'Your account could not be verified. Please try again.',

      503
    )
  }

  if (!data?.user) {
    return null
  }

  const account =
    parseDatabaseResult(
      authenticatedAccountSchema,

      data.user
    )

  if (
    !identifiersMatch(
      account.id,

      sessionAccount.id
    )
  ) {
    return null
  }

  if (
    !account.email ||

    !sessionAccount.email ||

    normalizeEmail(account.email) !==
      normalizeEmail(sessionAccount.email)
  ) {
    return null
  }

  return account
}

function isAccountUnavailable(
  account: AuthenticatedAccount
): boolean {
  if (
    !account.email ||
    account.deleted_at
  ) {
    return true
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
      return true
    }
  }

  return false
}

async function recipientHasDeletedProfile(
  client: AdminClient,
  userId: string
): Promise<boolean> {
  const {
    data,
    error,
  } = await client
    .from('profiles')
    .select('id,deleted_at')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    databaseReadFailed()
  }

  if (!data) {
    return false
  }

  const profile =
    parseDatabaseResult(
      recipientProfileStateSchema,

      data
    )

  if (
    !identifiersMatch(
      profile.id,
      userId
    )
  ) {
    invalidDatabaseResponse()
  }

  return profile.deleted_at !== null
}

/* =========================================================
 * Recipient binding and legal eligibility
 * ======================================================= */

export async function evaluateInvitationRecipientEligibility(
  invitation: ResolvableInvitationRecord
): Promise<InvitationRecipientEligibility> {
  const session =
    await loadCurrentRecipientSession()

  if (session.status === 'anonymous') {
    return {
      status: 'authentication_required',
    }
  }

  if (session.status === 'unavailable') {
    return {
      status: 'ineligible',
      reason: 'account_unavailable',
    }
  }

  const client =
    getInvitationAdminClient()

  const account =
    await loadAuthoritativeRecipientAccount(
      client,

      session.account
    )

  if (
    account === null ||
    isAccountUnavailable(account) ||
    !account.email
  ) {
    return {
      status: 'ineligible',
      reason: 'account_unavailable',
    }
  }

  const email =
    normalizeEmail(
      account.email
    )

  if (
    email !==
    invitation.recipient_email
  ) {
    return {
      status: 'ineligible',
      reason: 'recipient_mismatch',
    }
  }

  if (
    invitation.bound_user_id !== null &&

    !identifiersMatch(
      invitation.bound_user_id,

      account.id
    )
  ) {
    return {
      status: 'ineligible',
      reason: 'bound_account_mismatch',
    }
  }

  if (
    invitation.status === 'claimed' &&

    !identifiersMatch(
      invitation.claimed_by,

      account.id
    )
  ) {
    return {
      status: 'ineligible',
      reason: 'bound_account_mismatch',
    }
  }

  if (
    !account.email_confirmed_at
  ) {
    return {
      status: 'ineligible',
      reason: 'email_unconfirmed',
    }
  }

  const profileDeleted =
    await recipientHasDeletedProfile(
      client,

      account.id
    )

  if (profileDeleted) {
    return {
      status: 'ineligible',
      reason: 'profile_deleted',
    }
  }

  const recipient =
    parseDatabaseResult(
      invitationAuthenticatedRecipientSchema,
      {
        userId:
          account.id,

        email,

        createdAt:
          account.created_at,

        emailConfirmed:
          true,
      }
    )

  let legalStatus:
    Awaited<
      ReturnType<
        typeof getLegalAcceptanceStatus
      >
    >

  try {
    legalStatus =
      await getLegalAcceptanceStatus({
        id:
          account.id,

        created_at:
          account.created_at,
      })
  } catch {
    throw new InvitationResolutionError(
      'temporarily_unavailable',

      'Legal eligibility could not be verified. Please try again.',

      503
    )
  }

  if (
    legalStatus.required === true &&

    legalStatus.accepted === false &&

    legalStatus.grandfathered === false
  ) {
    return parseDatabaseResult(
      invitationRecipientEligibilitySchema,
      {
        status:
          'legal_acceptance_required',

        recipient,
      }
    )
  }

  if (
    legalStatus.required !== false ||

    legalStatus.accepted !== true ||

    typeof legalStatus.grandfathered !==
      'boolean'
  ) {
    invalidDatabaseResponse()
  }

  return parseDatabaseResult(
    invitationRecipientEligibilitySchema,
    {
      status:
        'eligible',

      recipient,

      legal:
        legalStatus.grandfathered
          ? {
              status:
                'grandfathered',

              eligible:
                true,

              acceptanceRequired:
                false,

              grandfathered:
                true,
            }
          : {
              status:
                'accepted',

              eligible:
                true,

              acceptanceRequired:
                false,

              grandfathered:
                false,
            },
    }
  )
}

/* =========================================================
 * Canonical venue inventory
 * ======================================================= */

const canonicalVenueCityRowSchema = z
  .object({
    id:
      invitationIdSchema,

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

type CanonicalVenueCityRow =
  z.infer<
    typeof canonicalVenueCityRowSchema
  >

function normalizeInvitationCity(
  value: string
): string {
  const normalized =
    normalizeCityKey(value)

  if (
    !normalized ||
    !isSupportedCityKey(normalized)
  ) {
    throw new InvitationResolutionError(
      'unsupported_city',

      'The proposed Collection city is no longer available.',

      409
    )
  }

  return normalized
}

function validateOrderedVenueRows<
  TRow extends CanonicalVenueCityRow,
>(
  collectionCity: string,
  venueIds: string[],
  rows: TRow[]
): {
  selection: ValidatedInvitationVenueSelection
  orderedRows: TRow[]
} {
  const normalizedCollectionCity =
    normalizeInvitationCity(
      collectionCity
    )

  const validatedIds =
    parseDatabaseResult(
      invitationSuggestedVenueIdsSchema,

      venueIds
    )

  const rowsById =
    new Map<string, TRow>()

  for (const row of rows) {
    const key =
      row.id.toLowerCase()

    if (rowsById.has(key)) {
      invalidDatabaseResponse()
    }

    rowsById.set(
      key,
      row
    )
  }

  if (
    rowsById.size !==
    validatedIds.length
  ) {
    throw new InvitationResolutionError(
      'invalid_venue_selection',

      'One or more proposed places are no longer available.',

      409
    )
  }

  const expectedVenueCities: string[] = []

  const orderedRows: TRow[] = []

  for (const venueId of validatedIds) {
    const venue =
      rowsById.get(
        venueId.toLowerCase()
      )

    if (
      !venue ||

      venue.city === null ||

      venue.city.trim().length === 0
    ) {
      throw new InvitationResolutionError(
        'invalid_venue_selection',

        'One or more proposed places are no longer available.',

        409
      )
    }

    const normalizedVenueCity =
      normalizeCityKey(
        venue.city
      )

    if (
      !normalizedVenueCity ||

      !isSupportedCityKey(
        normalizedVenueCity
      ) ||

      normalizedVenueCity !==
        normalizedCollectionCity
    ) {
      throw new InvitationResolutionError(
        'venue_city_mismatch',

        'The proposed Collection inventory is no longer compatible with its city.',

        409
      )
    }

    expectedVenueCities.push(
      venue.city
    )

    orderedRows.push(
      venue
    )
  }

  const selection =
    parseDatabaseResult(
      validatedInvitationVenueSelectionSchema,
      {
        collectionCity:
          normalizedCollectionCity,

        venueIds:
          validatedIds,

        expectedVenueCities,
      }
    )

  return {
    selection,
    orderedRows,
  }
}

/**
 * Used immediately before claim execution. Raw city values
 * must remain aligned with suggested_venue_ids for the RPC's
 * transactional inventory verification.
 */
export async function validateInvitationVenueSelection(
  invitation: IssuedInvitationRecord
): Promise<ValidatedInvitationVenueSelection> {
  const venueIds =
    parseDatabaseResult(
      invitationSuggestedVenueIdsSchema,

      invitation.suggested_venue_ids
    )

  if (venueIds.length === 0) {
    return validateOrderedVenueRows(
      invitation.collection_city,

      venueIds,

      []
    ).selection
  }

  const {
    data,
    error,
  } = await getInvitationAdminClient()
    .from('venues')
    .select('id,city')
    .in(
      'id',
      venueIds
    )

  if (error) {
    databaseReadFailed()
  }

  const rows =
    parseDatabaseResult(
      z.array(
        canonicalVenueCityRowSchema
      ),

      data
    )

  return validateOrderedVenueRows(
    invitation.collection_city,

    venueIds,

    rows
  ).selection
}

async function loadInvitationVenuePreviews(
  invitation: IssuedInvitationRecord
): Promise<InvitationVenuePreview[]> {
  const venueIds =
    parseDatabaseResult(
      invitationSuggestedVenueIdsSchema,

      invitation.suggested_venue_ids
    )

  if (venueIds.length === 0) {
    normalizeInvitationCity(
      invitation.collection_city
    )

    return []
  }

  const {
    data,
    error,
  } = await getInvitationAdminClient()
    .from('venues')
    .select(`
      id,
      name,
      city,
      category:tier,
      description,
      cover_image_url:cover
    `)
    .in(
      'id',

      venueIds
    )

  if (error) {
    databaseReadFailed()
  }

  const rows =
    parseDatabaseResult(
      z.array(
        canonicalVenuePreviewRowSchema
      ),

      data
    )

  const {
    orderedRows,
  } = validateOrderedVenueRows(
    invitation.collection_city,

    venueIds,

    rows
  )

  return orderedRows.map(
    (venue, position) => {
      const cover =
        invitationHttpUrlSchema.safeParse(
          venue.cover_image_url
        )

      return parseDatabaseResult(
        invitationVenuePreviewSchema,
        {
          id:
            venue.id,

          name:
            venue.name,

          city:
            venue.city,

          category:
            venue.category,

          description:
            venue.description,

          coverImageUrl:
            cover.success
              ? cover.data
              : null,

          position,
        }
      )
    }
  )
}

/* =========================================================
 * Recipient-safe correspondence projection
 *
 * Never spread an invitation database record into this
 * projection.
 * ======================================================= */

async function buildRecipientPreview(
  invitation: IssuedInvitationRecord
): Promise<InvitationRecipientPreview> {
  if (
    isIssuedInvitationExpired(
      invitation
    )
  ) {
    throw new InvitationResolutionError(
      'invitation_expired',

      'This invitation is no longer available.',

      410
    )
  }

  const suggestedVenues =
    await loadInvitationVenuePreviews(
      invitation
    )

  if (
    isIssuedInvitationExpired(
      invitation
    )
  ) {
    throw new InvitationResolutionError(
      'invitation_expired',

      'This invitation is no longer available.',

      410
    )
  }

  return parseDatabaseResult(
    invitationRecipientPreviewSchema,
    {
      recipientName:
        invitation.recipient_name,

      personalNote:
        invitation.personal_note,

      creativePremise:
        invitation.creative_premise,

      collection: {
        title:
          invitation.collection_title,

        description:
          invitation.collection_description,

        city:
          invitation.collection_city,

        category:
          invitation.collection_category,

        suggestedVenues,
      },

      expiresAt:
        invitation.expires_at,
    }
  )
}

/* =========================================================
 * Historical claim recovery
 * ======================================================= */

const claimedCollectionRecoveryRowSchema = z
  .object({
    id:
      invitationCollectionIdSchema,

    user_id:
      invitationUserIdSchema,
  })
  .strict()

export type InvitationClaimRecoveryResult =
  | {
      outcome: 'already_claimed'

      collectionId: string

      collectionEditorPath: string

      claimedAt: string
    }
  | {
      outcome: 'claimed_collection_missing'

      claimedAt: string
    }

async function recoverClaimedInvitation(
  invitation: ClaimedInvitationRecord,
  recipientUserId: string
): Promise<InvitationClaimRecoveryResult> {
  if (
    !identifiersMatch(
      invitation.claimed_by,

      recipientUserId
    )
  ) {
    throw new InvitationResolutionError(
      'recipient_mismatch',

      'This invitation is associated with a different account.',

      403
    )
  }

  const client =
    getInvitationAdminClient()

  const {
    data: profileData,
    error: profileError,
  } = await client
    .from('profiles')
    .select('id,deleted_at')
    .eq(
      'id',

      recipientUserId
    )
    .maybeSingle()

  if (profileError) {
    databaseReadFailed()
  }

  if (!profileData) {
    throw new InvitationResolutionError(
      'account_unavailable',

      'Your Roam profile is no longer available.',

      403
    )
  }

  const profile =
    parseDatabaseResult(
      recipientProfileStateSchema,

      profileData
    )

  if (
    profile.deleted_at !== null ||

    !identifiersMatch(
      profile.id,

      recipientUserId
    )
  ) {
    throw new InvitationResolutionError(
      'account_unavailable',

      'Your Roam profile is no longer available.',

      403
    )
  }

  const {
    data,
    error,
  } = await client
    .from('creator_collections')
    .select('id,user_id')
    .eq(
      'id',

      invitation.claimed_collection_id
    )
    .eq(
      'user_id',

      recipientUserId
    )
    .maybeSingle()

  if (error) {
    databaseReadFailed()
  }

  if (!data) {
    return {
      outcome:
        'claimed_collection_missing',

      claimedAt:
        invitation.claimed_at,
    }
  }

  const collection =
    parseDatabaseResult(
      claimedCollectionRecoveryRowSchema,

      data
    )

  if (
    !identifiersMatch(
      collection.id,

      invitation.claimed_collection_id
    ) ||

    !identifiersMatch(
      collection.user_id,

      recipientUserId
    )
  ) {
    invalidDatabaseResponse()
  }

  return {
    outcome:
      'already_claimed',

    collectionId:
      collection.id,

    collectionEditorPath:
      INVITATION_ROUTES.editCollection(
        collection.id
      ),

    claimedAt:
      invitation.claimed_at,
  }
}

/* =========================================================
 * Recipient presentation resolution
 * ======================================================= */

export type InvitationRecipientPageResolution =
  | {
      kind: 'page'

      page:
        InvitationRecipientPageState
    }
  | {
      kind:
        'authentication_required_for_recovery'
    }

type InvitationPageMode =
  | 'welcome'
  | 'continue'

function createPageResolution(
  page: InvitationRecipientPageState
): InvitationRecipientPageResolution {
  return {
    kind: 'page',

    page:
      parseDatabaseResult(
        invitationRecipientPageStateSchema,

        page
      ),
  }
}

function unavailablePage(
  reason: InvitationRecipientUnavailableReason
): InvitationRecipientPageResolution {
  return createPageResolution({
    state:
      'unavailable',

    reason,
  })
}

function contextFailureToPage(
  reason:
    | InvitationContextFailureReason
    | InvitationResolutionFailureReason
): InvitationRecipientPageResolution {
  switch (reason) {
    case 'missing':
    case 'malformed':
    case 'invalid_authenticity':
    case 'unsupported_version':
    case 'invalid_context':
      return unavailablePage(
        'context_expired'
      )

    default:
      return unavailablePage(
        'invitation_unavailable'
      )
  }
}

function operationalErrorToPage(
  error: unknown
): InvitationRecipientPageResolution {
  if (
    error instanceof InvitationResolutionError
  ) {
    switch (error.code) {
      case 'invitation_expired':
      case 'invitation_revoked':
      case 'invitation_not_found':
      case 'invitation_unavailable':
      case 'credential_invalid':
      case 'credential_rotated':
        return unavailablePage(
          'invitation_unavailable'
        )

      case 'context_expired':
      case 'context_invalid':
        return unavailablePage(
          'context_expired'
        )

      case 'unsupported_city':
      case 'invalid_venue_selection':
      case 'venue_city_mismatch':
      case 'venue_inventory_changed':
        return unavailablePage(
          'inventory_unavailable'
        )

      case 'recipient_mismatch':
        return createPageResolution({
          state:
            'identity_mismatch',
        })

      case 'account_unavailable':
        return unavailablePage(
          'account_unavailable'
        )
    }
  }

  return unavailablePage(
    'temporarily_unavailable'
  )
}

function assertPageMode(
  mode: InvitationPageMode
): void {
  if (
    mode !== 'welcome' &&
    mode !== 'continue'
  ) {
    throw new InvitationResolutionError(
      'invalid_request',

      'Invalid invitation destination.',

      400
    )
  }
}

async function revalidateResolvedInvitation(
  context: InvitationContinuationContext,
  previousInvitation: ResolvableInvitationRecord
): Promise<ResolvableInvitationRecord> {
  if (
    context.expiresAt <=
    Math.floor(Date.now() / 1000)
  ) {
    throw new InvitationResolutionError(
      'context_expired',

      'Your invitation session has expired.',

      410
    )
  }

  const currentInvitation =
    await loadInvitationRecordById(
      getInvitationAdminClient(),

      context.invitationId
    )

  if (
    currentInvitation === null
  ) {
    throw new InvitationResolutionError(
      'invitation_not_found',

      'This invitation is no longer available.',

      404
    )
  }

  if (
    currentInvitation.credential_version !==
    context.credentialVersion
  ) {
    throw new InvitationResolutionError(
      'credential_rotated',

      'This invitation link is no longer current.',

      410
    )
  }

  const availability =
    evaluateInvitationAvailability(
      currentInvitation
    )

  if (availability.ok === false) {
    throw new InvitationResolutionError(
      'invitation_unavailable',

      'This invitation is no longer available.',

      410
    )
  }

  if (
    !matchesInvitationCredentialVersion(
      context,

      availability.invitation
    )
  ) {
    throw new InvitationResolutionError(
      'context_invalid',

      'Your invitation session is no longer valid.',

      410
    )
  }

  if (
    availability.invitation.status !==
      previousInvitation.status ||

    availability.invitation.updated_at !==
      previousInvitation.updated_at
  ) {
    throw new InvitationResolutionError(
      'stale_state',

      'The invitation has changed. Please reload it.',

      409
    )
  }

  return availability.invitation
}

export async function resolveInvitationRecipientPage(
  mode: InvitationPageMode
): Promise<InvitationRecipientPageResolution> {
  assertPageMode(mode)

  try {
    const resolution =
      await resolveInvitationFromContinuation()

    if (resolution.ok === false) {
      return contextFailureToPage(
        resolution.reason
      )
    }

    const {
      context,
      invitation,
    } = resolution

    const eligibility =
      await evaluateInvitationRecipientEligibility(
        invitation
      )

    switch (eligibility.status) {
      case 'authentication_required': {
        if (
          invitation.status === 'claimed'
        ) {
          return {
            kind:
              'authentication_required_for_recovery',
          }
        }

        const preview =
          await buildRecipientPreview(
            invitation
          )

        await revalidateResolvedInvitation(
          context,

          invitation
        )

        return createPageResolution({
          state:
            mode === 'welcome'
              ? 'correspondence'
              : 'authentication_required',

          preview,
        })
      }

      case 'ineligible': {
        switch (eligibility.reason) {
          case 'email_unconfirmed':
            return createPageResolution({
              state:
                'email_confirmation_required',
            })

          case 'recipient_mismatch':
          case 'bound_account_mismatch':
            return createPageResolution({
              state:
                'identity_mismatch',
            })

          case 'account_unavailable':
          case 'profile_deleted':
            return unavailablePage(
              'account_unavailable'
            )
        }
      }

      case 'legal_acceptance_required': {
        await revalidateResolvedInvitation(
          context,

          invitation
        )

        return createPageResolution({
          state:
            'legal_acceptance_required',

          continuationPath:
            INVITATION_ROUTES
              .legalContinuation(),
        })
      }

      case 'eligible': {
        if (
          invitation.status === 'claimed'
        ) {
          const recovery =
            await recoverClaimedInvitation(
              invitation,

              eligibility.recipient.userId
            )

          await revalidateResolvedInvitation(
            context,

            invitation
          )

          if (
            recovery.outcome ===
            'claimed_collection_missing'
          ) {
            return createPageResolution({
              state:
                'claimed_collection_missing',

              claimedAt:
                recovery.claimedAt,
            })
          }

          return createPageResolution({
            state:
              'already_claimed',

            collectionId:
              recovery.collectionId,

            collectionEditorPath:
              recovery.collectionEditorPath,

            claimedAt:
              recovery.claimedAt,
          })
        }

        const preview =
          await buildRecipientPreview(
            invitation
          )

        await revalidateResolvedInvitation(
          context,

          invitation
        )

        return createPageResolution({
          state:
            mode === 'welcome'
              ? 'correspondence'
              : 'ready_to_claim',

          preview,
        })
      }
    }
  } catch (error) {
    return operationalErrorToPage(
      error
    )
  }
}

/* =========================================================
 * Public-facing initial resolution failure
 *
 * Do not disclose whether a supplied credential matched
 * a real invitation, recipient or historical record.
 * ======================================================= */

export function getUnavailableInvitationPage():
  InvitationRecipientPageState {
  return {
    state: 'unavailable',

    reason:
      'invitation_unavailable',
  }
}