// lib/invitation-campaigns/analytics.server.ts

import 'server-only'

import { createHash } from 'node:crypto'
import { z } from 'zod'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'
import type { Database } from '@/types/supabase'

import {
  invitationCampaignAnalyticsBrowserIdSchema,
  invitationCampaignAnalyticsBrowserRequestSchema,
  invitationCampaignAnalyticsSlugSchema,
  type InvitationCampaignAnalyticsRecord,
  type InvitationCampaignBrowserAnalyticsRecord,
  type InvitationCampaignAuthCompletedAnalyticsRecord,
  type InvitationCampaignAcceptedAnalyticsRecord,
  type InvitationCampaignServerEvent,
} from './analytics'

import {
  invitationCampaignIdSchema,
} from './schemas'

import {
  loadInvitationCampaignBySlug,
  loadInvitationCampaignRecipientClaim,
} from './resolveCampaign.server'

/* =========================================================
 * Result contracts
 *
 * These are internal outcomes. The public endpoint must not
 * reveal whether a campaign exists or expose database errors.
 * ======================================================= */

export type InvitationCampaignAnalyticsResult =
  | { status: 'recorded' }
  | { status: 'duplicate' }
  | { status: 'ignored' }
  | { status: 'invalid' }
  | { status: 'failed' }

type ImpressionInsert =
  Database['public']['Tables']['user_impressions']['Insert']

const EVENT_DEDUPLICATION_INDEX =
  'user_impressions_invitation_campaign_event_uidx'

/* =========================================================
 * Trusted server input contracts
 *
 * Conversion functions must be called only by the existing
 * successful authentication and claim operations.
 *
 * Correlation IDs are optional analytics hints, never
 * credentials or proof of account or Collection ownership.
 * ======================================================= */

const correlationSchema = z
  .object({
    sessionId:
      invitationCampaignAnalyticsBrowserIdSchema.optional(),

    anonymousVisitorId:
      invitationCampaignAnalyticsBrowserIdSchema.optional(),
  })
  .strict()

const authCompletedInputSchema = z
  .object({
    campaignSlug:
      invitationCampaignAnalyticsSlugSchema,

    authenticatedUserId:
      invitationCampaignIdSchema,

    // A server-assigned UUID for the successful auth operation.
    // Reuse it for retries. Never pass an auth code or token.
    authenticationEventId:
      invitationCampaignIdSchema,

    correlation:
      correlationSchema.optional(),
  })
  .strict()

const acceptedInputSchema = z
  .object({
    campaignSlug:
      invitationCampaignAnalyticsSlugSchema,

    recipientUserId:
      invitationCampaignIdSchema,

    claimId:
      invitationCampaignIdSchema,

    outcome: z.enum([
      'claimed',
      'already_claimed',
      'claimed_collection_missing',
    ]),

    correlation:
      correlationSchema.optional(),
  })
  .strict()

export type InvitationCampaignAnalyticsCorrelation =
  z.infer<typeof correlationSchema>

export type RecordInvitationCampaignAuthCompletedInput =
  z.infer<typeof authCompletedInputSchema>

export type RecordInvitationCampaignAcceptedInput =
  z.infer<typeof acceptedInputSchema>

/* =========================================================
 * Safe failure reporting
 *
 * Do not log raw request bodies, authentication credentials,
 * user IDs, visitor IDs, claim IDs or database error messages.
 * ======================================================= */

function getSafeErrorCode(
  error: unknown
): string | null {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error)
  ) {
    return null
  }

  const code = error.code

  return (
    typeof code === 'string' &&
    /^[a-z0-9_]{1,64}$/i.test(code)
  )
    ? code
    : null
}

function reportAnalyticsFailure(
  operation: string,
  error: unknown
): void {
  console.error(
    '[invitation-campaigns/analytics] Operation failed.',
    {
      operation,
      code: getSafeErrorCode(error),
    }
  )
}

/* =========================================================
 * Campaign attribution
 *
 * Use the existing campaign loader. Do not run the complete
 * public invitation or recipient page resolution for logging.
 *
 * Previously activated campaigns remain attributable even
 * after pausing, expiration, closure or capacity exhaustion.
 * Draft and unknown campaigns are ignored.
 * ======================================================= */

async function resolveAnalyticsCampaign(
  slug: string
) {
  const campaign =
    await loadInvitationCampaignBySlug(slug)

  if (
    !campaign ||
    campaign.status === 'draft' ||
    !campaign.activated_at ||
    campaign.revision < 1
  ) {
    return null
  }

  return campaign
}

/* =========================================================
 * Optional authenticated attribution
 *
 * Missing or invalid sessions are expected on this public
 * infrastructure. Unexpected authentication errors are not
 * silently relabeled as anonymous impressions.
 * ======================================================= */

type AuthenticationError = {
  name?: string
  code?: string
  status?: number
}

function isAnonymousAuthenticationError(
  error: AuthenticationError
): boolean {
  return (
    error.name === 'AuthSessionMissingError' ||
    error.code === 'session_not_found' ||
    error.code === 'refresh_token_not_found' ||
    error.code === 'refresh_token_already_used' ||
    error.code === 'bad_jwt' ||
    error.status === 401
  )
}

type AnalyticsAuthentication =
  | { status: 'resolved'; userId: string | null }
  | { status: 'failed' }

async function resolveAnalyticsAuthentication():
  Promise<AnalyticsAuthentication> {
  const supabase =
    await createServerClient()

  const { data, error } =
    await supabase.auth.getUser()

  if (error) {
    if (isAnonymousAuthenticationError(error)) {
      return {
        status: 'resolved',
        userId: null,
      }
    }

    reportAnalyticsFailure(
      'resolve_authentication',
      error
    )

    return { status: 'failed' }
  }

  if (!data.user) {
    return {
      status: 'resolved',
      userId: null,
    }
  }

  const parsed =
    invitationCampaignIdSchema.safeParse(
      data.user.id
    )

  if (!parsed.success) {
    reportAnalyticsFailure(
      'validate_authenticated_identity',
      null
    )

    return { status: 'failed' }
  }

  return {
    status: 'resolved',
    userId: parsed.data,
  }
}

/* =========================================================
 * Deterministic server event identity
 *
 * Browser events use UUIDv4. Server conversion events use
 * deterministic, namespaced UUIDv8-shaped identifiers.
 *
 * The distinct version prevents a browser event that passes
 * the UUIDv4 request schema from occupying a server event ID.
 * ======================================================= */

function createServerEventId(
  event: InvitationCampaignServerEvent,
  campaignId: string,
  userId: string,
  operationId: string
): string {
  const hex = createHash('sha256')
    .update(
      JSON.stringify([
        'roam.invitation-campaign.analytics.v1',
        event,
        campaignId,
        userId,
        operationId,
      ])
    )
    .digest('hex')
    .slice(0, 32)

  // Version 8 and RFC-compatible variant bits.
  const variant = (
    (Number.parseInt(hex[16], 16) & 0x3) | 0x8
  ).toString(16)

  const normalized =
    hex.slice(0, 12) +
    '8' +
    hex.slice(13, 16) +
    variant +
    hex.slice(17)

  return [
    normalized.slice(0, 8),
    normalized.slice(8, 12),
    normalized.slice(12, 16),
    normalized.slice(16, 20),
    normalized.slice(20, 32),
  ].join('-')
}

/* =========================================================
 * Central campaign-specific persistence
 *
 * The legacy logEventServer helper does not expose insert
 * outcomes. Use the same server-only admin client and
 * user_impressions table without modifying that helper.
 *
 * Let PostgreSQL assign created_at with its existing default.
 * No SELECT or upsert; retries cannot modify an existing row.
 * ======================================================= */

async function persistAnalyticsRecord(
  record: InvitationCampaignAnalyticsRecord
): Promise<InvitationCampaignAnalyticsResult> {
  const payload: ImpressionInsert = {
    impression_type: record.impression_type,
    user_id: record.user_id,
    venue_id: null,
    crawl_id: null,
    metadata: record.metadata,
  }

  try {
    const { error } =
      await supabaseAdmin
        .from('user_impressions')
        .insert(payload)

    if (!error) {
      return { status: 'recorded' }
    }

    // Only a conflict on the campaign event index is a retry.
    // Other database constraints remain actual failures.
    if (
      error.code === '23505' &&
      typeof error.message === 'string' &&
      error.message.includes(
        EVENT_DEDUPLICATION_INDEX
      )
    ) {
      return { status: 'duplicate' }
    }

    reportAnalyticsFailure(
      'insert_impression',
      error
    )

    return { status: 'failed' }
  } catch (error) {
    reportAnalyticsFailure(
      'insert_impression',
      error
    )

    return { status: 'failed' }
  }
}

/* =========================================================
 * Browser-reported impressions
 *
 * The public route must first enforce same-origin requests,
 * body size and distributed rate limiting.
 *
 * Accept unknown input here so runtime validation cannot be
 * bypassed by TypeScript assertions at a caller.
 * ======================================================= */

export async function recordInvitationCampaignBrowserImpression(
  input: unknown
): Promise<InvitationCampaignAnalyticsResult> {
  try {
    const parsed =
      invitationCampaignAnalyticsBrowserRequestSchema.safeParse(
        input
      )

    if (!parsed.success) {
      return { status: 'invalid' }
    }

    const request = parsed.data

    const campaign =
      await resolveAnalyticsCampaign(
        request.campaign_slug
      )

    if (!campaign) {
      return { status: 'ignored' }
    }

    const authentication =
      await resolveAnalyticsAuthentication()

    if (authentication.status === 'failed') {
      return { status: 'failed' }
    }

    const userId = authentication.userId

    const record: InvitationCampaignBrowserAnalyticsRecord = {
      impression_type: request.impression_type,

      user_id: userId,

      metadata: {
        source: 'browser',

        campaign_id: campaign.id,
        campaign_slug: campaign.slug,
        campaign_revision: campaign.revision,

        page_type: request.page_type,

        event_id: request.event_id,
        session_id: request.session_id,
        anonymous_visitor_id:
          request.anonymous_visitor_id ?? null,

        authenticated: userId !== null,

        ...(request.rendered_campaign_revision !== undefined
          ? {
              rendered_campaign_revision:
                request.rendered_campaign_revision,
            }
          : {}),
      },
    }

    return await persistAnalyticsRecord(record)
  } catch (error) {
    reportAnalyticsFailure(
      'record_browser_impression',
      error
    )

    return { status: 'failed' }
  }
}

/* =========================================================
 * Server-confirmed authentication
 *
 * Invoke ONLY after an actual successful auth operation
 * associated with a validated campaign continuation.
 *
 * authenticatedUserId must come from the verified auth
 * response, never from client input or a claimed user ID.
 * A pre-existing session or review page view is not proof
 * of a newly completed authentication operation.
 * ======================================================= */

export async function recordInvitationCampaignAuthCompleted(
  input: RecordInvitationCampaignAuthCompletedInput
): Promise<InvitationCampaignAnalyticsResult> {
  try {
    const parsed =
      authCompletedInputSchema.safeParse(input)

    if (!parsed.success) {
      return { status: 'invalid' }
    }

    const {
      campaignSlug,
      authenticatedUserId,
      authenticationEventId,
      correlation,
    } = parsed.data

    const campaign =
      await resolveAnalyticsCampaign(campaignSlug)

    if (!campaign) {
      return { status: 'ignored' }
    }

    const record: InvitationCampaignAuthCompletedAnalyticsRecord = {
      impression_type:
        'invitation_campaign_auth_completed',

      user_id: authenticatedUserId,

      metadata: {
        source: 'server',

        campaign_id: campaign.id,
        campaign_slug: campaign.slug,
        campaign_revision: campaign.revision,

        page_type: 'continuation',

        event_id: createServerEventId(
          'invitation_campaign_auth_completed',
          campaign.id,
          authenticatedUserId,
          authenticationEventId
        ),

        session_id:
          correlation?.sessionId ?? null,

        anonymous_visitor_id:
          correlation?.anonymousVisitorId ?? null,

        authenticated: true,
      },
    }

    return await persistAnalyticsRecord(record)
  } catch (error) {
    reportAnalyticsFailure(
      'record_auth_completed',
      error
    )

    return { status: 'failed' }
  }
}

/* =========================================================
 * Server-confirmed Collection acceptance
 *
 * The existing claim operation must already have succeeded.
 * Verify the committed claim against the authoritative
 * campaign and recipient before recording a conversion.
 *
 * Recovery and already-claimed outcomes never establish a
 * second acceptance impression.
 * ======================================================= */

export async function recordInvitationCampaignAccepted(
  input: RecordInvitationCampaignAcceptedInput
): Promise<InvitationCampaignAnalyticsResult> {
  try {
    const parsed =
      acceptedInputSchema.safeParse(input)

    if (!parsed.success) {
      return { status: 'invalid' }
    }

    const {
      campaignSlug,
      recipientUserId,
      claimId,
      outcome,
      correlation,
    } = parsed.data

    if (outcome !== 'claimed') {
      return { status: 'ignored' }
    }

    const campaign =
      await resolveAnalyticsCampaign(campaignSlug)

    if (!campaign) {
      return { status: 'ignored' }
    }

    const claim =
      await loadInvitationCampaignRecipientClaim(
        campaign.id,
        recipientUserId
      )

    if (
      !claim ||
      claim.id !== claimId ||
      claim.campaign_id !== campaign.id ||
      claim.recipient_user_id !== recipientUserId
    ) {
      reportAnalyticsFailure(
        'verify_committed_claim',
        null
      )

      return { status: 'failed' }
    }

    const record: InvitationCampaignAcceptedAnalyticsRecord = {
      impression_type:
        'invitation_campaign_accepted',

      user_id: recipientUserId,

      metadata: {
        source: 'server',

        campaign_id: campaign.id,
        campaign_slug: campaign.slug,

        // A later campaign revision must not change the
        // revision under which this claim was established.
        campaign_revision: claim.campaign_revision,

        page_type: 'continuation',

        event_id: createServerEventId(
          'invitation_campaign_accepted',
          campaign.id,
          recipientUserId,
          claim.id
        ),

        session_id:
          correlation?.sessionId ?? null,

        anonymous_visitor_id:
          correlation?.anonymousVisitorId ?? null,

        authenticated: true,
        claim_id: claim.id,
      },
    }

    return await persistAnalyticsRecord(record)
  } catch (error) {
    reportAnalyticsFailure(
      'record_accepted',
      error
    )

    return { status: 'failed' }
  }
}