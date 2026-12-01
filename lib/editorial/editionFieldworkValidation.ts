
/**
 * ============================================================
 * ROAM EDITIONS — FIELDWORK VALIDATION
 *
 * Shared validation contracts for pre-publication editorial
 * participation.
 *
 * Safe for both client and server imports.
 *
 * No database queries.
 * No authentication dependencies.
 * No publication mutations.
 * No existing Community's Edition logic modifications.
 * ============================================================
 */

// ============================================================
// FIELDWORK — CANONICAL GEOGRAPHIC MARKETS
//
// Keys correspond exactly to the existing public.venues.city
// values.
//
// Display names are independent of canonical venue city keys.
//
// The oob classification is intentionally excluded.
// ============================================================

export const FIELDWORK_MARKETS = [
  { key: 'atl', label: 'Atlanta' },
  { key: 'nyc', label: 'New York' },
  { key: 'london', label: 'London' },
  { key: 'los angeles', label: 'Los Angeles' },
  { key: 'lisbon', label: 'Lisbon' },
  { key: 'rome', label: 'Rome' },
  { key: 'porto', label: 'Porto' },
] as const

export type FieldworkVenueCityKey =
  (typeof FIELDWORK_MARKETS)[number]['key']

export function isFieldworkVenueCityKey(
  value: unknown,
): value is FieldworkVenueCityKey {
  return (
    typeof value === 'string' &&
    FIELDWORK_MARKETS.some(
      (market) => market.key === value,
    )
  )
}

export function getFieldworkMarketLabel(
  cityKey: FieldworkVenueCityKey,
): string {
  return (
    FIELDWORK_MARKETS.find(
      (market) => market.key === cityKey,
    )?.label ?? cityKey
  )
}

// ============================================================
// FIELDWORK — SHARED VALIDATION LIMITS
//
// Match the established database constraints and protected
// transactional submission functions.
//
// The database remains authoritative for all persisted
// eligibility, concurrency, and submission-limit enforcement.
// ============================================================

export const FIELDWORK_LIMITS = {
  title: 160,
  subtitle: 300,
  city: 160,
  description: 2000,
  question: 300,
  observation: 400,
  minimumSearchLength: 2,
  maximumSearchLength: 80,
  maximumSearchResults: 12,
  submissionsPer24Hours: 3,
  minimumSubmissionIntervalSeconds: 60,
} as const

// ============================================================
// FIELDWORK — IDENTIFIER VALIDATION
// ============================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isFieldworkUuid(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  )
}

// ============================================================
// FIELDWORK — EDITORIAL REVIEW STATES
//
// These states represent private editorial research.
//
// Selected does not mean publicly published.
// ============================================================

export const FIELDWORK_REVIEW_STATUSES = [
  'submitted',
  'shortlisted',
  'selected',
  'declined',
] as const

export type FieldworkReviewStatus =
  (typeof FIELDWORK_REVIEW_STATUSES)[number]

export function isFieldworkReviewStatus(
  value: unknown,
): value is FieldworkReviewStatus {
  return (
    typeof value === 'string' &&
    FIELDWORK_REVIEW_STATUSES.some(
      (status) => status === value,
    )
  )
}

// ============================================================
// FIELDWORK — CANONICAL EDITION ELIGIBILITY
//
// Fieldwork is available only before first publication.
//
// An approved Edition awaiting its first publication remains
// eligible.
//
// Previously published or archived Editions are ineligible.
//
// This helper is informational. The protected database
// mutation functions independently enforce eligibility.
// ============================================================

export type FieldworkEditionEligibility = {
  status: string
  is_public: boolean
  published_at: string | null
}

export function isEditionEligibleForFieldwork(
  edition: FieldworkEditionEligibility,
): boolean {
  return (
    edition.is_public === false &&
    edition.published_at === null &&
    (
      edition.status === 'draft' ||
      edition.status === 'in_review' ||
      edition.status === 'approved'
    )
  )
}

// ============================================================
// FIELDWORK — VALIDATION RESULT
// ============================================================

export type FieldworkValidationResult<T> =
  | {
      ok: true
      data: T
    }
  | {
      ok: false
      error: string
    }

// ============================================================
// FIELDWORK — INTERNAL VALIDATION HELPERS
// ============================================================

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function hasOnlyAllowedFields(
  value: Record<string, unknown>,
  allowedFields: readonly string[],
): boolean {
  return Object.keys(value).every(
    (key) => allowedFields.includes(key),
  )
}

// Count Unicode code points rather than UTF-16 code units.
//
// This more closely matches PostgreSQL char_length() for
// observations containing emoji or supplementary characters.

export function getFieldworkTextLength(
  value: string,
): number {
  return Array.from(value).length
}

function normalizeRequiredText(
  value: unknown,
  maximumLength: number,
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim()

  if (
    normalized.length === 0 ||
    normalized.includes('\u0000') ||
    getFieldworkTextLength(normalized) > maximumLength
  ) {
    return null
  }

  return normalized
}

// ============================================================
// FIELDWORK — ADMINISTRATIVE CONFIGURATION CONTRACT
//
// Public announcement copy is explicitly supplied by an
// administrator.
//
// Never automatically expose private draft Edition copy.
//
// The display city is derived from the selected canonical
// geographic market.
//
// Actor identity and Edition identity are supplied separately
// by the authenticated server route.
// ============================================================

export type FieldworkConfigurationInput = {
  title: string
  subtitle: string | null
  venue_city_key: FieldworkVenueCityKey
  description: string
  question: string
  is_announced: boolean
  submissions_open: boolean
}

export type ValidatedFieldworkConfiguration =
  FieldworkConfigurationInput & {
    city: string
  }

const CONFIGURATION_FIELDS = [
  'title',
  'subtitle',
  'venue_city_key',
  'description',
  'question',
  'is_announced',
  'submissions_open',
] as const

export function validateFieldworkConfiguration(
  value: unknown,
): FieldworkValidationResult<
  ValidatedFieldworkConfiguration
> {
  if (
    !isRecord(value) ||
    !hasOnlyAllowedFields(
      value,
      CONFIGURATION_FIELDS,
    )
  ) {
    return {
      ok: false,
      error: 'Invalid Fieldwork configuration.',
    }
  }

  const title = normalizeRequiredText(
    value.title,
    FIELDWORK_LIMITS.title,
  )

  if (!title) {
    return {
      ok: false,
      error:
        'Enter a Fieldwork title between 1 and 160 characters.',
    }
  }

  let subtitle: string | null = null

  if (
    value.subtitle !== null &&
    value.subtitle !== undefined
  ) {
    if (typeof value.subtitle !== 'string') {
      return {
        ok: false,
        error: 'Enter a valid Fieldwork subtitle.',
      }
    }

    subtitle = value.subtitle.trim() || null

    if (
      subtitle &&
      (
        subtitle.includes('\u0000') ||
        getFieldworkTextLength(subtitle) >
          FIELDWORK_LIMITS.subtitle
      )
    ) {
      return {
        ok: false,
        error:
          'The Fieldwork subtitle must not exceed 300 characters.',
      }
    }
  }

  if (
    !isFieldworkVenueCityKey(
      value.venue_city_key,
    )
  ) {
    return {
      ok: false,
      error: 'Select a supported Fieldwork city.',
    }
  }

  const description = normalizeRequiredText(
    value.description,
    FIELDWORK_LIMITS.description,
  )

  if (!description) {
    return {
      ok: false,
      error:
        'Enter a Fieldwork description between 1 and 2,000 characters.',
    }
  }

  const question = normalizeRequiredText(
    value.question,
    FIELDWORK_LIMITS.question,
  )

  if (!question) {
    return {
      ok: false,
      error:
        'Enter an editorial question between 1 and 300 characters.',
    }
  }

  if (
    typeof value.is_announced !== 'boolean' ||
    typeof value.submissions_open !== 'boolean'
  ) {
    return {
      ok: false,
      error:
        'Valid announcement and submission settings are required.',
    }
  }

  if (
    value.submissions_open &&
    !value.is_announced
  ) {
    return {
      ok: false,
      error:
        'Announce this Fieldwork Edition before opening recommendations.',
    }
  }

  return {
    ok: true,
    data: {
      title,
      subtitle,
      city: getFieldworkMarketLabel(
        value.venue_city_key,
      ),
      venue_city_key: value.venue_city_key,
      description,
      question,
      is_announced: value.is_announced,
      submissions_open: value.submissions_open,
    },
  }
}

// ============================================================
// FIELDWORK — AUTHENTICATED RECOMMENDATION CONTRACT
//
// The browser supplies only:
//
// - Canonical venue UUID
// - Personal observation
//
// Never accept contributor identity, Edition identity,
// venue geography, review status, or publication metadata
// from the recommendation request body.
// ============================================================

export type FieldworkRecommendationInput = {
  venueId: string
  observation: string
}

const RECOMMENDATION_FIELDS = [
  'venueId',
  'observation',
] as const

export function validateFieldworkRecommendation(
  value: unknown,
): FieldworkValidationResult<
  FieldworkRecommendationInput
> {
  if (
    !isRecord(value) ||
    !hasOnlyAllowedFields(
      value,
      RECOMMENDATION_FIELDS,
    )
  ) {
    return {
      ok: false,
      error: 'Invalid Fieldwork recommendation.',
    }
  }

  if (!isFieldworkUuid(value.venueId)) {
    return {
      ok: false,
      error: 'Select a valid place.',
    }
  }

  const observation = normalizeRequiredText(
    value.observation,
    FIELDWORK_LIMITS.observation,
  )

  if (!observation) {
    return {
      ok: false,
      error:
        'Share an observation between 1 and 400 characters.',
    }
  }

  return {
    ok: true,
    data: {
      venueId: value.venueId.toLowerCase(),
      observation,
    },
  }
}

// ============================================================
// FIELDWORK — ADMINISTRATIVE REVIEW CONTRACT
//
// Review metadata and administrator identity are established
// by the protected server endpoint and database function.
//
// Review changes never publish recommendations.
// ============================================================

export type FieldworkReviewInput = {
  status: FieldworkReviewStatus
}

export function validateFieldworkReview(
  value: unknown,
): FieldworkValidationResult<
  FieldworkReviewInput
> {
  if (
    !isRecord(value) ||
    !hasOnlyAllowedFields(
      value,
      ['status'],
    ) ||
    !isFieldworkReviewStatus(
      value.status,
    )
  ) {
    return {
      ok: false,
      error: 'Select a valid Fieldwork review status.',
    }
  }

  return {
    ok: true,
    data: {
      status: value.status,
    },
  }
}

// ============================================================
// FIELDWORK — CANONICAL VENUE SEARCH VALIDATION
// ============================================================

export function validateFieldworkVenueSearch(
  value: unknown,
): FieldworkValidationResult<string> {
  if (typeof value !== 'string') {
    return {
      ok: false,
      error: 'Search using 2 to 80 characters.',
    }
  }

  const query = value.trim()
  const length = getFieldworkTextLength(query)

  if (
    length < FIELDWORK_LIMITS.minimumSearchLength ||
    length > FIELDWORK_LIMITS.maximumSearchLength ||
    query.includes('\u0000')
  ) {
    return {
      ok: false,
      error: 'Search using 2 to 80 characters.',
    }
  }

  return {
    ok: true,
    data: query,
  }
}
