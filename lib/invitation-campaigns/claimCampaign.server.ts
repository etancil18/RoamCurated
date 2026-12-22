// lib/invitation-campaigns/claimCampaign.server.ts

import 'server-only'

import type { User } from '@supabase/supabase-js'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  supabaseAdmin,
} from '@/lib/supabase/admin'

import {
  getLegalAcceptanceStatus,
} from '@/lib/legal/getLegalAcceptanceStatus'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_RPCS,
} from './constants'

import {
  InvitationCampaignInventoryError,
  validateInvitationCampaignInventory,
} from './inventory.server'

import {
  InvitationCampaignResolutionError,
  loadInvitationCampaignBySlug,
  loadInvitationCampaignRecipientClaim,
  resolveInvitationCampaignAvailability,
  resolveInvitationCampaignRecipientPage,
} from './resolveCampaign.server'

import {
  claimInvitationCampaignSchema,
  claimInvitationCampaignResultSchema,
  claimInvitationCampaignRpcArgsSchema,
  claimInvitationCampaignRpcResultSchema,
  invitationCampaignClaimConfirmationSchema,
  invitationCampaignCollectionSlugSchema,
  invitationCampaignIdSchema,
  invitationCampaignLegalConfigurationSchema,
  invitationCampaignSlugSchema,
  prepareInvitationCampaignClaimResultSchema,
} from './schemas'

import type {
  ClaimInvitationCampaignOptions,
  ClaimInvitationCampaignResult,
  ClaimInvitationCampaignRpcArgs,
  InvitationCampaignApiErrorCode,
  InvitationCampaignClaimConfirmation,
  InvitationCampaignEffectiveStatus,
  InvitationCampaignLegalConfiguration,
  InvitationCampaignRecipientPageState,
  InvitationCampaignUnavailableReason,
  PrepareInvitationCampaignClaimResult,
} from './types'

type CampaignClaimDatabaseError = {
  code?: string | null
  message?: string | null
}

type CampaignClaimAuthenticationError = {
  name?: string
  code?: string
  status?: number
}

export class InvitationCampaignClaimError extends Error {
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
      'InvitationCampaignClaimError'

    this.code = code

    this.status = status
  }
}

/* Authentication and account eligibility */

function isMissingAuthentication(
  error: CampaignClaimAuthenticationError
): boolean {
  return (
    error.name ===
      'AuthSessionMissingError' ||

    error.code ===
      'session_not_found' ||

    error.code ===
      'refresh_token_not_found' ||

    error.code ===
      'refresh_token_already_used' ||

    error.code ===
      'bad_jwt' ||

    error.status === 401
  )
}

async function requireAuthenticatedCampaignRecipient():
  Promise<User> {
  const supabase =
    await createServerClient()

  const {
    data,
    error,
  } = await supabase.auth.getUser()

  if (error) {
    if (
      isMissingAuthentication(
        error
      )
    ) {
      throw new InvitationCampaignClaimError({
        message:
          'Sign in to Roam before accepting this invitation.',

        code:
          'UNAUTHORIZED',

        status: 401,
      })
    }

    console.error(
      '[invitation-campaigns/claim] Authentication verification failed:',
      {
        code:
          error.code ?? null,

        status:
          error.status ?? null,
      }
    )

    throw new InvitationCampaignClaimError({
      message:
        'Roam could not verify your current account. Please try again.',

      code:
        'INTERNAL_ERROR',

      status: 503,
    })
  }

  const user =
    data.user

  if (!user) {
    throw new InvitationCampaignClaimError({
      message:
        'Sign in to Roam before accepting this invitation.',

      code:
        'UNAUTHORIZED',

      status: 401,
    })
  }

  const parsedId =
    invitationCampaignIdSchema.safeParse(
      user.id
    )

  if (
    !parsedId.success ||
    parsedId.data !== user.id
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Your current Roam account could not be verified.',

      code:
        'ACCOUNT_UNAVAILABLE',

      status: 403,
    })
  }

  return user
}

function assertCampaignRecipientEligibility(
  user: User
): void {
  if (
    typeof user.email !== 'string' ||
    user.email.trim().length === 0
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Your current Roam account is not eligible to accept this invitation.',

      code:
        'ACCOUNT_UNAVAILABLE',

      status: 403,
    })
  }

  if (
    !user.email_confirmed_at
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Confirm your email address before accepting this invitation.',

      code:
        'EMAIL_CONFIRMATION_REQUIRED',

      status: 403,
    })
  }

  if (
    !Number.isFinite(
      Date.parse(
        user.email_confirmed_at
      )
    ) ||

    !Number.isFinite(
      Date.parse(
        user.created_at
      )
    )
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Your current Roam account could not be verified.',

      code:
        'ACCOUNT_UNAVAILABLE',

      status: 403,
    })
  }

  const account =
    user as User & {
      deleted_at?: string | null
      banned_until?: string | null
    }

  if (
    account.deleted_at != null
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Your current Roam account is unavailable.',

      code:
        'ACCOUNT_UNAVAILABLE',

      status: 403,
    })
  }

  if (
    account.banned_until != null
  ) {
    const bannedUntil =
      Date.parse(
        account.banned_until
      )

    if (
      !Number.isFinite(bannedUntil) ||
      bannedUntil > Date.now()
    ) {
      throw new InvitationCampaignClaimError({
        message:
          'Your current Roam account is not eligible to accept this invitation.',

        code:
          'ACCOUNT_UNAVAILABLE',

        status: 403,
      })
    }
  }
}

/* Trusted legal configuration */

function getCampaignLegalConfiguration():
  InvitationCampaignLegalConfiguration {
  const parsed =
    invitationCampaignLegalConfigurationSchema.safeParse({
      rolloutCutoff:
        process.env
          .ROAM_LEGAL_ROLLOUT_CUTOFF
          ?.trim(),

      termsVersion:
        process.env
          .ROAM_TERMS_VERSION
          ?.trim(),

      guidelinesVersion:
        process.env
          .ROAM_GUIDELINES_VERSION
          ?.trim(),
    })

  if (!parsed.success) {
    console.error(
      '[invitation-campaigns/claim] Invalid legal configuration.'
    )

    throw new InvitationCampaignClaimError({
      message:
        'Invitation acceptance is temporarily unavailable.',

      code:
        'CONFIGURATION_ERROR',

      status: 503,
    })
  }

  return parsed.data
}

async function requireCampaignLegalAcceptance(
  user: User
): Promise<InvitationCampaignLegalConfiguration> {
  const configuration =
    getCampaignLegalConfiguration()

  const status =
    await getLegalAcceptanceStatus(
      user
    )

  if (
    status.required
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Review and accept Roam’s current agreements before continuing.',

      code:
        'LEGAL_ACCEPTANCE_REQUIRED',

      status: 403,
    })
  }

  if (
    status.termsVersion !==
      configuration.termsVersion ||

    status.guidelinesVersion !==
      configuration.guidelinesVersion
  ) {
    console.error(
      '[invitation-campaigns/claim] Legal policy configuration mismatch.'
    )

    throw new InvitationCampaignClaimError({
      message:
        'Roam’s agreement configuration could not be verified.',

      code:
        'CONFIGURATION_ERROR',

      status: 503,
    })
  }

  return configuration
}

/* Collection slug preparation */

function buildCampaignCollectionSlugBase(
  title: string,
  campaignSlug: string
): string {
  const maxLength =
    INVITATION_CAMPAIGN_LIMITS.collectionSlug

  const normalizedTitle =
    title
      .normalize('NFKD')
      .replace(
        /[\u0300-\u036f]/g,
        ''
      )
      .toLowerCase()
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
        maxLength
      )
      .replace(
        /-+$/g,
        ''
      )

  const slugBase =
    normalizedTitle ||
    campaignSlug ||
    'collection'

  const parsed =
    invitationCampaignCollectionSlugSchema.safeParse(
      slugBase
    )

  if (!parsed.success) {
    throw new InvitationCampaignClaimError({
      message:
        'A valid Collection address could not be prepared.',

      code:
        'CONFIGURATION_ERROR',

      status: 500,
    })
  }

  return parsed.data
}

/* Recipient state translation */

function throwUnavailableCampaign(
  reason: InvitationCampaignUnavailableReason
): never {
  switch (reason) {
    case 'campaign_paused':
      throw new InvitationCampaignClaimError({
        message:
          'This invitation campaign is currently paused.',

        code:
          'CAMPAIGN_PAUSED',

        status: 409,
      })

    case 'campaign_closed':
      throw new InvitationCampaignClaimError({
        message:
          'This invitation campaign is no longer accepting new participants.',

        code:
          'CAMPAIGN_CLOSED',

        status: 409,
      })

    case 'campaign_expired':
      throw new InvitationCampaignClaimError({
        message:
          'The participation window for this invitation has ended.',

        code:
          'CAMPAIGN_EXPIRED',

        status: 409,
      })

    case 'capacity_reached':
      throw new InvitationCampaignClaimError({
        message:
          'This invitation campaign has reached its participation capacity.',

        code:
          'CAMPAIGN_CAPACITY_REACHED',

        status: 409,
      })

    case 'account_unavailable':
      throw new InvitationCampaignClaimError({
        message:
          'Your current Roam account is not eligible to accept this invitation.',

        code:
          'ACCOUNT_UNAVAILABLE',

        status: 403,
      })

    case 'inventory_unavailable':
      throw new InvitationCampaignClaimError({
        message:
          'The proposed Collection is no longer available in its original form.',

        code:
          'INVENTORY_UNAVAILABLE',

        status: 409,
      })

    case 'collection_capacity_reached':
      throw new InvitationCampaignClaimError({
        message:
          'Your Roam account has reached its Collection capacity.',

        code:
          'COLLECTION_CAPACITY_REACHED',

        status: 409,
      })

    case 'temporarily_unavailable':
      throw new InvitationCampaignClaimError({
        message:
          'Invitation acceptance is temporarily unavailable. Please try again.',

        code:
          'INTERNAL_ERROR',

        status: 503,
      })

    case 'campaign_unavailable':
    default:
      throw new InvitationCampaignClaimError({
        message:
          'This invitation campaign is unavailable.',

        code:
          'CAMPAIGN_UNAVAILABLE',

        status: 404,
      })
  }
}

function throwUnavailableEffectiveStatus(
  status: InvitationCampaignEffectiveStatus
): never {
  switch (status) {
    case 'paused':
      return throwUnavailableCampaign(
        'campaign_paused'
      )

    case 'closed':
      return throwUnavailableCampaign(
        'campaign_closed'
      )

    case 'expired':
      return throwUnavailableCampaign(
        'campaign_expired'
      )

    case 'capacity_reached':
      return throwUnavailableCampaign(
        'capacity_reached'
      )

    case 'draft':
    default:
      return throwUnavailableCampaign(
        'campaign_unavailable'
      )
  }
}

function throwRecipientStateError(
  page: InvitationCampaignRecipientPageState
): never {
  switch (page.state) {
    case 'authentication_required':
      throw new InvitationCampaignClaimError({
        message:
          'Sign in to Roam before accepting this invitation.',

        code:
          'UNAUTHORIZED',

        status: 401,
      })

    case 'email_confirmation_required':
      throw new InvitationCampaignClaimError({
        message:
          'Confirm your email address before accepting this invitation.',

        code:
          'EMAIL_CONFIRMATION_REQUIRED',

        status: 403,
      })

    case 'legal_acceptance_required':
      throw new InvitationCampaignClaimError({
        message:
          'Review and accept Roam’s current agreements before continuing.',

        code:
          'LEGAL_ACCEPTANCE_REQUIRED',

        status: 403,
      })

    case 'already_claimed':
    case 'claimed_collection_missing':
      throw new InvitationCampaignClaimError({
        message:
          'You have already participated in this invitation campaign. Reload the invitation to continue.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case 'unavailable':
      return throwUnavailableCampaign(
        page.reason
      )

    case 'correspondence':
    case 'ready_to_claim':
    default:
      throw new InvitationCampaignClaimError({
        message:
          'Review the current invitation before confirming Collection ownership.',

        code:
          'CONFIRMATION_REQUIRED',

        status: 409,
      })
  }
}

/* Database error translation */

function throwClaimDatabaseError(
  error: CampaignClaimDatabaseError
): never {
  const message =
    error.message ?? ''

  switch (error.code) {
    case '42501':
      if (
        message.includes(
          'legal acceptance'
        )
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'Review and accept Roam’s current agreements before continuing.',

          code:
            'LEGAL_ACCEPTANCE_REQUIRED',

          status: 403,
        })
      }

      throw new InvitationCampaignClaimError({
        message:
          'Your current Roam account is not eligible to accept this invitation.',

        code:
          'ACCOUNT_UNAVAILABLE',

        status: 403,
      })

    case 'P0002':
      if (
        message.includes(
          'profile'
        )
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'Your Roam profile could not be established.',

          code:
            'ACCOUNT_UNAVAILABLE',

          status: 409,
        })
      }

      return throwUnavailableCampaign(
        'campaign_unavailable'
      )

    case '40001':
      if (
        message.includes(
          'venue inventory changed'
        )
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'The suggested venue inventory changed. Review the current invitation before continuing.',

          code:
            'INVENTORY_CHANGED',

          status: 409,
        })
      }

      throw new InvitationCampaignClaimError({
        message:
          'The invitation changed. Review the current correspondence before continuing.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '40P01':
      throw new InvitationCampaignClaimError({
        message:
          'A concurrent operation interrupted your request. Review the invitation and try again.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '23503':
      if (
        message.includes(
          'suggested campaign venue'
        )
      ) {
        return throwUnavailableCampaign(
          'inventory_unavailable'
        )
      }

      break

    case '23505':
      if (
        message.includes(
          'unique Collection slug'
        )
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'A unique address could not be established for your Collection.',

          code:
            'COLLECTION_SLUG_CONFLICT',

          status: 409,
        })
      }

      throw new InvitationCampaignClaimError({
        message:
          'Campaign participation changed. Reload your invitation before continuing.',

        code:
          'CAMPAIGN_CHANGED',

        status: 409,
      })

    case '22003':
      if (
        message.includes(
          'Collection sort order capacity'
        )
      ) {
        return throwUnavailableCampaign(
          'collection_capacity_reached'
        )
      }

      break

    case '55000':
      if (
        message.includes(
          'participation capacity'
        )
      ) {
        return throwUnavailableCampaign(
          'capacity_reached'
        )
      }

      if (
        message.includes(
          'Collection capacity'
        )
      ) {
        return throwUnavailableCampaign(
          'collection_capacity_reached'
        )
      }

      if (
        message.includes(
          'redemption window'
        )
      ) {
        return throwUnavailableCampaign(
          'campaign_expired'
        )
      }

      if (
        message.includes(
          'not accepting new claims'
        )
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'This invitation campaign is not currently accepting new participants.',

          code:
            'CAMPAIGN_NOT_ACTIVE',

          status: 409,
        })
      }

      break
  }

  console.error(
    '[invitation-campaigns/claim] Campaign claim RPC failed:',
    {
      code:
        error.code ?? null,
    }
  )

  throw new InvitationCampaignClaimError({
    message:
      'Collection ownership could not be established. Please return to your invitation and try again.',

    code:
      'DATABASE_ERROR',

    status: 500,
  })
}

function rethrowClaimError(
  error: unknown
): never {
  if (
    error instanceof
    InvitationCampaignClaimError
  ) {
    throw error
  }

  if (
    error instanceof
    InvitationCampaignInventoryError
  ) {
    throw new InvitationCampaignClaimError({
      message:
        error.message,

      code:
        error.code,

      status:
        error.status,
    })
  }

  if (
    error instanceof
    InvitationCampaignResolutionError
  ) {
    throw new InvitationCampaignClaimError({
      message:
        'Invitation campaign data could not be verified. Please try again.',

      code:
        'DATABASE_ERROR',

      status: 503,
    })
  }

  console.error(
    '[invitation-campaigns/claim] Unexpected claim operation failure.'
  )

  throw new InvitationCampaignClaimError({
    message:
      'Something interrupted your invitation request. Please return to your invitation and try again.',

    code:
      'INTERNAL_ERROR',

    status: 500,
  })
}

/* Server-bound ownership confirmation */

export async function prepareInvitationCampaignClaimConfirmation(
  slug: string
): Promise<PrepareInvitationCampaignClaimResult> {
  try {
    const parsedSlug =
      invitationCampaignSlugSchema.safeParse(
        slug
      )

    if (!parsedSlug.success) {
      return throwUnavailableCampaign(
        'campaign_unavailable'
      )
    }

    const user =
      await requireAuthenticatedCampaignRecipient()

    assertCampaignRecipientEligibility(
      user
    )

    const resolution =
      await resolveInvitationCampaignRecipientPage(
        parsedSlug.data,
        'continue'
      )

    if (
      resolution.kind !== 'resolved'
    ) {
      throw new InvitationCampaignClaimError({
        message:
          'Sign in to Roam before continuing.',

        code:
          'UNAUTHORIZED',

        status: 401,
      })
    }

    const page =
      resolution.page

    if (
      page.state !== 'ready_to_claim'
    ) {
      return throwRecipientStateError(
        page
      )
    }

    const verifiedUser =
      await requireAuthenticatedCampaignRecipient()

    if (
      verifiedUser.id !== user.id
    ) {
      throw new InvitationCampaignClaimError({
        message:
          'Your Roam account changed. Review the invitation again.',

        code:
          'ACCOUNT_CHANGED',

        status: 409,
      })
    }

    assertCampaignRecipientEligibility(
      verifiedUser
    )

    const confirmation:
      InvitationCampaignClaimConfirmation = {
        campaignId:
          page.preview.id,

        campaignSlug:
          page.preview.slug,

        expectedRevision:
          page.preview.revision,

        expectedRecipientUserId:
          verifiedUser.id,
      }

    const result:
      PrepareInvitationCampaignClaimResult = {
        confirmation,

        preview:
          page.preview,
      }

    const parsed =
      prepareInvitationCampaignClaimResultSchema.safeParse(
        result
      )

    if (!parsed.success) {
      console.error(
        '[invitation-campaigns/claim] Invalid ownership confirmation projection.'
      )

      throw new InvitationCampaignClaimError({
        message:
          'Collection ownership confirmation could not be prepared.',

        code:
          'INTERNAL_ERROR',

        status: 500,
      })
    }

    return parsed.data
  } catch (error) {
    return rethrowClaimError(
      error
    )
  }
}

/* Atomic campaign claim orchestration */

export async function claimInvitationCampaign(
  options: ClaimInvitationCampaignOptions
): Promise<ClaimInvitationCampaignResult> {
  try {
    const parsedRequest =
      claimInvitationCampaignSchema.safeParse({
        confirm:
          options.confirmed,
      })

    if (!parsedRequest.success) {
      throw new InvitationCampaignClaimError({
        message:
          'Confirm that you would like to establish ownership of this Collection.',

        code:
          'CONFIRMATION_REQUIRED',

        status: 400,
      })
    }

    const parsedConfirmation =
      invitationCampaignClaimConfirmationSchema.safeParse(
        options.confirmation
      )

    if (!parsedConfirmation.success) {
      throw new InvitationCampaignClaimError({
        message:
          'The invitation ownership confirmation is invalid. Review the invitation again.',

        code:
          'INVALID_REQUEST',

        status: 400,
      })
    }

    const confirmation =
      parsedConfirmation.data

    const user =
      await requireAuthenticatedCampaignRecipient()

    if (
      user.id !==
      confirmation.expectedRecipientUserId
    ) {
      throw new InvitationCampaignClaimError({
        message:
          'Your Roam account changed. Review the invitation before continuing.',

        code:
          'ACCOUNT_CHANGED',

        status: 409,
      })
    }

    assertCampaignRecipientEligibility(
      user
    )

    const campaign =
      await loadInvitationCampaignBySlug(
        confirmation.campaignSlug
      )

    if (
      !campaign ||
      campaign.id !==
        confirmation.campaignId ||
      campaign.status === 'draft'
    ) {
      return throwUnavailableCampaign(
        'campaign_unavailable'
      )
    }

    const legalConfiguration =
      await requireCampaignLegalAcceptance(
        user
      )

    const existingClaim =
      await loadInvitationCampaignRecipientClaim(
        campaign.id,

        user.id
      )

    let expectedVenueCities:
      string[] = []

    // Existing claims remain recoverable after expiration,
    // closure, revision changes or inventory removal.

    if (!existingClaim) {
      if (
        campaign.revision !==
        confirmation.expectedRevision
      ) {
        throw new InvitationCampaignClaimError({
          message:
            'The invitation campaign changed. Review the current correspondence before continuing.',

          code:
            'CAMPAIGN_CHANGED',

          status: 409,
        })
      }

      const availability =
        await resolveInvitationCampaignAvailability(
          campaign
        )

      if (
        !availability.acceptingClaims
      ) {
        return throwUnavailableEffectiveStatus(
          availability.effectiveStatus
        )
      }

      const inventory =
        await validateInvitationCampaignInventory({
          collectionCity:
            campaign.collection_city,

          suggestedVenueIds:
            campaign.suggested_venue_ids,
        })

      expectedVenueCities =
        inventory.expectedVenueCities
    }

    const collectionSlugBase =
      buildCampaignCollectionSlugBase(
        campaign.collection_title,

        campaign.slug
      )

    const args:
      ClaimInvitationCampaignRpcArgs = {
        p_campaign_id:
          campaign.id,

        p_recipient_user_id:
          user.id,

        p_expected_revision:
          confirmation.expectedRevision,

        p_legal_rollout_cutoff:
          legalConfiguration.rolloutCutoff,

        p_terms_version:
          legalConfiguration.termsVersion,

        p_guidelines_version:
          legalConfiguration.guidelinesVersion,

        p_collection_slug_base:
          collectionSlugBase,

        p_expected_venue_cities:
          expectedVenueCities,
      }

    const parsedArgs =
      claimInvitationCampaignRpcArgsSchema.safeParse(
        args
      )

    if (!parsedArgs.success) {
      console.error(
        '[invitation-campaigns/claim] Invalid trusted claim RPC arguments.'
      )

      throw new InvitationCampaignClaimError({
        message:
          'The invitation claim operation could not be prepared.',

        code:
          'CONFIGURATION_ERROR',

        status: 500,
      })
    }

    const {
      data,
      error,
    } = await supabaseAdmin.rpc(
      INVITATION_CAMPAIGN_RPCS.claim,

      parsedArgs.data
    )

    if (error) {
      return throwClaimDatabaseError(
        error
      )
    }

    const parsedResult =
      claimInvitationCampaignRpcResultSchema.safeParse(
        data
      )

    if (!parsedResult.success) {
      console.error(
        '[invitation-campaigns/claim] Unexpected claim RPC result.'
      )

      throw new InvitationCampaignClaimError({
        message:
          'Collection ownership could not be confirmed from the response. Reload your invitation to recover its current state.',

        code:
          'DATABASE_ERROR',

        status: 500,
      })
    }

    const result =
      parsedResult.data

    if (
      result.campaignId !==
        campaign.id ||

      (
        result.outcome === 'claimed' &&
        result.campaignRevision !==
          confirmation.expectedRevision
      ) ||

      (
        existingClaim !== null &&
        (
          result.claimId !==
            existingClaim.id ||

          result.campaignRevision !==
            existingClaim.campaign_revision ||

          result.outcome === 'claimed' ||

          (
            result.outcome === 'already_claimed' &&
            result.collectionId !==
              existingClaim.collection_id
          )
        )
      )
    ) {
      console.error(
        '[invitation-campaigns/claim] Claim result identity verification failed.'
      )

      throw new InvitationCampaignClaimError({
        message:
          'Collection ownership could not be verified. Reload your invitation before continuing.',

        code:
          'DATABASE_ERROR',

        status: 500,
      })
    }

    let applicationResult:
      ClaimInvitationCampaignResult

    if (
      result.outcome ===
      'claimed_collection_missing'
    ) {
      applicationResult = {
        outcome:
          'claimed_collection_missing',

        campaignId:
          result.campaignId,

        claimId:
          result.claimId,

        collectionId:
          null,

        claimedAt:
          result.claimedAt,

        redirectTo:
          null,
      }
    } else {
      applicationResult = {
        outcome:
          result.outcome,

        campaignId:
          result.campaignId,

        claimId:
          result.claimId,

        collectionId:
          result.collectionId,

        collectionSlug:
          result.collectionSlug,

        claimedAt:
          result.claimedAt,

        redirectTo:
          INVITATION_ROUTES.editCollection(
            result.collectionId
          ),
      }
    }

    const parsedApplicationResult =
      claimInvitationCampaignResultSchema.safeParse(
        applicationResult
      )

    if (
      !parsedApplicationResult.success
    ) {
      console.error(
        '[invitation-campaigns/claim] Invalid claim application result.'
      )

      throw new InvitationCampaignClaimError({
        message:
          'Your invitation response could not be completed. Reload the invitation to recover your Collection.',

        code:
          'INTERNAL_ERROR',

        status: 500,
      })
    }

    return parsedApplicationResult.data
  } catch (error) {
    return rethrowClaimError(
      error
    )
  }
}