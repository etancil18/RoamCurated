// app/invite/campaign/[slug]/continue/actions.ts

'use server'

import 'server-only'

import { redirect } from 'next/navigation'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  INVITATION_CAMPAIGN_ROUTES,
} from '@/lib/invitation-campaigns/constants'

import {
  invitationCampaignSlugSchema,
  invitationCampaignClaimConfirmationSchema,
  claimInvitationCampaignSchema,
  claimInvitationCampaignResultSchema,
} from '@/lib/invitation-campaigns/schemas'

import {
  InvitationCampaignClaimError,
  claimInvitationCampaign,
} from '@/lib/invitation-campaigns/claimCampaign.server'

type ContinuationFeedback =
  | 'claim_failed'
  | 'confirmation_required'
  | 'campaign_changed'
  | 'account_switch_failed'
  | 'temporarily_unavailable'

const FALLBACK_DESTINATION =
  '/discover'

function continuationDestination(
  slug: string,

  feedback?: ContinuationFeedback
): string {
  const destination =
    INVITATION_CAMPAIGN_ROUTES.continue(
      slug
    )

  if (!feedback) {
    return destination
  }

  const parameters =
    new URLSearchParams({
      state: feedback,
    })

  return `${destination}?${parameters.toString()}`
}

function recoverConfirmationSlug(
  confirmation: unknown
): string | null {
  if (
    !confirmation ||
    typeof confirmation !== 'object' ||
    Array.isArray(confirmation)
  ) {
    return null
  }

  const candidate =
    confirmation as Record<
      string,
      unknown
    >

  const parsedSlug =
    invitationCampaignSlugSchema.safeParse(
      candidate.campaignSlug
    )

  return parsedSlug.success
    ? parsedSlug.data
    : null
}

function getClaimErrorDestination(
  slug: string,

  error: unknown
): string {
  if (
    error instanceof
    InvitationCampaignClaimError
  ) {
    if (error.status >= 500) {
      console.error(
        '[invite/campaign/continue] Campaign claim failed.',
        {
          code:
            error.code,

          status:
            error.status,
        }
      )

      return continuationDestination(
        slug,

        'temporarily_unavailable'
      )
    }

    switch (error.code) {
      case 'UNAUTHORIZED':
      case 'EMAIL_CONFIRMATION_REQUIRED':
      case 'LEGAL_ACCEPTANCE_REQUIRED':
      case 'ACCOUNT_UNAVAILABLE':
      case 'COLLECTION_CAPACITY_REACHED':
      case 'CAMPAIGN_UNAVAILABLE':
      case 'CAMPAIGN_NOT_ACTIVE':
      case 'CAMPAIGN_PAUSED':
      case 'CAMPAIGN_CLOSED':
      case 'CAMPAIGN_EXPIRED':
      case 'CAMPAIGN_CAPACITY_REACHED':
      case 'INVENTORY_UNAVAILABLE':
      case 'NOT_FOUND':
        return continuationDestination(
          slug
        )

      case 'CONFIRMATION_REQUIRED':
        return continuationDestination(
          slug,

          'confirmation_required'
        )

      case 'CAMPAIGN_CHANGED':
      case 'ACCOUNT_CHANGED':
      case 'INVENTORY_CHANGED':
        return continuationDestination(
          slug,

          'campaign_changed'
        )

      case 'RATE_LIMITED':
      case 'CONFIGURATION_ERROR':
      case 'DATABASE_ERROR':
      case 'INTERNAL_ERROR':
        return continuationDestination(
          slug,

          'temporarily_unavailable'
        )

      default:
        return continuationDestination(
          slug,

          'claim_failed'
        )
    }
  }

  console.error(
    '[invite/campaign/continue] Unexpected campaign claim failure.',
    {
      name:
        error instanceof Error
          ? error.name
          : 'UnknownError',
    }
  )

  return continuationDestination(
    slug,

    'temporarily_unavailable'
  )
}

/**
 * Establishes one private Collection through an explicitly
 * confirmed, server-revalidated public campaign claim.
 */
export async function claimInvitationCampaignAction(
  confirmation: unknown,

  formData: FormData
): Promise<never> {
  const parsedConfirmation =
    invitationCampaignClaimConfirmationSchema.safeParse(
      confirmation
    )

  if (
    parsedConfirmation.success === false
  ) {
    const recoverableSlug =
      recoverConfirmationSlug(
        confirmation
      )

    redirect(
      recoverableSlug
        ? continuationDestination(
            recoverableSlug,

            'campaign_changed'
          )
        : FALLBACK_DESTINATION
    )
  }

  const validatedConfirmation =
    parsedConfirmation.data

  const slug =
    validatedConfirmation.campaignSlug

  if (
    !(formData instanceof FormData)
  ) {
    redirect(
      continuationDestination(
        slug,

        'confirmation_required'
      )
    )
  }

  const confirmationValues =
    formData.getAll('confirm')

  const parsedClaim =
    claimInvitationCampaignSchema.safeParse({
      confirm:
        confirmationValues.length === 1 &&
        confirmationValues[0] === 'true',
    })

  if (
    parsedClaim.success === false
  ) {
    redirect(
      continuationDestination(
        slug,

        'confirmation_required'
      )
    )
  }

  let destination =
    continuationDestination(
      slug
    )

  try {
    const result =
      await claimInvitationCampaign({
        confirmation:
          validatedConfirmation,

        confirmed:
          parsedClaim.data.confirm,
      })

    const parsedResult =
      claimInvitationCampaignResultSchema.safeParse(
        result
      )

    if (
      parsedResult.success === false
    ) {
      console.error(
        '[invite/campaign/continue] Unexpected campaign claim result.'
      )

      destination =
        continuationDestination(
          slug,

          'temporarily_unavailable'
        )
    } else {
      const claim =
        parsedResult.data

      if (
        claim.campaignId !==
        validatedConfirmation.campaignId
      ) {
        console.error(
          '[invite/campaign/continue] Campaign claim result identity mismatch.'
        )

        destination =
          continuationDestination(
            slug,

            'temporarily_unavailable'
          )
      } else {
        switch (claim.outcome) {
          case 'claimed':
          case 'already_claimed': {
            const editorPath =
              INVITATION_ROUTES.editCollection(
                claim.collectionId
              )

            if (
              claim.redirectTo !==
              editorPath
            ) {
              console.error(
                '[invite/campaign/continue] Invalid campaign claim destination.'
              )

              destination =
                continuationDestination(
                  slug,

                  'temporarily_unavailable'
                )
            } else {
              destination =
                editorPath
            }

            break
          }

          case 'claimed_collection_missing':
            destination =
              continuationDestination(
                slug
              )

            break

          default:
            destination =
              continuationDestination(
                slug,

                'temporarily_unavailable'
              )

            break
        }
      }
    }
  } catch (error) {
    destination =
      getClaimErrorDestination(
        slug,

        error
      )
  }

  // Keep Next.js redirect control flow outside the
  // try/catch so it cannot be mistaken for a claim failure.

  redirect(destination)
}

/**
 * Signs out the current browser session and returns
 * the recipient to the same public invitation campaign.
 */
export async function switchInvitationCampaignAccountAction(
  slug: string,

  _formData: FormData
): Promise<never> {
  const parsedSlug =
    invitationCampaignSlugSchema.safeParse(
      slug
    )

  if (
    parsedSlug.success === false
  ) {
    redirect(
      FALLBACK_DESTINATION
    )
  }

  const campaignSlug =
    parsedSlug.data

  let destination =
    continuationDestination(
      campaignSlug
    )

  try {
    const supabase =
      await createServerClient()

    const {
      error: signOutError,
    } =
      await supabase.auth.signOut({
        scope: 'local',
      })

    if (signOutError) {
      console.error(
        '[invite/campaign/continue] Campaign account switch failed.',
        {
          code:
            signOutError.code,
        }
      )

      destination =
        continuationDestination(
          campaignSlug,

          'account_switch_failed'
        )
    }
  } catch (error) {
    console.error(
      '[invite/campaign/continue] Unexpected campaign account switch failure.',
      {
        name:
          error instanceof Error
            ? error.name
            : 'UnknownError',
      }
    )

    destination =
      continuationDestination(
        campaignSlug,

        'account_switch_failed'
      )
  }

  redirect(destination)
}