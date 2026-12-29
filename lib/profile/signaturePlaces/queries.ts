import 'server-only'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  evaluateExploreVenueEligibility,
} from '@/lib/explore/venueEligibility'

import {
  SIGNATURE_PLACES_MAX_COUNT,
  SIGNATURE_PLACE_VENUE_ID_PATTERN,
  type SignaturePlacePromptKey,
} from './constants'

import {
  signaturePlaceSelectionSchema,
} from './schemas'

import type {
  PublicSignaturePlace,
  SignaturePlaceEditorItem,
  SignaturePlacePosition,
  SignaturePlaceVenue,
} from './types'

/* =========================================================
 * Internal contracts
 * ======================================================= */

type SignaturePlacesSupabaseClient =
  Awaited<
    ReturnType<
      typeof createServerClient
    >
  >

type NormalizedSignaturePlaceRow = {
  venueId: string

  promptKey: SignaturePlacePromptKey

  position: SignaturePlacePosition
}

type SignatureVenueRow = {
  id: string

  name: string | null

  city: string | null

  canonical_city: string | null

  address: string | null

  cover: string | null
}

/* =========================================================
 * Public contracts
 * ======================================================= */

export type OwnSignaturePlacesData = {
  items: SignaturePlaceEditorItem[]

  canDisplayPublicly: boolean
}

export type SignaturePlacesLoadErrorCode =
  | 'AUTHENTICATION_REQUIRED'
  | 'PROFILE_QUERY_FAILED'
  | 'PROFILE_NOT_FOUND'
  | 'SELECTIONS_QUERY_FAILED'
  | 'VENUES_QUERY_FAILED'
  | 'INVALID_DATABASE_DATA'

export class SignaturePlacesLoadError
  extends Error {
  readonly code:
    SignaturePlacesLoadErrorCode

  constructor(
    code: SignaturePlacesLoadErrorCode,
    message: string
  ) {
    super(message)

    this.name =
      'SignaturePlacesLoadError'

    this.code = code
  }
}

/* =========================================================
 * Private owner read model
 *
 * Authentication is derived from the Supabase session.
 *
 * Callers cannot request another user's private editor
 * data by supplying an arbitrary user identifier.
 *
 * Independent of Creator Mode activation.
 * ======================================================= */

export async function getOwnSignaturePlaces({
  supabase,
}: {
  supabase: SignaturePlacesSupabaseClient
}): Promise<OwnSignaturePlacesData> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new SignaturePlacesLoadError(
      'AUTHENTICATION_REQUIRED',

      'You must be signed in to manage your places.'
    )
  }

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from('profiles')
    .select(`
      id,
      username,
      is_public
    `)
    .eq(
      'id',
      user.id
    )
    .is(
      'deleted_at',
      null
    )
    .maybeSingle()

  if (profileError) {
    console.error(
      '[getOwnSignaturePlaces] Profile query failed:',
      {
        code: profileError.code,
        message: profileError.message,
      }
    )

    throw new SignaturePlacesLoadError(
      'PROFILE_QUERY_FAILED',

      'Unable to load your profile.'
    )
  }

  if (!profile) {
    throw new SignaturePlacesLoadError(
      'PROFILE_NOT_FOUND',

      'An active profile is required.'
    )
  }

  const selections =
    await loadSignaturePlaceRows({
      supabase,

      userId: user.id,
    })

  const venuesById =
    await loadSignatureVenueMetadata({
      supabase,

      venueIds: selections.map(
        (selection) =>
          selection.venueId
      ),
    })

  const items: SignaturePlaceEditorItem[] =
    selections.map(
      (selection) => ({
        venueId:
          selection.venueId,

        promptKey:
          selection.promptKey,

        venue:
          venuesById.get(
            selection.venueId
          ) ?? null,
      })
    )

  return {
    items,

    canDisplayPublicly:
      profile.is_public === true &&
      Boolean(
        normalizeOptionalText(
          profile.username
        )
      ),
  }
}

/* =========================================================
 * Public read model
 *
 * Requires an explicitly public, non-deleted profile
 * with a username.
 *
 * This explicit profile check is necessary even when
 * RLS permits an owner to read their own private rows.
 *
 * No dependency on:
 * - Creator Mode
 * - creator_profiles
 * - verified check-ins
 * - public exploration map opt-in
 * - reputation
 * ======================================================= */

export async function getPublicSignaturePlaces({
  supabase,
  userId,
}: {
  supabase: SignaturePlacesSupabaseClient
  userId: string
}): Promise<PublicSignaturePlace[]> {
  if (
    !SIGNATURE_PLACE_VENUE_ID_PATTERN.test(
      userId
    )
  ) {
    return []
  }

  const normalizedUserId =
    userId.toLowerCase()

  const {
    data: profile,
    error: profileError,
  } = await supabase
    .from('profiles')
    .select(`
      id,
      username
    `)
    .eq(
      'id',
      normalizedUserId
    )
    .eq(
      'is_public',
      true
    )
    .is(
      'deleted_at',
      null
    )
    .maybeSingle()

  if (profileError) {
    console.error(
      '[getPublicSignaturePlaces] Profile query failed:',
      {
        code: profileError.code,
        message: profileError.message,
      }
    )

    throw new SignaturePlacesLoadError(
      'PROFILE_QUERY_FAILED',

      'Unable to load signature places.'
    )
  }

  if (
    !profile ||
    !normalizeOptionalText(
      profile.username
    )
  ) {
    return []
  }

  const selections =
    await loadSignaturePlaceRows({
      supabase,

      userId:
        normalizedUserId,
    })

  const venuesById =
    await loadSignatureVenueMetadata({
      supabase,

      venueIds: selections.map(
        (selection) =>
          selection.venueId
      ),
    })

  const results: PublicSignaturePlace[] =
    []

  for (
    const selection of selections
  ) {
    const venue =
      venuesById.get(
        selection.venueId
      )

    if (!venue) {
      continue
    }

    results.push({
      venueId:
        selection.venueId,

      promptKey:
        selection.promptKey,

      position:
        selection.position,

      venue,
    })
  }

  return results
}

/* =========================================================
 * Safe public read boundary
 *
 * Signature place failures must never make the rest
 * of a public profile unavailable.
 * ======================================================= */

export async function safelyLoadPublicSignaturePlaces(
  options: Parameters<
    typeof getPublicSignaturePlaces
  >[0]
): Promise<PublicSignaturePlace[]> {
  try {
    return await getPublicSignaturePlaces(
      options
    )
  } catch (error) {
    console.error(
      '[safelyLoadPublicSignaturePlaces] Load failed:',
      error
    )

    return []
  }
}

/* =========================================================
 * Persisted selection loading
 *
 * Database constraints already enforce uniqueness and
 * the maximum count.
 *
 * Runtime validation protects rendering from malformed
 * or unexpectedly incompatible database data.
 * ======================================================= */

async function loadSignaturePlaceRows({
  supabase,
  userId,
}: {
  supabase: SignaturePlacesSupabaseClient
  userId: string
}): Promise<NormalizedSignaturePlaceRow[]> {
  const {
    data,
    error,
  } = await supabase
    .from('profile_signature_places')
    .select(`
      venue_id,
      prompt_key,
      position
    `)
    .eq(
      'user_id',
      userId
    )
    .order(
      'position',
      {
        ascending: true,
      }
    )
    .limit(
      SIGNATURE_PLACES_MAX_COUNT
    )

  if (error) {
    console.error(
      '[loadSignaturePlaceRows] Selection query failed:',
      {
        code: error.code,
        message: error.message,
      }
    )

    throw new SignaturePlacesLoadError(
      'SELECTIONS_QUERY_FAILED',

      'Unable to load saved places.'
    )
  }

  const results:
    NormalizedSignaturePlaceRow[] = []

  for (
    const row of data ?? []
  ) {
    const parsed =
      signaturePlaceSelectionSchema.safeParse({
        venue_id:
          row.venue_id,

        prompt_key:
          row.prompt_key,
      })

    if (
      !parsed.success ||
      !isSignaturePlacePosition(
        row.position
      )
    ) {
      throw new SignaturePlacesLoadError(
        'INVALID_DATABASE_DATA',

        'Saved places contain invalid data.'
      )
    }

    results.push({
      venueId:
        parsed.data.venue_id,

      promptKey:
        parsed.data.prompt_key,

      position:
        row.position,
    })
  }

  return results
}

/* =========================================================
 * Canonical venue metadata
 *
 * Fetch only venues explicitly referenced by saved
 * signature places.
 *
 * Do not retrieve the full venue inventory.
 * Do not select sensitive or unnecessary fields.
 * ======================================================= */

async function loadSignatureVenueMetadata({
  supabase,
  venueIds,
}: {
  supabase: SignaturePlacesSupabaseClient
  venueIds: string[]
}): Promise<Map<string, SignaturePlaceVenue>> {
  const venuesById =
    new Map<
      string,
      SignaturePlaceVenue
    >()

  const uniqueVenueIds = [
    ...new Set(venueIds),
  ]

  if (
    uniqueVenueIds.length === 0
  ) {
    return venuesById
  }

  const {
    data,
    error,
  } = await supabase
    .from('venues')
    .select(`
      id,
      name,
      city,
      canonical_city,
      address,
      cover
    `)
    .in(
      'id',
      uniqueVenueIds
    )

  if (error) {
    console.error(
      '[loadSignatureVenueMetadata] Venue query failed:',
      {
        code: error.code,
        message: error.message,
      }
    )

    throw new SignaturePlacesLoadError(
      'VENUES_QUERY_FAILED',

      'Unable to load selected venues.'
    )
  }

  for (
    const row of data ?? []
  ) {
    const venue =
      normalizeSignatureVenue(
        row
      )

    if (!venue) {
      continue
    }

    venuesById.set(
      venue.id,
      venue
    )
  }

  return venuesById
}

/* =========================================================
 * Venue normalization
 *
 * Reuse the existing Explore eligibility authority.
 *
 * Signature places are identity cards, not map markers.
 * Coordinates are therefore deliberately unnecessary.
 * ======================================================= */

function normalizeSignatureVenue(
  row: SignatureVenueRow
): SignaturePlaceVenue | null {
  const eligibility =
    evaluateExploreVenueEligibility({
      id: row.id,
      name: row.name,
      city: row.city,
    })

  if (!eligibility.eligible) {
    return null
  }

  const identity =
    eligibility.venue

  return {
    id:
      identity.id,

    name:
      identity.name,

    city:
      identity.city,

    canonicalCity:
      normalizeOptionalText(
        row.canonical_city
      ),

    address:
      normalizeOptionalText(
        row.address
      ),

    cover:
      normalizeOptionalText(
        row.cover
      ),

    profileHref:
      `/venue-profile/${encodeURIComponent(
        identity.id
      )}`,
  }
}

/* =========================================================
 * Internal helpers
 * ======================================================= */

function isSignaturePlacePosition(
  value: unknown
): value is SignaturePlacePosition {
  return (
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4
  )
}

function normalizeOptionalText(
  value: string | null | undefined
): string | null {
  if (
    typeof value !== 'string'
  ) {
    return null
  }

  const normalized =
    value.trim()

  return normalized.length > 0
    ? normalized
    : null
}