// lib/invitation-campaigns/types.ts

import type {
  INVITATION_CAMPAIGN_STATUSES,
  INVITATION_CAMPAIGN_EFFECTIVE_STATUSES,
  INVITATION_CAMPAIGN_OPERATIONS,
  INVITATION_CAMPAIGN_EVENT_TYPES,
  INVITATION_CAMPAIGN_DRAFT_OUTCOMES,
  INVITATION_CAMPAIGN_TRANSITION_OUTCOMES,
  INVITATION_CAMPAIGN_CLAIM_OUTCOMES,
} from './constants'

import type {
  PublicCreatorCollection,
} from '@/lib/creator/types'

export type InvitationCampaignStatus =
  (typeof INVITATION_CAMPAIGN_STATUSES)[number]

export type InvitationCampaignEffectiveStatus =
  (typeof INVITATION_CAMPAIGN_EFFECTIVE_STATUSES)[number]

export type InvitationCampaignOperation =
  (typeof INVITATION_CAMPAIGN_OPERATIONS)[number]

export type InvitationCampaignEventType =
  (typeof INVITATION_CAMPAIGN_EVENT_TYPES)[number]

export type InvitationCampaignDraftOutcome =
  (typeof INVITATION_CAMPAIGN_DRAFT_OUTCOMES)[number]

export type InvitationCampaignTransitionOutcome =
  (typeof INVITATION_CAMPAIGN_TRANSITION_OUTCOMES)[number]

export type InvitationCampaignClaimOutcome =
  (typeof INVITATION_CAMPAIGN_CLAIM_OUTCOMES)[number]

/* Database rows */

export type InvitationCampaignRow = {
  id: string
  created_by: string
  campaign_name: string
  slug: string
  introductory_note: string
  creative_premise: string
  internal_notes: string | null
  collection_title: string
  collection_description: string | null
  collection_city: string
  collection_category: string | null
  suggested_venue_ids: string[]
  campaign_source: string | null
  max_claims: number | null
  status: InvitationCampaignStatus
  revision: number
  activated_at: string | null
  expires_at: string | null
  closed_at: string | null
  closed_by: string | null
  created_at: string
  updated_at: string
  featured_collection_id: string | null
}

export type InvitationCampaignClaimRow = {
  id: string
  campaign_id: string
  recipient_user_id: string
  collection_id: string
  campaign_revision: number
  claimed_at: string
}

export type InvitationCampaignEventRow = {
  id: string
  campaign_id: string
  claim_id: string | null
  event_type: InvitationCampaignEventType
  actor_user_id: string
  campaign_revision: number
  previous_status: InvitationCampaignStatus | null
  resulting_status: InvitationCampaignStatus
  occurred_at: string
}

/* Venue inventory */

export type InvitationCampaignVenuePreview = {
  id: string
  name: string
  city: string | null
  category: string | null
}

export type InvitationCampaignInventory = {
  venueIds: string[]
  expectedVenueCities: string[]
  venues: InvitationCampaignVenuePreview[]
}

export type InvitationCampaignInventoryValidationInput = {
  collectionCity: string
  suggestedVenueIds: string[]
}

/* Collection template */

export type InvitationCampaignCollectionTemplate = {
  title: string
  description: string | null
  city: string
  category: string | null
  suggestedVenueIds: string[]
}

export type InvitationCampaignCollectionPreview = {
  title: string
  description: string | null
  city: string
  category: string | null
  suggestedVenues: InvitationCampaignVenuePreview[]
}

/* Featured Collection showcase */

export type InvitationCampaignFeaturedCollectionCreator = {
  username: string
  displayName: string | null
  avatarUrl: string | null
}

export type InvitationCampaignFeaturedCollectionItemPreview = {
  id: string
  sourceType: 'venue'
  title: string
  imageUrl: string | null
}

export type InvitationCampaignFeaturedCollectionPreview =
  Pick<
    PublicCreatorCollection,
    | 'id'
    | 'title'
    | 'slug'
    | 'description'
    | 'city'
    | 'category'
  > & {
    coverImageUrl: string | null
    creator: InvitationCampaignFeaturedCollectionCreator
    publicPath: string
    items: InvitationCampaignFeaturedCollectionItemPreview[]
  }

export type InvitationCampaignFeaturedCollectionSummary =
  Omit<
    InvitationCampaignFeaturedCollectionPreview,
    'items'
  >

/* Participation capacity */

export type InvitationCampaignCapacity = {
  maxClaims: number | null
  claimCount: number
  remainingClaims: number | null
  capacityReached: boolean
}

export type InvitationCampaignAvailability = {
  status: InvitationCampaignStatus
  effectiveStatus: InvitationCampaignEffectiveStatus
  activatedAt: string | null
  expiresAt: string | null
  closedAt: string | null
  acceptingClaims: boolean
}

/* Administrative draft contracts */

export type InvitationCampaignDraftInput = {
  campaignName: string
  slug: string
  introductoryNote: string
  creativePremise: string
  internalNotes: string | null
  collectionTitle: string
  collectionDescription: string | null
  collectionCity: string
  collectionCategory: string | null
  suggestedVenueIds: string[]
  campaignSource: string | null
  maxClaims: number | null
  expiresAt: string | null

  // Omitted preserves the existing selection.
  // Explicit null removes it.
  featuredCollectionId?: string | null
}

export type CreateInvitationCampaignRequest =
  InvitationCampaignDraftInput

export type UpdateInvitationCampaignRequest =
  InvitationCampaignDraftInput & {
    expectedRevision: number
  }

export type TransitionInvitationCampaignRequest = {
  operation: InvitationCampaignOperation
  expectedRevision: number
}

/* Administrative projections */

export type InvitationCampaignAdminSummary =
  InvitationCampaignAvailability &
  InvitationCampaignCapacity & {
    id: string
    campaignName: string
    slug: string
    collectionTitle: string
    collectionCity: string
    collectionCategory: string | null
    suggestedVenueCount: number
    campaignSource: string | null
    revision: number
    createdAt: string
    updatedAt: string
    publicPath: string | null
  }

export type InvitationCampaignAdminDetail =
  InvitationCampaignAdminSummary & {
    createdBy: string
    introductoryNote: string
    creativePremise: string
    internalNotes: string | null
    collection: InvitationCampaignCollectionPreview
    suggestedVenueIds: string[]
    inventoryAvailable: boolean
    closedBy: string | null
    featuredCollectionId: string | null
    featuredCollection: InvitationCampaignFeaturedCollectionPreview | null
  }

export type InvitationCampaignAdminEvent = {
  id: string
  campaignId: string
  claimId: string | null
  eventType: InvitationCampaignEventType
  actorUserId: string
  campaignRevision: number
  previousStatus: InvitationCampaignStatus | null
  resultingStatus: InvitationCampaignStatus
  occurredAt: string
}

export type InvitationCampaignAdminClaim = {
  id: string
  campaignId: string
  recipientUserId: string
  collectionId: string
  campaignRevision: number
  claimedAt: string
}

export type InvitationCampaignAdminListQuery = {
  search: string | null
  status: InvitationCampaignEffectiveStatus | null
  page: number
  pageSize: number
}

export type InvitationCampaignFeaturedCollectionSearchQuery = {
  search: string | null
  city: string | null
  page: number
  pageSize: number
}

export type InvitationCampaignPagination = {
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export type InvitationCampaignAdminListResult = {
  campaigns: InvitationCampaignAdminSummary[]
  pagination: InvitationCampaignPagination
}

export type InvitationCampaignAdminDetailResult = {
  campaign: InvitationCampaignAdminDetail
}

export type InvitationCampaignAdminClaimListResult = {
  claims: InvitationCampaignAdminClaim[]
  pagination: InvitationCampaignPagination
}

export type InvitationCampaignAdminEventListResult = {
  events: InvitationCampaignAdminEvent[]
  pagination: InvitationCampaignPagination
}

export type InvitationCampaignFeaturedCollectionSearchResult = {
  collections: InvitationCampaignFeaturedCollectionSummary[]
  pagination: InvitationCampaignPagination
}

/* Public recipient projections */

export type InvitationCampaignPublicPreview = {
  id: string
  slug: string
  campaignName: string
  introductoryNote: string
  creativePremise: string
  collection: InvitationCampaignCollectionPreview
  revision: number
  expiresAt: string
}

export type InvitationCampaignUnavailableReason =
  | 'campaign_unavailable'
  | 'campaign_paused'
  | 'campaign_closed'
  | 'campaign_expired'
  | 'capacity_reached'
  | 'account_unavailable'
  | 'inventory_unavailable'
  | 'collection_capacity_reached'
  | 'temporarily_unavailable'

export type InvitationCampaignPublicPageState =
  | {
      state: 'correspondence'
      preview: InvitationCampaignPublicPreview
      featuredCollection: InvitationCampaignFeaturedCollectionPreview | null
    }
  | {
      state: 'unavailable'
      reason: InvitationCampaignUnavailableReason
    }

export type InvitationCampaignRecipientPageState =
  | {
      state: 'correspondence'
      preview: InvitationCampaignPublicPreview
    }
  | {
      state: 'authentication_required'
      preview: InvitationCampaignPublicPreview
    }
  | {
      state: 'email_confirmation_required'
    }
  | {
      state: 'legal_acceptance_required'
    }
  | {
      state: 'ready_to_claim'
      preview: InvitationCampaignPublicPreview
    }
  | {
      state: 'already_claimed'
      collectionId: string
      collectionSlug: string
      claimedAt: string
    }
  | {
      state: 'claimed_collection_missing'
      claimedAt: string
    }
  | {
      state: 'unavailable'
      reason: InvitationCampaignUnavailableReason
    }

export type InvitationCampaignRecipientRoute =
  | 'welcome'
  | 'continue'

export type InvitationCampaignRecipientResolution =
  | {
      kind: 'resolved'
      page: InvitationCampaignRecipientPageState
    }
  | {
      kind: 'authentication_required_for_recovery'
      slug: string
    }

/* Server-bound ownership confirmation */

export type InvitationCampaignClaimConfirmation = {
  campaignId: string
  campaignSlug: string
  expectedRevision: number
  expectedRecipientUserId: string
}

export type PrepareInvitationCampaignClaimResult = {
  confirmation: InvitationCampaignClaimConfirmation
  preview: InvitationCampaignPublicPreview
}

export type InvitationCampaignClaimRequest = {
  confirm: true
}

export type InvitationCampaignContinuationFeedback =
  | 'claim_failed'
  | 'confirmation_required'
  | 'campaign_changed'
  | 'account_changed'
  | 'account_switch_failed'
  | 'temporarily_unavailable'

/* Trusted server execution contracts */

export type SaveInvitationCampaignDraftOptions = {
  actorUserId: string
  campaignId: string | null
  expectedRevision: number | null
  input: InvitationCampaignDraftInput
}

export type TransitionInvitationCampaignOptions = {
  actorUserId: string
  campaignId: string
  operation: InvitationCampaignOperation
  expectedRevision: number
}

export type ClaimInvitationCampaignOptions = {
  confirmation: InvitationCampaignClaimConfirmation
  confirmed: true
}

export type InvitationCampaignLegalConfiguration = {
  rolloutCutoff: string
  termsVersion: string
  guidelinesVersion: string
}

/* RPC arguments */

export type SaveInvitationCampaignDraftRpcArgs = {
  p_actor_user_id: string
  p_campaign_id: string | null
  p_expected_revision: number | null
  p_campaign_name: string
  p_slug: string
  p_introductory_note: string
  p_creative_premise: string
  p_internal_notes: string | null
  p_collection_title: string
  p_collection_description: string | null
  p_collection_city: string
  p_collection_category: string | null
  p_suggested_venue_ids: string[]
  p_expected_venue_cities: string[]
  p_campaign_source: string | null
  p_max_claims: number | null
  p_expires_at: string | null
}

export type SaveInvitationCampaignDraftV2RpcArgs =
  SaveInvitationCampaignDraftRpcArgs & (
    | {
        p_featured_collection_id: null
        p_set_featured_collection: false
      }
    | {
        p_featured_collection_id: string | null
        p_set_featured_collection: true
      }
  )

export type TransitionInvitationCampaignRpcArgs = {
  p_actor_user_id: string
  p_campaign_id: string
  p_operation: InvitationCampaignOperation
  p_expected_revision: number
  p_expected_venue_cities: string[] | null
}

export type ClaimInvitationCampaignRpcArgs = {
  p_campaign_id: string
  p_recipient_user_id: string
  p_expected_revision: number
  p_legal_rollout_cutoff: string
  p_terms_version: string
  p_guidelines_version: string
  p_collection_slug_base: string
  p_expected_venue_cities: string[]
}

/* RPC results */

export type SaveInvitationCampaignDraftRpcResult = {
  campaignId: string
  slug: string
  status: 'draft'
  revision: number
  updatedAt: string
  expiresAt: string | null
  outcome: InvitationCampaignDraftOutcome
}

type InvitationCampaignTransitionRpcResultBase = {
  campaignId: string
  slug: string
  revision: number
  activatedAt: string
  expiresAt: string
  updatedAt: string
}

export type TransitionInvitationCampaignRpcResult =
  InvitationCampaignTransitionRpcResultBase & (
    | {
        outcome: 'activated' | 'resumed'
        status: 'active'
        closedAt: null
      }
    | {
        outcome: 'paused'
        status: 'paused'
        closedAt: null
      }
    | {
        outcome: 'closed'
        status: 'closed'
        closedAt: string
      }
  )

type InvitationCampaignClaimRpcResultBase = {
  campaignId: string
  campaignRevision: number
  claimId: string
  claimedAt: string
}

export type ClaimInvitationCampaignRpcResult =
  InvitationCampaignClaimRpcResultBase & (
    | {
        outcome: 'claimed'
        campaignStatus: 'active'
        collectionId: string
        collectionSlug: string
      }
    | {
        outcome: 'already_claimed'
        campaignStatus: InvitationCampaignStatus
        collectionId: string
        collectionSlug: string
      }
    | {
        outcome: 'claimed_collection_missing'
        campaignStatus: InvitationCampaignStatus
        collectionId: null
        collectionSlug?: never
      }
  )

/* Application mutation results */

export type SaveInvitationCampaignDraftResult = {
  mutation: SaveInvitationCampaignDraftRpcResult
  campaign: InvitationCampaignAdminDetail
}

export type TransitionInvitationCampaignResult = {
  mutation: TransitionInvitationCampaignRpcResult
  campaign: InvitationCampaignAdminDetail
}

export type ClaimInvitationCampaignResult =
  | {
      outcome: 'claimed' | 'already_claimed'
      campaignId: string
      claimId: string
      collectionId: string
      collectionSlug: string
      claimedAt: string
      redirectTo: string
    }
  | {
      outcome: 'claimed_collection_missing'
      campaignId: string
      claimId: string
      collectionId: null
      claimedAt: string
      redirectTo: null
    }

/* API contracts */

export type InvitationCampaignApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_REQUEST'
  | 'METHOD_NOT_ALLOWED'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'NOT_FOUND'
  | 'CAMPAIGN_UNAVAILABLE'
  | 'CAMPAIGN_CHANGED'
  | 'CAMPAIGN_NOT_DRAFT'
  | 'CAMPAIGN_NOT_ACTIVE'
  | 'CAMPAIGN_PAUSED'
  | 'CAMPAIGN_CLOSED'
  | 'CAMPAIGN_EXPIRED'
  | 'CAMPAIGN_CAPACITY_REACHED'
  | 'INVALID_TRANSITION'
  | 'SLUG_CONFLICT'
  | 'INVENTORY_UNAVAILABLE'
  | 'INVENTORY_CHANGED'
  | 'ACCOUNT_UNAVAILABLE'
  | 'ACCOUNT_CHANGED'
  | 'EMAIL_CONFIRMATION_REQUIRED'
  | 'LEGAL_ACCEPTANCE_REQUIRED'
  | 'CONFIRMATION_REQUIRED'
  | 'COLLECTION_CAPACITY_REACHED'
  | 'COLLECTION_SLUG_CONFLICT'
  | 'RATE_LIMITED'
  | 'CONFIGURATION_ERROR'
  | 'DATABASE_ERROR'
  | 'INTERNAL_ERROR'

export type InvitationCampaignValidationIssue = {
  path: string
  message: string
}

export type InvitationCampaignApiErrorResponse = {
  success: false
  code: InvitationCampaignApiErrorCode
  error: string
  details?: InvitationCampaignValidationIssue[]
}

export type InvitationCampaignApiSuccessResponse<T> = {
  success: true
  data: T
}

export type InvitationCampaignApiResponse<T> =
  | InvitationCampaignApiSuccessResponse<T>
  | InvitationCampaignApiErrorResponse

export type ListInvitationCampaignsResponse =
  InvitationCampaignApiResponse<
    InvitationCampaignAdminListResult
  >

export type GetInvitationCampaignResponse =
  InvitationCampaignApiResponse<
    InvitationCampaignAdminDetailResult
  >

export type CreateInvitationCampaignResponse =
  InvitationCampaignApiResponse<
    SaveInvitationCampaignDraftResult
  >

export type UpdateInvitationCampaignResponse =
  InvitationCampaignApiResponse<
    SaveInvitationCampaignDraftResult
  >

export type TransitionInvitationCampaignResponse =
  InvitationCampaignApiResponse<
    TransitionInvitationCampaignResult
  >

export type ListInvitationCampaignClaimsResponse =
  InvitationCampaignApiResponse<
    InvitationCampaignAdminClaimListResult
  >

export type ListInvitationCampaignEventsResponse =
  InvitationCampaignApiResponse<
    InvitationCampaignAdminEventListResult
  >

export type SearchInvitationCampaignFeaturedCollectionsResponse =
  InvitationCampaignApiResponse<
    InvitationCampaignFeaturedCollectionSearchResult
  >

export type ClaimInvitationCampaignResponse =
  InvitationCampaignApiResponse<
    ClaimInvitationCampaignResult
  >