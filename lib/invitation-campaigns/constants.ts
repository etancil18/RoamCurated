// lib/invitation-campaigns/constants.ts

export const INVITATION_CAMPAIGN_STATUSES = [
  'draft',
  'active',
  'paused',
  'closed',
] as const

export const INVITATION_CAMPAIGN_EFFECTIVE_STATUSES = [
  'draft',
  'active',
  'paused',
  'closed',
  'expired',
  'capacity_reached',
] as const

export const INVITATION_CAMPAIGN_OPERATIONS = [
  'activate',
  'pause',
  'resume',
  'close',
] as const

export const INVITATION_CAMPAIGN_EVENT_TYPES = [
  'created',
  'draft_updated',
  'activated',
  'paused',
  'resumed',
  'closed',
  'claimed',
] as const

export const INVITATION_CAMPAIGN_DRAFT_OUTCOMES = [
  'created',
  'updated',
] as const

export const INVITATION_CAMPAIGN_TRANSITION_OUTCOMES = [
  'activated',
  'paused',
  'resumed',
  'closed',
] as const

export const INVITATION_CAMPAIGN_CLAIM_OUTCOMES = [
  'claimed',
  'already_claimed',
  'claimed_collection_missing',
] as const

export const INVITATION_CAMPAIGN_STATUSES_BY_OPERATION = {
  activate: ['draft'],
  pause: ['active'],
  resume: ['paused'],
  close: ['active', 'paused'],
} as const

export const INVITATION_CAMPAIGN_RESULTING_STATUS = {
  activate: 'active',
  pause: 'paused',
  resume: 'active',
  close: 'closed',
} as const

export const INVITATION_CAMPAIGN_LIMITS = {
  campaignName: 160,
  slug: 100,
  introductoryNote: 4000,
  creativePremise: 2000,
  internalNotes: 4000,

  collectionTitle: 120,
  collectionDescription: 1000,
  collectionCity: 100,
  collectionCategory: 100,
  collectionSlug: 140,

  campaignSource: 120,

  suggestedVenues: 10,

  featuredCollectionPreviewItems: 4,

  minClaims: 1,
  maxClaims: 100_000,
  defaultMaxClaims: 100,

  maxCollectionsPerUser: 100,

  minRevision: 0,
  maxRevision: 2_147_483_647,

  defaultPageSize: 20,
  maxPageSize: 50,

  minSearchLength: 2,
  maxSearchLength: 120,
} as const

export const INVITATION_CAMPAIGN_PATTERNS = {
  slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,

  uuid:
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
} as const

export const INVITATION_CAMPAIGN_DEFAULTS = {
  status: 'draft',
  revision: 0,

  collectionVisibility: 'private',
  collectionFeatured: false,

  maxClaims:
    INVITATION_CAMPAIGN_LIMITS.defaultMaxClaims,
} as const

export const INVITATION_CAMPAIGN_TABLES = {
  campaigns:
    'tastemaker_invitation_campaigns',

  claims:
    'tastemaker_invitation_campaign_claims',

  events:
    'tastemaker_invitation_campaign_events',
} as const

export const INVITATION_CAMPAIGN_RPCS = {
  saveDraft:
    'roam_save_tastemaker_invitation_campaign_draft',

  saveDraftV2:
    'roam_save_tastemaker_invitation_campaign_draft_v2',

  transition:
    'roam_transition_tastemaker_invitation_campaign',

  claim:
    'roam_claim_tastemaker_invitation_campaign',
} as const

export const INVITATION_CAMPAIGN_STATUS_LABELS = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  closed: 'Closed',
  expired: 'Expired',
  capacity_reached: 'Capacity reached',
} as const

export const INVITATION_CAMPAIGN_OPERATION_LABELS = {
  activate: 'Activate campaign',
  pause: 'Pause campaign',
  resume: 'Resume campaign',
  close: 'Close campaign',
} as const

export const INVITATION_CAMPAIGN_EVENT_LABELS = {
  created: 'Campaign created',
  draft_updated: 'Draft updated',
  activated: 'Campaign activated',
  paused: 'Campaign paused',
  resumed: 'Campaign resumed',
  closed: 'Campaign closed',
  claimed: 'Invitation claimed',
} as const

const PUBLIC_CAMPAIGN_BASE_PATH =
  '/invite/campaign'

const ADMIN_CAMPAIGNS_API_BASE_PATH =
  '/api/admin/invitation-campaigns'

function requireCampaignSlug(
  slug: string
): string {
  if (
    typeof slug !== 'string' ||
    slug.length < 1 ||
    slug.length >
      INVITATION_CAMPAIGN_LIMITS.slug ||
    !INVITATION_CAMPAIGN_PATTERNS.slug.test(
      slug
    )
  ) {
    throw new Error(
      'Invalid invitation campaign slug.'
    )
  }

  return slug
}

function requireCampaignId(
  campaignId: string
): string {
  if (
    typeof campaignId !== 'string' ||
    !INVITATION_CAMPAIGN_PATTERNS.uuid.test(
      campaignId
    )
  ) {
    throw new Error(
      'Invalid invitation campaign ID.'
    )
  }

  return campaignId
}

function getCampaignPath(
  slug: string
): string {
  return `${PUBLIC_CAMPAIGN_BASE_PATH}/${requireCampaignSlug(
    slug
  )}`
}

function getCampaignContinuationPath(
  slug: string
): string {
  return `${getCampaignPath(slug)}/continue`
}

function getAdminCampaignPath(
  campaignId: string
): string {
  return `${ADMIN_CAMPAIGNS_API_BASE_PATH}/${requireCampaignId(
    campaignId
  )}`
}

export const INVITATION_CAMPAIGN_ROUTES = {
  adminWorkspace: '/venue-admin',

  adminList:
    ADMIN_CAMPAIGNS_API_BASE_PATH,

  adminFeaturedCollections:
    `${ADMIN_CAMPAIGNS_API_BASE_PATH}/featured-collections`,

  adminDetail(
    campaignId: string
  ): string {
    return getAdminCampaignPath(
      campaignId
    )
  },

  adminTransition(
    campaignId: string
  ): string {
    return `${getAdminCampaignPath(
      campaignId
    )}/transition`
  },

  publicInvitation(
    slug: string
  ): string {
    return getCampaignPath(
      slug
    )
  },

  continue(
    slug: string
  ): string {
    return getCampaignContinuationPath(
      slug
    )
  },

  loginContinuation(
    slug: string
  ): string {
    const parameters =
      new URLSearchParams({
        next:
          getCampaignContinuationPath(
            slug
          ),
      })

    return `/login?${parameters.toString()}`
  },

  legalContinuation(
    slug: string
  ): string {
    const parameters =
      new URLSearchParams({
        next:
          getCampaignContinuationPath(
            slug
          ),
      })

    return `/auth/accept-terms?${parameters.toString()}`
  },
} as const