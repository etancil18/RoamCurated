// lib/invitations/schemas.ts

import { z } from 'zod'

import {
  INVITATION_STATUSES,
  INVITATION_EFFECTIVE_STATUSES,
  INVITATION_LIFECYCLE_OPERATIONS,
  INVITATION_LIFECYCLE_EVENT_TYPES,
  INVITATION_DRAFT_OUTCOMES,
  INVITATION_CLAIM_OUTCOMES,
  INVITATION_DEFAULTS,
  INVITATION_FIELD_LIMITS,
  INVITATION_COLLECTION_LIMITS,
  INVITATION_CREDENTIAL_CONFIG,
  INVITATION_VALIDATION_PATTERNS,
  INVITATION_CONTEXT_CONFIG,
  INVITATION_ADMIN_LIMITS,
} from './constants'

/* =========================================================
 * Primitive validation
 * ======================================================= */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/

const NULL_CHARACTER_PATTERN = /\u0000/

const CONTROL_CHARACTER_PATTERN =
  /[\u0000-\u001f\u007f]/

const EMAIL_PATTERN =
  /^[^\s@]+@[^\s@]+$/

const MAX_DATABASE_INTEGER = 2_147_483_647

const MAX_ADMIN_PAGE = 10_000

const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER

export const invitationIdSchema = z
  .string()
  .regex(UUID_PATTERN, 'Invalid invitation identifier.')

export const invitationUserIdSchema = z
  .string()
  .regex(UUID_PATTERN, 'Invalid account identifier.')

export const invitationCollectionIdSchema = z
  .string()
  .regex(UUID_PATTERN, 'Invalid Collection identifier.')

export const invitationVenueIdSchema = z
  .string()
  .regex(UUID_PATTERN, 'Invalid venue identifier.')

export const invitationLifecycleEventIdSchema = z
  .string()
  .regex(UUID_PATTERN, 'Invalid lifecycle event identifier.')

const normalizedUuidSchema = z
  .string()
  .trim()
  .regex(UUID_PATTERN, 'Invalid identifier.')
  .transform((value) => value.toLowerCase())

const nonNegativeIntegerSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_SAFE_INTEGER)

const positiveIntegerSchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_SAFE_INTEGER)

export const invitationCredentialVersionSchema = z
  .number()
  .int()
  .min(INVITATION_CREDENTIAL_CONFIG.initialVersion)
  .max(INVITATION_CREDENTIAL_CONFIG.maxVersion)

export const issuedInvitationCredentialVersionSchema = z
  .number()
  .int()
  .min(INVITATION_CREDENTIAL_CONFIG.firstIssuedVersion)
  .max(INVITATION_CREDENTIAL_CONFIG.maxVersion)

/* =========================================================
 * Timestamp validation
 *
 * Preserve the original PostgreSQL timestamp string,
 * including microsecond precision.
 * ======================================================= */

type ParsedTimestamp = {
  milliseconds: number
  remainingMicroseconds: number
}

function isLeapYear(year: number): boolean {
  return (
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0)
  )
}

function getDaysInMonth(
  year: number,
  month: number
): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28

    case 4:
    case 6:
    case 9:
    case 11:
      return 30

    default:
      return 31
  }
}

function parseTimestamp(
  value: string
): ParsedTimestamp | null {
  const match = TIMESTAMP_PATTERN.exec(value)

  if (!match) {
    return null
  }

  const [
    ,
    rawYear,
    rawMonth,
    rawDay,
    rawHour,
    rawMinute,
    rawSecond,
    rawFraction,
    rawTimezone,
  ] = match

  const year = Number(rawYear)
  const month = Number(rawMonth)
  const day = Number(rawDay)
  const hour = Number(rawHour)
  const minute = Number(rawMinute)
  const second = Number(rawSecond)

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > getDaysInMonth(year, month) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null
  }

  const fraction = (rawFraction ?? '')
    .padEnd(6, '0')

  let timezone = rawTimezone

  if (timezone !== 'Z') {
    const sign = timezone.charAt(0)

    const digits = timezone
      .slice(1)
      .replace(':', '')

    const timezoneHour = Number(
      digits.slice(0, 2)
    )

    const timezoneMinute =
      digits.length === 4
        ? Number(digits.slice(2, 4))
        : 0

    if (
      timezoneHour > 23 ||
      timezoneMinute > 59
    ) {
      return null
    }

    timezone = `${sign}${String(
      timezoneHour
    ).padStart(2, '0')}:${String(
      timezoneMinute
    ).padStart(2, '0')}`
  }

  const normalized =

    `${rawYear}-${rawMonth}-${rawDay}` +

    `T${rawHour}:${rawMinute}:${rawSecond}` +

    `.${fraction.slice(0, 3)}` +

    timezone

  const milliseconds = Date.parse(normalized)

  if (!Number.isFinite(milliseconds)) {
    return null
  }

  return {
    milliseconds,

    remainingMicroseconds: Number(
      fraction.slice(3, 6)
    ),
  }
}

export const invitationTimestampSchema = z
  .string()
  .max(40)
  .refine(
    (value) => parseTimestamp(value) !== null,
    'Invalid timestamp.'
  )

function compareTimestamps(
  left: string,
  right: string
): number | null {
  const a = parseTimestamp(left)

  const b = parseTimestamp(right)

  if (!a || !b) {
    return null
  }

  if (a.milliseconds < b.milliseconds) {
    return -1
  }

  if (a.milliseconds > b.milliseconds) {
    return 1
  }

  if (
    a.remainingMicroseconds <
    b.remainingMicroseconds
  ) {
    return -1
  }

  if (
    a.remainingMicroseconds >
    b.remainingMicroseconds
  ) {
    return 1
  }

  return 0
}

function timestampIsBefore(
  left: string,
  right: string
): boolean {
  return compareTimestamps(left, right) === -1
}

function timestampIsAtOrAfter(
  left: string,
  right: string
): boolean {
  const comparison = compareTimestamps(
    left,
    right
  )

  return (
    comparison !== null &&
    comparison >= 0
  )
}

/* =========================================================
 * Text validation
 * ======================================================= */

function requiredTextSchema(
  maxLength: number,
  label: string
) {
  return z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(
      maxLength,
      `${label} cannot exceed ${maxLength} characters.`
    )
    .refine(
      (value) =>
        !NULL_CHARACTER_PATTERN.test(value),
      `${label} contains an invalid character.`
    )
}

function nullableTextSchema(
  maxLength: number,
  label: string
) {
  return z
    .string()
    .trim()
    .max(
      maxLength,
      `${label} cannot exceed ${maxLength} characters.`
    )
    .refine(
      (value) =>
        !NULL_CHARACTER_PATTERN.test(value),
      `${label} contains an invalid character.`
    )
    .nullable()
    .transform((value) =>
      value === null || value.length === 0
        ? null
        : value
    )
}

/**
 * Database response validation must not normalize or
 * otherwise modify persisted values.
 */
function storedRequiredTextSchema(
  maxLength: number,
  label: string
) {
  return z
    .string()
    .refine(
      (value) => value.trim().length > 0,
      `${label} is required.`
    )
    .refine(
      (value) =>
        Array.from(value).length <= maxLength,
      `${label} exceeds its supported length.`
    )
    .refine(
      (value) =>
        !NULL_CHARACTER_PATTERN.test(value),
      `${label} contains an invalid character.`
    )
}

function storedNullableTextSchema(
  maxLength: number,
  label: string
) {
  return z
    .string()
    .refine(
      (value) =>
        Array.from(value).length <= maxLength,
      `${label} exceeds its supported length.`
    )
    .refine(
      (value) =>
        !NULL_CHARACTER_PATTERN.test(value),
      `${label} contains an invalid character.`
    )
    .nullable()
}

export const invitationRecipientNameSchema =
  requiredTextSchema(
    INVITATION_FIELD_LIMITS.recipientName,
    'Recipient name'
  )

export const invitationRecipientEmailSchema = z
  .string()
  .trim()
  .min(3, 'A valid recipient email is required.')
  .max(
    INVITATION_FIELD_LIMITS.recipientEmail,
    'Recipient email is too long.'
  )
  .email('A valid recipient email is required.')
  .refine(
    (value) =>
      !CONTROL_CHARACTER_PATTERN.test(value),
    'Recipient email contains invalid characters.'
  )
  .transform((value) => value.toLowerCase())

export const invitationRecipientHandleSchema =
  nullableTextSchema(
    INVITATION_FIELD_LIMITS.recipientHandle,
    'Recipient handle'
  )

export const invitationPersonalNoteSchema =
  requiredTextSchema(
    INVITATION_FIELD_LIMITS.personalNote,
    'Personal correspondence'
  )

export const invitationCreativePremiseSchema =
  requiredTextSchema(
    INVITATION_FIELD_LIMITS.creativePremise,
    'Creative premise'
  )

export const invitationInternalNotesSchema =
  nullableTextSchema(
    INVITATION_FIELD_LIMITS.internalNotes,
    'Internal notes'
  )

export const invitationCollectionTitleSchema =
  requiredTextSchema(
    INVITATION_FIELD_LIMITS.collectionTitle,
    'Collection title'
  )

export const invitationCollectionDescriptionSchema =
  nullableTextSchema(
    INVITATION_FIELD_LIMITS.collectionDescription,
    'Collection description'
  )

export const invitationCollectionCitySchema =
  requiredTextSchema(
    INVITATION_FIELD_LIMITS.collectionCity,
    'Collection city'
  )

export const invitationCollectionCategorySchema =
  nullableTextSchema(
    INVITATION_FIELD_LIMITS.collectionCategory,
    'Collection category'
  )

export const invitationCampaignSourceSchema =
  nullableTextSchema(
    INVITATION_FIELD_LIMITS.campaignSource,
    'Campaign source'
  )

export const invitationCollectionSlugSchema = z
  .string()
  .min(1)
  .max(INVITATION_FIELD_LIMITS.collectionSlug)
  .regex(
    INVITATION_VALIDATION_PATTERNS.collectionSlug,
    'Invalid Collection slug.'
  )

const storedRecipientEmailSchema = z
  .string()
  .min(3)
  .max(INVITATION_FIELD_LIMITS.recipientEmail)
  .regex(
    EMAIL_PATTERN,
    'Invalid stored recipient email.'
  )
  .refine(
    (value) =>
      value === value.trim().toLowerCase(),
    'Stored recipient email is not normalized.'
  )
  .refine(
    (value) =>
      !CONTROL_CHARACTER_PATTERN.test(value),
    'Stored recipient email contains invalid characters.'
  )

/* =========================================================
 * Credential validation
 * ======================================================= */

export const invitationTokenSchema = z
  .string()
  .length(INVITATION_CREDENTIAL_CONFIG.tokenLength)
  .regex(
    INVITATION_VALIDATION_PATTERNS.token,
    'Invalid invitation credential.'
  )

export const invitationTokenHashSchema = z
  .string()
  .length(INVITATION_CREDENTIAL_CONFIG.hashLength)
  .regex(
    INVITATION_VALIDATION_PATTERNS.tokenHash,
    'Invalid invitation credential hash.'
  )

export const generatedInvitationCredentialSchema = z
  .object({
    rawToken: invitationTokenSchema,

    tokenHash: invitationTokenHashSchema,
  })
  .strict()

/* =========================================================
 * Lifecycle vocabulary
 * ======================================================= */

export const invitationStatusSchema = z.enum(
  INVITATION_STATUSES
)

export const invitationEffectiveStatusSchema = z.enum(
  INVITATION_EFFECTIVE_STATUSES
)

export const invitationLifecycleOperationSchema = z.enum(
  INVITATION_LIFECYCLE_OPERATIONS
)

export const invitationLifecycleEventTypeSchema = z.enum(
  INVITATION_LIFECYCLE_EVENT_TYPES
)

export const invitationDraftOutcomeSchema = z.enum(
  INVITATION_DRAFT_OUTCOMES
)

export const invitationClaimOutcomeSchema = z.enum(
  INVITATION_CLAIM_OUTCOMES
)

/* =========================================================
 * Canonical venue selection
 * ======================================================= */

function hasUniqueIdentifiers(
  values: readonly string[]
): boolean {
  return (
    new Set(
      values.map((value) =>
        value.toLowerCase()
      )
    ).size === values.length
  )
}

export const invitationSuggestedVenueIdsSchema = z
  .array(normalizedUuidSchema)
  .max(
    INVITATION_FIELD_LIMITS.suggestedVenues,
    `An invitation can contain at most ${INVITATION_FIELD_LIMITS.suggestedVenues} suggested places.`
  )
  .refine(
    hasUniqueIdentifiers,
    'Suggested places must be unique.'
  )

const storedSuggestedVenueIdsSchema = z
  .array(invitationVenueIdSchema)
  .max(INVITATION_FIELD_LIMITS.suggestedVenues)
  .refine(
    hasUniqueIdentifiers,
    'Stored suggested venue identifiers must be unique.'
  )

const rawVenueCitySchema = z
  .string()
  .refine(
    (value) => value.trim().length > 0,
    'Venue city is unavailable.'
  )
  .refine(
    (value) =>
      !NULL_CHARACTER_PATTERN.test(value),
    'Invalid venue city.'
  )

export const invitationExpectedVenueCitiesSchema = z
  .array(rawVenueCitySchema)
  .max(INVITATION_FIELD_LIMITS.suggestedVenues)

export const validatedInvitationVenueSelectionSchema = z
  .object({
    collectionCity:
      invitationCollectionCitySchema,

    venueIds:
      storedSuggestedVenueIdsSchema,

    expectedVenueCities:
      invitationExpectedVenueCitiesSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.venueIds.length !==
      value.expectedVenueCities.length
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['expectedVenueCities'],

        message:
          'Venue city observations must correspond to the selected venue sequence.',
      })
    }
  })

/* =========================================================
 * Administrative request contracts
 * ======================================================= */

export const invitationDraftInputSchema = z
  .object({
    recipientName:
      invitationRecipientNameSchema,

    recipientEmail:
      invitationRecipientEmailSchema,

    recipientHandle:
      invitationRecipientHandleSchema,

    boundUserId:
      normalizedUuidSchema.nullable(),

    personalNote:
      invitationPersonalNoteSchema,

    creativePremise:
      invitationCreativePremiseSchema,

    internalNotes:
      invitationInternalNotesSchema,

    collectionTitle:
      invitationCollectionTitleSchema,

    collectionDescription:
      invitationCollectionDescriptionSchema,

    collectionCity:
      invitationCollectionCitySchema,

    collectionCategory:
      invitationCollectionCategorySchema,

    suggestedVenueIds:
      invitationSuggestedVenueIdsSchema,

    campaignSource:
      invitationCampaignSourceSchema,
  })
  .strict()

export const createInvitationDraftRequestSchema =
  invitationDraftInputSchema

export const updateInvitationDraftRequestSchema = z
  .object({
    expectedUpdatedAt:
      invitationTimestampSchema,

    draft:
      invitationDraftInputSchema,
  })
  .strict()

export const invitationLifecycleRequestSchema = z
  .object({
    expectedCredentialVersion:
      invitationCredentialVersionSchema,

    expectedUpdatedAt:
      invitationTimestampSchema,
  })
  .strict()

export const issueInvitationRequestSchema = z
  .object({
    expectedCredentialVersion:
      z.literal(
        INVITATION_DEFAULTS.credentialVersion
      ),

    expectedUpdatedAt:
      invitationTimestampSchema,
  })
  .strict()

export const renewInvitationRequestSchema = z
  .object({
    expectedCredentialVersion:
      issuedInvitationCredentialVersionSchema,

    expectedUpdatedAt:
      invitationTimestampSchema,
  })
  .strict()

export const revokeInvitationRequestSchema =
  renewInvitationRequestSchema

export const claimInvitationRequestSchema = z
  .object({
    confirm: z.literal(true),
  })
  .strict()

/* =========================================================
 * Administrative listing and pagination
 * ======================================================= */

export const invitationAdminStatusFilterSchema = z.enum([
  'all',
  ...INVITATION_EFFECTIVE_STATUSES,
])

function parseUnsignedInteger(
  value: unknown
): unknown {
  if (
    typeof value === 'string' &&
    /^(0|[1-9]\d*)$/.test(value)
  ) {
    const parsed = Number(value)

    return Number.isSafeInteger(parsed)
      ? parsed
      : value
  }

  return value
}

export const invitationAdminSearchSchema = z
  .string()
  .trim()
  .max(INVITATION_ADMIN_LIMITS.maxSearchQueryLength)
  .refine(
    (value) =>
      value.length === 0 ||
      value.length >=
        INVITATION_ADMIN_LIMITS.minSearchQueryLength,
    `Search must contain at least ${INVITATION_ADMIN_LIMITS.minSearchQueryLength} characters.`
  )
  .refine(
    (value) =>
      !CONTROL_CHARACTER_PATTERN.test(value),
    'Search contains invalid characters.'
  )
  .nullable()
  .transform((value) =>
    value === null || value === ''
      ? null
      : value
  )

export const invitationAdminListQuerySchema = z
  .object({
    search:
      invitationAdminSearchSchema.default(null),

    status:
      invitationAdminStatusFilterSchema.default(
        'all'
      ),

    page: z
      .preprocess(
        parseUnsignedInteger,
        z
          .number()
          .int()
          .min(1)
          .max(MAX_ADMIN_PAGE)
      )
      .default(1),

    pageSize: z
      .preprocess(
        parseUnsignedInteger,
        z
          .number()
          .int()
          .min(1)
          .max(INVITATION_ADMIN_LIMITS.maxPageSize)
      )
      .default(
        INVITATION_ADMIN_LIMITS.defaultPageSize
      ),
  })
  .strict()

export const invitationAdminPaginationSchema = z
  .object({
    page: z
      .number()
      .int()
      .min(1)
      .max(MAX_ADMIN_PAGE),

    pageSize: z
      .number()
      .int()
      .min(1)
      .max(INVITATION_ADMIN_LIMITS.maxPageSize),

    totalCount:
      nonNegativeIntegerSchema,

    totalPages:
      nonNegativeIntegerSchema,

    hasPreviousPage:
      z.boolean(),

    hasNextPage:
      z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const expectedTotalPages = Math.ceil(
      value.totalCount / value.pageSize
    )

    if (
      value.totalPages !== expectedTotalPages
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['totalPages'],

        message:
          'Pagination totals are inconsistent.',
      })
    }

    if (
      value.hasPreviousPage !==
      (value.page > 1)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['hasPreviousPage'],

        message:
          'Previous-page state is inconsistent.',
      })
    }

    if (
      value.hasNextPage !==
      (value.page < value.totalPages)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['hasNextPage'],

        message:
          'Next-page state is inconsistent.',
      })
    }
  })

/* =========================================================
 * Privileged invitation database records
 * ======================================================= */

const invitationDatabaseBaseShape = {
  id:
    invitationIdSchema,

  created_by:
    invitationUserIdSchema,

  recipient_name:
    storedRequiredTextSchema(
      INVITATION_FIELD_LIMITS.recipientName,
      'Recipient name'
    ),

  recipient_email:
    storedRecipientEmailSchema,

  recipient_handle:
    storedNullableTextSchema(
      INVITATION_FIELD_LIMITS.recipientHandle,
      'Recipient handle'
    ),

  bound_user_id:
    invitationUserIdSchema.nullable(),

  personal_note:
    storedRequiredTextSchema(
      INVITATION_FIELD_LIMITS.personalNote,
      'Personal correspondence'
    ),

  creative_premise:
    storedRequiredTextSchema(
      INVITATION_FIELD_LIMITS.creativePremise,
      'Creative premise'
    ),

  internal_notes:
    storedNullableTextSchema(
      INVITATION_FIELD_LIMITS.internalNotes,
      'Internal notes'
    ),

  collection_title:
    storedRequiredTextSchema(
      INVITATION_FIELD_LIMITS.collectionTitle,
      'Collection title'
    ),

  collection_description:
    storedNullableTextSchema(
      INVITATION_FIELD_LIMITS.collectionDescription,
      'Collection description'
    ),

  collection_city:
    storedRequiredTextSchema(
      INVITATION_FIELD_LIMITS.collectionCity,
      'Collection city'
    ),

  collection_category:
    storedNullableTextSchema(
      INVITATION_FIELD_LIMITS.collectionCategory,
      'Collection category'
    ),

  suggested_venue_ids:
    storedSuggestedVenueIdsSchema,

  campaign_source:
    storedNullableTextSchema(
      INVITATION_FIELD_LIMITS.campaignSource,
      'Campaign source'
    ),

  created_at:
    invitationTimestampSchema,

  updated_at:
    invitationTimestampSchema,
}

const invitationUnclaimedShape = {
  claimed_at:
    z.null(),

  claimed_by:
    z.null(),

  claimed_collection_id:
    z.null(),
}

const invitationUnrevokedShape = {
  revoked_at:
    z.null(),

  revoked_by:
    z.null(),
}

const invitationIssuedCredentialShape = {
  token_hash:
    invitationTokenHashSchema,

  credential_version:
    issuedInvitationCredentialVersionSchema,

  issued_at:
    invitationTimestampSchema,

  expires_at:
    invitationTimestampSchema,
}

const draftInvitationRecordBaseSchema = z
  .object({
    ...invitationDatabaseBaseShape,

    ...invitationUnclaimedShape,

    ...invitationUnrevokedShape,

    status:
      z.literal('draft'),

    token_hash:
      z.null(),

    credential_version:
      z.literal(
        INVITATION_DEFAULTS.credentialVersion
      ),

    issued_at:
      z.null(),

    expires_at:
      z.null(),
  })
  .strict()

const issuedInvitationRecordBaseSchema = z
  .object({
    ...invitationDatabaseBaseShape,

    ...invitationIssuedCredentialShape,

    ...invitationUnclaimedShape,

    ...invitationUnrevokedShape,

    status:
      z.literal('issued'),
  })
  .strict()

const revokedInvitationRecordBaseSchema = z
  .object({
    ...invitationDatabaseBaseShape,

    ...invitationIssuedCredentialShape,

    ...invitationUnclaimedShape,

    status:
      z.literal('revoked'),

    revoked_at:
      invitationTimestampSchema,

    revoked_by:
      invitationUserIdSchema,
  })
  .strict()

const claimedInvitationRecordBaseSchema = z
  .object({
    ...invitationDatabaseBaseShape,

    ...invitationIssuedCredentialShape,

    ...invitationUnrevokedShape,

    status:
      z.literal('claimed'),

    claimed_at:
      invitationTimestampSchema,

    claimed_by:
      invitationUserIdSchema,

    claimed_collection_id:
      invitationCollectionIdSchema,
  })
  .strict()

const invitationRecordBaseSchema =
  z.discriminatedUnion('status', [
    draftInvitationRecordBaseSchema,

    issuedInvitationRecordBaseSchema,

    revokedInvitationRecordBaseSchema,

    claimedInvitationRecordBaseSchema,
  ])

type InvitationRecordValidationInput = z.infer<
  typeof invitationRecordBaseSchema
>

function validateInvitationRecordChronology(
  value: InvitationRecordValidationInput,
  ctx: z.RefinementCtx
): void {
  if (
    !timestampIsAtOrAfter(
      value.updated_at,
      value.created_at
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['updated_at'],

      message:
        'Invitation update precedes its creation.',
    })
  }

  if (value.status === 'draft') {
    return
  }

  if (
    !timestampIsAtOrAfter(
      value.issued_at,
      value.created_at
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['issued_at'],

      message:
        'Invitation issuance precedes its creation.',
    })
  }

  if (
    !timestampIsBefore(
      value.issued_at,
      value.expires_at
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['expires_at'],

      message:
        'Invitation expiration must follow issuance.',
    })
  }

  if (
    !timestampIsAtOrAfter(
      value.updated_at,
      value.issued_at
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['updated_at'],

      message:
        'Invitation update precedes issuance.',
    })
  }

  if (value.status === 'revoked') {
    if (
      !timestampIsAtOrAfter(
        value.revoked_at,
        value.issued_at
      ) ||
      !timestampIsAtOrAfter(
        value.updated_at,
        value.revoked_at
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['revoked_at'],

        message:
          'Invalid invitation revocation chronology.',
      })
    }
  }

  if (value.status === 'claimed') {
    if (
      !timestampIsAtOrAfter(
        value.claimed_at,
        value.issued_at
      ) ||
      !timestampIsBefore(
        value.claimed_at,
        value.expires_at
      ) ||
      !timestampIsAtOrAfter(
        value.updated_at,
        value.claimed_at
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimed_at'],

        message:
          'Invalid invitation claim chronology.',
      })
    }

    if (
      value.bound_user_id !== null &&
      value.bound_user_id.toLowerCase() !==
        value.claimed_by.toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimed_by'],

        message:
          'Claimed recipient differs from the bound account.',
      })
    }
  }
}

export const invitationRecordSchema =
  invitationRecordBaseSchema.superRefine(
    validateInvitationRecordChronology
  )

export const invitationDatabaseRowSchema =
  invitationRecordSchema

export const draftInvitationRecordSchema =
  draftInvitationRecordBaseSchema.superRefine(
    validateInvitationRecordChronology
  )

export const issuedInvitationRecordSchema =
  issuedInvitationRecordBaseSchema.superRefine(
    validateInvitationRecordChronology
  )

export const revokedInvitationRecordSchema =
  revokedInvitationRecordBaseSchema.superRefine(
    validateInvitationRecordChronology
  )

export const claimedInvitationRecordSchema =
  claimedInvitationRecordBaseSchema.superRefine(
    validateInvitationRecordChronology
  )

export const resolvableInvitationRecordSchema = z
  .discriminatedUnion('status', [
    issuedInvitationRecordBaseSchema,

    claimedInvitationRecordBaseSchema,
  ])
  .superRefine(
    validateInvitationRecordChronology
  )

/* =========================================================
 * Authoritative lifecycle event records
 * ======================================================= */

const invitationLifecycleEventDatabaseBaseSchema = z
  .object({
    id:
      invitationLifecycleEventIdSchema,

    invitation_id:
      invitationIdSchema,

    event_type:
      invitationLifecycleEventTypeSchema,

    actor_user_id:
      invitationUserIdSchema,

    credential_version:
      issuedInvitationCredentialVersionSchema,

    previous_status:
      invitationStatusSchema,

    resulting_status:
      invitationStatusSchema,

    issued_at:
      invitationTimestampSchema,

    expires_at:
      invitationTimestampSchema,

    occurred_at:
      invitationTimestampSchema,
  })
  .strict()

export const invitationLifecycleEventDatabaseRowSchema =
  invitationLifecycleEventDatabaseBaseSchema
    .superRefine((value, ctx) => {
      if (
        !timestampIsBefore(
          value.issued_at,
          value.expires_at
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['expires_at'],

          message:
            'Lifecycle expiration must follow issuance.',
        })
      }

      if (
        !timestampIsAtOrAfter(
          value.occurred_at,
          value.issued_at
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['occurred_at'],

          message:
            'Lifecycle event precedes issuance.',
        })
      }

      let validTransition = false

      switch (value.event_type) {
        case 'issued':
          validTransition =
            value.previous_status === 'draft' &&
            value.resulting_status === 'issued' &&
            value.credential_version === 1

          break

        case 'renewed':
        case 'credential_rotated':
          validTransition =
            value.previous_status === 'issued' &&
            value.resulting_status === 'issued' &&
            value.credential_version >= 2

          break

        case 'revoked':
          validTransition =
            value.previous_status === 'issued' &&
            value.resulting_status === 'revoked'

          break

        case 'claimed':
          validTransition =
            value.previous_status === 'issued' &&
            value.resulting_status === 'claimed' &&
            timestampIsBefore(
              value.occurred_at,
              value.expires_at
            )

          break
      }

      if (!validTransition) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['event_type'],

          message:
            'Invalid invitation lifecycle transition.',
        })
      }
    })

/* =========================================================
 * Trusted administrative command contracts
 * ======================================================= */

export const saveInvitationDraftCommandSchema =
  z.discriminatedUnion('operation', [
    z
      .object({
        operation:
          z.literal('create'),

        actorUserId:
          invitationUserIdSchema,

        invitationId:
          z.null(),

        expectedUpdatedAt:
          z.null(),

        draft:
          invitationDraftInputSchema,
      })
      .strict(),

    z
      .object({
        operation:
          z.literal('update'),

        actorUserId:
          invitationUserIdSchema,

        invitationId:
          invitationIdSchema,

        expectedUpdatedAt:
          invitationTimestampSchema,

        draft:
          invitationDraftInputSchema,
      })
      .strict(),
  ])

const invitationLifecycleCommandBaseShape = {
  invitationId:
    invitationIdSchema,

  actorUserId:
    invitationUserIdSchema,

  expectedUpdatedAt:
    invitationTimestampSchema,
}

export const invitationLifecycleCommandSchema =
  z.discriminatedUnion('operation', [
    z
      .object({
        ...invitationLifecycleCommandBaseShape,

        operation:
          z.literal('issue'),

        expectedCredentialVersion:
          z.literal(0),

        newTokenHash:
          invitationTokenHashSchema,
      })
      .strict(),

    z
      .object({
        ...invitationLifecycleCommandBaseShape,

        operation:
          z.literal('rotate'),

        expectedCredentialVersion:
          issuedInvitationCredentialVersionSchema,

        newTokenHash:
          invitationTokenHashSchema,
      })
      .strict(),

    z
      .object({
        ...invitationLifecycleCommandBaseShape,

        operation:
          z.literal('revoke'),

        expectedCredentialVersion:
          issuedInvitationCredentialVersionSchema,

        newTokenHash:
          z.null(),
      })
      .strict(),
  ])

/* =========================================================
 * Restricted database RPC arguments
 * ======================================================= */

export const saveInvitationDraftRpcArgsSchema = z
  .object({
    p_actor_user_id:
      invitationUserIdSchema,

    p_invitation_id:
      invitationIdSchema.nullable(),

    p_expected_updated_at:
      invitationTimestampSchema.nullable(),

    p_recipient_name:
      invitationRecipientNameSchema,

    p_recipient_email:
      invitationRecipientEmailSchema,

    p_recipient_handle:
      invitationRecipientHandleSchema,

    p_bound_user_id:
      normalizedUuidSchema.nullable(),

    p_personal_note:
      invitationPersonalNoteSchema,

    p_creative_premise:
      invitationCreativePremiseSchema,

    p_internal_notes:
      invitationInternalNotesSchema,

    p_collection_title:
      invitationCollectionTitleSchema,

    p_collection_description:
      invitationCollectionDescriptionSchema,

    p_collection_city:
      invitationCollectionCitySchema,

    p_collection_category:
      invitationCollectionCategorySchema,

    p_suggested_venue_ids:
      invitationSuggestedVenueIdsSchema,

    p_campaign_source:
      invitationCampaignSourceSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.p_invitation_id === null &&
      value.p_expected_updated_at !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['p_expected_updated_at'],

        message:
          'New invitations cannot specify an existing state timestamp.',
      })
    }

    if (
      value.p_invitation_id !== null &&
      value.p_expected_updated_at === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['p_expected_updated_at'],

        message:
          'Expected draft state is required.',
      })
    }
  })

export const transitionInvitationRpcArgsSchema = z
  .object({
    p_invitation_id:
      invitationIdSchema,

    p_actor_user_id:
      invitationUserIdSchema,

    p_operation:
      invitationLifecycleOperationSchema,

    p_expected_credential_version:
      invitationCredentialVersionSchema,

    p_expected_updated_at:
      invitationTimestampSchema,

    p_new_token_hash:
      invitationTokenHashSchema.nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.p_operation === 'issue') {
      if (
        value.p_expected_credential_version !== 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: [
            'p_expected_credential_version',
          ],

          message:
            'Issuance requires an unissued draft.',
        })
      }
    } else if (
      value.p_expected_credential_version < 1
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: [
          'p_expected_credential_version',
        ],

        message:
          'An issued credential version is required.',
      })
    }

    if (value.p_operation === 'revoke') {
      if (value.p_new_token_hash !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['p_new_token_hash'],

          message:
            'Revocation cannot include a replacement credential.',
        })
      }
    } else if (
      value.p_new_token_hash === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['p_new_token_hash'],

        message:
          'A replacement credential is required.',
      })
    }

    if (
      value.p_operation === 'rotate' &&
      value.p_expected_credential_version >=
        INVITATION_CREDENTIAL_CONFIG.maxVersion
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: [
          'p_expected_credential_version',
        ],

        message:
          'Invitation credential version limit reached.',
      })
    }
  })

const legalPolicyVersionSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value === value.trim() &&
      !CONTROL_CHARACTER_PATTERN.test(value),
    'Invalid legal policy version.'
  )

export const invitationLegalConfigurationSchema = z
  .object({
    rolloutCutoff:
      invitationTimestampSchema,

    termsVersion:
      legalPolicyVersionSchema,

    guidelinesVersion:
      legalPolicyVersionSchema,
  })
  .strict()

export const claimInvitationRpcArgsSchema = z
  .object({
    p_invitation_id:
      invitationIdSchema,

    p_recipient_user_id:
      invitationUserIdSchema,

    p_token_hash:
      invitationTokenHashSchema,

    p_credential_version:
      issuedInvitationCredentialVersionSchema,

    p_legal_rollout_cutoff:
      invitationTimestampSchema,

    p_terms_version:
      legalPolicyVersionSchema,

    p_guidelines_version:
      legalPolicyVersionSchema,

    p_collection_slug_base:
      invitationCollectionSlugSchema,

    p_expected_venue_cities:
      invitationExpectedVenueCitiesSchema,
  })
  .strict()

export const claimInvitationCommandSchema = z
  .object({
    invitationId:
      invitationIdSchema,

    recipientUserId:
      invitationUserIdSchema,

    tokenHash:
      invitationTokenHashSchema,

    credentialVersion:
      issuedInvitationCredentialVersionSchema,

    legalConfiguration:
      invitationLegalConfigurationSchema,

    collectionSlugBase:
      invitationCollectionSlugSchema,

    expectedVenueCities:
      invitationExpectedVenueCitiesSchema,
  })
  .strict()

/* =========================================================
 * Restricted database RPC results
 * ======================================================= */

export const saveInvitationDraftRpcResultSchema = z
  .object({
    invitationId:
      invitationIdSchema,

    status:
      z.literal('draft'),

    outcome:
      invitationDraftOutcomeSchema,

    credentialVersion:
      z.literal(0),

    createdAt:
      invitationTimestampSchema,

    updatedAt:
      invitationTimestampSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      !timestampIsAtOrAfter(
        value.updatedAt,
        value.createdAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['updatedAt'],

        message:
          'Invalid draft result chronology.',
      })
    }
  })

const invitationLifecycleRpcResultBaseShape = {
  invitationId:
    invitationIdSchema,

  credentialVersion:
    issuedInvitationCredentialVersionSchema,

  issuedAt:
    invitationTimestampSchema,

  expiresAt:
    invitationTimestampSchema,

  updatedAt:
    invitationTimestampSchema,
}

const issueInvitationRpcResultBaseSchema = z
  .object({
    ...invitationLifecycleRpcResultBaseShape,

    status:
      z.literal('issued'),

    eventType:
      z.literal('issued'),

    credentialVersion:
      z.literal(1),

    revokedAt:
      z.null(),
  })
  .strict()

const renewedInvitationRpcResultBaseSchema = z
  .object({
    ...invitationLifecycleRpcResultBaseShape,

    status:
      z.literal('issued'),

    eventType:
      z.literal('renewed'),

    credentialVersion: z
      .number()
      .int()
      .min(2)
      .max(
        INVITATION_CREDENTIAL_CONFIG.maxVersion
      ),

    revokedAt:
      z.null(),
  })
  .strict()

const rotatedInvitationRpcResultBaseSchema =
  renewedInvitationRpcResultBaseSchema.extend({
    eventType:
      z.literal('credential_rotated'),
  })

const revokeInvitationRpcResultBaseSchema = z
  .object({
    ...invitationLifecycleRpcResultBaseShape,

    status:
      z.literal('revoked'),

    eventType:
      z.literal('revoked'),

    revokedAt:
      invitationTimestampSchema,
  })
  .strict()

const transitionInvitationRpcResultBaseSchema =
  z.discriminatedUnion('eventType', [
    issueInvitationRpcResultBaseSchema,

    renewedInvitationRpcResultBaseSchema,

    rotatedInvitationRpcResultBaseSchema,

    revokeInvitationRpcResultBaseSchema,
  ])

type LifecycleRpcResultValidationInput =
  z.infer<
    typeof transitionInvitationRpcResultBaseSchema
  >

function validateLifecycleRpcResultChronology(
  value: LifecycleRpcResultValidationInput,
  ctx: z.RefinementCtx
): void {
  if (
    !timestampIsBefore(
      value.issuedAt,
      value.expiresAt
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['expiresAt'],

      message:
        'Invalid invitation expiration.',
    })
  }

  if (
    !timestampIsAtOrAfter(
      value.updatedAt,
      value.issuedAt
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['updatedAt'],

      message:
        'Invalid invitation update chronology.',
    })
  }

  if (value.eventType === 'revoked') {
    if (
      !timestampIsAtOrAfter(
        value.revokedAt,
        value.issuedAt
      ) ||
      !timestampIsAtOrAfter(
        value.updatedAt,
        value.revokedAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['revokedAt'],

        message:
          'Invalid invitation revocation chronology.',
      })
    }
  }
}

export const issueInvitationRpcResultSchema =
  issueInvitationRpcResultBaseSchema.superRefine(
    validateLifecycleRpcResultChronology
  )

export const renewInvitationRpcResultSchema = z
  .discriminatedUnion('eventType', [
    renewedInvitationRpcResultBaseSchema,

    rotatedInvitationRpcResultBaseSchema,
  ])
  .superRefine(
    validateLifecycleRpcResultChronology
  )

export const revokeInvitationRpcResultSchema =
  revokeInvitationRpcResultBaseSchema.superRefine(
    validateLifecycleRpcResultChronology
  )

export const transitionInvitationRpcResultSchema =
  transitionInvitationRpcResultBaseSchema
    .superRefine(
      validateLifecycleRpcResultChronology
    )

const invitationClaimRpcResultBaseShape = {
  invitationId:
    invitationIdSchema,

  status:
    z.literal('claimed'),

  claimedAt:
    invitationTimestampSchema,
}

const claimedInvitationRpcResultSchema = z
  .object({
    ...invitationClaimRpcResultBaseShape,

    outcome:
      z.literal('claimed'),

    collectionId:
      invitationCollectionIdSchema,

    collectionSlug:
      invitationCollectionSlugSchema,
  })
  .strict()

const alreadyClaimedInvitationRpcResultSchema =
  claimedInvitationRpcResultSchema.extend({
    outcome:
      z.literal('already_claimed'),
  })

export const missingInvitationCollectionRpcResultSchema = z
  .object({
    ...invitationClaimRpcResultBaseShape,

    outcome:
      z.literal('claimed_collection_missing'),

    collectionId:
      z.null(),
  })
  .strict()

export const successfulInvitationClaimRpcResultSchema =
  z.discriminatedUnion('outcome', [
    claimedInvitationRpcResultSchema,

    alreadyClaimedInvitationRpcResultSchema,
  ])

export const claimInvitationRpcResultSchema =
  z.discriminatedUnion('outcome', [
    claimedInvitationRpcResultSchema,

    alreadyClaimedInvitationRpcResultSchema,

    missingInvitationCollectionRpcResultSchema,
  ])

/* =========================================================
 * Public URL and internal route validation
 * ======================================================= */

const HTTP_URL_PATTERN = /^https?:\/\//i

function isSafeHttpUrl(
  value: string
): boolean {
  if (
    value !== value.trim() ||
    !HTTP_URL_PATTERN.test(value) ||
    CONTROL_CHARACTER_PATTERN.test(value) ||
    value.includes('\\')
  ) {
    return false
  }

  try {
    const url = new URL(value)

    return (
      (
        url.protocol === 'https:' ||
        url.protocol === 'http:'
      ) &&
      url.hostname.length > 0 &&
      url.username === '' &&
      url.password === ''
    )
  } catch {
    return false
  }
}

export const invitationHttpUrlSchema = z
  .string()
  .max(4096)
  .refine(
    isSafeHttpUrl,
    'Invalid HTTP URL.'
  )

export const invitationInternalPathSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => {
    if (
      !value.startsWith('/') ||
      value.startsWith('//') ||
      value.includes('\\') ||
      CONTROL_CHARACTER_PATTERN.test(value)
    ) {
      return false
    }

    try {
      const origin =
        'https://roam-internal.invalid'

      const parsed = new URL(value, origin)

      if (
        parsed.origin !== origin ||
        parsed.pathname.startsWith('//')
      ) {
        return false
      }

      const decodedPathname = decodeURIComponent(
        parsed.pathname
      )

      return (
        !decodedPathname.startsWith('//') &&
        !decodedPathname.includes('\\') &&
        !CONTROL_CHARACTER_PATTERN.test(
          decodedPathname
        )
      )
    } catch {
      return false
    }
  }, 'Invalid internal Roam path.')

const invitationDeliveryUrlSchema =
  invitationHttpUrlSchema.refine((value) => {
    try {
      const url = new URL(value)

      if (
        url.search !== '' ||
        url.hash !== ''
      ) {
        return false
      }

      const match =
        /^\/invitations\/([A-Za-z0-9_-]{43})$/
          .exec(url.pathname)

      return (
        match !== null &&
        invitationTokenSchema.safeParse(
          match[1]
        ).success
      )
    } catch {
      return false
    }
  }, 'Invalid private invitation URL.')

/* =========================================================
 * Existing administrative search projections
 * ======================================================= */

export const invitationAdminVenueSearchResultSchema = z
  .object({
    id:
      invitationVenueIdSchema,

    name:
      storedRequiredTextSchema(
        500,
        'Venue name'
      ),

    city:
      z.string().nullable(),

    matched_on:
      z.string().nullable(),
  })
  .strict()

export const invitationAdminVenueSearchResponseSchema = z
  .object({
    venues: z
      .array(
        invitationAdminVenueSearchResultSchema
      )
      .max(
        INVITATION_ADMIN_LIMITS.venueSearchMaxLimit
      ),
  })
  .strict()

export const invitationAdminUserSearchResultSchema = z
  .object({
    id:
      invitationUserIdSchema,

    email: z
      .string()
      .max(
        INVITATION_FIELD_LIMITS.recipientEmail
      )
      .nullable(),

    fullName:
      z.string().nullable(),
  })
  .strict()

export const invitationAdminUserSearchResponseSchema = z
  .object({
    users: z
      .array(
        invitationAdminUserSearchResultSchema
      )
      .max(12),
  })
  .strict()

export const invitationVenueValidationRecordSchema = z
  .object({
    id:
      invitationVenueIdSchema,

    city:
      z.string().nullable(),

    normalizedCity:
      z.string().nullable(),
  })
  .strict()

/* =========================================================
 * Recipient-safe venue projections
 * ======================================================= */

export const invitationVenuePreviewSchema = z
  .object({
    id:
      invitationVenueIdSchema,

    name:
      storedRequiredTextSchema(
        500,
        'Venue name'
      ),

    city:
      z.string().nullable(),

    category:
      z.string().nullable(),

    description:
      z.string().nullable(),

    coverImageUrl:
      invitationHttpUrlSchema.nullable(),

    position: z
      .number()
      .int()
      .min(0)
      .max(
        INVITATION_FIELD_LIMITS.suggestedVenues - 1
      ),
  })
  .strict()

export const invitationVenuePreviewsSchema = z
  .array(invitationVenuePreviewSchema)
  .max(INVITATION_FIELD_LIMITS.suggestedVenues)
  .superRefine((venues, ctx) => {
    const seenIds = new Set<string>()

    const seenPositions = new Set<number>()

    let previousPosition = -1

    venues.forEach((venue, index) => {
      const id = venue.id.toLowerCase()

      if (seenIds.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: [index, 'id'],

          message:
            'Duplicate suggested venue.',
        })
      }

      if (
        seenPositions.has(venue.position) ||
        venue.position <= previousPosition
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: [index, 'position'],

          message:
            'Suggested venue sequence is inconsistent.',
        })
      }

      seenIds.add(id)

      seenPositions.add(venue.position)

      previousPosition = venue.position
    })
  })

/* =========================================================
 * Administrative response projections
 * ======================================================= */

export const invitationAdminRecipientSchema = z
  .object({
    name:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.recipientName,
        'Recipient name'
      ),

    email:
      storedRecipientEmailSchema,

    handle:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.recipientHandle,
        'Recipient handle'
      ),

    boundUserId:
      invitationUserIdSchema.nullable(),
  })
  .strict()

export const invitationAdminCollectionProposalSchema = z
  .object({
    title:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionTitle,
        'Collection title'
      ),

    description:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.collectionDescription,
        'Collection description'
      ),

    city:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionCity,
        'Collection city'
      ),

    category:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.collectionCategory,
        'Collection category'
      ),

    suggestedVenueIds:
      storedSuggestedVenueIdsSchema,
  })
  .strict()

const invitationAdminLifecycleShape = {
  status:
    invitationStatusSchema,

  effectiveStatus:
    invitationEffectiveStatusSchema,

  credentialVersion:
    invitationCredentialVersionSchema,

  issuedAt:
    invitationTimestampSchema.nullable(),

  expiresAt:
    invitationTimestampSchema.nullable(),

  revokedAt:
    invitationTimestampSchema.nullable(),

  claimedAt:
    invitationTimestampSchema.nullable(),

  claimedCollectionId:
    invitationCollectionIdSchema.nullable(),

  createdAt:
    invitationTimestampSchema,

  updatedAt:
    invitationTimestampSchema,
}

type AdminLifecycleValidationInput = {
  status:
    z.infer<typeof invitationStatusSchema>

  effectiveStatus:
    z.infer<typeof invitationEffectiveStatusSchema>

  credentialVersion: number

  issuedAt: string | null

  expiresAt: string | null

  revokedAt: string | null

  claimedAt: string | null

  claimedCollectionId: string | null

  createdAt: string

  updatedAt: string
}

function validateAdminLifecycleProjection(
  value: AdminLifecycleValidationInput,
  ctx: z.RefinementCtx
): void {
  const effectiveStatusMatches =
    value.status === 'issued'
      ? (
          value.effectiveStatus === 'issued' ||
          value.effectiveStatus === 'expired'
        )
      : value.effectiveStatus === value.status

  if (!effectiveStatusMatches) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['effectiveStatus'],

      message:
        'Effective invitation status is inconsistent.',
    })
  }

  if (
    !timestampIsAtOrAfter(
      value.updatedAt,
      value.createdAt
    )
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['updatedAt'],

      message:
        'Invalid invitation update chronology.',
    })
  }

  if (value.status === 'draft') {
    if (
      value.credentialVersion !== 0 ||
      value.issuedAt !== null ||
      value.expiresAt !== null ||
      value.revokedAt !== null ||
      value.claimedAt !== null ||
      value.claimedCollectionId !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['status'],

        message:
          'Draft contains unexpected lifecycle metadata.',
      })
    }

    return
  }

  if (
    value.credentialVersion < 1 ||
    value.issuedAt === null ||
    value.expiresAt === null
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['credentialVersion'],

      message:
        'Issued credential metadata is incomplete.',
    })
  } else {
    if (
      !timestampIsAtOrAfter(
        value.issuedAt,
        value.createdAt
      ) ||
      !timestampIsBefore(
        value.issuedAt,
        value.expiresAt
      ) ||
      !timestampIsAtOrAfter(
        value.updatedAt,
        value.issuedAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['issuedAt'],

        message:
          'Invalid issuance chronology.',
      })
    }
  }

  if (value.status === 'issued') {
    if (
      value.revokedAt !== null ||
      value.claimedAt !== null ||
      value.claimedCollectionId !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['status'],

        message:
          'Issued invitation contains terminal lifecycle metadata.',
      })
    }
  }

  if (value.status === 'revoked') {
    if (
      value.revokedAt === null ||
      value.claimedAt !== null ||
      value.claimedCollectionId !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['revokedAt'],

        message:
          'Invalid revoked invitation metadata.',
      })
    } else if (
      value.issuedAt === null ||
      !timestampIsAtOrAfter(
        value.revokedAt,
        value.issuedAt
      ) ||
      !timestampIsAtOrAfter(
        value.updatedAt,
        value.revokedAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['revokedAt'],

        message:
          'Invalid revocation chronology.',
      })
    }
  }

  if (value.status === 'claimed') {
    if (
      value.claimedAt === null ||
      value.claimedCollectionId === null ||
      value.revokedAt !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimedAt'],

        message:
          'Invalid claimed invitation metadata.',
      })
    } else if (
      value.issuedAt === null ||
      value.expiresAt === null ||
      !timestampIsAtOrAfter(
        value.claimedAt,
        value.issuedAt
      ) ||
      !timestampIsBefore(
        value.claimedAt,
        value.expiresAt
      ) ||
      !timestampIsAtOrAfter(
        value.updatedAt,
        value.claimedAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimedAt'],

        message:
          'Invalid claim chronology.',
      })
    }
  }
}

export const invitationAdminListItemSchema = z
  .object({
    id:
      invitationIdSchema,

    recipient:
      invitationAdminRecipientSchema,

    collectionTitle:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionTitle,
        'Collection title'
      ),

    collectionCity:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionCity,
        'Collection city'
      ),

    collectionCategory:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.collectionCategory,
        'Collection category'
      ),

    suggestedVenueCount: z
      .number()
      .int()
      .min(0)
      .max(
        INVITATION_FIELD_LIMITS.suggestedVenues
      ),

    campaignSource:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.campaignSource,
        'Campaign source'
      ),

    ...invitationAdminLifecycleShape,
  })
  .strict()
  .superRefine(
    validateAdminLifecycleProjection
  )

export const invitationAdminLifecycleEventSchema = z
  .object({
    id:
      invitationLifecycleEventIdSchema,

    invitationId:
      invitationIdSchema,

    eventType:
      invitationLifecycleEventTypeSchema,

    actorUserId:
      invitationUserIdSchema,

    credentialVersion:
      issuedInvitationCredentialVersionSchema,

    previousStatus:
      invitationStatusSchema,

    resultingStatus:
      invitationStatusSchema,

    issuedAt:
      invitationTimestampSchema,

    expiresAt:
      invitationTimestampSchema,

    occurredAt:
      invitationTimestampSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const result =
      invitationLifecycleEventDatabaseRowSchema
        .safeParse({
          id:
            value.id,

          invitation_id:
            value.invitationId,

          event_type:
            value.eventType,

          actor_user_id:
            value.actorUserId,

          credential_version:
            value.credentialVersion,

          previous_status:
            value.previousStatus,

          resulting_status:
            value.resultingStatus,

          issued_at:
            value.issuedAt,

          expires_at:
            value.expiresAt,

          occurred_at:
            value.occurredAt,
        })

    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['eventType'],

        message:
          'Invalid administrative lifecycle event.',
      })
    }
  })

/* =========================================================
 * Derived native Collection state
 * ======================================================= */

export const invitationCollectionPublicationStatusSchema =
  z.enum([
    'private',

    'public_marked_not_eligible',

    'publicly_eligible',
  ])

const invitationExistingCollectionStateBaseSchema = z
  .object({
    availability:
      z.literal('available'),

    collectionId:
      invitationCollectionIdSchema,

    ownerUserId:
      invitationUserIdSchema,

    title:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionTitle,
        'Collection title'
      ),

    slug:
      invitationCollectionSlugSchema,

    city:
      z.string().nullable(),

    visibility:
      z.enum(['private', 'public']),

    creatorUsername:
      z.string().nullable(),

    creatorModeEnabled:
      z.boolean(),

    creatorProfilePublic:
      z.boolean().nullable(),

    creatorProfileDeleted:
      z.boolean(),

    publicationStatus:
      invitationCollectionPublicationStatusSchema,

    publicCollectionPath:
      invitationInternalPathSchema.nullable(),

    updatedAt:
      invitationTimestampSchema,
  })
  .strict()

type ExistingCollectionStateValidationInput =
  z.infer<
    typeof invitationExistingCollectionStateBaseSchema
  >

function validateCollectionPublicationState(
  value: ExistingCollectionStateValidationInput,
  ctx: z.RefinementCtx
): void {
  const publiclyEligible =
    value.visibility === 'public' &&
    value.creatorModeEnabled &&
    value.creatorProfilePublic !== false &&
    !value.creatorProfileDeleted &&
    typeof value.creatorUsername === 'string' &&
    value.creatorUsername.trim().length > 0

  const expectedStatus =
    value.visibility === 'private'
      ? 'private'
      : publiclyEligible
        ? 'publicly_eligible'
        : 'public_marked_not_eligible'

  if (
    value.publicationStatus !== expectedStatus
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['publicationStatus'],

      message:
        'Collection publication state is inconsistent.',
    })
  }

  if (
    publiclyEligible &&
    value.creatorUsername !== null
  ) {
    const expectedPath =
      `/u/${encodeURIComponent(
        value.creatorUsername
      )}/collections/${encodeURIComponent(
        value.slug
      )}`

    if (
      value.publicCollectionPath !== expectedPath
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['publicCollectionPath'],

        message:
          'Public Collection path is inconsistent.',
      })
    }
  } else if (
    value.publicCollectionPath !== null
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['publicCollectionPath'],

      message:
        'An ineligible Collection cannot expose a public path.',
    })
  }
}

export const invitationExistingCollectionStateSchema =
  invitationExistingCollectionStateBaseSchema
    .superRefine(
      validateCollectionPublicationState
    )

export const invitationMissingCollectionStateSchema = z
  .object({
    availability:
      z.literal('missing'),

    historicalCollectionId:
      invitationCollectionIdSchema,
  })
  .strict()

export const invitationUnknownCollectionStateSchema = z
  .object({
    availability:
      z.literal('unknown'),

    historicalCollectionId:
      invitationCollectionIdSchema,
  })
  .strict()

export const invitationUnclaimedCollectionStateSchema = z
  .object({
    availability:
      z.literal('not_claimed'),
  })
  .strict()

export const invitationAdminCollectionStateSchema =
  z.discriminatedUnion('availability', [
    invitationExistingCollectionStateBaseSchema,

    invitationMissingCollectionStateSchema,

    invitationUnknownCollectionStateSchema,

    invitationUnclaimedCollectionStateSchema,
  ])
  .superRefine((value, ctx) => {
    if (value.availability === 'available') {
      validateCollectionPublicationState(
        value,
        ctx
      )
    }
  })

/* =========================================================
 * Administrative detail
 * ======================================================= */

export const invitationAdminDetailSchema = z
  .object({
    id:
      invitationIdSchema,

    recipient:
      invitationAdminRecipientSchema,

    personalNote:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.personalNote,
        'Personal correspondence'
      ),

    creativePremise:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.creativePremise,
        'Creative premise'
      ),

    internalNotes:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.internalNotes,
        'Internal notes'
      ),

    collection:
      invitationAdminCollectionProposalSchema,

    suggestedVenues:
      invitationVenuePreviewsSchema,

    unavailableSuggestedVenueIds:
      storedSuggestedVenueIdsSchema,

    createdBy:
      invitationUserIdSchema,

    revokedBy:
      invitationUserIdSchema.nullable(),

    claimedBy:
      invitationUserIdSchema.nullable(),

    collectionState:
      invitationAdminCollectionStateSchema,

    campaignSource:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.campaignSource,
        'Campaign source'
      ),

    ...invitationAdminLifecycleShape,
  })
  .strict()
  .superRefine((value, ctx) => {
    validateAdminLifecycleProjection(
      value,
      ctx
    )

    if (
      (value.status === 'revoked') !==
      (value.revokedBy !== null)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['revokedBy'],

        message:
          'Revocation actor is inconsistent.',
      })
    }

    if (
      (value.status === 'claimed') !==
      (value.claimedBy !== null)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimedBy'],

        message:
          'Claim actor is inconsistent.',
      })
    }

    if (
      value.claimedBy !== null &&
      value.recipient.boundUserId !== null &&
      value.claimedBy.toLowerCase() !==
        value.recipient.boundUserId.toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimedBy'],

        message:
          'Claim actor does not match the bound recipient.',
      })
    }

    const expectedIds =
      value.collection.suggestedVenueIds.map(
        (id) => id.toLowerCase()
      )

    const projectedIds = [
      ...value.suggestedVenues.map(
        (venue) => venue.id.toLowerCase()
      ),

      ...value.unavailableSuggestedVenueIds.map(
        (id) => id.toLowerCase()
      ),
    ]

    if (
      !hasUniqueIdentifiers(projectedIds) ||
      projectedIds.length !== expectedIds.length ||
      projectedIds.some(
        (id) => !expectedIds.includes(id)
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['suggestedVenues'],

        message:
          'Suggested venue projections do not match the original selection.',
      })
    }

    value.suggestedVenues.forEach(
      (venue, index) => {
        if (
          expectedIds[venue.position] !==
          venue.id.toLowerCase()
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,

            path: [
              'suggestedVenues',
              index,
              'position',
            ],

            message:
              'Suggested venue position does not match the original selection.',
          })
        }
      }
    )

    const collectionState =
      value.collectionState

    if (value.status !== 'claimed') {
      if (
        collectionState.availability !==
        'not_claimed'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['collectionState'],

          message:
            'Unclaimed invitation cannot have established Collection ownership.',
        })
      }

      return
    }

    if (
      collectionState.availability ===
      'not_claimed'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['collectionState'],

        message:
          'Claimed invitation lacks a Collection state.',
      })

      return
    }

    if (
      collectionState.availability ===
      'available'
    ) {
      if (
        collectionState.collectionId.toLowerCase() !==
          value.claimedCollectionId?.toLowerCase() ||
        collectionState.ownerUserId.toLowerCase() !==
          value.claimedBy?.toLowerCase()
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['collectionState'],

          message:
            'Native Collection ownership does not match the historical claim.',
        })
      }
    } else if (
      collectionState.historicalCollectionId
        .toLowerCase() !==
      value.claimedCollectionId?.toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['collectionState'],

        message:
          'Historical Collection identifier is inconsistent.',
      })
    }
  })

export const invitationAdminListDataSchema = z
  .object({
    invitations: z
      .array(invitationAdminListItemSchema)
      .max(
        INVITATION_ADMIN_LIMITS.maxPageSize
      ),

    pagination:
      invitationAdminPaginationSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.invitations.length >
        value.pagination.pageSize ||
      value.invitations.length >
        value.pagination.totalCount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['invitations'],

        message:
          'Invitation list exceeds its pagination bounds.',
      })
    }

    if (
      !hasUniqueIdentifiers(
        value.invitations.map(
          (invitation) => invitation.id
        )
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['invitations'],

        message:
          'Invitation list contains duplicate records.',
      })
    }
  })

export const invitationAdminDetailDataSchema = z
  .object({
    invitation:
      invitationAdminDetailSchema,

    lifecycleEvents: z
      .array(
        invitationAdminLifecycleEventSchema
      ),
  })
  .strict()
  .superRefine((value, ctx) => {
    const invitationId =
      value.invitation.id.toLowerCase()

    const events =
      value.lifecycleEvents

    if (
      events.some(
        (event) =>
          event.invitationId.toLowerCase() !==
          invitationId
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['lifecycleEvents'],

        message:
          'Lifecycle history belongs to a different invitation.',
      })
    }

    if (
      !hasUniqueIdentifiers(
        events.map((event) => event.id)
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['lifecycleEvents'],

        message:
          'Lifecycle history contains duplicate events.',
      })
    }
  })

/* =========================================================
 * Protected credential delivery
 * ======================================================= */

export const issuedInvitationDeliverySchema = z
  .object({
    invitationId:
      invitationIdSchema,

    invitationUrl:
      invitationDeliveryUrlSchema,

    credentialVersion:
      issuedInvitationCredentialVersionSchema,

    issuedAt:
      invitationTimestampSchema,

    expiresAt:
      invitationTimestampSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      !timestampIsBefore(
        value.issuedAt,
        value.expiresAt
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['expiresAt'],

        message:
          'Invalid invitation delivery expiration.',
      })
    }
  })

/* =========================================================
 * Protected continuation context
 *
 * Structural validation does not authenticate a cookie.
 * Verify its cryptographic authenticity before use.
 * ======================================================= */

const unixTimestampSchema = z
  .number()
  .int()
  .min(0)
  .max(
    Math.floor(
      MAX_SAFE_INTEGER / 1000
    )
  )

export const invitationContinuationContextSchema = z
  .object({
    version:
      z.literal(
        INVITATION_CONTEXT_CONFIG.version
      ),

    invitationId:
      invitationIdSchema,

    credentialVersion:
      issuedInvitationCredentialVersionSchema,

    issuedAt:
      unixTimestampSchema,

    expiresAt:
      unixTimestampSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const duration =
      value.expiresAt - value.issuedAt

    if (
      duration <= 0 ||
      duration >
        INVITATION_CONTEXT_CONFIG.ttlSeconds
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['expiresAt'],

        message:
          'Invalid invitation continuation duration.',
      })
    }
  })

export const invitationContextFailureReasonSchema =
  z.enum([
    'missing',

    'malformed',

    'invalid_authenticity',

    'unsupported_version',

    'expired',
  ])

export const invitationContextReadResultSchema =
  z.discriminatedUnion('ok', [
    z
      .object({
        ok:
          z.literal(true),

        context:
          invitationContinuationContextSchema,
      })
      .strict(),

    z
      .object({
        ok:
          z.literal(false),

        reason:
          invitationContextFailureReasonSchema,
      })
      .strict(),
  ])

export const invitationResolutionFailureReasonSchema =
  z.enum([
    'invalid_credential',

    'not_found',

    'not_issued',

    'expired',

    'revoked',

    'credential_rotated',

    'invalid_context',
  ])

export const invitationResolutionResultSchema =
  z.discriminatedUnion('ok', [
    z
      .object({
        ok:
          z.literal(true),

        invitation:
          resolvableInvitationRecordSchema,
      })
      .strict(),

    z
      .object({
        ok:
          z.literal(false),

        reason:
          invitationResolutionFailureReasonSchema,
      })
      .strict(),
  ])

/* =========================================================
 * Recipient-safe correspondence
 * ======================================================= */

export const invitationRecipientCollectionProposalSchema = z
  .object({
    title:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionTitle,
        'Collection title'
      ),

    description:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.collectionDescription,
        'Collection description'
      ),

    city:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.collectionCity,
        'Collection city'
      ),

    category:
      storedNullableTextSchema(
        INVITATION_FIELD_LIMITS.collectionCategory,
        'Collection category'
      ),

    suggestedVenues:
      invitationVenuePreviewsSchema,
  })
  .strict()

export const invitationRecipientPreviewSchema = z
  .object({
    recipientName:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.recipientName,
        'Recipient name'
      ),

    personalNote:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.personalNote,
        'Personal correspondence'
      ),

    creativePremise:
      storedRequiredTextSchema(
        INVITATION_FIELD_LIMITS.creativePremise,
        'Creative premise'
      ),

    collection:
      invitationRecipientCollectionProposalSchema,

    expiresAt:
      invitationTimestampSchema,
  })
  .strict()

/* =========================================================
 * Authenticated recipient and legal eligibility
 * ======================================================= */

export const invitationAuthenticatedRecipientSchema = z
  .object({
    userId:
      invitationUserIdSchema,

    email:
      storedRecipientEmailSchema,

    createdAt:
      invitationTimestampSchema,

    emailConfirmed:
      z.boolean(),
  })
  .strict()

const verifiedInvitationRecipientSchema =
  invitationAuthenticatedRecipientSchema.extend({
    emailConfirmed:
      z.literal(true),
  })

const invitationGrandfatheredLegalSchema = z
  .object({
    status:
      z.literal('grandfathered'),

    eligible:
      z.literal(true),

    acceptanceRequired:
      z.literal(false),

    grandfathered:
      z.literal(true),
  })
  .strict()

const invitationAcceptedLegalSchema = z
  .object({
    status:
      z.literal('accepted'),

    eligible:
      z.literal(true),

    acceptanceRequired:
      z.literal(false),

    grandfathered:
      z.literal(false),
  })
  .strict()

const invitationRequiredLegalSchema = z
  .object({
    status:
      z.literal('acceptance_required'),

    eligible:
      z.literal(false),

    acceptanceRequired:
      z.literal(true),

    grandfathered:
      z.literal(false),
  })
  .strict()

export const invitationLegalEligibilitySchema =
  z.discriminatedUnion('status', [
    invitationGrandfatheredLegalSchema,

    invitationAcceptedLegalSchema,

    invitationRequiredLegalSchema,
  ])

const eligibleInvitationLegalSchema =
  z.discriminatedUnion('status', [
    invitationGrandfatheredLegalSchema,

    invitationAcceptedLegalSchema,
  ])

export const invitationRecipientIneligibilityReasonSchema =
  z.enum([
    'email_unconfirmed',

    'recipient_mismatch',

    'bound_account_mismatch',

    'account_unavailable',

    'profile_deleted',
  ])

export const invitationRecipientEligibilitySchema =
  z.discriminatedUnion('status', [
    z
      .object({
        status:
          z.literal(
            'authentication_required'
          ),
      })
      .strict(),

    z
      .object({
        status:
          z.literal('ineligible'),

        reason:
          invitationRecipientIneligibilityReasonSchema,
      })
      .strict(),

    z
      .object({
        status:
          z.literal(
            'legal_acceptance_required'
          ),

        recipient:
          verifiedInvitationRecipientSchema,
      })
      .strict(),

    z
      .object({
        status:
          z.literal('eligible'),

        recipient:
          verifiedInvitationRecipientSchema,

        legal:
          eligibleInvitationLegalSchema,
      })
      .strict(),
  ])

/* =========================================================
 * Recipient claim response
 * ======================================================= */

const invitationClaimSuccessBaseSchema = z
  .object({
    outcome:
      z.literal('claimed'),

    collectionId:
      invitationCollectionIdSchema,

    collectionSlug:
      invitationCollectionSlugSchema,

    collectionEditorPath:
      invitationInternalPathSchema,

    claimedAt:
      invitationTimestampSchema,
  })
  .strict()

const invitationClaimRecoveredBaseSchema =
  invitationClaimSuccessBaseSchema.extend({
    outcome:
      z.literal('already_claimed'),
  })

export const invitationClaimMissingCollectionDataSchema = z
  .object({
    outcome:
      z.literal('claimed_collection_missing'),

    collectionId:
      z.null(),

    collectionEditorPath:
      z.null(),

    claimedAt:
      invitationTimestampSchema,
  })
  .strict()

function validateCollectionEditorPath(
  collectionId: string,
  path: string,
  ctx: z.RefinementCtx
): void {
  const expectedPath =
    `/profile/creator/collections/${encodeURIComponent(
      collectionId
    )}`

  if (path !== expectedPath) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['collectionEditorPath'],

      message:
        'Collection editor destination is inconsistent.',
    })
  }
}

export const invitationClaimSuccessDataSchema =
  z.discriminatedUnion('outcome', [
    invitationClaimSuccessBaseSchema,

    invitationClaimRecoveredBaseSchema,
  ])
  .superRefine((value, ctx) => {
    validateCollectionEditorPath(
      value.collectionId,

      value.collectionEditorPath,

      ctx
    )
  })

export const invitationClaimDataSchema =
  z.discriminatedUnion('outcome', [
    invitationClaimSuccessBaseSchema,

    invitationClaimRecoveredBaseSchema,

    invitationClaimMissingCollectionDataSchema,
  ])
  .superRefine((value, ctx) => {
    if (
      value.outcome !==
      'claimed_collection_missing'
    ) {
      validateCollectionEditorPath(
        value.collectionId,

        value.collectionEditorPath,

        ctx
      )
    }
  })

/* =========================================================
 * Recipient continuation presentation
 * ======================================================= */

export const invitationRecipientUnavailableReasonSchema =
  z.enum([
    'invitation_unavailable',

    'context_expired',

    'recipient_mismatch',

    'account_unavailable',

    'inventory_unavailable',

    'temporarily_unavailable',
  ])

const invitationLegalContinuationPathSchema =
  invitationInternalPathSchema.refine(
    (value) =>
      value ===
      `/auth/accept-terms?next=${encodeURIComponent(
        '/invitations/continue'
      )}`,
    'Invalid legal continuation destination.'
  )

export const invitationRecipientPageStateSchema =
  z.discriminatedUnion('state', [
    z
      .object({
        state:
          z.literal('correspondence'),

        preview:
          invitationRecipientPreviewSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'authentication_required'
          ),

        preview:
          invitationRecipientPreviewSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'email_confirmation_required'
          ),
      })
      .strict(),

    z
      .object({
        state:
          z.literal('identity_mismatch'),
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'legal_acceptance_required'
          ),

        continuationPath:
          invitationLegalContinuationPathSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal('ready_to_claim'),

        preview:
          invitationRecipientPreviewSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal('already_claimed'),

        collectionId:
          invitationCollectionIdSchema,

        collectionEditorPath:
          invitationInternalPathSchema,

        claimedAt:
          invitationTimestampSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'claimed_collection_missing'
          ),

        claimedAt:
          invitationTimestampSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal('unavailable'),

        reason:
          invitationRecipientUnavailableReasonSchema,
      })
      .strict(),
  ])
  .superRefine((value, ctx) => {
    if (value.state === 'already_claimed') {
      validateCollectionEditorPath(
        value.collectionId,

        value.collectionEditorPath,

        ctx
      )
    }
  })

/* =========================================================
 * Application error contracts
 * ======================================================= */

export const invitationErrorCodeSchema = z.enum([
  'invalid_request',

  'validation_failed',

  'unsupported_method',

  'request_too_large',

  'invalid_origin',

  'rate_limited',

  'authentication_required',

  'administrator_required',

  'email_confirmation_required',

  'recipient_mismatch',

  'account_unavailable',

  'legal_acceptance_required',

  'invitation_not_found',

  'invitation_unavailable',

  'invitation_expired',

  'invitation_revoked',

  'credential_invalid',

  'credential_rotated',

  'context_invalid',

  'context_expired',

  'invalid_state',

  'stale_state',

  'unsupported_city',

  'invalid_venue_selection',

  'venue_city_mismatch',

  'venue_inventory_changed',

  'collection_capacity_reached',

  'collection_creation_failed',

  'configuration_error',

  'database_error',

  'temporarily_unavailable',

  'internal_error',
])

export const invitationDraftFieldSchema =
  invitationDraftInputSchema.keyof()

export const invitationFieldValidationIssueSchema = z
  .object({
    field:
      invitationDraftFieldSchema,

    message:
      z.string().min(1).max(500),
  })
  .strict()

export const invitationApiErrorSchema = z
  .object({
    code:
      invitationErrorCodeSchema,

    message:
      z.string().min(1).max(500),

    fieldErrors: z
      .array(
        invitationFieldValidationIssueSchema
      )
      .max(50)
      .optional(),

    retryAfterSeconds: z
      .number()
      .int()
      .min(0)
      .max(MAX_DATABASE_INTEGER)
      .optional(),
  })
  .strict()

export const invitationApiFailureSchema = z
  .object({
    ok:
      z.literal(false),

    error:
      invitationApiErrorSchema,
  })
  .strict()

export function createInvitationApiSuccessSchema<
  TSchema extends z.ZodTypeAny,
>(
  dataSchema: TSchema
) {
  return z
    .object({
      ok:
        z.literal(true),

      data:
        dataSchema,
    })
    .strict()
}

export function createInvitationApiResponseSchema<
  TSchema extends z.ZodTypeAny,
>(
  dataSchema: TSchema
) {
  return z.discriminatedUnion('ok', [
    createInvitationApiSuccessSchema(
      dataSchema
    ),

    invitationApiFailureSchema,
  ])
}

/* =========================================================
 * Administrative API responses
 * ======================================================= */

export const invitationAdminListResponseSchema =
  createInvitationApiResponseSchema(
    invitationAdminListDataSchema
  )

export const invitationAdminDetailResponseSchema =
  createInvitationApiResponseSchema(
    invitationAdminDetailDataSchema
  )

export const saveInvitationDraftResponseSchema =
  createInvitationApiResponseSchema(
    saveInvitationDraftRpcResultSchema
  )

type DeliveryConsistencyInput = {
  transition: {
    invitationId: string

    credentialVersion: number

    issuedAt: string

    expiresAt: string
  }

  delivery: {
    invitationId: string

    credentialVersion: number

    issuedAt: string

    expiresAt: string
  }
}

function validateInvitationDeliveryConsistency(
  value: DeliveryConsistencyInput,
  ctx: z.RefinementCtx
): void {
  if (
    value.transition.invitationId.toLowerCase() !==
      value.delivery.invitationId.toLowerCase() ||

    value.transition.credentialVersion !==
      value.delivery.credentialVersion ||

    compareTimestamps(
      value.transition.issuedAt,
      value.delivery.issuedAt
    ) !== 0 ||

    compareTimestamps(
      value.transition.expiresAt,
      value.delivery.expiresAt
    ) !== 0
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,

      path: ['delivery'],

      message:
        'Credential delivery does not match the authoritative lifecycle result.',
    })
  }
}

export const issueInvitationDataSchema = z
  .object({
    transition:
      issueInvitationRpcResultSchema,

    delivery:
      issuedInvitationDeliverySchema,
  })
  .strict()
  .superRefine(
    validateInvitationDeliveryConsistency
  )

export const renewInvitationDataSchema = z
  .object({
    transition:
      renewInvitationRpcResultSchema,

    delivery:
      issuedInvitationDeliverySchema,
  })
  .strict()
  .superRefine(
    validateInvitationDeliveryConsistency
  )

export const revokeInvitationDataSchema = z
  .object({
    transition:
      revokeInvitationRpcResultSchema,
  })
  .strict()

export const issueInvitationResponseSchema =
  createInvitationApiResponseSchema(
    issueInvitationDataSchema
  )

export const renewInvitationResponseSchema =
  createInvitationApiResponseSchema(
    renewInvitationDataSchema
  )

export const revokeInvitationResponseSchema =
  createInvitationApiResponseSchema(
    revokeInvitationDataSchema
  )

export const claimInvitationResponseSchema =
  createInvitationApiResponseSchema(
    invitationClaimDataSchema
  )

/* =========================================================
 * Acquisition analytics
 * ======================================================= */

export const invitationAnalyticsEventNameSchema = z.enum([
  'tastemaker_invitation_draft_created',

  'tastemaker_invitation_draft_updated',

  'tastemaker_invitation_issued',

  'tastemaker_invitation_renewed',

  'tastemaker_invitation_credential_rotated',

  'tastemaker_invitation_revoked',

  'tastemaker_invitation_link_copied',

  'tastemaker_invitation_correspondence_viewed',

  'tastemaker_invitation_premise_engaged',

  'tastemaker_invitation_authentication_started',

  'tastemaker_invitation_authentication_completed',

  'tastemaker_invitation_verification_required',

  'tastemaker_invitation_legal_acceptance_required',

  'tastemaker_invitation_claim_started',

  'tastemaker_invitation_claimed',

  'tastemaker_invitation_claim_recovered',

  'tastemaker_invitation_collection_editor_opened',
])

export const invitationAnalyticsPropertiesSchema = z
  .object({
    invitationId:
      invitationIdSchema,

    credentialVersion:
      invitationCredentialVersionSchema
        .optional(),

    collectionId:
      invitationCollectionIdSchema
        .optional(),

    city: z
      .string()
      .min(1)
      .max(
        INVITATION_FIELD_LIMITS.collectionCity
      )
      .optional(),

    campaignSource: z
      .string()
      .min(1)
      .max(
        INVITATION_FIELD_LIMITS.campaignSource
      )
      .optional(),

    suggestedVenueCount: z
      .number()
      .int()
      .min(0)
      .max(
        INVITATION_FIELD_LIMITS.suggestedVenues
      )
      .optional(),

    viewerAuthenticated:
      z.boolean().optional(),

    lifecycleEventType:
      invitationLifecycleEventTypeSchema
        .optional(),

    claimOutcome:
      invitationClaimOutcomeSchema
        .optional(),

    effectiveStatus:
      invitationEffectiveStatusSchema
        .optional(),
  })
  .strict()

export const invitationAnalyticsEventSchema = z
  .object({
    eventName:
      invitationAnalyticsEventNameSchema,

    properties:
      invitationAnalyticsPropertiesSchema,
  })
  .strict()

/* =========================================================
 * Acquisition reporting
 * ======================================================= */

export const invitationAcquisitionSummarySchema = z
  .object({
    totalInvitations:
      nonNegativeIntegerSchema,

    draftCount:
      nonNegativeIntegerSchema,

    issuedCount:
      nonNegativeIntegerSchema,

    expiredCount:
      nonNegativeIntegerSchema,

    revokedCount:
      nonNegativeIntegerSchema,

    claimedCount:
      nonNegativeIntegerSchema,

    everIssuedCount:
      nonNegativeIntegerSchema,

    claimRate: z
      .number()
      .min(0)
      .max(1)
      .nullable(),

    publicMarkedCollectionCount:
      nonNegativeIntegerSchema,

    publiclyEligibleCollectionCount:
      nonNegativeIntegerSchema,

    missingClaimedCollectionCount:
      nonNegativeIntegerSchema,

    unknownClaimedCollectionCount:
      nonNegativeIntegerSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const totalByStatus =
      value.draftCount +
      value.issuedCount +
      value.expiredCount +
      value.revokedCount +
      value.claimedCount

    if (
      totalByStatus !== value.totalInvitations
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['totalInvitations'],

        message:
          'Invitation status totals are inconsistent.',
      })
    }

    const expectedEverIssued =
      value.issuedCount +
      value.expiredCount +
      value.revokedCount +
      value.claimedCount

    if (
      value.everIssuedCount !== expectedEverIssued
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['everIssuedCount'],

        message:
          'Historical issuance totals are inconsistent.',
      })
    }

    if (value.everIssuedCount === 0) {
      if (value.claimRate !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['claimRate'],

          message:
            'Claim rate requires an issuance denominator.',
        })
      }
    } else {
      const expectedClaimRate =
        value.claimedCount /
        value.everIssuedCount

      if (
        value.claimRate === null ||
        Math.abs(
          value.claimRate -
          expectedClaimRate
        ) > 0.000001
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,

          path: ['claimRate'],

          message:
            'Claim rate is inconsistent.',
        })
      }
    }

    if (
      value.publiclyEligibleCollectionCount >
      value.publicMarkedCollectionCount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: [
          'publiclyEligibleCollectionCount',
        ],

        message:
          'Public eligibility exceeds publication intent.',
      })
    }

    const classifiedClaimedCollections =
      value.publicMarkedCollectionCount +
      value.missingClaimedCollectionCount +
      value.unknownClaimedCollectionCount

    if (
      classifiedClaimedCollections >
      value.claimedCount
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['claimedCount'],

        message:
          'Collection outcomes exceed historical claims.',
      })
    }
  })

/* =========================================================
 * Native Collection acquisition constraints
 * ======================================================= */

export const invitationCollectionCapacitySchema = z
  .number()
  .int()
  .min(0)
  .max(
    INVITATION_COLLECTION_LIMITS
      .collectionsPerRecipient
  )

export const invitationCollectionSortOrderSchema = z
  .number()
  .int()
  .min(0)
  .max(
    INVITATION_COLLECTION_LIMITS.maxSortOrder
  )

/* =========================================================
 * Safe draft validation error projection
 *
 * Never return raw Zod errors containing credential,
 * correspondence or privileged database values.
 * ======================================================= */

export function getInvitationDraftFieldErrors(
  error: z.ZodError
): Array<
  z.infer<
    typeof invitationFieldValidationIssueSchema
  >
> {
  const issues: Array<
    z.infer<
      typeof invitationFieldValidationIssueSchema
    >
  > = []

  const seenFields = new Set<string>()

  for (const issue of error.issues) {
    const path = issue.path

    const candidate =
      path[0] === 'draft'
        ? path[1]
        : path[0]

    if (typeof candidate !== 'string') {
      continue
    }

    const field =
      invitationDraftFieldSchema.safeParse(
        candidate
      )

    if (
      !field.success ||
      seenFields.has(field.data)
    ) {
      continue
    }

    seenFields.add(field.data)

    const message =
      getSafeInvitationDraftFieldMessage(
        field.data
      )

    issues.push({
      field:
        field.data,

      message,
    })
  }

  return issues
}

function getSafeInvitationDraftFieldMessage(
  field: z.infer<
    typeof invitationDraftFieldSchema
  >
): string {
  switch (field) {
    case 'recipientName':
      return (
        `Enter a recipient name between 1 and ` +
        `${INVITATION_FIELD_LIMITS.recipientName} characters.`
      )

    case 'recipientEmail':
      return 'Enter a valid recipient email address.'

    case 'recipientHandle':
      return (
        `Recipient handle cannot exceed ` +
        `${INVITATION_FIELD_LIMITS.recipientHandle} characters.`
      )

    case 'boundUserId':
      return 'Select a valid recipient account.'

    case 'personalNote':
      return (
        `Enter personal correspondence between 1 and ` +
        `${INVITATION_FIELD_LIMITS.personalNote} characters.`
      )

    case 'creativePremise':
      return (
        `Enter a creative premise between 1 and ` +
        `${INVITATION_FIELD_LIMITS.creativePremise} characters.`
      )

    case 'internalNotes':
      return (
        `Internal notes cannot exceed ` +
        `${INVITATION_FIELD_LIMITS.internalNotes} characters.`
      )

    case 'collectionTitle':
      return (
        `Enter a Collection title between 1 and ` +
        `${INVITATION_FIELD_LIMITS.collectionTitle} characters.`
      )

    case 'collectionDescription':
      return (
        `Collection description cannot exceed ` +
        `${INVITATION_FIELD_LIMITS.collectionDescription} characters.`
      )

    case 'collectionCity':
      return 'Select a valid Collection city.'

    case 'collectionCategory':
      return (
        `Collection category cannot exceed ` +
        `${INVITATION_FIELD_LIMITS.collectionCategory} characters.`
      )

    case 'suggestedVenueIds':
      return (
        `Select up to ` +
        `${INVITATION_FIELD_LIMITS.suggestedVenues} unique Roam venues.`
      )

    case 'campaignSource':
      return (
        `Campaign source cannot exceed ` +
        `${INVITATION_FIELD_LIMITS.campaignSource} characters.`
      )

    default:
      return 'Review this invitation field.'
  }
}