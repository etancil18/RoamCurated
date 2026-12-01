
import 'server-only'

import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  FIELDWORK_LIMITS,
  isFieldworkUuid,
  validateFieldworkVenueSearch,
} from '@/lib/editorial/editionFieldworkValidation'

import {
  getPublicEditionFieldwork,
} from '@/lib/editorial/publicEditionFieldwork.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// ============================================================
// ROAM EDITIONS — FIELDWORK CANONICAL VENUE SEARCH
//
// Edition-scoped venue discovery for explicitly announced,
// pre-publication editorial initiatives.
//
// Search is restricted to the canonical geographic market
// configured for the requested Fieldwork Edition.
//
// This endpoint does not:
//
// - Accept browser-supplied geographic markets
// - Expose unpublished editorial content
// - Expose private recommendations
// - Create canonical venues
// - Create Fieldwork recommendations
// - Create published community contributions
// - Record Inspired Outings
// - Generate signed Edition referrals
//
// Existing Community's Edition venue discovery is unaffected.
// ============================================================

const fieldworkDb =
  supabaseAdmin as unknown as SupabaseClient

// ============================================================
// FIELDWORK — ROUTE CONTRACT
// ============================================================

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

// ============================================================
// FIELDWORK — CANONICAL VENUE CONTRACT
//
// Return only the information required to identify and select
// an existing canonical Roam venue.
// ============================================================

type FieldworkVenueRow = {
  id: string
  name: string | null
  city: string | null
}

type FieldworkVenue = {
  id: string
  name: string
  city: string
}

// ============================================================
// FIELDWORK — RESPONSE PROTECTION
//
// Never cache search results against an announcement whose
// visibility or recommendation availability may change.
//
// Do not expose internal database errors.
// ============================================================

function json(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

// ============================================================
// FIELDWORK — SQL LIKE PATTERN ESCAPING
//
// Escape characters with special meaning in SQL LIKE
// patterns.
//
// Search remains a literal, case-insensitive venue-name
// search rather than a browser-controlled wildcard pattern.
// ============================================================

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

// ============================================================
// GET /api/editions/fieldwork/[editionId]/venues
//
// Query:
//
//   ?q=venue-name
//
// Requirements:
//
// - Valid canonical Edition UUID
// - Explicitly announced Fieldwork initiative
// - Eligible pre-publication canonical Edition
// - Open recommendation submissions
// - Search query between 2 and 80 characters
//
// Results:
//
// - Existing canonical venues only
// - Exact configured geographic market
// - Maximum 12 matching venues
// - Stable alphabetical ordering
//
// Authentication is not required for public venue discovery.
//
// The recommendation submission endpoint independently
// requires authentication and revalidates all submission
// eligibility and geographic rules transactionally.
// ============================================================

export async function GET(
  request: Request,
  context: RouteContext,
) {
  try {
    // ========================================================
    // FIELDWORK — CANONICAL EDITION IDENTITY
    // ========================================================

    const { editionId } = await context.params

    if (!isFieldworkUuid(editionId)) {
      return json(
        { error: 'Invalid Edition.' },
        400,
      )
    }

    const normalizedEditionId = editionId.toLowerCase()

    // ========================================================
    // FIELDWORK — SEARCH QUERY VALIDATION
    //
    // Accept exactly one search query.
    //
    // Geographic restrictions are established by the
    // authorized announcement, never by URL parameters.
    // ========================================================

    const url = new URL(request.url)
    const queries = url.searchParams.getAll('q')

    if (queries.length !== 1) {
      return json(
        { error: 'Search using 2 to 80 characters.' },
        400,
      )
    }

    const validation = validateFieldworkVenueSearch(
      queries[0],
    )

    if (!validation.ok) {
      return json(
        { error: validation.error },
        400,
      )
    }

    const query = validation.data

    // ========================================================
    // FIELDWORK — PUBLIC ANNOUNCEMENT ELIGIBILITY
    //
    // Reuse the dedicated public Fieldwork read model.
    //
    // Do not expose private drafts, withdrawn announcements,
    // archived initiatives, or previously published Editions.
    // ========================================================

    const announcement = await getPublicEditionFieldwork(
      normalizedEditionId,
    )

    if (!announcement) {
      return json(
        { error: 'Fieldwork Edition unavailable.' },
        404,
      )
    }

    // ========================================================
    // FIELDWORK — RECOMMENDATION AVAILABILITY
    //
    // Closed announcements remain publicly readable, but
    // their recommendation venue search is disabled.
    // ========================================================

    if (!announcement.submissionsOpen) {
      return json(
        {
          error:
            'Recommendations are currently closed for this Fieldwork Edition.',
        },
        403,
      )
    }

    // ========================================================
    // FIELDWORK — CANONICAL GEOGRAPHIC MARKET
    //
    // The city key originates exclusively from the verified
    // public Fieldwork announcement.
    //
    // Examples:
    //
    // Atlanta  -> atl
    // New York -> nyc
    //
    // Do not compare display city labels against venue
    // database city identifiers.
    // ========================================================

    const venueCityKey = announcement.venueCityKey

    // ========================================================
    // FIELDWORK — CANONICAL VENUE DISCOVERY
    //
    // Preserve the existing Roam venue-name search approach
    // while adding the authoritative market restriction.
    //
    // Select only public venue identity fields.
    // ========================================================

    const { data, error } = await fieldworkDb
      .from('venues')
      .select('id, name, city')
      .eq('city', venueCityKey)
      .not('name', 'is', null)
      .ilike(
        'name',
        `%${escapeLikePattern(query)}%`,
      )
      .order('name', {
        ascending: true,
      })
      .order('id', {
        ascending: true,
      })
      .limit(FIELDWORK_LIMITS.maximumSearchResults)

    if (error) {
      console.error(
        '[Fieldwork venues] Canonical venue search failed:',
        {
          editionId: normalizedEditionId,
          code: error.code,
        },
      )

      return json(
        { error: 'Unable to search places.' },
        500,
      )
    }

    // ========================================================
    // FIELDWORK — SAFE PUBLIC VENUE NORMALIZATION
    //
    // Independently verify returned venue identity and
    // geographic consistency before returning results.
    //
    // Never return arbitrary database row properties.
    // ========================================================

    const rows = (data ?? []) as FieldworkVenueRow[]

    const venues: FieldworkVenue[] = []

    for (const venue of rows) {
      if (
        !isFieldworkUuid(venue.id) ||
        typeof venue.name !== 'string' ||
        !venue.name.trim() ||
        venue.city !== venueCityKey
      ) {
        continue
      }

      venues.push({
        id: venue.id,
        name: venue.name.trim(),
        city: venueCityKey,
      })
    }

    return json({ venues })
  } catch (error) {
    console.error(
      '[Fieldwork venues] Unexpected search failure:',
      error instanceof Error
        ? error.name
        : 'Database or server error',
    )

    return json(
      { error: 'Unable to search places.' },
      500,
    )
  }
}
