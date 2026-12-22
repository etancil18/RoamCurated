// app/invitations/continue/actions.ts

'use server'

import 'server-only'

import {
  headers,
} from 'next/headers'

import {
  redirect,
  RedirectType,
} from 'next/navigation'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  invitationCollectionIdSchema,
  invitationContinuationContextSchema,
  invitationUserIdSchema,
  invitationClaimDataSchema,
} from '@/lib/invitations/schemas'

import {
  getInvitationApplicationOrigin,
} from '@/lib/invitations/tokens.server'

import {
  readInvitationContinuationContext,
  matchesInvitationContinuationContext,
  clearInvitationContinuationContext,
} from '@/lib/invitations/context.server'

import {
  resolveInvitationFromContinuation,
} from '@/lib/invitations/resolveInvitation.server'

import {
  claimInvitation,
  InvitationClaimError,
  toInvitationClaimApiError,
  getInvitationClaimErrorStatus,
} from '@/lib/invitations/claimInvitation.server'

import type {
  InvitationClaimConfirmation,
} from '@/lib/invitations/claimInvitation.server'

import type {
  InvitationClaimData,
  InvitationContinuationContext,
} from '@/lib/invitations/types'

type ContinuationFeedback =
  | 'claim_failed'
  | 'confirmation_required'
  | 'context_changed'
  | 'account_switch_failed'
  | 'temporarily_unavailable'

type ActionErrorCode =
  | 'invalid_origin'
  | 'invalid_confirmation'
  | 'invalid_context'
  | 'context_changed'
  | 'invalid_claim_response'
  | 'account_switch_failed'

class InvitationActionError extends Error {
  readonly code:
    ActionErrorCode

  constructor(
    code: ActionErrorCode
  ) {
    super(code)

    this.name =
      'InvitationActionError'

    this.code =
      code
  }
}

/* =========================================================
 * Trusted mutation boundary
 * ======================================================= */

async function assertTrustedActionOrigin():
  Promise<void> {
  const requestHeaders =
    await headers()

  const submittedOrigin =
    requestHeaders.get(
      'origin'
    )

  const fetchSite =
    requestHeaders.get(
      'sec-fetch-site'
    )

  if (
    fetchSite === 'cross-site' ||
    fetchSite === 'same-site'
  ) {
    throw new InvitationActionError(
      'invalid_origin'
    )
  }

  if (
    !submittedOrigin ||
    submittedOrigin === 'null'
  ) {
    throw new InvitationActionError(
      'invalid_origin'
    )
  }

  const trustedOrigin =
    getInvitationApplicationOrigin()

  if (
    submittedOrigin !== trustedOrigin
  ) {
    throw new InvitationActionError(
      'invalid_origin'
    )
  }
}

/* =========================================================
 * Fixed continuation destinations
 * ======================================================= */

function buildContinuationPath(
  feedback?: ContinuationFeedback
): string {
  if (!feedback) {
    return INVITATION_ROUTES.continue
  }

  const params =
    new URLSearchParams({
      state:
        feedback,
    })

  return (
    `${INVITATION_ROUTES.continue}?${params.toString()}`
  )
}

function buildWelcomePath(
  temporarilyUnavailable = false
): string {
  if (!temporarilyUnavailable) {
    return INVITATION_ROUTES.welcome
  }

  const params =
    new URLSearchParams({
      state:
        'temporarily_unavailable',
    })

  return (
    `${INVITATION_ROUTES.welcome}?${params.toString()}`
  )
}

/* =========================================================
 * Explicit recipient confirmation
 * ======================================================= */

function assertAffirmativeConfirmation(
  formData: FormData
): void {
  if (
    !(formData instanceof FormData)
  ) {
    throw new InvitationActionError(
      'invalid_confirmation'
    )
  }

  const confirmationValues =
    formData.getAll(
      'confirm'
    )

  if (
    confirmationValues.length !== 1 ||

    confirmationValues[0] !== 'true'
  ) {
    throw new InvitationActionError(
      'invalid_confirmation'
    )
  }
}

function validateBoundConfirmation(
  input: unknown
): InvitationClaimConfirmation {
  if (
    typeof input !== 'object' ||
    input === null ||
    Array.isArray(input)
  ) {
    throw new InvitationActionError(
      'invalid_confirmation'
    )
  }

  const candidate =
    input as Record<
      string,
      unknown
    >

  const keys =
    Object.keys(candidate)

  if (
    keys.length !== 2 ||

    !Object.prototype.hasOwnProperty.call(
      candidate,

      'expectedContext'
    ) ||

    !Object.prototype.hasOwnProperty.call(
      candidate,

      'expectedRecipientUserId'
    )
  ) {
    throw new InvitationActionError(
      'invalid_confirmation'
    )
  }

  const contextResult =
    invitationContinuationContextSchema.safeParse(
      candidate.expectedContext
    )

  const recipientResult =
    invitationUserIdSchema.safeParse(
      candidate.expectedRecipientUserId
    )

  if (
    !contextResult.success ||
    !recipientResult.success
  ) {
    throw new InvitationActionError(
      'invalid_confirmation'
    )
  }

  return {
    expectedContext:
      contextResult.data,

    expectedRecipientUserId:
      recipientResult.data.toLowerCase(),
  }
}

async function assertCurrentContinuationContext(
  expectedContext:
    InvitationContinuationContext
): Promise<void> {
  const contextResult =
    await readInvitationContinuationContext()

  if (contextResult.ok === false) {
    throw new InvitationActionError(
      'invalid_context'
    )
  }

  if (
    !matchesInvitationContinuationContext(
      contextResult.context,

      expectedContext
    )
  ) {
    throw new InvitationActionError(
      'context_changed'
    )
  }
}

/* =========================================================
 * Authoritative claim response
 * ======================================================= */

function validateClaimResult(
  input: unknown
): InvitationClaimData {
  const parsed =
    invitationClaimDataSchema.safeParse(
      input
    )

  if (!parsed.success) {
    throw new InvitationActionError(
      'invalid_claim_response'
    )
  }

  return parsed.data
}

function resolveClaimDestination(
  data: InvitationClaimData
): string {
  if (
    data.outcome ===
    'claimed_collection_missing'
  ) {
    if (
      data.collectionId !== null ||

      data.collectionEditorPath !== null
    ) {
      throw new InvitationActionError(
        'invalid_claim_response'
      )
    }

    return INVITATION_ROUTES.continue
  }

  if (
    data.outcome !== 'claimed' &&
    data.outcome !== 'already_claimed'
  ) {
    throw new InvitationActionError(
      'invalid_claim_response'
    )
  }

  const collectionIdResult =
    invitationCollectionIdSchema.safeParse(
      data.collectionId
    )

  if (
    !collectionIdResult.success
  ) {
    throw new InvitationActionError(
      'invalid_claim_response'
    )
  }

  const expectedEditorPath =
    INVITATION_ROUTES.editCollection(
      collectionIdResult.data
    )

  if (
    data.collectionEditorPath !==
    expectedEditorPath
  ) {
    throw new InvitationActionError(
      'invalid_claim_response'
    )
  }

  return expectedEditorPath
}

/* =========================================================
 * Confidential failure handling
 * ======================================================= */

function logActionFailure(
  operation:
    | 'claim'
    | 'switch_account',

  code: string,

  status: number
): void {
  // Do not log raw errors, credentials, continuation
  // cookies, recipient identifiers or correspondence.
  console.error(
    '[invitations/continue/actions] Operation failed.',

    {
      operation,

      code,

      status,
    }
  )
}

async function clearContinuationContextSafely():
  Promise<void> {
  try {
    await clearInvitationContinuationContext()
  } catch {
    logActionFailure(
      'claim',

      'context_cleanup_failed',

      503
    )
  }
}

function resolveClaimFailureDestination(
  error: unknown
): string {
  if (
    error instanceof InvitationActionError
  ) {
    switch (error.code) {
      case 'invalid_confirmation':
        return buildContinuationPath(
          'confirmation_required'
        )

      case 'invalid_context':
        return buildWelcomePath()

      case 'context_changed':
        return buildContinuationPath(
          'context_changed'
        )

      case 'invalid_origin':
        return buildContinuationPath(
          'claim_failed'
        )

      case 'invalid_claim_response':
        logActionFailure(
          'claim',

          error.code,

          503
        )

        return buildContinuationPath(
          'claim_failed'
        )

      default:
        return buildContinuationPath(
          'claim_failed'
        )
    }
  }

  if (
    error instanceof InvitationClaimError
  ) {
    const apiError =
      toInvitationClaimApiError(
        error
      )

    const status =
      getInvitationClaimErrorStatus(
        error
      )

    if (status >= 500) {
      logActionFailure(
        'claim',

        apiError.code,

        status
      )
    }

    switch (apiError.code) {
      case 'context_invalid':
      case 'context_expired':
      case 'credential_invalid':
      case 'credential_rotated':
      case 'invitation_expired':
      case 'invitation_revoked':
      case 'invitation_not_found':
      case 'invitation_unavailable':
        return buildWelcomePath()

      case 'authentication_required':
      case 'email_confirmation_required':
      case 'recipient_mismatch':
      case 'account_unavailable':
      case 'legal_acceptance_required':
        return buildContinuationPath()

      case 'stale_state':
        return buildContinuationPath(
          'context_changed'
        )

      case 'validation_failed':
      case 'invalid_request':
        return buildContinuationPath(
          'confirmation_required'
        )

      case 'configuration_error':
      case 'temporarily_unavailable':
        return buildContinuationPath(
          'temporarily_unavailable'
        )

      case 'unsupported_city':
      case 'invalid_venue_selection':
      case 'venue_city_mismatch':
      case 'venue_inventory_changed':
      case 'collection_capacity_reached':
      case 'collection_creation_failed':
      case 'invalid_state':
      case 'database_error':
      case 'internal_error':
      default:
        return buildContinuationPath(
          'claim_failed'
        )
    }
  }

  logActionFailure(
    'claim',

    'temporarily_unavailable',

    503
  )

  return buildContinuationPath(
    'temporarily_unavailable'
  )
}

/* =========================================================
 * Explicit invitation claim
 * ======================================================= */

export async function claimInvitationAction(
  confirmation:
    InvitationClaimConfirmation,

  formData:
    FormData
): Promise<void> {
  let destination =
    buildContinuationPath(
      'claim_failed'
    )

  let clearContextAfterClaim =
    false

  try {
    await assertTrustedActionOrigin()

    assertAffirmativeConfirmation(
      formData
    )

    const validatedConfirmation =
      validateBoundConfirmation(
        confirmation
      )

    await assertCurrentContinuationContext(
      validatedConfirmation.expectedContext
    )

    // The claim service independently revalidates identity,
    // legal eligibility, credential revision and inventory.
    const result =
      await claimInvitation(
        {
          confirm:
            true,
        },

        validatedConfirmation
      )

    const validatedResult =
      validateClaimResult(
        result
      )

    destination =
      resolveClaimDestination(
        validatedResult
      )

    clearContextAfterClaim =
      validatedResult.outcome === 'claimed' ||
      validatedResult.outcome === 'already_claimed'
  } catch (error) {
    destination =
      resolveClaimFailureDestination(
        error
      )
  }

  if (clearContextAfterClaim) {
    await clearContinuationContextSafely()
  }

  // redirect() throws Next.js control-flow instructions.
  // Keep it outside the mutation try/catch.
  redirect(
    destination,

    RedirectType.replace
  )
}

/* =========================================================
 * Invitation-preserving account switching
 * ======================================================= */

export async function switchInvitationAccountAction(
  _formData:
    FormData
): Promise<void> {
  let destination =
    buildContinuationPath(
      'account_switch_failed'
    )

  try {
    await assertTrustedActionOrigin()

    const resolution =
      await resolveInvitationFromContinuation()

    if (resolution.ok === false) {
      destination =
        buildWelcomePath()
    } else {
      const supabase =
        await createServerClient()

      const {
        error,
      } = await supabase.auth.signOut({
        scope:
          'local',
      })

      if (error) {
        throw new InvitationActionError(
          'account_switch_failed'
        )
      }

      // Preserve the invitation continuation cookie.
      // The next request resolves the invitation against
      // the newly authenticated account.
      destination =
        buildContinuationPath()
    }
  } catch (error) {
    if (
      error instanceof InvitationActionError &&
      error.code === 'invalid_origin'
    ) {
      destination =
        buildContinuationPath(
          'account_switch_failed'
        )
    } else {
      logActionFailure(
        'switch_account',

        'account_switch_failed',

        503
      )

      destination =
        buildContinuationPath(
          'account_switch_failed'
        )
    }
  }

  redirect(
    destination,

    RedirectType.replace
  )
}