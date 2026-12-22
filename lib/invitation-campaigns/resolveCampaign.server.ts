// lib/invitation-campaigns/resolveCampaign.server.ts

import 'server-only'

import type { User } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  getLegalAcceptanceStatus,
} from '@/lib/legal/getLegalAcceptanceStatus'

import {
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_TABLES,
} from './constants'

import {
  calculateInvitationCampaignAvailability,
  calculateInvitationCampaignCapacity,
} from './adminCampaigns.server'

import {
  InvitationCampaignInventoryError,
  validateInvitationCampaignInventory,
} from './inventory.server'

import {
  loadInvitationCampaignFeaturedCollectionPreview,
} from './featuredCollection.server'

import {
  invitationCampaignClaimRowSchema,
  invitationCampaignCollectionSlugSchema,
  invitationCampaignIdSchema,
  invitationCampaignPublicPreviewSchema,
  invitationCampaignRecipientRouteSchema,
  invitationCampaignRowSchema,
  invitationCampaignSlugSchema,
} from './schemas'

import type {
  InvitationCampaignAvailability,
  InvitationCampaignClaimRow,
  InvitationCampaignEffectiveStatus,
  InvitationCampaignPublicPageState,
  InvitationCampaignPublicPreview,
  InvitationCampaignRecipientPageState,
  InvitationCampaignRecipientResolution,
  InvitationCampaignRecipientRoute,
  InvitationCampaignRow,
  InvitationCampaignUnavailableReason,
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

type CampaignUnavailableState = Extract<
  InvitationCampaignRecipientPageState,
  {
    state: 'unavailable'
  }
>

type CampaignProfileState =
  | 'available'
  | 'missing'
  | 'deleted'

type CampaignAuthenticationState =
  | {
      state: 'authenticated'
      user: User
    }
  | {
      state: 'anonymous'
    }

type CampaignAccountEligibility =
  | 'eligible'
  | 'email_confirmation_required'
  | 'account_unavailable'

type CampaignOwnedCollection = {
  id: string
  slug: string
}

type CampaignAuthenticationError = {
  name?: string
  code?: string
  status?: number
}

type CampaignResolutionErrorReason =
  | 'database_error'
  | 'invalid_database_projection'
  | 'authentication_error'
  | 'invalid_campaign_state'

export class InvitationCampaignResolutionError extends Error {
  readonly reason:
    CampaignResolutionErrorReason

  constructor(
    message: string,
    reason: CampaignResolutionErrorReason
  ) {
    super(message)

    this.name =
      'InvitationCampaignResolutionError'

    this.reason =
      reason
  }
}

/* Database resolution */

function throwDatabaseError(
  context: string,
  error: {
    code?: string | null
  }
): never {
  console.error(
    '[invitation-campaigns/resolve] Database operation failed:',
    {
      context,

      code:
        error.code ?? null,
    }
  )

  throw new InvitationCampaignResolutionError(
    'Invitation campaign data could not be retrieved.',
    'database_error'
  )
}

function throwInvalidProjection(
  context: string
): never {
  console.error(
    '[invitation-campaigns/resolve] Invalid database projection:',
    context
  )

  throw new InvitationCampaignResolutionError(
    'Invitation campaign data could not be verified.',
    'invalid_database_projection'
  )
}

export async function loadInvitationCampaignBySlug(
  slug: string
): Promise<InvitationCampaignRow | null> {
  const parsedSlug =
    invitationCampaignSlugSchema.safeParse(
      slug
    )

  if (!parsedSlug.success) {
    return null
  }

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
      'slug',
      parsedSlug.data
    )
    .maybeSingle()

  if (error) {
    return throwDatabaseError(
      'load_campaign',
      error
    )
  }

  if (!data) {
    return null
  }

  const parsed =
    invitationCampaignRowSchema.safeParse(
      data
    )

  if (!parsed.success) {
    return throwInvalidProjection(
      'load_campaign'
    )
  }

  return parsed.data
}

export async function loadInvitationCampaignRecipientClaim(
  campaignId: string,
  recipientUserId: string
): Promise<InvitationCampaignClaimRow | null> {
  const parsedCampaignId =
    invitationCampaignIdSchema.safeParse(
      campaignId
    )

  const parsedRecipientId =
    invitationCampaignIdSchema.safeParse(
      recipientUserId
    )

  if (
    !parsedCampaignId.success ||
    !parsedRecipientId.success
  ) {
    throw new InvitationCampaignResolutionError(
      'Campaign claim identity could not be verified.',
      'invalid_campaign_state'
    )
  }

  const {
    data,
    error,
  } = await supabaseAdmin
    .from(
      INVITATION_CAMPAIGN_TABLES.claims
    )
    .select(
      CLAIM_COLUMNS
    )
    .eq(
      'campaign_id',
      parsedCampaignId.data
    )
    .eq(
      'recipient_user_id',
      parsedRecipientId.data
    )
    .maybeSingle()

  if (error) {
    return throwDatabaseError(
      'load_recipient_claim',
      error
    )
  }

  if (!data) {
    return null
  }

  const parsed =
    invitationCampaignClaimRowSchema.safeParse(
      data
    )

  if (!parsed.success) {
    return throwInvalidProjection(
      'load_recipient_claim'
    )
  }

  if (
    parsed.data.campaign_id !==
      parsedCampaignId.data ||
    parsed.data.recipient_user_id !==
      parsedRecipientId.data
  ) {
    return throwInvalidProjection(
      'verify_recipient_claim_identity'
    )
  }

  return parsed.data
}

async function countInvitationCampaignClaims(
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
      'count_campaign_claims',
      error
    )
  }

  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0
  ) {
    return throwInvalidProjection(
      'count_campaign_claims'
    )
  }

  return count
}

async function loadCampaignProfileState(
  recipientUserId: string
): Promise<CampaignProfileState> {
  const {
    data,
    error,
  } = await supabaseAdmin
    .from('profiles')
    .select(
      `
        id,
        deleted_at
      `
    )
    .eq(
      'id',
      recipientUserId
    )
    .maybeSingle()

  if (error) {
    return throwDatabaseError(
      'load_recipient_profile',
      error
    )
  }

  if (!data) {
    return 'missing'
  }

  if (
    data.id !== recipientUserId ||
    !(
      data.deleted_at === null ||
      (
        typeof data.deleted_at === 'string' &&
        Number.isFinite(
          Date.parse(
            data.deleted_at
          )
        )
      )
    )
  ) {
    return throwInvalidProjection(
      'load_recipient_profile'
    )
  }

  return data.deleted_at === null
    ? 'available'
    : 'deleted'
}

async function countRecipientCollections(
  recipientUserId: string
): Promise<number> {
  const {
    count,
    error,
  } = await supabaseAdmin
    .from('creator_collections')
    .select('id', {
      count: 'exact',
      head: true,
    })
    .eq(
      'user_id',
      recipientUserId
    )

  if (error) {
    return throwDatabaseError(
      'count_recipient_collections',
      error
    )
  }

  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0
  ) {
    return throwInvalidProjection(
      'count_recipient_collections'
    )
  }

  return count
}

async function loadOwnedClaimCollection(
  claim: InvitationCampaignClaimRow
): Promise<CampaignOwnedCollection | null> {
  const {
    data,
    error,
  } = await supabaseAdmin
    .from('creator_collections')
    .select(
      `
        id,
        user_id,
        slug
      `
    )
    .eq(
      'id',
      claim.collection_id
    )
    .eq(
      'user_id',
      claim.recipient_user_id
    )
    .maybeSingle()

  if (error) {
    return throwDatabaseError(
      'load_owned_claim_collection',
      error
    )
  }

  if (!data) {
    return null
  }

  const parsedId =
    invitationCampaignIdSchema.safeParse(
      data.id
    )

  const parsedSlug =
    invitationCampaignCollectionSlugSchema.safeParse(
      data.slug
    )

  if (
    !parsedId.success ||
    !parsedSlug.success ||
    parsedId.data !== claim.collection_id ||
    data.user_id !== claim.recipient_user_id
  ) {
    return throwInvalidProjection(
      'load_owned_claim_collection'
    )
  }

  return {
    id:
      parsedId.data,

    slug:
      parsedSlug.data,
  }
}

/* Authentication */

function isAnonymousAuthenticationError(
  error: CampaignAuthenticationError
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

async function resolveCampaignAuthentication():
  Promise<CampaignAuthenticationState> {
  const supabase =
    await createServerClient()

  const {
    data,
    error,
  } = await supabase.auth.getUser()

  if (error) {
    if (
      isAnonymousAuthenticationError(
        error
      )
    ) {
      return {
        state:
          'anonymous',
      }
    }

    console.error(
      '[invitation-campaigns/resolve] Authentication verification failed:',
      {
        code:
          error.code ?? null,

        status:
          error.status ?? null,
      }
    )

    throw new InvitationCampaignResolutionError(
      'Roam account verification is temporarily unavailable.',
      'authentication_error'
    )
  }

  const user =
    data.user

  if (!user) {
    return {
      state:
        'anonymous',
    }
  }

  const parsedId =
    invitationCampaignIdSchema.safeParse(
      user.id
    )

  if (
    !parsedId.success ||
    parsedId.data !== user.id
  ) {
    throw new InvitationCampaignResolutionError(
      'Authenticated account identity is invalid.',
      'authentication_error'
    )
  }

  return {
    state:
      'authenticated',

    user,
  }
}

function resolveCampaignAccountEligibility(
  user: User
): CampaignAccountEligibility {
  if (
    typeof user.email !== 'string' ||
    user.email.trim().length === 0
  ) {
    return 'account_unavailable'
  }

  if (
    !user.email_confirmed_at
  ) {
    return 'email_confirmation_required'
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
    return 'account_unavailable'
  }

  const account =
    user as User & {
      deleted_at?: string | null
      banned_until?: string | null
    }

  if (
    account.deleted_at != null
  ) {
    return 'account_unavailable'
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
      return 'account_unavailable'
    }
  }

  return 'eligible'
}

/* Campaign availability */

export async function resolveInvitationCampaignAvailability(
  campaign: InvitationCampaignRow
): Promise<InvitationCampaignAvailability> {
  const claimCount =
    campaign.status === 'active' &&
    campaign.max_claims !== null
      ? await countInvitationCampaignClaims(
          campaign.id
        )
      : 0

  const capacity =
    calculateInvitationCampaignCapacity(
      campaign.max_claims,
      claimCount
    )

  return calculateInvitationCampaignAvailability(
    campaign,
    capacity
  )
}

function unavailable(
  reason: InvitationCampaignUnavailableReason
): CampaignUnavailableState {
  return {
    state:
      'unavailable',

    reason,
  }
}

function resolved(
  page: InvitationCampaignRecipientPageState
): InvitationCampaignRecipientResolution {
  return {
    kind:
      'resolved',

    page,
  }
}

function resolveUnavailableStatus(
  status: InvitationCampaignEffectiveStatus
): CampaignUnavailableState {
  switch (status) {
    case 'paused':
      return unavailable(
        'campaign_paused'
      )

    case 'closed':
      return unavailable(
        'campaign_closed'
      )

    case 'expired':
      return unavailable(
        'campaign_expired'
      )

    case 'capacity_reached':
      return unavailable(
        'capacity_reached'
      )

    case 'draft':
    default:
      return unavailable(
        'campaign_unavailable'
      )
  }
}

/* Public correspondence projection */

export async function buildInvitationCampaignPublicPreview(
  campaign: InvitationCampaignRow
): Promise<InvitationCampaignPublicPreview> {
  if (
    campaign.status !== 'active' ||
    campaign.revision < 1 ||
    !campaign.activated_at ||
    !campaign.expires_at
  ) {
    throw new InvitationCampaignResolutionError(
      'Campaign correspondence is unavailable.',
      'invalid_campaign_state'
    )
  }

  const inventory =
    await validateInvitationCampaignInventory({
      collectionCity:
        campaign.collection_city,

      suggestedVenueIds:
        campaign.suggested_venue_ids,
    })

  // Explicit projection prevents administrative fields
  // and participation records from entering public payloads.

  const preview:
    InvitationCampaignPublicPreview = {
      id:
        campaign.id,

      slug:
        campaign.slug,

      campaignName:
        campaign.campaign_name,

      introductoryNote:
        campaign.introductory_note,

      creativePremise:
        campaign.creative_premise,

      collection: {
        title:
          campaign.collection_title,

        description:
          campaign.collection_description,

        city:
          campaign.collection_city,

        category:
          campaign.collection_category,

        suggestedVenues:
          inventory.venues,
      },

      revision:
        campaign.revision,

      expiresAt:
        campaign.expires_at,
    }

  const parsed =
    invitationCampaignPublicPreviewSchema.safeParse(
      preview
    )

  if (!parsed.success) {
    return throwInvalidProjection(
      'build_public_preview'
    )
  }

  return parsed.data
}

function resolveFailure(
  error: unknown
): CampaignUnavailableState {
  if (
    error instanceof
    InvitationCampaignInventoryError
  ) {
    switch (error.reason) {
      case 'database_error':
      case 'invalid_inventory':
        return unavailable(
          'temporarily_unavailable'
        )

      default:
        return unavailable(
          'inventory_unavailable'
        )
    }
  }

  if (
    !(
      error instanceof
      InvitationCampaignResolutionError
    )
  ) {
    console.error(
      '[invitation-campaigns/resolve] Unexpected campaign resolution failure.'
    )
  }

  return unavailable(
    'temporarily_unavailable'
  )
}

/* Account and legal eligibility */

async function resolveAccountRequirements(
  user: User,
  requireExistingProfile: boolean
): Promise<
  InvitationCampaignRecipientPageState | null
> {
  const eligibility =
    resolveCampaignAccountEligibility(
      user
    )

  if (
    eligibility ===
    'email_confirmation_required'
  ) {
    return {
      state:
        'email_confirmation_required',
    }
  }

  if (
    eligibility !== 'eligible'
  ) {
    return unavailable(
      'account_unavailable'
    )
  }

  const profileState =
    await loadCampaignProfileState(
      user.id
    )

  if (
    profileState === 'deleted' ||
    (
      requireExistingProfile &&
      profileState !== 'available'
    )
  ) {
    return unavailable(
      'account_unavailable'
    )
  }

  const legalStatus =
    await getLegalAcceptanceStatus(
      user
    )

  if (
    legalStatus.required
  ) {
    return {
      state:
        'legal_acceptance_required',
    }
  }

  return null
}

/* Historical participation recovery */

async function resolveExistingCampaignClaim(
  user: User,
  claim: InvitationCampaignClaimRow
): Promise<InvitationCampaignRecipientPageState> {
  if (
    claim.recipient_user_id !==
    user.id
  ) {
    return unavailable(
      'account_unavailable'
    )
  }

  const accountRequirements =
    await resolveAccountRequirements(
      user,
      true
    )

  if (accountRequirements) {
    return accountRequirements
  }

  const collection =
    await loadOwnedClaimCollection(
      claim
    )

  if (!collection) {
    return {
      state:
        'claimed_collection_missing',

      claimedAt:
        claim.claimed_at,
    }
  }

  return {
    state:
      'already_claimed',

    collectionId:
      collection.id,

    collectionSlug:
      collection.slug,

    claimedAt:
      claim.claimed_at,
  }
}

/* Public invitation resolution */

export async function resolveInvitationCampaignPublicPage(
  slug: string
): Promise<InvitationCampaignPublicPageState> {
  try {
    const campaign =
      await loadInvitationCampaignBySlug(
        slug
      )

    if (
      !campaign ||
      campaign.status === 'draft'
    ) {
      return unavailable(
        'campaign_unavailable'
      )
    }

    const availability =
      await resolveInvitationCampaignAvailability(
        campaign
      )

    if (
      !availability.acceptingClaims
    ) {
      return resolveUnavailableStatus(
        availability.effectiveStatus
      )
    }

    const preview =
      await buildInvitationCampaignPublicPreview(
        campaign
      )

    // Resolve the optional editorial showcase exclusively
    // for the public landing page. It remains independent
    // of recipient inventory, authentication and claims.

    const featuredCollection =
      await loadInvitationCampaignFeaturedCollectionPreview(
        campaign.featured_collection_id
      )

    if (
      Date.parse(
        preview.expiresAt
      ) <= Date.now()
    ) {
      return unavailable(
        'campaign_expired'
      )
    }

    return {
      state:
        'correspondence',

      preview,

      featuredCollection,
    }
  } catch (error) {
    return resolveFailure(
      error
    )
  }
}

/* Authenticated recipient continuation */

export async function resolveInvitationCampaignRecipientPage(
  slug: string,
  route: InvitationCampaignRecipientRoute = 'continue'
): Promise<InvitationCampaignRecipientResolution> {
  try {
    const parsedRoute =
      invitationCampaignRecipientRouteSchema.safeParse(
        route
      )

    if (!parsedRoute.success) {
      return resolved(
        unavailable(
          'campaign_unavailable'
        )
      )
    }

    const campaign =
      await loadInvitationCampaignBySlug(
        slug
      )

    if (
      !campaign ||
      campaign.status === 'draft'
    ) {
      return resolved(
        unavailable(
          'campaign_unavailable'
        )
      )
    }

    const authentication =
      await resolveCampaignAuthentication()

    // Existing participation is recovered before applying
    // current availability, expiration or capacity limits.

    if (
      authentication.state ===
      'authenticated'
    ) {
      const existingClaim =
        await loadInvitationCampaignRecipientClaim(
          campaign.id,

          authentication.user.id
        )

      if (existingClaim) {
        return resolved(
          await resolveExistingCampaignClaim(
            authentication.user,
            existingClaim
          )
        )
      }
    }

    const availability =
      await resolveInvitationCampaignAvailability(
        campaign
      )

    if (
      !availability.acceptingClaims
    ) {
      if (
        authentication.state ===
          'anonymous' &&
        parsedRoute.data === 'continue' &&
        campaign.activated_at !== null
      ) {
        return {
          kind:
            'authentication_required_for_recovery',

          slug:
            campaign.slug,
        }
      }

      return resolved(
        resolveUnavailableStatus(
          availability.effectiveStatus
        )
      )
    }

    if (
      parsedRoute.data === 'welcome'
    ) {
      const preview =
        await buildInvitationCampaignPublicPreview(
          campaign
        )

      if (
        Date.parse(
          preview.expiresAt
        ) <= Date.now()
      ) {
        return resolved(
          unavailable(
            'campaign_expired'
          )
        )
      }

      return resolved({
        state:
          'correspondence',

        preview,
      })
    }

    if (
      authentication.state ===
      'anonymous'
    ) {
      const preview =
        await buildInvitationCampaignPublicPreview(
          campaign
        )

      if (
        Date.parse(
          preview.expiresAt
        ) <= Date.now()
      ) {
        return resolved(
          unavailable(
            'campaign_expired'
          )
        )
      }

      return resolved({
        state:
          'authentication_required',

        preview,
      })
    }

    const user =
      authentication.user

    const accountRequirements =
      await resolveAccountRequirements(
        user,
        false
      )

    if (accountRequirements) {
      return resolved(
        accountRequirements
      )
    }

    const collectionCount =
      await countRecipientCollections(
        user.id
      )

    if (
      collectionCount >=
      INVITATION_CAMPAIGN_LIMITS.maxCollectionsPerUser
    ) {
      return resolved(
        unavailable(
          'collection_capacity_reached'
        )
      )
    }

    const preview =
      await buildInvitationCampaignPublicPreview(
        campaign
      )

    if (
      Date.parse(
        preview.expiresAt
      ) <= Date.now()
    ) {
      return resolved(
        unavailable(
          'campaign_expired'
        )
      )
    }

    return resolved({
      state:
        'ready_to_claim',

      preview,
    })
  } catch (error) {
    return resolved(
      resolveFailure(
        error
      )
    )
  }
}