// lib/invitations/claimInvitation.server.ts

import 'server-only'

import { revalidatePath } from 'next/cache'

import { getSupabaseAdmin } from '@/lib/supabase/admin'

import {
  getLegalAcceptanceConfig,
} from '@/lib/legal/config'

import {
  INVITATION_DATABASE,
  INVITATION_ROUTES,
  INVITATION_FIELD_LIMITS,
} from './constants'

import {
  claimInvitationRequestSchema,
  claimInvitationCommandSchema,
  claimInvitationRpcArgsSchema,
  claimInvitationRpcResultSchema,
  invitationClaimDataSchema,
  invitationContinuationContextSchema,
  invitationLegalConfigurationSchema,
  invitationCollectionSlugSchema,
  invitationUserIdSchema,
} from './schemas'

import {
  resolveInvitationFromContinuation,
  evaluateInvitationRecipientEligibility,
  validateInvitationVenueSelection,
  InvitationResolutionError,
} from './resolveInvitation.server'

import {
  matchesInvitationContinuationContext,
  matchesInvitationCredentialVersion,
} from './context.server'

import {
  compareInvitationTokenHashes,
} from './tokens.server'

import type {
  InvitationContinuationContext,
  InvitationAuthenticatedRecipient,
  InvitationLegalConfiguration,
  InvitationRecipientEligibility,
  InvitationResolutionFailureReason,
  InvitationContextFailureReason,
  ResolvableInvitationRecord,
  ClaimInvitationCommand,
  ClaimInvitationRpcArgs,
  ClaimInvitationRpcResult,
  InvitationClaimData,
  InvitationApiError,
  InvitationErrorCode,
} from './types'

type AdminClient =
  ReturnType<typeof getSupabaseAdmin>

type ClaimResolutionFailureReason =
  | InvitationResolutionFailureReason
  | InvitationContextFailureReason

type AuthorizedClaim = {
  context:
    InvitationContinuationContext

  invitation:
    ResolvableInvitationRecord

  recipient:
    InvitationAuthenticatedRecipient
}

type DatabaseClaimError = {
  code?: string | null

  message?: string | null
}

/**
 * Server-bound confirmation metadata. This must originate
 * from the rendered claim Server Action, not editable form
 * fields or a browser-supplied authorization assertion.
 */
export type InvitationClaimConfirmation = {
  expectedContext:
    InvitationContinuationContext

  expectedRecipientUserId:
    string
}

/* =========================================================
 * Claim errors
 * ======================================================= */

export class InvitationClaimError extends Error {
  readonly code: InvitationErrorCode

  readonly status: number

  constructor(
    code: InvitationErrorCode,
    message: string,
    status: number
  ) {
    super(message)

    this.name = 'InvitationClaimError'
    this.code = code
    this.status = status
  }
}

export function toInvitationClaimApiError(
  error: unknown
): InvitationApiError {
  if (error instanceof InvitationClaimError) {
    return {
      code: error.code,
      message: error.message,
    }
  }

  if (
    error instanceof InvitationResolutionError
  ) {
    switch (error.code) {
      case 'unsupported_city':
      case 'invalid_venue_selection':
      case 'venue_city_mismatch':
      case 'venue_inventory_changed':
        return {
          code:
            error.code,

          message:
            'The proposed Collection is no longer available in its original form. Please contact the person who invited you.',
        }

      case 'recipient_mismatch':
        return {
          code:
            'recipient_mismatch',

          message:
            'This invitation is associated with a different account.',
        }

      case 'account_unavailable':
        return {
          code:
            'account_unavailable',

          message:
            'Your Roam account is currently unavailable.',
        }

      case 'invitation_expired':
      case 'invitation_revoked':
      case 'invitation_not_found':
      case 'invitation_unavailable':
      case 'credential_invalid':
      case 'credential_rotated':
        return {
          code:
            'invitation_unavailable',

          message:
            'This invitation is no longer available.',
        }

      case 'context_expired':
      case 'context_invalid':
        return {
          code:
            'context_expired',

          message:
            'Your invitation session has ended. Please reopen your original invitation link.',
        }

      default:
        return {
          code:
            'temporarily_unavailable',

          message:
            'Your invitation could not be verified. Please try again.',
        }
    }
  }

  return {
    code: 'temporarily_unavailable',

    message:
      'Your Collection could not be prepared. Please try again.',
  }
}

export function getInvitationClaimErrorStatus(
  error: unknown
): number {
  if (error instanceof InvitationClaimError) {
    return error.status
  }

  if (
    error instanceof InvitationResolutionError
  ) {
    return error.status
  }

  return 503
}

function invalidClaimRequest(): never {
  throw new InvitationClaimError(
    'invalid_request',

    'Confirm that you would like to make this Collection your own.',

    400
  )
}

function invalidClaimConfiguration(): never {
  throw new InvitationClaimError(
    'configuration_error',

    'Collection preparation is temporarily unavailable.',

    503
  )
}

function invalidClaimDatabaseResponse(): never {
  throw new InvitationClaimError(
    'database_error',

    'Your Collection ownership could not be confirmed. Reopen your invitation before trying again.',

    503
  )
}

function staleClaimContext(): never {
  throw new InvitationClaimError(
    'stale_state',

    'Your invitation session has changed. Reload the invitation before continuing.',

    409
  )
}

function expiredClaimContext(): never {
  throw new InvitationClaimError(
    'context_expired',

    'Your invitation session has ended. Please reopen your original invitation link.',

    410
  )
}

function unavailableInvitation(): never {
  throw new InvitationClaimError(
    'invitation_unavailable',

    'This invitation is no longer available.',

    410
  )
}

function recipientMismatch(): never {
  throw new InvitationClaimError(
    'recipient_mismatch',

    'This invitation is associated with a different account.',

    403
  )
}

/* =========================================================
 * Safe database error translation
 * ======================================================= */

function throwClaimDatabaseError(
  error: DatabaseClaimError
): never {
  const code =
    error.code ?? ''

  const message =
    error.message ?? ''

  switch (code) {
    case 'P0002':
      if (
        message ===
        'Recipient profile could not be established.'
      ) {
        throw new InvitationClaimError(
          'collection_creation_failed',

          'Your Roam profile could not be prepared. Please try again.',

          503
        )
      }

      unavailableInvitation()

    case '42501':
      switch (message) {
        case 'Invitation credentials are no longer valid.':
          unavailableInvitation()

        case 'Invitation recipient identity does not match.':
        case 'Invitation is bound to a different account.':
        case 'Invitation was claimed by another account.':
          recipientMismatch()

        case 'Current legal acceptance is required.':
          throw new InvitationClaimError(
            'legal_acceptance_required',

            'Review and accept Roam’s current policies before continuing.',

            403
          )

        case 'Recipient authentication account is unavailable.':
        case 'Recipient account is not eligible.':
        case 'Account creation timestamp is unavailable.':
        case 'Recipient profile is unavailable.':
        case 'Deleted profiles cannot redeem invitations.':
          throw new InvitationClaimError(
            'account_unavailable',

            'Your Roam account is currently unavailable.',

            403
          )

        default:
          throw new InvitationClaimError(
            'database_error',

            'Collection ownership could not be authorized. Please try again.',

            503
          )
      }

    case '55000':
      switch (message) {
        case 'Invitation has expired.':
        case 'Invitation expired before redemption completed.':
        case 'Invitation is not available for redemption.':
          unavailableInvitation()

        case 'Collection capacity has been reached.':
          throw new InvitationClaimError(
            'collection_capacity_reached',

            'You have reached your Collection limit. Remove an existing Collection before continuing.',

            409
          )

        case 'Collection venue membership could not be verified.':
        case 'Collection presentation could not be verified.':
        case 'Collection presentation synchronization failed.':
          throw new InvitationClaimError(
            'collection_creation_failed',

            'Your Collection could not be prepared correctly. Please try again.',

            503
          )

        default:
          throw new InvitationClaimError(
            'invalid_state',

            'This invitation cannot currently establish Collection ownership.',

            409
          )
      }

    case '40001':
      if (
        message ===
        'Suggested venue inventory changed. Retry validation.'
      ) {
        throw new InvitationClaimError(
          'venue_inventory_changed',

          'The proposed places have changed. Reload the invitation before continuing.',

          409
        )
      }

      staleClaimContext()

    case '23503':
      if (
        message ===
        'A suggested venue no longer exists.'
      ) {
        throw new InvitationClaimError(
          'invalid_venue_selection',

          'One or more proposed places are no longer available.',

          409
        )
      }

      throw new InvitationClaimError(
        'collection_creation_failed',

        'Your Collection could not be prepared. Please try again.',

        503
      )

    case '22003':
      throw new InvitationClaimError(
        'collection_capacity_reached',

        'Your Collection ordering has reached its supported capacity.',

        409
      )

    case '23505':
      throw new InvitationClaimError(
        'collection_creation_failed',

        'A unique Collection could not be established. Please try again.',

        409
      )

    case '22023':
    case '22001':
    case '22P02':
    case '23502':
    case '23514':
      throw new InvitationClaimError(
        'collection_creation_failed',

        'The proposed Collection no longer satisfies its required validation rules.',

        503
      )

    case '40P01':
    case '55P03':
    case '57014':
      throw new InvitationClaimError(
        'temporarily_unavailable',

        'Your Collection could not be prepared just now. Please try again.',

        503
      )

    default:
      invalidClaimDatabaseResponse()
  }
}

/* =========================================================
 * Trusted configuration
 * ======================================================= */

function getInvitationClaimAdminClient():
  AdminClient {
  try {
    return getSupabaseAdmin()
  } catch {
    invalidClaimConfiguration()
  }
}

function getInvitationClaimLegalConfiguration():
  InvitationLegalConfiguration {
  try {
    const {
      rolloutCutoff,
      policyVersions,
    } = getLegalAcceptanceConfig()

    const result =
      invitationLegalConfigurationSchema.safeParse({
        rolloutCutoff:
          rolloutCutoff.toISOString(),

        termsVersion:
          policyVersions.termsVersion,

        guidelinesVersion:
          policyVersions.guidelinesVersion,
      })

    if (!result.success) {
      invalidClaimConfiguration()
    }

    return result.data
  } catch {
    invalidClaimConfiguration()
  }
}

/* =========================================================
 * Explicit claim intent
 * ======================================================= */

function assertExplicitClaimIntent(
  input: unknown
): void {
  const result =
    claimInvitationRequestSchema.safeParse(
      input
    )

  if (!result.success) {
    invalidClaimRequest()
  }
}

function parseClaimConfirmation(
  confirmation: InvitationClaimConfirmation
): InvitationClaimConfirmation {
  const context =
    invitationContinuationContextSchema.safeParse(
      confirmation?.expectedContext
    )

  const recipient =
    invitationUserIdSchema.safeParse(
      confirmation?.expectedRecipientUserId
    )

  if (
    !context.success ||
    !recipient.success
  ) {
    staleClaimContext()
  }

  return {
    expectedContext:
      context.data,

    expectedRecipientUserId:
      recipient.data,
  }
}

function assertContextNotExpired(
  context: InvitationContinuationContext
): void {
  const now =
    Math.floor(Date.now() / 1000)

  if (context.expiresAt <= now) {
    expiredClaimContext()
  }

  if (context.issuedAt > now) {
    staleClaimContext()
  }
}

function identifiersMatch(
  first: string,
  second: string
): boolean {
  return (
    first.toLowerCase() ===
    second.toLowerCase()
  )
}

/* =========================================================
 * Continuation failure translation
 * ======================================================= */

function throwClaimResolutionFailure(
  reason: ClaimResolutionFailureReason
): never {
  switch (reason) {
    case 'missing':
    case 'malformed':
    case 'invalid_authenticity':
    case 'unsupported_version':
    case 'invalid_context':
      expiredClaimContext()

    case 'credential_rotated':
      throw new InvitationClaimError(
        'credential_rotated',

        'This invitation link has been replaced. Please reopen the current invitation.',

        410
      )

    case 'expired':
      throw new InvitationClaimError(
        'invitation_unavailable',

        'Your invitation or invitation session has expired. Please reopen your original invitation link.',

        410
      )

    case 'invalid_credential':
    case 'not_found':
    case 'not_issued':
    case 'revoked':
      unavailableInvitation()
  }
}

/* =========================================================
 * Recipient eligibility enforcement
 * ======================================================= */

function requireEligibleRecipient(
  eligibility: InvitationRecipientEligibility
): InvitationAuthenticatedRecipient {
  switch (eligibility.status) {
    case 'authentication_required':
      throw new InvitationClaimError(
        'authentication_required',

        'Sign in to make this Collection your own.',

        401
      )

    case 'legal_acceptance_required':
      throw new InvitationClaimError(
        'legal_acceptance_required',

        'Review and accept Roam’s current policies before continuing.',

        403
      )

    case 'ineligible':
      switch (eligibility.reason) {
        case 'email_unconfirmed':
          throw new InvitationClaimError(
            'email_confirmation_required',

            'Confirm your email address before continuing.',

            403
          )

        case 'recipient_mismatch':
        case 'bound_account_mismatch':
          recipientMismatch()

        case 'account_unavailable':
        case 'profile_deleted':
          throw new InvitationClaimError(
            'account_unavailable',

            'Your Roam account is currently unavailable.',

            403
          )
      }

    case 'eligible':
      if (
        eligibility.recipient.emailConfirmed !== true
      ) {
        throw new InvitationClaimError(
          'email_confirmation_required',

          'Confirm your email address before continuing.',

          403
        )
      }

      return eligibility.recipient
  }
}

/* =========================================================
 * Current claim authorization
 * ======================================================= */

async function resolveAuthorizedClaim(
  confirmation: InvitationClaimConfirmation
): Promise<AuthorizedClaim> {
  const resolution =
    await resolveInvitationFromContinuation()

  if (resolution.ok === false) {
    throwClaimResolutionFailure(
      resolution.reason
    )
  }

  const {
    context,
    invitation,
  } = resolution

  assertContextNotExpired(
    context
  )

  if (
    !matchesInvitationContinuationContext(
      context,

      confirmation.expectedContext
    )
  ) {
    staleClaimContext()
  }

  if (
    !matchesInvitationCredentialVersion(
      context,

      invitation
    )
  ) {
    staleClaimContext()
  }

  const eligibility =
    await evaluateInvitationRecipientEligibility(
      invitation
    )

  const recipient =
    requireEligibleRecipient(
      eligibility
    )

  // Prevent a confirmation rendered for one authenticated
  // account from being submitted under a different account.
  if (
    !identifiersMatch(
      recipient.userId,

      confirmation.expectedRecipientUserId
    )
  ) {
    staleClaimContext()
  }

  if (
    recipient.email.trim().toLowerCase() !==
    invitation.recipient_email
  ) {
    recipientMismatch()
  }

  if (
    invitation.bound_user_id !== null &&

    !identifiersMatch(
      invitation.bound_user_id,

      recipient.userId
    )
  ) {
    recipientMismatch()
  }

  if (
    invitation.status === 'claimed' &&

    !identifiersMatch(
      invitation.claimed_by,

      recipient.userId
    )
  ) {
    recipientMismatch()
  }

  assertContextNotExpired(
    context
  )

  return {
    context,
    invitation,
    recipient,
  }
}

/**
 * Revalidate the actual cookie and current database state
 * after inventory and legal preparation, immediately before
 * executing the authoritative claim transaction.
 */
async function revalidateAuthorizedClaim(
  authorized: AuthorizedClaim
): Promise<ResolvableInvitationRecord> {
  assertContextNotExpired(
    authorized.context
  )

  const current =
    await resolveInvitationFromContinuation()

  if (current.ok === false) {
    throwClaimResolutionFailure(
      current.reason
    )
  }

  if (
    !matchesInvitationContinuationContext(
      current.context,

      authorized.context
    ) ||

    !matchesInvitationCredentialVersion(
      current.context,

      current.invitation
    )
  ) {
    staleClaimContext()
  }

  if (
    !identifiersMatch(
      current.invitation.id,

      authorized.invitation.id
    ) ||

    current.invitation.credential_version !==
      authorized.invitation.credential_version ||

    !compareInvitationTokenHashes(
      current.invitation.token_hash,

      authorized.invitation.token_hash
    )
  ) {
    staleClaimContext()
  }

  const eligibility =
    await evaluateInvitationRecipientEligibility(
      current.invitation
    )

  const recipient =
    requireEligibleRecipient(
      eligibility
    )

  if (
    !identifiersMatch(
      recipient.userId,

      authorized.recipient.userId
    ) ||

    recipient.email.trim().toLowerCase() !==
      authorized.recipient.email.trim().toLowerCase()
  ) {
    staleClaimContext()
  }

  if (
    current.invitation.status === 'claimed' &&

    !identifiersMatch(
      current.invitation.claimed_by,

      recipient.userId
    )
  ) {
    recipientMismatch()
  }

  if (current.invitation.status === 'issued') {
    if (
      authorized.invitation.status !== 'issued' ||

      current.invitation.updated_at !==
        authorized.invitation.updated_at
    ) {
      staleClaimContext()
    }
  }

  assertContextNotExpired(
    current.context
  )

  return current.invitation
}

/* =========================================================
 * Native Collection slug preparation
 * ======================================================= */

/**
 * Mirrors the existing Collection creation action's slug
 * normalization. The claim RPC owns collision allocation.
 */
function createInvitationCollectionSlugBase(
  title: string
): string {
  const slug =
    title
      .normalize('NFKD')
      .replace(
        /[\u0300-\u036f]/g,
        ''
      )
      .toLowerCase()
      .trim()
      .replace(
        /['’]/g,
        ''
      )
      .replace(
        /[^a-z0-9]+/g,
        '-'
      )
      .replace(
        /^-+|-+$/g,
        ''
      )
      .slice(
        0,

        INVITATION_FIELD_LIMITS.collectionSlug
      )
      .replace(
        /-+$/g,
        ''
      ) || 'collection'

  const result =
    invitationCollectionSlugSchema.safeParse(
      slug
    )

  if (!result.success) {
    throw new InvitationClaimError(
      'collection_creation_failed',

      'The proposed Collection could not be prepared.',

      503
    )
  }

  return result.data
}

/* =========================================================
 * Trusted claim command preparation
 * ======================================================= */

async function prepareClaimCommand(
  authorized: AuthorizedClaim
): Promise<ClaimInvitationCommand> {
  const {
    invitation,
    recipient,
    context,
  } = authorized

  const legalConfiguration =
    getInvitationClaimLegalConfiguration()

  const collectionSlugBase =
    createInvitationCollectionSlugBase(
      invitation.collection_title
    )

  let expectedVenueCities: string[] = []

  if (invitation.status === 'issued') {
    const venueSelection =
      await validateInvitationVenueSelection(
        invitation
      )

    if (
      venueSelection.collectionCity !==
        invitation.collection_city ||

      venueSelection.venueIds.length !==
        invitation.suggested_venue_ids.length ||

      venueSelection.expectedVenueCities.length !==
        invitation.suggested_venue_ids.length
    ) {
      throw new InvitationClaimError(
        'invalid_venue_selection',

        'The proposed Collection is no longer compatible with its original place selection.',

        409
      )
    }

    const venueOrderMatches =
      invitation.suggested_venue_ids.every(
        (venueId, index) => {
          const selectedVenueId =
            venueSelection.venueIds[index]

          return (
            typeof selectedVenueId === 'string' &&

            identifiersMatch(
              venueId,

              selectedVenueId
            )
          )
        }
      )

    if (!venueOrderMatches) {
      throw new InvitationClaimError(
        'venue_inventory_changed',

        'The proposed place selection has changed. Reload the invitation before continuing.',

        409
      )
    }

    expectedVenueCities =
      venueSelection.expectedVenueCities
  }

  const currentInvitation =
    await revalidateAuthorizedClaim(
      authorized
    )

  /**
   * An already-claimed invitation must not depend on the
   * continuing availability of its original venue inventory.
   * The RPC resolves historical ownership before validating
   * new Collection creation inputs.
   */
  if (
    currentInvitation.status === 'claimed'
  ) {
    expectedVenueCities = []
  }

  const command =
    claimInvitationCommandSchema.safeParse({
      invitationId:
        currentInvitation.id,

      recipientUserId:
        recipient.userId,

      tokenHash:
        currentInvitation.token_hash,

      credentialVersion:
        currentInvitation.credential_version,

      legalConfiguration,

      collectionSlugBase,

      expectedVenueCities,
    })

  if (!command.success) {
    invalidClaimConfiguration()
  }

  assertContextNotExpired(
    context
  )

  return command.data
}

function buildClaimRpcArguments(
  command: ClaimInvitationCommand
): ClaimInvitationRpcArgs {
  const result =
    claimInvitationRpcArgsSchema.safeParse({
      p_invitation_id:
        command.invitationId,

      p_recipient_user_id:
        command.recipientUserId,

      p_token_hash:
        command.tokenHash,

      p_credential_version:
        command.credentialVersion,

      p_legal_rollout_cutoff:
        command.legalConfiguration.rolloutCutoff,

      p_terms_version:
        command.legalConfiguration.termsVersion,

      p_guidelines_version:
        command.legalConfiguration.guidelinesVersion,

      p_collection_slug_base:
        command.collectionSlugBase,

      p_expected_venue_cities:
        command.expectedVenueCities,
    })

  if (!result.success) {
    invalidClaimConfiguration()
  }

  return result.data
}

/* =========================================================
 * Authoritative atomic claim execution
 * ======================================================= */

async function executeAtomicInvitationClaim(
  client: AdminClient,
  command: ClaimInvitationCommand
): Promise<ClaimInvitationRpcResult> {
  const args =
    buildClaimRpcArguments(
      command
    )

  const {
    data,
    error,
  } = await client.rpc(
    INVITATION_DATABASE.functions.claim,

    args
  )

  if (error) {
    throwClaimDatabaseError(
      error
    )
  }

  const result =
    claimInvitationRpcResultSchema.safeParse(
      data
    )

  if (!result.success) {
    invalidClaimDatabaseResponse()
  }

  if (
    !identifiersMatch(
      result.data.invitationId,

      command.invitationId
    )
  ) {
    invalidClaimDatabaseResponse()
  }

  return result.data
}

/* =========================================================
 * Recipient-safe ownership projection
 * ======================================================= */

function projectInvitationClaimResult(
  result: ClaimInvitationRpcResult
): InvitationClaimData {
  if (
    result.outcome ===
    'claimed_collection_missing'
  ) {
    const projection =
      invitationClaimDataSchema.safeParse({
        outcome:
          'claimed_collection_missing',

        collectionId:
          null,

        collectionEditorPath:
          null,

        claimedAt:
          result.claimedAt,
      })

    if (!projection.success) {
      invalidClaimDatabaseResponse()
    }

    return projection.data
  }

  const projection =
    invitationClaimDataSchema.safeParse({
      outcome:
        result.outcome,

      collectionId:
        result.collectionId,

      collectionSlug:
        result.collectionSlug,

      collectionEditorPath:
        INVITATION_ROUTES.editCollection(
          result.collectionId
        ),

      claimedAt:
        result.claimedAt,
    })

  if (!projection.success) {
    invalidClaimDatabaseResponse()
  }

  return projection.data
}

/* =========================================================
 * Native Collection cache synchronization
 * ======================================================= */

function safelyRevalidateClaimedCollection(
  result: InvitationClaimData
): void {
  if (
    result.outcome ===
    'claimed_collection_missing'
  ) {
    return
  }

  try {
    revalidatePath(
      INVITATION_ROUTES.creatorSettings
    )

    revalidatePath(
      INVITATION_ROUTES.collections
    )

    revalidatePath(
      result.collectionEditorPath
    )

    revalidatePath(
      '/profile'
    )
  } catch {
    // A cache invalidation failure must not misrepresent
    // a committed database claim as a failed redemption.
    console.warn(
      '[invitations/claim] Post-claim cache invalidation failed.'
    )
  }
}

/* =========================================================
 * Explicit recipient claim
 *
 * Invoke only from the invitation claim Server Action
 * after binding confirmation metadata on the server.
 *
 * Never invoke from page rendering or a GET request.
 * ======================================================= */

export async function claimInvitation(
  input: unknown,
  confirmation: InvitationClaimConfirmation
): Promise<InvitationClaimData> {
  assertExplicitClaimIntent(
    input
  )

  const expectedConfirmation =
    parseClaimConfirmation(
      confirmation
    )

  const authorized =
    await resolveAuthorizedClaim(
      expectedConfirmation
    )

  const command =
    await prepareClaimCommand(
      authorized
    )

  const client =
    getInvitationClaimAdminClient()

  assertContextNotExpired(
    authorized.context
  )

  const result =
    await executeAtomicInvitationClaim(
      client,

      command
    )

  const projectedResult =
    projectInvitationClaimResult(
      result
    )

  safelyRevalidateClaimedCollection(
    projectedResult
  )

  return projectedResult
}

/* =========================================================
 * Claim confirmation preparation
 *
 * This is read-only. Bind the returned metadata directly
 * to the rendered Server Action.
 * ======================================================= */

export async function prepareInvitationClaimConfirmation():
  Promise<InvitationClaimConfirmation> {
  const resolution =
    await resolveInvitationFromContinuation()

  if (resolution.ok === false) {
    throwClaimResolutionFailure(
      resolution.reason
    )
  }

  const {
    context,
    invitation,
  } = resolution

  assertContextNotExpired(
    context
  )

  if (
    invitation.status !== 'issued'
  ) {
    throw new InvitationClaimError(
      'invalid_state',

      'This invitation has already established Collection ownership.',

      409
    )
  }

  const eligibility =
    await evaluateInvitationRecipientEligibility(
      invitation
    )

  const recipient =
    requireEligibleRecipient(
      eligibility
    )

  assertContextNotExpired(
    context
  )

  return {
    expectedContext:
      context,

    expectedRecipientUserId:
      recipient.userId,
  }
}