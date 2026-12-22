// lib/invitation-campaigns/analytics.ts

import { z } from 'zod'

import {
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_PATTERNS,
} from './constants'

/* =========================================================
 * Shared transport and DOM contracts
 *
 * Safe to import from both client and server modules.
 * No authentication, Storage, database or network operations.
 * ======================================================= */

export const INVITATION_CAMPAIGN_ANALYTICS_ENDPOINT =
  '/api/invitation-campaigns/impressions'

export const INVITATION_CAMPAIGN_ANALYTICS_PREFIX =
  'invitation_campaign_'

export const INVITATION_CAMPAIGN_ANALYTICS_LIMITS = {
  // The HTTP endpoint must enforce this before JSON parsing.
  maximumRequestBytes: 4096,
} as const

export const INVITATION_CAMPAIGN_ANALYTICS_ATTRIBUTES = {
  scope: 'data-invitation-analytics-scope',
  event: 'data-invitation-analytics-event',
  submit: 'data-invitation-analytics-submit',
  disclosure: 'data-invitation-analytics-disclosure',
  view: 'data-invitation-analytics-view',
  revision: 'data-invitation-analytics-revision',
} as const

/* =========================================================
 * Page types
 * ======================================================= */

export const INVITATION_CAMPAIGN_ANALYTICS_PAGE_TYPES = [
  'public_invitation',
  'continuation',
] as const

export type InvitationCampaignAnalyticsPageType =
  (typeof INVITATION_CAMPAIGN_ANALYTICS_PAGE_TYPES)[number]

/* =========================================================
 * Browser-reported impressions
 *
 * These are engagement signals, not proof of authentication,
 * eligibility, acceptance or Collection ownership.
 * ======================================================= */

export const INVITATION_CAMPAIGN_BROWSER_EVENTS = [
  'invitation_campaign_viewed',
  'invitation_campaign_continue_clicked',
  'invitation_campaign_note_expanded',
  'invitation_campaign_premise_expanded',
  'invitation_campaign_description_expanded',
  'invitation_campaign_places_expanded',
  'invitation_campaign_explore_clicked',
  'invitation_campaign_unavailable_viewed',

  'invitation_campaign_continuation_viewed',
  'invitation_campaign_auth_started',
  'invitation_campaign_review_viewed',
  'invitation_campaign_accept_clicked',

  'invitation_campaign_back_clicked',
  'invitation_campaign_retry_clicked',
  'invitation_campaign_account_switch_clicked',
  'invitation_campaign_legal_review_clicked',
  'invitation_campaign_recovery_clicked',
  'invitation_campaign_collections_clicked',
] as const

export type InvitationCampaignBrowserEvent =
  (typeof INVITATION_CAMPAIGN_BROWSER_EVENTS)[number]

/* =========================================================
 * Server-confirmed conversion events
 *
 * NEVER include these events in the public API allowlist.
 * They must originate from successful server-side operations.
 * ======================================================= */

export const INVITATION_CAMPAIGN_SERVER_EVENTS = [
  'invitation_campaign_auth_completed',
  'invitation_campaign_accepted',
] as const

export type InvitationCampaignServerEvent =
  (typeof INVITATION_CAMPAIGN_SERVER_EVENTS)[number]

export type InvitationCampaignAnalyticsEvent =
  | InvitationCampaignBrowserEvent
  | InvitationCampaignServerEvent

/* =========================================================
 * Page view mapping
 * ======================================================= */

export const INVITATION_CAMPAIGN_PAGE_VIEW_EVENTS = {
  public_invitation:
    'invitation_campaign_viewed',

  continuation:
    'invitation_campaign_continuation_viewed',
} as const satisfies Record<
  InvitationCampaignAnalyticsPageType,
  InvitationCampaignBrowserEvent
>

/* =========================================================
 * Event-to-page allowlist
 * ======================================================= */

export const INVITATION_CAMPAIGN_BROWSER_EVENT_PAGES = {
  invitation_campaign_viewed: [
    'public_invitation',
  ],

  invitation_campaign_continue_clicked: [
    'public_invitation',
  ],

  invitation_campaign_note_expanded: [
    'public_invitation',
  ],

  invitation_campaign_premise_expanded: [
    'public_invitation',
  ],

  invitation_campaign_description_expanded: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_places_expanded: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_explore_clicked: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_unavailable_viewed: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_continuation_viewed: [
    'continuation',
  ],

  invitation_campaign_auth_started: [
    'continuation',
  ],

  invitation_campaign_review_viewed: [
    'continuation',
  ],

  invitation_campaign_accept_clicked: [
    'continuation',
  ],

  invitation_campaign_back_clicked: [
    'continuation',
  ],

  invitation_campaign_retry_clicked: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_account_switch_clicked: [
    'continuation',
  ],

  invitation_campaign_legal_review_clicked: [
    'continuation',
  ],

  invitation_campaign_recovery_clicked: [
    'public_invitation',
    'continuation',
  ],

  invitation_campaign_collections_clicked: [
    'continuation',
  ],
} as const satisfies Record<
  InvitationCampaignBrowserEvent,
  readonly InvitationCampaignAnalyticsPageType[]
>

/* =========================================================
 * Runtime event guards
 * ======================================================= */

const BROWSER_EVENT_SET: ReadonlySet<string> =
  new Set(INVITATION_CAMPAIGN_BROWSER_EVENTS)

const SERVER_EVENT_SET: ReadonlySet<string> =
  new Set(INVITATION_CAMPAIGN_SERVER_EVENTS)

export function isInvitationCampaignBrowserEvent(
  value: unknown
): value is InvitationCampaignBrowserEvent {
  return (
    typeof value === 'string' &&
    BROWSER_EVENT_SET.has(value)
  )
}

export function isInvitationCampaignServerEvent(
  value: unknown
): value is InvitationCampaignServerEvent {
  return (
    typeof value === 'string' &&
    SERVER_EVENT_SET.has(value)
  )
}

export function isInvitationCampaignAnalyticsEvent(
  value: unknown
): value is InvitationCampaignAnalyticsEvent {
  return (
    isInvitationCampaignBrowserEvent(value) ||
    isInvitationCampaignServerEvent(value)
  )
}

export function isInvitationCampaignBrowserEventAllowed(
  event: unknown,
  pageType: unknown
): boolean {
  if (
    !isInvitationCampaignBrowserEvent(event) ||
    typeof pageType !== 'string'
  ) {
    return false
  }

  const allowedPages: readonly string[] =
    INVITATION_CAMPAIGN_BROWSER_EVENT_PAGES[event]

  return allowedPages.includes(pageType)
}

/* =========================================================
 * Browser request validation
 *
 * Browser IDs must be random UUIDv4 values.
 *
 * The session identifier is independent of authentication.
 * A tracker can use an in-memory session ID if storage is
 * unavailable. Persistent visitor identification is optional.
 *
 * No arbitrary metadata, user IDs, campaign IDs, destination
 * URLs, credentials or form field values may be submitted.
 * ======================================================= */

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const invitationCampaignAnalyticsBrowserIdSchema =
  z
    .string()
    .regex(UUID_V4_PATTERN)
    .transform((value) => value.toLowerCase())

export const invitationCampaignAnalyticsPageTypeSchema =
  z.enum(INVITATION_CAMPAIGN_ANALYTICS_PAGE_TYPES)

export const invitationCampaignBrowserEventSchema =
  z.enum(INVITATION_CAMPAIGN_BROWSER_EVENTS)

export const invitationCampaignServerEventSchema =
  z.enum(INVITATION_CAMPAIGN_SERVER_EVENTS)

export const invitationCampaignAnalyticsSlugSchema =
  z
    .string()
    .min(1)
    .max(INVITATION_CAMPAIGN_LIMITS.slug)
    .regex(INVITATION_CAMPAIGN_PATTERNS.slug)

export const invitationCampaignAnalyticsRevisionSchema =
  z
    .number()
    .int()
    .min(INVITATION_CAMPAIGN_LIMITS.minRevision)
    .max(INVITATION_CAMPAIGN_LIMITS.maxRevision)

export const invitationCampaignAnalyticsBrowserRequestSchema =
  z
    .object({
      impression_type:
        invitationCampaignBrowserEventSchema,

      campaign_slug:
        invitationCampaignAnalyticsSlugSchema,

      page_type:
        invitationCampaignAnalyticsPageTypeSchema,

      event_id:
        invitationCampaignAnalyticsBrowserIdSchema,

      session_id:
        invitationCampaignAnalyticsBrowserIdSchema,

      anonymous_visitor_id:
        invitationCampaignAnalyticsBrowserIdSchema.optional(),

      // Presentation context only. Never use this client-
      // reported value as authoritative campaign state.
      rendered_campaign_revision:
        invitationCampaignAnalyticsRevisionSchema.optional(),
    })
    .strict()
    .superRefine((value, context) => {
      if (
        !isInvitationCampaignBrowserEventAllowed(
          value.impression_type,
          value.page_type
        )
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['page_type'],
          message:
            'This impression type is not permitted on the specified invitation page.',
        })
      }
    })

export type InvitationCampaignAnalyticsBrowserRequest =
  z.infer<
    typeof invitationCampaignAnalyticsBrowserRequestSchema
  >

/* =========================================================
 * Persisted metadata contracts
 *
 * The server must resolve campaign_id, campaign_slug,
 * campaign_revision and the authenticated user independently
 * of the browser request.
 *
 * Never set user_id from an analytics session or visitor ID.
 * ======================================================= */

type InvitationCampaignAnalyticsBaseMetadata = {
  campaign_id: string

  campaign_slug: string

  campaign_revision: number

  page_type: InvitationCampaignAnalyticsPageType

  event_id: string

  session_id: string | null

  anonymous_visitor_id: string | null

  authenticated: boolean
}

export type InvitationCampaignBrowserAnalyticsMetadata =
  InvitationCampaignAnalyticsBaseMetadata & {
    source: 'browser'

    session_id: string

    rendered_campaign_revision?: number
  }

export type InvitationCampaignServerAnalyticsMetadata =
  InvitationCampaignAnalyticsBaseMetadata & {
    source: 'server'

    page_type: 'continuation'

    authenticated: true
  }

export type InvitationCampaignAnalyticsMetadata =
  | InvitationCampaignBrowserAnalyticsMetadata
  | InvitationCampaignServerAnalyticsMetadata

/* =========================================================
 * Existing user_impressions logging contracts
 * ======================================================= */

export type InvitationCampaignBrowserAnalyticsRecord = {
  impression_type: InvitationCampaignBrowserEvent

  user_id: string | null

  metadata: InvitationCampaignBrowserAnalyticsMetadata
}

export type InvitationCampaignAuthCompletedAnalyticsRecord = {
  impression_type: 'invitation_campaign_auth_completed'

  user_id: string

  metadata: InvitationCampaignServerAnalyticsMetadata
}

export type InvitationCampaignAcceptedAnalyticsRecord = {
  impression_type: 'invitation_campaign_accepted'

  user_id: string

  metadata: InvitationCampaignServerAnalyticsMetadata & {
    // Authoritative successful claim ID. Use a stable,
    // server-assigned event ID for retries of the same claim.
    claim_id: string
  }
}

export type InvitationCampaignServerAnalyticsRecord =
  | InvitationCampaignAuthCompletedAnalyticsRecord
  | InvitationCampaignAcceptedAnalyticsRecord

export type InvitationCampaignAnalyticsRecord =
  | InvitationCampaignBrowserAnalyticsRecord
  | InvitationCampaignServerAnalyticsRecord