// lib/invitations/types.ts

/**
 * Roam Private Tastemaker Invitation System.
 *
 * Canonical TypeScript contracts for:
 *
 * - persisted invitation records
 * - authoritative lifecycle events
 * - administrative draft composition
 * - administrative invitation management
 * - recipient-safe correspondence
 * - protected invitation continuation
 * - restricted database RPC execution
 * - atomic Collection ownership
 * - application request and response contracts
 * - acquisition analytics
 *
 * This module is intentionally type-only and safe to import
 * into both server and client components.
 *
 * Runtime validation belongs in schemas.ts.
 *
 * Authentication, authorization, credential handling,
 * database execution and legal eligibility belong exclusively
 * to the trusted server-side invitation services.
 *
 * IMPORTANT:
 *
 * TypeScript types do not provide runtime confidentiality.
 *
 * Recipient-facing and administrative responses must be
 * constructed through explicit field-level projections.
 * Never serialize a raw invitation database record or spread
 * a privileged record into a client-facing response.
 *
 * Database authority:
 *
 *   public.tastemaker_invitations
 *   public.tastemaker_invitation_events
 *
 * Restricted mutation functions:
 *
 *   public.roam_save_tastemaker_invitation_draft
 *   public.roam_transition_tastemaker_invitation
 *   public.roam_claim_tastemaker_invitation
 */

import type {
  InvitationStatus,
  InvitationEffectiveStatus,
  InvitationLifecycleOperation,
  InvitationLifecycleEventType,
  InvitationDraftOutcome,
  InvitationClaimOutcome,
  InvitationAnalyticsEventName,
  INVITATION_CONTEXT_CONFIG,
} from './constants'

/* =========================================================
 * Primitive domain aliases
 *
 * These aliases document semantic intent.
 *
 * They are not branded or runtime-validated values.
 * Validate all untrusted input before using these types
 * as authoritative identifiers or timestamps.
 * ======================================================= */

export type InvitationId = string

export type InvitationUserId = string

export type InvitationCollectionId = string

export type InvitationVenueId = string

export type InvitationLifecycleEventId = string

export type InvitationCredentialVersion = number

export type InvitationTokenHash = string

/**
 * PostgreSQL timestamptz representation.
 *
 * Preserve database-returned timestamp strings exactly when
 * using them for optimistic concurrency.
 *
 * Do not round-trip updated_at through Date.toISOString(),
 * because JavaScript Date may discard PostgreSQL microsecond
 * precision.
 */
export type InvitationTimestamp = string

/* =========================================================
 * Re-export canonical lifecycle vocabulary
 *
 * The authoritative literal unions remain defined in
 * constants.ts.
 * ======================================================= */

export type {
  InvitationStatus,
  InvitationEffectiveStatus,
  InvitationLifecycleOperation,
  InvitationLifecycleEventType,
  InvitationDraftOutcome,
  InvitationClaimOutcome,
  InvitationAnalyticsEventName,
}

/* =========================================================
 * INTERNAL DATABASE CONTRACTS
 *
 * These contracts correspond directly to the installed
 * PostgreSQL relations.
 *
 * They contain confidential and privileged information.
 *
 * Never return these records directly from API routes,
 * pass them into Client Components, or include them in
 * analytics payloads.
 * ======================================================= */

/**
 * Exact row contract for:
 *
 * public.tastemaker_invitations
 *
 * All 27 persisted columns are represented.
 *
 * Nullable database fields are explicitly nullable rather
 * than optional.
 */
export type InvitationDatabaseRow = {
  id: InvitationId

  // Administrative provenance
  created_by: InvitationUserId

  // Recipient identity
  recipient_name: string
  recipient_email: string
  recipient_handle: string | null
  bound_user_id: InvitationUserId | null

  // Confidential correspondence
  personal_note: string
  creative_premise: string
  internal_notes: string | null

  // Proposed native Collection
  collection_title: string
  collection_description: string | null
  collection_city: string
  collection_category: string | null

  // Ordered canonical venue inventory
  suggested_venue_ids: InvitationVenueId[]

  // Protected credential metadata
  token_hash: InvitationTokenHash | null
  credential_version: InvitationCredentialVersion

  // Authoritative persisted lifecycle state
  status: InvitationStatus

  issued_at: InvitationTimestamp | null
  expires_at: InvitationTimestamp | null

  // Revocation
  revoked_at: InvitationTimestamp | null
  revoked_by: InvitationUserId | null

  // Historical redemption
  claimed_at: InvitationTimestamp | null
  claimed_by: InvitationUserId | null
  claimed_collection_id: InvitationCollectionId | null

  // Acquisition provenance
  campaign_source: string | null

  // Record metadata
  created_at: InvitationTimestamp
  updated_at: InvitationTimestamp
}

/**
 * Exact row contract for:
 *
 * public.tastemaker_invitation_events
 *
 * All 10 persisted columns are represented.
 *
 * This relation contains authoritative lifecycle history.
 * It is not the general invitation analytics event stream.
 */
export type InvitationLifecycleEventDatabaseRow = {
  id: InvitationLifecycleEventId

  invitation_id: InvitationId

  event_type: InvitationLifecycleEventType

  actor_user_id: InvitationUserId

  credential_version: InvitationCredentialVersion

  previous_status: InvitationStatus

  resulting_status: InvitationStatus

  issued_at: InvitationTimestamp

  expires_at: InvitationTimestamp

  occurred_at: InvitationTimestamp
}

/* =========================================================
 * Validated internal lifecycle records
 *
 * The raw database contract mirrors nullable PostgreSQL
 * fields.
 *
 * These discriminated types additionally represent the
 * structural invariants established by the database
 * lifecycle constraints.
 *
 * Only construct these after runtime validation.
 * ======================================================= */

type InvitationDatabaseLifecycleFields =
  | 'status'
  | 'token_hash'
  | 'credential_version'
  | 'issued_at'
  | 'expires_at'
  | 'revoked_at'
  | 'revoked_by'
  | 'claimed_at'
  | 'claimed_by'
  | 'claimed_collection_id'

type InvitationDatabaseBase = Omit<
  InvitationDatabaseRow,
  InvitationDatabaseLifecycleFields
>

/**
 * No credential has been issued.
 */
export type DraftInvitationRecord =
  InvitationDatabaseBase & {
    status: 'draft'

    token_hash: null

    credential_version: 0

    issued_at: null
    expires_at: null

    revoked_at: null
    revoked_by: null

    claimed_at: null
    claimed_by: null
    claimed_collection_id: null
  }

/**
 * A credential has been issued.
 *
 * This type also represents time-expired invitations.
 * Expiration must be independently evaluated against the
 * authoritative expiration timestamp.
 */
export type IssuedInvitationRecord =
  InvitationDatabaseBase & {
    status: 'issued'

    token_hash: InvitationTokenHash

    credential_version: InvitationCredentialVersion

    issued_at: InvitationTimestamp
    expires_at: InvitationTimestamp

    revoked_at: null
    revoked_by: null

    claimed_at: null
    claimed_by: null
    claimed_collection_id: null
  }

/**
 * Permanently withdrawn invitation.
 *
 * Credential metadata remains historical.
 * Its presence does not permit credential resolution
 * or redemption.
 */
export type RevokedInvitationRecord =
  InvitationDatabaseBase & {
    status: 'revoked'

    token_hash: InvitationTokenHash

    credential_version: InvitationCredentialVersion

    issued_at: InvitationTimestamp
    expires_at: InvitationTimestamp

    revoked_at: InvitationTimestamp
    revoked_by: InvitationUserId

    claimed_at: null
    claimed_by: null
    claimed_collection_id: null
  }

/**
 * Successfully redeemed invitation.
 *
 * claimed_collection_id is a historical identifier.
 *
 * The referenced Collection may subsequently be deleted.
 * Its presence does not guarantee current Collection
 * availability or ownership.
 */
export type ClaimedInvitationRecord =
  InvitationDatabaseBase & {
    status: 'claimed'

    token_hash: InvitationTokenHash

    credential_version: InvitationCredentialVersion

    issued_at: InvitationTimestamp
    expires_at: InvitationTimestamp

    revoked_at: null
    revoked_by: null

    claimed_at: InvitationTimestamp
    claimed_by: InvitationUserId
    claimed_collection_id: InvitationCollectionId
  }

export type InvitationRecord =
  | DraftInvitationRecord
  | IssuedInvitationRecord
  | RevokedInvitationRecord
  | ClaimedInvitationRecord

/* =========================================================
 * Administrative draft composition
 *
 * Draft input uses application-facing camelCase fields.
 *
 * This is a complete replacement contract for editable
 * draft content, not an unrestricted database patch.
 *
 * Lifecycle fields, credentials, creation provenance and
 * claim metadata are deliberately excluded.
 * ======================================================= */

export type InvitationDraftInput = {
  // Recipient
  recipientName: string

  recipientEmail: string

  recipientHandle: string | null

  boundUserId: InvitationUserId | null

  // Correspondence
  personalNote: string

  creativePremise: string

  internalNotes: string | null

  // Proposed Collection
  collectionTitle: string

  collectionDescription: string | null

  collectionCity: string

  collectionCategory: string | null

  // Editorial order is significant.
  suggestedVenueIds: InvitationVenueId[]

  // Acquisition provenance
  campaignSource: string | null
}

/**
 * UI-only composition state.
 *
 * Form fields may temporarily be empty or incomplete.
 *
 * This state must be normalized and validated before
 * conversion into InvitationDraftInput.
 *
 * It is not directly accepted by the database RPC.
 */
export type InvitationDraftFormState = {
  recipientName: string

  recipientEmail: string

  recipientHandle: string

  boundUserId: InvitationUserId | null

  personalNote: string

  creativePremise: string

  internalNotes: string

  collectionTitle: string

  collectionDescription: string

  collectionCity: string

  collectionCategory: string

  suggestedVenueIds: InvitationVenueId[]

  campaignSource: string
}

/**
 * POST administrative draft creation payload.
 *
 * The administrator identity must be established from
 * the authenticated server session.
 *
 * It must never originate from this request body.
 */
export type CreateInvitationDraftRequest =
  InvitationDraftInput

/**
 * PATCH administrative draft replacement payload.
 *
 * invitationId originates from the route parameter.
 *
 * expectedUpdatedAt must be the exact timestamp returned
 * by the database for the current draft.
 */
export type UpdateInvitationDraftRequest = {
  expectedUpdatedAt: InvitationTimestamp

  draft: InvitationDraftInput
}

/**
 * Internal administrative draft command.
 *
 * Actor identity is supplied by trusted server
 * authorization, not browser input.
 */
export type SaveInvitationDraftCommand =
  | {
      operation: 'create'

      actorUserId: InvitationUserId

      invitationId: null

      expectedUpdatedAt: null

      draft: InvitationDraftInput
    }
  | {
      operation: 'update'

      actorUserId: InvitationUserId

      invitationId: InvitationId

      expectedUpdatedAt: InvitationTimestamp

      draft: InvitationDraftInput
    }

/* =========================================================
 * Administrative lifecycle requests
 *
 * The API route determines the requested operation.
 *
 * Raw credentials, credential hashes and administrator
 * identities must not be accepted from the browser.
 * ======================================================= */

export type InvitationLifecycleRequest = {
  expectedCredentialVersion:
    InvitationCredentialVersion

  expectedUpdatedAt: InvitationTimestamp
}

export type IssueInvitationRequest =
  InvitationLifecycleRequest

export type RenewInvitationRequest =
  InvitationLifecycleRequest

export type RevokeInvitationRequest =
  InvitationLifecycleRequest

/**
 * Internal trusted server command.
 *
 * Issuance and rotation require a newly generated
 * credential hash.
 *
 * Revocation cannot supply a replacement credential.
 */
export type InvitationLifecycleCommand =
  | {
      operation: 'issue' | 'rotate'

      invitationId: InvitationId

      actorUserId: InvitationUserId

      expectedCredentialVersion:
        InvitationCredentialVersion

      expectedUpdatedAt: InvitationTimestamp

      newTokenHash: InvitationTokenHash
    }
  | {
      operation: 'revoke'

      invitationId: InvitationId

      actorUserId: InvitationUserId

      expectedCredentialVersion:
        InvitationCredentialVersion

      expectedUpdatedAt: InvitationTimestamp

      newTokenHash: null
    }

/* =========================================================
 * DATABASE RPC ARGUMENT CONTRACTS
 *
 * These types match the installed function signatures
 * exactly, including parameter names.
 *
 * They are server-side execution contracts.
 *
 * Do not expose them as browser request contracts.
 * ======================================================= */

/**
 * public.roam_save_tastemaker_invitation_draft
 *
 * 16 parameters.
 */
export type SaveInvitationDraftRpcArgs = {
  p_actor_user_id: InvitationUserId

  p_invitation_id: InvitationId | null

  p_expected_updated_at:
    InvitationTimestamp | null

  p_recipient_name: string

  p_recipient_email: string

  p_recipient_handle: string | null

  p_bound_user_id: InvitationUserId | null

  p_personal_note: string

  p_creative_premise: string

  p_internal_notes: string | null

  p_collection_title: string

  p_collection_description: string | null

  p_collection_city: string

  p_collection_category: string | null

  p_suggested_venue_ids: InvitationVenueId[]

  p_campaign_source: string | null
}

/**
 * public.roam_transition_tastemaker_invitation
 *
 * 6 parameters.
 */
export type TransitionInvitationRpcArgs = {
  p_invitation_id: InvitationId

  p_actor_user_id: InvitationUserId

  p_operation: InvitationLifecycleOperation

  p_expected_credential_version:
    InvitationCredentialVersion

  p_expected_updated_at: InvitationTimestamp

  p_new_token_hash: InvitationTokenHash | null
}

/**
 * public.roam_claim_tastemaker_invitation
 *
 * 9 parameters.
 *
 * Recipient identity, legal policy configuration and
 * credential data must be established server-side.
 *
 * p_expected_venue_cities contains the raw database city
 * values observed during semantic city validation.
 *
 * Its ordering must correspond exactly to the invitation's
 * suggested_venue_ids.
 */
export type ClaimInvitationRpcArgs = {
  p_invitation_id: InvitationId

  p_recipient_user_id: InvitationUserId

  p_token_hash: InvitationTokenHash

  p_credential_version:
    InvitationCredentialVersion

  p_legal_rollout_cutoff: InvitationTimestamp

  p_terms_version: string

  p_guidelines_version: string

  p_collection_slug_base: string

  p_expected_venue_cities: string[]
}

/* =========================================================
 * DATABASE RPC RESULT CONTRACTS
 *
 * These represent the actual JSONB responses returned
 * by the installed PostgreSQL functions.
 *
 * Supabase RPC responses remain untrusted runtime data
 * until validated against the corresponding schemas.
 * ======================================================= */

/**
 * Draft creation or update result.
 */
export type SaveInvitationDraftRpcResult = {
  invitationId: InvitationId

  status: 'draft'

  outcome: InvitationDraftOutcome

  credentialVersion: 0

  createdAt: InvitationTimestamp

  updatedAt: InvitationTimestamp
}

/**
 * Shared lifecycle result fields.
 */
type InvitationLifecycleRpcResultBase = {
  invitationId: InvitationId

  credentialVersion:
    InvitationCredentialVersion

  issuedAt: InvitationTimestamp

  expiresAt: InvitationTimestamp

  updatedAt: InvitationTimestamp
}

export type IssueInvitationRpcResult =
  InvitationLifecycleRpcResultBase & {
    status: 'issued'

    eventType: 'issued'

    credentialVersion: 1

    revokedAt: null
  }

export type RenewInvitationRpcResult =
  InvitationLifecycleRpcResultBase & {
    status: 'issued'

    eventType: 'renewed' | 'credential_rotated'

    revokedAt: null
  }

export type RevokeInvitationRpcResult =
  InvitationLifecycleRpcResultBase & {
    status: 'revoked'

    eventType: 'revoked'

    revokedAt: InvitationTimestamp
  }

export type TransitionInvitationRpcResult =
  | IssueInvitationRpcResult
  | RenewInvitationRpcResult
  | RevokeInvitationRpcResult

/**
 * Shared authoritative claim result fields.
 */
type InvitationClaimRpcResultBase = {
  invitationId: InvitationId

  status: 'claimed'

  claimedAt: InvitationTimestamp
}

/**
 * Native Collection ownership exists.
 *
 * The recipient may have subsequently edited the
 * Collection slug. An already-claimed response returns
 * the currently stored slug.
 */
export type SuccessfulInvitationClaimRpcResult =
  InvitationClaimRpcResultBase & {
    outcome: 'claimed' | 'already_claimed'

    collectionId: InvitationCollectionId

    collectionSlug: string
  }

/**
 * The invitation was historically redeemed, but the
 * original Collection is no longer available to the
 * recipient.
 *
 * The claim RPC deliberately does not recreate it.
 *
 * collectionSlug is not returned by PostgreSQL for
 * this outcome.
 */
export type MissingInvitationCollectionRpcResult =
  InvitationClaimRpcResultBase & {
    outcome: 'claimed_collection_missing'

    collectionId: null
  }

export type ClaimInvitationRpcResult =
  | SuccessfulInvitationClaimRpcResult
  | MissingInvitationCollectionRpcResult

/* =========================================================
 * Canonical venue projections
 *
 * Separate administrative search results, internal
 * validation records and recipient-safe place previews.
 *
 * The administrative venue search endpoint does not
 * currently return full venue descriptions or imagery.
 * ======================================================= */

/**
 * Existing endpoint:
 *
 * GET /api/venue-admin/editorial/venues/search
 */
export type InvitationAdminVenueSearchResult = {
  id: InvitationVenueId

  name: string

  city: string | null

  matched_on: string | null
}

export type InvitationAdminVenueSearchResponse = {
  venues: InvitationAdminVenueSearchResult[]
}

/**
 * Internal inventory projection used during invitation
 * validation.
 *
 * city preserves the raw database value.
 *
 * normalizedCity is derived through existing Roam city
 * normalization utilities.
 */
export type InvitationVenueValidationRecord = {
  id: InvitationVenueId

  city: string | null

  normalizedCity: string | null
}

/**
 * Validated canonical venue inventory.
 *
 * Both arrays preserve the invitation's selected venue
 * sequence.
 *
 * The raw city array is passed into the atomic claim RPC.
 */
export type ValidatedInvitationVenueSelection = {
  collectionCity: string

  venueIds: InvitationVenueId[]

  expectedVenueCities: string[]
}

/**
 * Recipient-safe editorial place projection.
 *
 * This represents an existing canonical Roam venue.
 *
 * It is a suggested starting point, not proof that the
 * invitation recipient has visited or endorsed the venue.
 */
export type InvitationVenuePreview = {
  id: InvitationVenueId

  name: string

  city: string | null

  category: string | null

  description: string | null

  coverImageUrl: string | null

  position: number
}

/* =========================================================
 * Existing account directory projection
 *
 * Matches the previously audited administrative user
 * search endpoint.
 *
 * Search results do not establish account eligibility,
 * email confirmation or successful recipient binding.
 * ======================================================= */

export type InvitationAdminUserSearchResult = {
  id: InvitationUserId

  email: string | null

  fullName: string | null
}

export type InvitationAdminUserSearchResponse = {
  users: InvitationAdminUserSearchResult[]
}

/* =========================================================
 * Administrative response projections
 *
 * These contracts intentionally exclude token_hash.
 *
 * Administrative detail may contain confidential
 * correspondence and internal notes, but only within
 * the authorized administrative boundary.
 * ======================================================= */

export type InvitationAdminRecipient = {
  name: string

  email: string

  handle: string | null

  boundUserId: InvitationUserId | null
}

/**
 * Administrative proposed Collection projection.
 *
 * This is an invitation proposition, not an already
 * owned or published native Collection.
 */
export type InvitationAdminCollectionProposal = {
  title: string

  description: string | null

  city: string

  category: string | null

  suggestedVenueIds: InvitationVenueId[]
}

/**
 * Administrative invitation summary.
 *
 * Suitable for authorized directory and management
 * list responses.
 *
 * Personal correspondence and internal notes are
 * intentionally excluded from the list projection.
 */
export type InvitationAdminListItem = {
  id: InvitationId

  recipient: InvitationAdminRecipient

  collectionTitle: string

  collectionCity: string

  collectionCategory: string | null

  suggestedVenueCount: number

  status: InvitationStatus

  effectiveStatus: InvitationEffectiveStatus

  credentialVersion:
    InvitationCredentialVersion

  campaignSource: string | null

  issuedAt: InvitationTimestamp | null

  expiresAt: InvitationTimestamp | null

  revokedAt: InvitationTimestamp | null

  claimedAt: InvitationTimestamp | null

  claimedCollectionId:
    InvitationCollectionId | null

  createdAt: InvitationTimestamp

  updatedAt: InvitationTimestamp
}

/**
 * Lifecycle history projection for authorized
 * administrators.
 *
 * Database naming is converted to application-facing
 * camelCase.
 */
export type InvitationAdminLifecycleEvent = {
  id: InvitationLifecycleEventId

  invitationId: InvitationId

  eventType: InvitationLifecycleEventType

  actorUserId: InvitationUserId

  credentialVersion:
    InvitationCredentialVersion

  previousStatus: InvitationStatus

  resultingStatus: InvitationStatus

  issuedAt: InvitationTimestamp

  expiresAt: InvitationTimestamp

  occurredAt: InvitationTimestamp
}

/* =========================================================
 * Derived native Collection state
 *
 * This is not a persisted invitation lifecycle state.
 *
 * Invitation redemption and actual public Collection
 * accessibility are distinct concepts.
 *
 * Derive this information from existing Collection and
 * profile records. Do not introduce a competing
 * publication authority.
 * ======================================================= */

export type InvitationCollectionPublicationStatus =
  | 'private'
  | 'public_marked_not_eligible'
  | 'publicly_eligible'

/**
 * An existing, owned native Collection.
 *
 * publicly_eligible does not independently prove
 * successful public-route rendering or content loading.
 */
export type InvitationExistingCollectionState = {
  availability: 'available'

  collectionId: InvitationCollectionId

  ownerUserId: InvitationUserId

  title: string

  slug: string

  city: string | null

  visibility: 'private' | 'public'

  creatorUsername: string | null

  creatorModeEnabled: boolean

  creatorProfilePublic: boolean | null

  creatorProfileDeleted: boolean

  publicationStatus:
    InvitationCollectionPublicationStatus

  publicCollectionPath: string | null

  updatedAt: InvitationTimestamp
}

/**
 * A previously claimed Collection no longer exists
 * or is no longer owned by the original recipient.
 */
export type InvitationMissingCollectionState = {
  availability: 'missing'

  historicalCollectionId: InvitationCollectionId
}

/**
 * The current native Collection state could not be
 * evaluated.
 *
 * Do not misclassify a failed database query as a
 * deleted Collection.
 */
export type InvitationUnknownCollectionState = {
  availability: 'unknown'

  historicalCollectionId: InvitationCollectionId
}

/**
 * No native Collection has been established through
 * the invitation.
 */
export type InvitationUnclaimedCollectionState = {
  availability: 'not_claimed'
}

export type InvitationAdminCollectionState =
  | InvitationExistingCollectionState
  | InvitationMissingCollectionState
  | InvitationUnknownCollectionState
  | InvitationUnclaimedCollectionState

/**
 * Full authorized administrative detail.
 *
 * Never include tokenHash, rawToken or a stored
 * invitation URL.
 *
 * The usable invitation URL is returned separately
 * and only when a credential is newly generated.
 */
export type InvitationAdminDetail = {
  id: InvitationId

  recipient: InvitationAdminRecipient

  personalNote: string

  creativePremise: string

  internalNotes: string | null

  collection: InvitationAdminCollectionProposal

  suggestedVenues: InvitationVenuePreview[]

  /**
   * Historical selected venue IDs whose canonical
   * records could not be resolved.
   *
   * Missing inventory must not be silently replaced.
   */
  unavailableSuggestedVenueIds:
    InvitationVenueId[]

  status: InvitationStatus

  effectiveStatus: InvitationEffectiveStatus

  credentialVersion:
    InvitationCredentialVersion

  createdBy: InvitationUserId

  issuedAt: InvitationTimestamp | null

  expiresAt: InvitationTimestamp | null

  revokedAt: InvitationTimestamp | null

  revokedBy: InvitationUserId | null

  claimedAt: InvitationTimestamp | null

  claimedBy: InvitationUserId | null

  claimedCollectionId:
    InvitationCollectionId | null

  collectionState: InvitationAdminCollectionState

  campaignSource: string | null

  createdAt: InvitationTimestamp

  updatedAt: InvitationTimestamp
}

/* =========================================================
 * Administrative listing and pagination
 *
 * These are application-level contracts, not
 * persisted database fields.
 *
 * Effective expired/issued filtering must evaluate
 * expiration before pagination, rather than filtering
 * an already paginated set of persisted rows.
 * ======================================================= */

export type InvitationAdminStatusFilter =
  | 'all'
  | InvitationEffectiveStatus

export type InvitationAdminListQuery = {
  search: string | null

  status: InvitationAdminStatusFilter

  page: number

  pageSize: number
}

export type InvitationAdminPagination = {
  page: number

  pageSize: number

  totalCount: number

  totalPages: number

  hasPreviousPage: boolean

  hasNextPage: boolean
}

export type InvitationAdminListData = {
  invitations: InvitationAdminListItem[]

  pagination: InvitationAdminPagination
}

export type InvitationAdminDetailData = {
  invitation: InvitationAdminDetail

  lifecycleEvents:
    InvitationAdminLifecycleEvent[]
}

/* =========================================================
 * Credential generation contracts
 *
 * INTERNAL SERVER USE ONLY.
 *
 * These types describe secret-bearing values.
 *
 * Their presence in a type-only shared module does not
 * authorize their serialization or client exposure.
 * ======================================================= */

/**
 * Newly generated invitation credential.
 *
 * rawToken exists transiently in trusted server memory.
 * Only tokenHash is persisted.
 */
export type GeneratedInvitationCredential = {
  rawToken: string

  tokenHash: InvitationTokenHash
}

/**
 * The one-time administrator delivery projection.
 *
 * invitationUrl contains a usable bearer credential.
 *
 * Never persist this object in localStorage, analytics,
 * ordinary logs or administrative directory responses.
 *
 * "One-time" refers to disclosure by the application
 * after credential generation. The invitation URL itself
 * remains usable according to its lifecycle and eligibility
 * rules until redemption, expiration or revocation.
 */
export type IssuedInvitationDelivery = {
  invitationId: InvitationId

  invitationUrl: string

  credentialVersion:
    InvitationCredentialVersion

  issuedAt: InvitationTimestamp

  expiresAt: InvitationTimestamp
}

/* =========================================================
 * Protected continuation context
 *
 * INTERNAL SERVER USE ONLY.
 *
 * The cookie representation is an implementation detail
 * of context.server.ts.
 *
 * These are validated context claims, not the serialized
 * cookie format.
 *
 * Context authenticity and expiration must be established
 * cryptographically before these values are trusted.
 * ======================================================= */

export type InvitationContextVersion =
  typeof INVITATION_CONTEXT_CONFIG.version

export type InvitationContinuationContext = {
  version: InvitationContextVersion

  invitationId: InvitationId

  credentialVersion:
    InvitationCredentialVersion

  /**
   * Unix epoch seconds.
   */
  issuedAt: number

  /**
   * Unix epoch seconds.
   *
   * This is the continuation context expiration,
   * not the invitation's database expiration.
   */
  expiresAt: number
}

/**
 * Result of decoding and validating the protected
 * continuation context.
 *
 * An invalid context must not be treated as an
 * authenticated invitation.
 */
export type InvitationContextFailureReason =
  | 'missing'
  | 'malformed'
  | 'invalid_authenticity'
  | 'unsupported_version'
  | 'expired'

export type InvitationContextReadResult =
  | {
      ok: true

      context: InvitationContinuationContext
    }
  | {
      ok: false

      reason: InvitationContextFailureReason
    }

/* =========================================================
 * Internal invitation resolution
 *
 * Resolution establishes possession of an available
 * invitation credential or valid continuation context.
 *
 * It does not establish recipient identity, legal
 * eligibility or permission to claim.
 * ======================================================= */

export type InvitationResolutionFailureReason =
  | 'invalid_credential'
  | 'not_found'
  | 'not_issued'
  | 'expired'
  | 'revoked'
  | 'credential_rotated'
  | 'invalid_context'

/**
 * A previously claimed invitation may be resolved for
 * authenticated ownership recovery.
 *
 * Recipient-facing correspondence must not automatically
 * be disclosed to an unauthenticated visitor merely
 * because the invitation was once valid.
 */
export type ResolvableInvitationRecord =
  | IssuedInvitationRecord
  | ClaimedInvitationRecord

export type InvitationResolutionResult =
  | {
      ok: true

      invitation: ResolvableInvitationRecord
    }
  | {
      ok: false

      reason: InvitationResolutionFailureReason
    }

/* =========================================================
 * Recipient-safe correspondence
 *
 * These contracts must be explicitly constructed on
 * the server.
 *
 * They deliberately exclude:
 *
 * - recipient email
 * - recipient account UUID
 * - administrative internal notes
 * - administrator account UUID
 * - raw token
 * - token hash
 * - credential version
 * - campaign source
 * - lifecycle event history
 * - internal security diagnostics
 * ======================================================= */

/**
 * Creative proposition presented to the recipient.
 *
 * Suggested places are editorial inspiration.
 * They do not establish verified visits, ownership
 * or endorsement before the recipient claims them.
 */
export type InvitationRecipientCollectionProposal = {
  title: string

  description: string | null

  city: string

  category: string | null

  suggestedVenues: InvitationVenuePreview[]
}

/**
 * Private correspondence available through a validated
 * and currently eligible invitation context.
 *
 * recipientName is intentionally included to personalize
 * the correspondence experience.
 *
 * Since a bearer link may be forwarded, administrative
 * correspondence must not contain highly confidential
 * information that requires verified recipient identity
 * before disclosure.
 */
export type InvitationRecipientPreview = {
  recipientName: string

  personalNote: string

  creativePremise: string

  collection: InvitationRecipientCollectionProposal

  expiresAt: InvitationTimestamp
}

/* =========================================================
 * Recipient authentication and legal eligibility
 *
 * INTERNAL SERVER USE ONLY.
 *
 * These types represent facts established by the
 * trusted server, not browser-supplied assertions.
 * ======================================================= */

export type InvitationAuthenticatedRecipient = {
  userId: InvitationUserId

  email: string

  createdAt: InvitationTimestamp

  emailConfirmed: boolean
}

/**
 * Existing legal configuration supplied by the
 * server-only legal infrastructure.
 *
 * These values must never originate from invitation
 * claim request bodies.
 */
export type InvitationLegalConfiguration = {
  rolloutCutoff: InvitationTimestamp

  termsVersion: string

  guidelinesVersion: string
}

/**
 * Normalized legal eligibility projection.
 *
 * A grandfathered account must not be represented
 * as having submitted an acceptance record.
 */
export type InvitationLegalEligibility =
  | {
      status: 'grandfathered'

      eligible: true

      acceptanceRequired: false

      grandfathered: true
    }
  | {
      status: 'accepted'

      eligible: true

      acceptanceRequired: false

      grandfathered: false
    }
  | {
      status: 'acceptance_required'

      eligible: false

      acceptanceRequired: true

      grandfathered: false
    }

/* =========================================================
 * Recipient eligibility resolution
 *
 * This is an internal application result.
 *
 * Database/network failures should be treated as
 * operational failures, not as successful eligibility
 * evaluation or definitive identity mismatch.
 * ======================================================= */

export type InvitationRecipientIneligibilityReason =
  | 'email_unconfirmed'
  | 'recipient_mismatch'
  | 'bound_account_mismatch'
  | 'account_unavailable'
  | 'profile_deleted'

export type InvitationRecipientEligibility =
  | {
      status: 'authentication_required'
    }
  | {
      status: 'ineligible'

      reason:
        InvitationRecipientIneligibilityReason
    }
  | {
      status: 'legal_acceptance_required'

      recipient: InvitationAuthenticatedRecipient
    }
  | {
      status: 'eligible'

      recipient: InvitationAuthenticatedRecipient

      legal: Extract<
        InvitationLegalEligibility,
        { eligible: true }
      >
    }

/* =========================================================
 * Internal claim execution
 *
 * The trusted server constructs this command after:
 *
 * - resolving the protected invitation context
 * - establishing authenticated recipient identity
 * - verifying recipient binding
 * - evaluating legal configuration
 * - validating supported-city compatibility
 * - preparing the native Collection slug
 *
 * PostgreSQL independently enforces the authoritative
 * claim constraints.
 * ======================================================= */

export type ClaimInvitationCommand = {
  invitationId: InvitationId

  recipientUserId: InvitationUserId

  tokenHash: InvitationTokenHash

  credentialVersion:
    InvitationCredentialVersion

  legalConfiguration:
    InvitationLegalConfiguration

  collectionSlugBase: string

  expectedVenueCities: string[]
}

/* =========================================================
 * Recipient claim request
 *
 * The browser supplies only explicit claim intent.
 *
 * It must never supply:
 *
 * - invitation identity or credential version
 * - recipient account identity
 * - token or token hash
 * - Collection ownership identity
 * - legal policy versions or cutoff
 * - expected database venue city values
 * - authoritative proposed Collection contents
 *
 * Those values originate from the protected context,
 * authenticated session, database record and trusted
 * server configuration.
 * ======================================================= */

export type ClaimInvitationRequest = {
  confirm: true
}

/* =========================================================
 * Recipient claim response
 *
 * This is narrower than the database RPC response.
 *
 * The recipient does not require internal invitation
 * identifiers or administrative provenance to enter
 * the existing Collection editor.
 * ======================================================= */

export type InvitationClaimSuccessData = {
  outcome: 'claimed' | 'already_claimed'

  collectionId: InvitationCollectionId

  collectionSlug: string

  collectionEditorPath: string

  claimedAt: InvitationTimestamp
}

export type InvitationClaimMissingCollectionData = {
  outcome: 'claimed_collection_missing'

  collectionId: null

  collectionEditorPath: null

  claimedAt: InvitationTimestamp
}

export type InvitationClaimData =
  | InvitationClaimSuccessData
  | InvitationClaimMissingCollectionData

/* =========================================================
 * Recipient continuation presentation states
 *
 * These states govern which experience can be rendered
 * after trusted server evaluation.
 *
 * They are not persisted invitation statuses.
 *
 * A client cannot choose one of these states to grant
 * itself claim authority.
 * ======================================================= */

export type InvitationRecipientUnavailableReason =
  | 'invitation_unavailable'
  | 'context_expired'
  | 'recipient_mismatch'
  | 'account_unavailable'
  | 'inventory_unavailable'
  | 'temporarily_unavailable'

export type InvitationRecipientPageState =
  | {
      state: 'correspondence'

      preview: InvitationRecipientPreview
    }
  | {
      state: 'authentication_required'

      preview: InvitationRecipientPreview
    }
  | {
      state: 'email_confirmation_required'
    }
  | {
      state: 'identity_mismatch'
    }
  | {
      state: 'legal_acceptance_required'

      continuationPath: string
    }
  | {
      state: 'ready_to_claim'

      preview: InvitationRecipientPreview
    }
  | {
      state: 'already_claimed'

      collectionId: InvitationCollectionId

      collectionEditorPath: string

      claimedAt: InvitationTimestamp
    }
  | {
      state: 'claimed_collection_missing'

      claimedAt: InvitationTimestamp
    }
  | {
      state: 'unavailable'

      reason: InvitationRecipientUnavailableReason
    }

/* =========================================================
 * Application error contract
 *
 * Stable application-level error vocabulary.
 *
 * These values are intentionally separate from:
 *
 * - PostgreSQL SQLSTATE codes
 * - Supabase/PostgREST error messages
 * - raw exception details
 * - database constraint names
 *
 * Server-side services translate internal failures into
 * appropriate recipient-safe or administrator-safe
 * application errors.
 * ======================================================= */

export type InvitationErrorCode =
  // Request boundary
  | 'invalid_request'
  | 'validation_failed'
  | 'unsupported_method'
  | 'request_too_large'
  | 'invalid_origin'
  | 'rate_limited'

  // Authentication and authority
  | 'authentication_required'
  | 'administrator_required'
  | 'email_confirmation_required'
  | 'recipient_mismatch'
  | 'account_unavailable'
  | 'legal_acceptance_required'

  // Invitation resolution and lifecycle
  | 'invitation_not_found'
  | 'invitation_unavailable'
  | 'invitation_expired'
  | 'invitation_revoked'
  | 'credential_invalid'
  | 'credential_rotated'
  | 'context_invalid'
  | 'context_expired'
  | 'invalid_state'
  | 'stale_state'

  // Collection acquisition
  | 'unsupported_city'
  | 'invalid_venue_selection'
  | 'venue_city_mismatch'
  | 'venue_inventory_changed'
  | 'collection_capacity_reached'
  | 'collection_creation_failed'

  // Operational failures
  | 'configuration_error'
  | 'database_error'
  | 'temporarily_unavailable'
  | 'internal_error'

/**
 * Editable draft fields that may receive a validation
 * issue.
 */
export type InvitationDraftField =
  keyof InvitationDraftInput

export type InvitationFieldValidationIssue = {
  field: InvitationDraftField

  message: string
}

export type InvitationApiError = {
  code: InvitationErrorCode

  /**
   * Safe, application-authored presentation message.
   *
   * Do not insert raw database or Auth error details.
   */
  message: string

  fieldErrors?: InvitationFieldValidationIssue[]

  /**
   * Optional retry guidance for rate limiting or
   * temporary service unavailability.
   */
  retryAfterSeconds?: number
}

export type InvitationApiSuccess<T> = {
  ok: true

  data: T
}

export type InvitationApiFailure = {
  ok: false

  error: InvitationApiError
}

export type InvitationApiResponse<T> =
  | InvitationApiSuccess<T>
  | InvitationApiFailure

/* =========================================================
 * Administrative API responses
 *
 * These describe the proposed application API envelope.
 *
 * They are not additional PostgreSQL RPC results.
 * ======================================================= */

export type InvitationAdminListResponse =
  InvitationApiResponse<InvitationAdminListData>

export type InvitationAdminDetailResponse =
  InvitationApiResponse<InvitationAdminDetailData>

export type SaveInvitationDraftResponse =
  InvitationApiResponse<SaveInvitationDraftRpcResult>

/**
 * Issuance and renewal return a newly generated private
 * link once, alongside the authoritative lifecycle result.
 *
 * The link must not be reconstructed from stored hashes.
 */
export type IssueInvitationData = {
  transition: IssueInvitationRpcResult

  delivery: IssuedInvitationDelivery
}

export type RenewInvitationData = {
  transition: RenewInvitationRpcResult

  delivery: IssuedInvitationDelivery
}

export type RevokeInvitationData = {
  transition: RevokeInvitationRpcResult
}

export type IssueInvitationResponse =
  InvitationApiResponse<IssueInvitationData>

export type RenewInvitationResponse =
  InvitationApiResponse<RenewInvitationData>

export type RevokeInvitationResponse =
  InvitationApiResponse<RevokeInvitationData>

/* =========================================================
 * Recipient API response
 * ======================================================= */

export type ClaimInvitationResponse =
  InvitationApiResponse<InvitationClaimData>

/* =========================================================
 * Acquisition analytics
 *
 * Analytics events are observational.
 *
 * They must never independently establish:
 *
 * - invitation lifecycle authority
 * - Collection ownership
 * - legal acceptance
 * - public publication
 * - verified visits
 * - reputation
 * - XP
 * - downstream economic attribution
 *
 * Do not introduce arbitrary metadata objects into
 * these contracts.
 *
 * In particular, never include raw tokens, token hashes,
 * private URLs, recipient email addresses, personal
 * correspondence or internal administrative notes.
 * ======================================================= */

/**
 * Internal analytics payload.
 *
 * Invitation identifiers and credential version are
 * internal correlation values. They must be included
 * only where appropriate for the trusted analytics
 * integration and retention policy.
 */
export type InvitationAnalyticsProperties = {
  invitationId: InvitationId

  credentialVersion?:
    InvitationCredentialVersion

  collectionId?: InvitationCollectionId

  city?: string

  campaignSource?: string

  suggestedVenueCount?: number

  viewerAuthenticated?: boolean

  lifecycleEventType?:
    InvitationLifecycleEventType

  claimOutcome?: InvitationClaimOutcome

  effectiveStatus?: InvitationEffectiveStatus
}

export type InvitationAnalyticsEvent = {
  eventName: InvitationAnalyticsEventName

  properties: InvitationAnalyticsProperties
}

/* =========================================================
 * Publication and downstream outcome reporting
 *
 * These metrics are intentionally distinct from
 * authoritative invitation lifecycle records.
 *
 * Publication and distribution outcomes will be derived
 * from existing platform data and approved analytics
 * sources when the reporting layer is implemented.
 * ======================================================= */

export type InvitationAcquisitionSummary = {
  totalInvitations: number

  draftCount: number

  issuedCount: number

  expiredCount: number

  revokedCount: number

  claimedCount: number

  /**
   * Unique invitations that have ever been issued.
   *
   * Credential rotations and renewals must not count
   * as additional unique invitations.
   */
  everIssuedCount: number

  /**
   * Claimed invitations / unique ever-issued invitations.
   *
   * Null when no denominator exists.
   *
   * Represented as a ratio between 0 and 1.
   */
  claimRate: number | null

  /**
   * Claimed Collections currently marked public.
   */
  publicMarkedCollectionCount: number

  /**
   * Claimed Collections currently satisfying the
   * existing public accessibility requirements.
   */
  publiclyEligibleCollectionCount: number

  /**
   * Claimed Collections no longer available to the
   * original recipient.
   */
  missingClaimedCollectionCount: number

  /**
   * Claimed Collections whose current availability
   * could not be established.
   */
  unknownClaimedCollectionCount: number
}