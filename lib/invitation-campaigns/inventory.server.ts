// lib/invitation-campaigns/inventory.server.ts

import 'server-only'

import { z } from 'zod'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  invitationCampaignSuggestedVenueIdsSchema,
  invitationCampaignVenuePreviewSchema,
  invitationCampaignInventorySchema,
  invitationCampaignInventoryValidationSchema,
} from './schemas'

import type {
  InvitationCampaignApiErrorCode,
  InvitationCampaignInventory,
  InvitationCampaignInventoryValidationInput,
  InvitationCampaignVenuePreview,
} from './types'

type InvitationCampaignInventoryErrorReason =
  | 'invalid_input'
  | 'unsupported_collection_city'
  | 'venue_missing'
  | 'venue_city_unavailable'
  | 'venue_city_mismatch'
  | 'invalid_inventory'
  | 'database_error'

export class InvitationCampaignInventoryError extends Error {
  readonly code: InvitationCampaignApiErrorCode

  readonly reason: InvitationCampaignInventoryErrorReason

  readonly status: number

  constructor({
    message,
    code,
    reason,
    status,
  }: {
    message: string
    code: InvitationCampaignApiErrorCode
    reason: InvitationCampaignInventoryErrorReason
    status: number
  }) {
    super(message)

    this.name =
      'InvitationCampaignInventoryError'

    this.code = code

    this.reason = reason

    this.status = status
  }
}

function normalizeVenueCategory(
  value: unknown
): string | null {
  if (!Array.isArray(value)) {
    return null
  }

  const categories = [
    ...new Set(
      value
        .filter(
          (entry): entry is string =>
            typeof entry === 'string'
        )
        .map(
          (entry) => entry.trim()
        )
        .filter(Boolean)
    ),
  ]

  return categories.length > 0
    ? categories.join(', ')
    : null
}

// Roam stores venue classifications in the nullable type
// array. Normalize this into the existing preview contract
// before performing authoritative preview validation.

const venueRowsSchema =
  z.array(
    z.object({
      id: z.unknown(),

      name: z.unknown(),

      city: z.unknown(),

      type: z
        .array(
          z.string().nullable()
        )
        .nullable(),
    })
      .strict()
      .transform(
        (venue) => ({
          id:
            venue.id,

          name:
            venue.name,

          city:
            venue.city,

          category:
            normalizeVenueCategory(
              venue.type
            ),
        })
      )
      .pipe(
        invitationCampaignVenuePreviewSchema
      )
  )

function resolveSupportedCity(
  value: string | null
): string | null {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0
  ) {
    return null
  }

  const normalized =
    normalizeCityKey(
      value.trim()
    )

  if (!normalized) {
    return null
  }

  const supportedCity =
    SUPPORTED_CITIES.find(
      (city) =>
        city.value === normalized
    )

  return supportedCity?.value ?? null
}

export function normalizeInvitationCampaignCity(
  value: string
): string {
  const city =
    resolveSupportedCity(
      value
    )

  if (!city) {
    throw new InvitationCampaignInventoryError({
      message:
        'Select a supported Roam city for this invitation campaign.',

      code:
        'INVALID_REQUEST',

      reason:
        'unsupported_collection_city',

      status: 400,
    })
  }

  return city
}

/**
 * Retrieves available venue previews in the supplied order.
 * Missing venues are omitted so administrators can recover
 * drafts containing outdated inventory.
 */
export async function loadInvitationCampaignVenuePreviews(
  venueIds: readonly string[]
): Promise<InvitationCampaignVenuePreview[]> {
  const parsedIds =
    invitationCampaignSuggestedVenueIdsSchema.safeParse(
      venueIds
    )

  if (!parsedIds.success) {
    throw new InvitationCampaignInventoryError({
      message:
        'Invalid suggested campaign venue IDs.',

      code:
        'INVALID_REQUEST',

      reason:
        'invalid_input',

      status: 400,
    })
  }

  const normalizedVenueIds =
    parsedIds.data

  if (
    normalizedVenueIds.length === 0
  ) {
    return []
  }

  const { data, error } =
    await supabaseAdmin
      .from('venues')
      .select(
        `
          id,
          name,
          city,
          type
        `
      )
      .in(
        'id',
        normalizedVenueIds
      )

  if (error) {
    console.error(
      '[invitation-campaigns/inventory] Venue lookup failed:',
      {
        code:
          error.code,
      }
    )

    throw new InvitationCampaignInventoryError({
      message:
        'Could not retrieve the suggested campaign venues.',

      code:
        'DATABASE_ERROR',

      reason:
        'database_error',

      status: 500,
    })
  }

  const parsedRows =
    venueRowsSchema.safeParse(
      data
    )

  if (!parsedRows.success) {
    console.error(
      '[invitation-campaigns/inventory] Invalid venue projection.'
    )

    throw new InvitationCampaignInventoryError({
      message:
        'Campaign venue inventory could not be verified.',

      code:
        'DATABASE_ERROR',

      reason:
        'invalid_inventory',

      status: 500,
    })
  }

  const requestedIds =
    new Set(
      normalizedVenueIds
    )

  const venuesById =
    new Map<
      string,
      InvitationCampaignVenuePreview
    >()

  for (
    const venue of parsedRows.data
  ) {
    if (
      !requestedIds.has(venue.id) ||
      venuesById.has(venue.id)
    ) {
      console.error(
        '[invitation-campaigns/inventory] Unexpected venue projection.'
      )

      throw new InvitationCampaignInventoryError({
        message:
          'Campaign venue inventory could not be verified.',

        code:
          'DATABASE_ERROR',

        reason:
          'invalid_inventory',

        status: 500,
      })
    }

    venuesById.set(
      venue.id,
      venue
    )
  }

  const orderedVenues:
    InvitationCampaignVenuePreview[] =
      []

  for (
    const venueId of normalizedVenueIds
  ) {
    const venue =
      venuesById.get(
        venueId
      )

    if (venue) {
      orderedVenues.push(
        venue
      )
    }
  }

  return orderedVenues
}

/**
 * Strict inventory validation for draft saving,
 * activation, resumption and new Collection claims.
 */
export async function validateInvitationCampaignInventory(
  input: InvitationCampaignInventoryValidationInput
): Promise<InvitationCampaignInventory> {
  const parsedInput =
    invitationCampaignInventoryValidationSchema.safeParse(
      input
    )

  if (!parsedInput.success) {
    throw new InvitationCampaignInventoryError({
      message:
        'Invalid invitation campaign inventory request.',

      code:
        'INVALID_REQUEST',

      reason:
        'invalid_input',

      status: 400,
    })
  }

  const {
    collectionCity,
    suggestedVenueIds,
  } = parsedInput.data

  const canonicalCollectionCity =
    normalizeInvitationCampaignCity(
      collectionCity
    )

  if (
    suggestedVenueIds.length === 0
  ) {
    return {
      venueIds: [],
      expectedVenueCities: [],
      venues: [],
    }
  }

  const venues =
    await loadInvitationCampaignVenuePreviews(
      suggestedVenueIds
    )

  if (
    venues.length !==
    suggestedVenueIds.length
  ) {
    throw new InvitationCampaignInventoryError({
      message:
        'One or more suggested campaign venues are no longer available.',

      code:
        'INVENTORY_UNAVAILABLE',

      reason:
        'venue_missing',

      status: 409,
    })
  }

  const expectedVenueCities:
    string[] = []

  for (
    const venue of venues
  ) {
    const observedVenueCity =
      venue.city

    if (
      typeof observedVenueCity !== 'string' ||
      observedVenueCity.trim().length === 0
    ) {
      throw new InvitationCampaignInventoryError({
        message:
          'One or more suggested venues do not have a verifiable city.',

        code:
          'INVENTORY_UNAVAILABLE',

        reason:
          'venue_city_unavailable',

        status: 409,
      })
    }

    const canonicalVenueCity =
      resolveSupportedCity(
        observedVenueCity
      )

    if (!canonicalVenueCity) {
      throw new InvitationCampaignInventoryError({
        message:
          'One or more suggested venues do not have a supported Roam city.',

        code:
          'INVENTORY_UNAVAILABLE',

        reason:
          'venue_city_unavailable',

        status: 409,
      })
    }

    if (
      canonicalVenueCity !==
      canonicalCollectionCity
    ) {
      throw new InvitationCampaignInventoryError({
        message:
          'Every suggested venue must belong to the selected Collection city.',

        code:
          'INVENTORY_UNAVAILABLE',

        reason:
          'venue_city_mismatch',

        status: 409,
      })
    }

    // PostgreSQL compares the exact observed city value,
    // not its normalized application representation.

    expectedVenueCities.push(
      observedVenueCity
    )
  }

  const inventory:
    InvitationCampaignInventory = {
      venueIds:
        suggestedVenueIds,

      expectedVenueCities,

      venues,
    }

  const parsedInventory =
    invitationCampaignInventorySchema.safeParse(
      inventory
    )

  if (!parsedInventory.success) {
    console.error(
      '[invitation-campaigns/inventory] Inventory consistency validation failed.'
    )

    throw new InvitationCampaignInventoryError({
      message:
        'Campaign venue inventory could not be verified.',

      code:
        'DATABASE_ERROR',

      reason:
        'invalid_inventory',

      status: 500,
    })
  }

  return parsedInventory.data
}