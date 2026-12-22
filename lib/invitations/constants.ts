// lib/invitations/constants.ts

/**
 * Roam Private Tastemaker Invitation System.
 *
 * Canonical product configuration, lifecycle vocabulary,
 * validation limits, route definitions and presentation copy.
 *
 * This module is intentionally environment-independent and
 * safe to import into both server and client components.
 *
 * It must not contain:
 *
 * - environment secrets
 * - database clients
 * - authentication or authorization logic
 * - credential generation or hashing
 * - invitation resolution logic
 * - legal eligibility evaluation
 * - database mutation operations
 *
 * Those responsibilities belong to the dedicated server-side
 * invitation services.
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
 *
 * Keep database constraints, runtime validation schemas and
 * the constants in this file aligned whenever the invitation
 * domain changes.
 */

import {
  CREATOR_FIELD_LIMITS,
  CREATOR_ROUTES,
} from '@/lib/creator/constants'

/* =========================================================
 * Initiative identity
 * ======================================================= */

export const TASTEMAKER_INVITATION_INITIATIVE = {
  key: 'private_tastemaker_invitation',

  version: 1,

  name: 'Private Tastemaker Invitations',

  singularName: 'Private Tastemaker Invitation',
} as const

/* =========================================================
 * Authoritative persisted lifecycle states
 *
 * These must remain aligned with:
 *
 * public.tastemaker_invitations
 * tastemaker_invitation_status_check
 *
 * Expiration is intentionally not a persisted state.
 * ======================================================= */

export const INVITATION_STATUSES = [
  'draft',
  'issued',
  'revoked',
  'claimed',
] as const

export type InvitationStatus =
  (typeof INVITATION_STATUSES)[number]

/* =========================================================
 * Effective lifecycle states
 *
 * An issued invitation becomes effectively expired when:
 *
 *   expires_at <= authoritative current time
 *
 * This does not independently mutate its persisted status.
 * ======================================================= */

export const INVITATION_EFFECTIVE_STATUSES = [
  'draft',
  'issued',
  'expired',
  'revoked',
  'claimed',
] as const

export type InvitationEffectiveStatus =
  (typeof INVITATION_EFFECTIVE_STATUSES)[number]

export const INVITATION_TERMINAL_STATUSES = [
  'revoked',
  'claimed',
] as const satisfies readonly InvitationStatus[]

/* =========================================================
 * Administrative lifecycle operations
 *
 * These are database operation values, not UI labels.
 *
 * The rotate operation supports both:
 *
 * - replacement of an unexpired credential
 * - renewal of an expired invitation
 * ======================================================= */

export const INVITATION_LIFECYCLE_OPERATIONS = [
  'issue',
  'rotate',
  'revoke',
] as const

export type InvitationLifecycleOperation =
  (typeof INVITATION_LIFECYCLE_OPERATIONS)[number]

export const INVITATION_ALLOWED_TRANSITIONS = {
  issue: {
    from: ['draft'],
    to: 'issued',
  },

  rotate: {
    from: ['issued'],
    to: 'issued',
  },

  revoke: {
    from: ['issued'],
    to: 'revoked',
  },
} as const satisfies Record<
  InvitationLifecycleOperation,
  {
    from: readonly InvitationStatus[]
    to: InvitationStatus
  }
>

/* =========================================================
 * Authoritative lifecycle event vocabulary
 *
 * These values correspond to persisted lifecycle events,
 * not general product analytics.
 * ======================================================= */

export const INVITATION_LIFECYCLE_EVENT_TYPES = [
  'issued',
  'renewed',
  'credential_rotated',
  'revoked',
  'claimed',
] as const

export type InvitationLifecycleEventType =
  (typeof INVITATION_LIFECYCLE_EVENT_TYPES)[number]

/* =========================================================
 * Database operation outcomes
 * ======================================================= */

export const INVITATION_DRAFT_OUTCOMES = [
  'created',
  'updated',
] as const

export type InvitationDraftOutcome =
  (typeof INVITATION_DRAFT_OUTCOMES)[number]

export const INVITATION_CLAIM_OUTCOMES = [
  'claimed',
  'already_claimed',
  'claimed_collection_missing',
] as const

export type InvitationClaimOutcome =
  (typeof INVITATION_CLAIM_OUTCOMES)[number]

/* =========================================================
 * Invitation product defaults
 *
 * These defaults apply exclusively to invitation-generated
 * creative ownership.
 *
 * Do not inherit the general Creator Mode Collection
 * visibility default, which is currently public.
 * ======================================================= */

export const INVITATION_DEFAULTS = {
  status: 'draft',

  credentialVersion: 0,

  collectionVisibility: 'private',

  collectionFeatured: false,

  collectionCoverImageUrl: null,

  collectionCoverMediaId: null,

  validityDays: 21,

  campaignSource: 'founder_outreach',
} as const satisfies {
  status: InvitationStatus
  credentialVersion: number
  collectionVisibility: 'private'
  collectionFeatured: boolean
  collectionCoverImageUrl: string | null
  collectionCoverMediaId: string | null
  validityDays: number
  campaignSource: string
}

/* =========================================================
 * Invitation field limits
 *
 * Invitation-specific limits correspond to the installed
 * database constraints and restricted draft management RPC.
 *
 * Collection-specific limits reuse Creator Mode's canonical
 * configuration wherever compatible.
 * ======================================================= */

export const INVITATION_FIELD_LIMITS = {
  recipientName: 160,

  recipientEmail: 320,

  recipientHandle: 100,

  personalNote: 4000,

  creativePremise: 2000,

  internalNotes: 4000,

  collectionTitle:
    CREATOR_FIELD_LIMITS.collectionTitle,

  collectionDescription:
    CREATOR_FIELD_LIMITS.collectionDescription,

  collectionCity:
    CREATOR_FIELD_LIMITS.collectionCity,

  collectionCategory:
    CREATOR_FIELD_LIMITS.collectionCategory,

  collectionSlug:
    CREATOR_FIELD_LIMITS.collectionSlug,

  campaignSource: 120,

  suggestedVenues: 10,
} as const

/* =========================================================
 * Native Collection acquisition limits
 *
 * These reflect the installed atomic claim function.
 *
 * They do not replace or modify the existing organic
 * Collection creation limits.
 * ======================================================= */

export const INVITATION_COLLECTION_LIMITS = {
  collectionsPerRecipient: 100,

  slugAllocationAttempts: 25,

  maxSortOrder: 2_147_483_647,

  suggestedVenuesPerInvitation:
    INVITATION_FIELD_LIMITS.suggestedVenues,
} as const

/* =========================================================
 * Credential configuration
 *
 * Phase I credential contract:
 *
 * - 32 cryptographically random bytes
 * - unpadded base64url encoding
 * - 43-character canonical credential representation
 * - SHA-256 hash
 * - lowercase hexadecimal hash representation
 *
 * Only hashes are persisted in the invitation relation.
 *
 * Raw credentials must never be included in analytics,
 * ordinary application logs or administrative list responses.
 *
 * Actual generation, canonical validation and hashing belong
 * exclusively to tokens.server.ts.
 * ======================================================= */

export const INVITATION_CREDENTIAL_CONFIG = {
  randomBytes: 32,

  encoding: 'base64url',

  tokenLength: 43,

  hashAlgorithm: 'sha256',

  hashEncoding: 'hex',

  hashLength: 64,

  initialVersion:
    INVITATION_DEFAULTS.credentialVersion,

  firstIssuedVersion: 1,

  maxVersion: 2_147_483_647,

  validityDays:
    INVITATION_DEFAULTS.validityDays,

  validityHours:
    INVITATION_DEFAULTS.validityDays * 24,

  validitySeconds:
    INVITATION_DEFAULTS.validityDays * 24 * 60 * 60,
} as const

/* =========================================================
 * Validation patterns
 *
 * These provide structural validation only.
 *
 * They do not establish credential authenticity,
 * account ownership, email confirmation or legal eligibility.
 * ======================================================= */

export const INVITATION_VALIDATION_PATTERNS = {
  /**
   * Structural base64url validation.
   *
   * The server-side token implementation must additionally
   * verify canonical decoding and re-encoding.
   */
  token: /^[A-Za-z0-9_-]{43}$/,

  tokenHash: /^[0-9a-f]{64}$/,

  collectionSlug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
} as const

/* =========================================================
 * Secure invitation continuation configuration
 *
 * The continuation context allows the raw invitation
 * credential to be removed from the browser URL before
 * displaying private correspondence.
 *
 * The context implementation must independently verify
 * authenticity, expiration, invitation state and credential
 * version before permitting redemption.
 *
 * No unsigned client-provided invitation context should
 * ever be trusted.
 * ======================================================= */

export const INVITATION_CONTEXT_CONFIG = {
  version: 1,

  ttlSeconds: 60 * 60,

  productionCookieName:
    '__Secure-roam_invitation_context',

  developmentCookieName:
    'roam_invitation_context',

  cookiePath: '/invitations',

  cookieHttpOnly: true,

  cookieSameSite: 'lax',

  secureInProduction: true,
} as const

/* =========================================================
 * Administrative search and pagination
 *
 * Venue search constraints correspond to the existing
 * administrative editorial venue search API.
 * ======================================================= */

export const INVITATION_ADMIN_LIMITS = {
  defaultPageSize: 20,

  maxPageSize: 100,

  minSearchQueryLength: 2,

  maxSearchQueryLength: 120,

  venueSearchMinQueryLength: 2,

  venueSearchMaxQueryLength: 120,

  venueSearchDefaultLimit: 20,

  venueSearchMaxLimit: 50,

  venueSearchDebounceMs: 300,
} as const

/* =========================================================
 * Request limits
 *
 * These are application boundary limits, not database
 * constraints.
 *
 * Request handlers must enforce them independently.
 * ======================================================= */

export const INVITATION_REQUEST_LIMITS = {
  draftBodyMaxBytes: 64 * 1024,

  lifecycleBodyMaxBytes: 4 * 1024,

  claimBodyMaxBytes: 2 * 1024,
} as const

/* =========================================================
 * Administrative status presentation
 *
 * Effective status definitions are for presentation.
 * They must not be treated as authorization rules.
 * ======================================================= */

export type InvitationStatusDefinition = {
  value: InvitationEffectiveStatus
  label: string
  description: string
  tone:
    | 'neutral'
    | 'active'
    | 'muted'
    | 'warning'
    | 'success'
}

export const INVITATION_STATUS_DEFINITIONS = {
  draft: {
    value: 'draft',

    label: 'Draft',

    description:
      'Private correspondence in preparation. No invitation link has been issued.',

    tone: 'neutral',
  },

  issued: {
    value: 'issued',

    label: 'Issued',

    description:
      'An active invitation credential exists. The recipient has not yet claimed the Collection.',

    tone: 'active',
  },

  expired: {
    value: 'expired',

    label: 'Expired',

    description:
      'The invitation validity window has ended. A new credential is required before redemption.',

    tone: 'warning',
  },

  revoked: {
    value: 'revoked',

    label: 'Revoked',

    description:
      'The invitation has been permanently withdrawn and cannot be redeemed.',

    tone: 'muted',
  },

  claimed: {
    value: 'claimed',

    label: 'Claimed',

    description:
      'The recipient has established native Collection ownership through this invitation.',

    tone: 'success',
  },
} as const satisfies Record<
  InvitationEffectiveStatus,
  InvitationStatusDefinition
>

export const INVITATION_STATUS_OPTIONS =
  INVITATION_EFFECTIVE_STATUSES.map(
    (status) =>
      INVITATION_STATUS_DEFINITIONS[status]
  )

/* =========================================================
 * Administrative lifecycle presentation
 * ======================================================= */

export const INVITATION_LIFECYCLE_EVENT_LABELS = {
  issued: 'Invitation issued',

  renewed: 'Invitation renewed',

  credential_rotated: 'Invitation link replaced',

  revoked: 'Invitation withdrawn',

  claimed: 'Collection claimed',
} as const satisfies Record<
  InvitationLifecycleEventType,
  string
>

/* =========================================================
 * Recipient-facing experience copy
 *
 * Brand direction:
 *
 * - personal correspondence rather than recruitment
 * - recognition rather than institutional designation
 * - creative ownership rather than account acquisition
 * - editorial inspiration rather than prescriptive content
 * - private development before public distribution
 *
 * Administrator-authored personal correspondence and
 * creative premises remain dynamic database content.
 *
 * Do not substitute generic marketing language for an
 * administrator's personalized invitation.
 * ======================================================= */

export const INVITATION_COPY = {
  correspondenceEyebrow:
    'Personal correspondence',

  invitationEyebrow:
    'An invitation from Roam',

  welcomeHeading:
    'A city, through your eyes.',

  creativePremiseHeading:
    'A creative starting point',

  collectionPreviewHeading:
    'A Collection to make your own',

  suggestedVenuesHeading:
    'A few places to begin',

  suggestedVenuesDescription:
    'Keep them, replace them, or take the Collection somewhere entirely different.',

  emptySuggestedVenuesDescription:
    'The places, perspectives and details are yours to decide.',

  continueLabel:
    'Make it yours',

  authenticationHeading:
    'Make room for your perspective.',

  authenticationDescription:
    'Create a Roam account or sign in to make this Collection your own.',

  signInLabel:
    'Sign in to Roam',

  signUpLabel:
    'Create your Roam account',

  claimHeading:
    'Your Collection starts here.',

  claimDescription:
    'Begin with the proposed Collection and shape it into something distinctly yours.',

  claimLabel:
    'Make it mine',

  claimingLabel:
    'Preparing your Collection',

  privacyNote:
    "Your Collection begins privately. You decide when it's ready for the world.",

  ownershipNote:
    'The proposed title, description and places are a starting point, not a creative obligation.',

  claimedHeading:
    'Now make it yours.',

  claimedDescription:
    'Your Collection is ready for your perspective.',

  openCollectionLabel:
    'Open your Collection',

  alreadyClaimedHeading:
    'Your Collection is already waiting.',

  missingCollectionHeading:
    'This Collection is no longer available.',

  missingCollectionDescription:
    'This invitation has already been claimed, but its original Collection is no longer available.',

  identityMismatchHeading:
    'A personal invitation.',

  identityMismatchDescription:
    'This invitation belongs to a different account. Sign in with the email address associated with your invitation.',

  verificationRequiredHeading:
    'Confirm your email to continue.',

  verificationRequiredDescription:
    'Your invitation will remain yours while you confirm your account, provided the invitation is still active.',

  unavailableHeading:
    'This invitation is no longer available.',

  unavailableDescription:
    'The invitation link may have expired, been replaced or been withdrawn. Contact the person who originally invited you to Roam.',

  returnToRoamLabel:
    'Explore Roam',
} as const

/* =========================================================
 * Administrative experience copy
 *
 * Administrative terminology should remain operational
 * and precise, distinct from recipient-facing editorial copy.
 * ======================================================= */

export const INVITATION_ADMIN_COPY = {
  workspaceLabel:
    'Private invitations',

  workspaceEyebrow:
    'Creator relationships',

  workspaceDescription:
    'Prepare personal invitations and track creative participation.',

  createHeading:
    'Prepare an invitation',

  recipientSectionHeading:
    'The recipient',

  correspondenceSectionHeading:
    'Personal correspondence',

  creativePremiseSectionHeading:
    'The creative proposition',

  collectionSectionHeading:
    'The proposed Collection',

  suggestedVenuesSectionHeading:
    'Suggested places',

  internalNotesSectionHeading:
    'Internal notes',

  internalNotesDescription:
    'Administrative context only. Never visible to the recipient.',

  saveDraftLabel:
    'Save draft',

  previewLabel:
    'Preview invitation',

  issueLabel:
    'Issue invitation',

  copyLinkLabel:
    'Copy private invitation link',

  rotateLabel:
    'Replace invitation link',

  renewLabel:
    'Renew invitation',

  revokeLabel:
    'Withdraw invitation',

  issuedLinkNotice:
    'This private link is displayed only when it is generated. Copy it before leaving this screen.',

  rotationNotice:
    'Replacing the invitation link invalidates the previous credential and begins a new validity window.',

  revocationNotice:
    'Withdrawing an invitation is permanent. A revoked invitation cannot be renewed or claimed.',

  issuedEditingNotice:
    'Issued correspondence is locked to preserve the original creative proposition.',

  prospectiveRecipientNotice:
    'An existing Roam account is not required to prepare or issue an invitation.',

  suggestedVenuesNotice:
    'Suggested places provide creative inspiration. They do not establish verified visits or creator credibility.',
} as const

/* =========================================================
 * Database relation and function names
 *
 * Centralize identifiers used by the trusted invitation
 * domain services.
 *
 * These names do not confer database execution authority.
 * ======================================================= */

export const INVITATION_DATABASE = {
  tables: {
    invitations: 'tastemaker_invitations',

    lifecycleEvents: 'tastemaker_invitation_events',
  },

  functions: {
    saveDraft:
      'roam_save_tastemaker_invitation_draft',

    transition:
      'roam_transition_tastemaker_invitation',

    claim:
      'roam_claim_tastemaker_invitation',
  },
} as const

/* =========================================================
 * Invitation route definitions
 *
 * Only the initial credential resolution route should
 * receive the raw invitation token.
 *
 * All subsequent recipient navigation should use clean
 * internal routes without invitation credentials in query
 * parameters or URL fragments.
 *
 * Public invitation URLs must be constructed using a
 * trusted server-side application origin.
 * ======================================================= */

export const INVITATION_ROUTES = {
  base: '/invitations',

  welcome: '/invitations/welcome',

  continue: '/invitations/continue',

  claimApi: '/api/invitations/claim',

  adminWorkspace: '/venue-admin',

  adminApi: '/api/admin/invitations',

  adminVenueSearch:
    '/api/venue-admin/editorial/venues/search',

  adminUserSearch:
    '/api/admin/users/search',

  legalAcceptance: '/auth/accept-terms',

  authenticationCallback: '/auth/callback',

  login: '/login',

  passwordRecovery: '/auth/update-password',

  /**
   * Constructs an internal administrative detail API path.
   *
   * invitationId is the internal UUID, never a credential.
   */
  adminInvitationApi(
    invitationId: string
  ): string {
    return `/api/admin/invitations/${encodeURIComponent(
      invitationId
    )}`
  },

  adminIssueApi(
    invitationId: string
  ): string {
    return `/api/admin/invitations/${encodeURIComponent(
      invitationId
    )}/issue`
  },

  /**
   * Both renewal and credential rotation use this endpoint.
   *
   * The authoritative database operation remains rotate.
   */
  adminRenewApi(
    invitationId: string
  ): string {
    return `/api/admin/invitations/${encodeURIComponent(
      invitationId
    )}/renew`
  },

  adminRevokeApi(
    invitationId: string
  ): string {
    return `/api/admin/invitations/${encodeURIComponent(
      invitationId
    )}/revoke`
  },

  /**
   * Preserve the existing legal acceptance workflow.
   *
   * The continuation destination is deliberately fixed.
   */
  legalContinuation(): string {
    return `/auth/accept-terms?next=${encodeURIComponent(
      '/invitations/continue'
    )}`
  },

  /**
   * Preserve the existing password recovery workflow.
   *
   * Support for this continuation must be implemented
   * within the existing recovery page.
   */
  passwordRecoveryContinuation(): string {
    return `/auth/update-password?next=${encodeURIComponent(
      '/invitations/continue'
    )}`
  },

  /**
   * Native Collection ownership handoff.
   */
  editCollection(
    collectionId: string
  ): string {
    return CREATOR_ROUTES.editCollection(
      collectionId
    )
  },

  creatorSettings:
    CREATOR_ROUTES.settings,

  collections:
    CREATOR_ROUTES.collections,

  publicCollection(
    username: string,
    slug: string
  ): string {
    return CREATOR_ROUTES.publicCollection(
      username,
      slug
    )
  },
} as const

/* =========================================================
 * Invitation analytics vocabulary
 *
 * Analytics events are separate from authoritative
 * database lifecycle records.
 *
 * A client-side interaction or analytics event must never
 * independently establish ownership, publication,
 * legal acceptance, verified participation or XP.
 *
 * Raw credentials, hashes, recipient email addresses,
 * personal correspondence and internal notes must not be
 * included in analytics event payloads.
 * ======================================================= */

export const INVITATION_ANALYTICS_EVENTS = {
  draftCreated:
    'tastemaker_invitation_draft_created',

  draftUpdated:
    'tastemaker_invitation_draft_updated',

  issued:
    'tastemaker_invitation_issued',

  renewed:
    'tastemaker_invitation_renewed',

  credentialRotated:
    'tastemaker_invitation_credential_rotated',

  revoked:
    'tastemaker_invitation_revoked',

  linkCopied:
    'tastemaker_invitation_link_copied',

  correspondenceViewed:
    'tastemaker_invitation_correspondence_viewed',

  premiseEngaged:
    'tastemaker_invitation_premise_engaged',

  authenticationStarted:
    'tastemaker_invitation_authentication_started',

  authenticationCompleted:
    'tastemaker_invitation_authentication_completed',

  verificationRequired:
    'tastemaker_invitation_verification_required',

  legalAcceptanceRequired:
    'tastemaker_invitation_legal_acceptance_required',

  claimStarted:
    'tastemaker_invitation_claim_started',

  claimed:
    'tastemaker_invitation_claimed',

  claimRecovered:
    'tastemaker_invitation_claim_recovered',

  collectionEditorOpened:
    'tastemaker_invitation_collection_editor_opened',
} as const

export type InvitationAnalyticsEventName =
  (typeof INVITATION_ANALYTICS_EVENTS)[
    keyof typeof INVITATION_ANALYTICS_EVENTS
  ]

/* =========================================================
 * Presentation accessors
 *
 * These are intentionally pure utility functions.
 * ======================================================= */

export function getInvitationStatusDefinition(
  status: InvitationEffectiveStatus
): InvitationStatusDefinition {
  return INVITATION_STATUS_DEFINITIONS[status]
}

export function getInvitationLifecycleEventLabel(
  eventType: InvitationLifecycleEventType
): string {
  return INVITATION_LIFECYCLE_EVENT_LABELS[eventType]
}

/**
 * Structural lifecycle classification only.
 *
 * This helper does not establish whether a caller is
 * authorized to perform any operation.
 */
export function isTerminalInvitationStatus(
  status: InvitationStatus
): boolean {
  return INVITATION_TERMINAL_STATUSES.some(
    (terminalStatus) =>
      terminalStatus === status
  )
}