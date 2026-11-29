
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServerApi } from '@/lib/supabase/server-api'

// ============================================================
// COMMUNITY'S EDITION — AUTHENTICATED CONTRIBUTION OWNERSHIP
//
// Return only contribution IDs belonging to the currently
// authenticated user within the requested Edition.
//
// This endpoint exists exclusively to support owner-specific
// contribution management controls.
//
// Public contribution data remains authentication-independent.
//
// Never expose:
// - Internal contributor user IDs
// - Other contributors' ownership information
// - Private photograph storage paths
// - Observations or moderation metadata
//
// This endpoint is read-only.
//
// It does not modify contributions, publication status,
// photographs, Inspired Outings, or original Edition content.
//
// Actual deletion authorization must be independently
// enforced by the authenticated DELETE endpoint.
// ============================================================

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ============================================================
// COMMUNITY'S EDITION — PRIVATE RESPONSE BOUNDARY
//
// Ownership information is specific to the authenticated
// session and must never be shared through browser,
// framework, CDN, or intermediary response caching.
//
// Apply these headers to every response, including errors.
// ============================================================

const PRIVATE_RESPONSE_HEADERS = {
  'Cache-Control':
    'private, no-store, max-age=0, must-revalidate',

  Vary: 'Cookie, Authorization',

  'X-Content-Type-Options': 'nosniff',
}

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

type OwnedContributionRow = {
  id: string
}

type OwnershipResponse = {
  contributionIds: string[]
}

type ErrorResponse = {
  error: string
}

// ============================================================
// COMMUNITY'S EDITION — PRIVATE JSON RESPONSE
//
// Centralize response headers so successful and unsuccessful
// ownership requests remain subject to the same private,
// non-cacheable response contract.
// ============================================================

function privateJson(
  body: OwnershipResponse | ErrorResponse,
  status: number,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: PRIVATE_RESPONSE_HEADERS,
    },
  )
}

// ============================================================
// COMMUNITY'S EDITION — GET MY CONTRIBUTION IDS
//
// GET /api/editions/[editionId]/contributions/mine
//
// Authentication is mandatory.
//
// Ownership is determined exclusively through the verified
// Supabase user's internal UUID.
//
// Never accept a user ID, username, or ownership assertion
// supplied by the browser.
//
// The response contains only the authenticated user's
// contribution IDs for the requested Edition.
// ============================================================

export async function GET(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const { editionId } = await params

    // ========================================================
    // EDITION IDENTITY VALIDATION
    // ========================================================

    if (!UUID_PATTERN.test(editionId)) {
      return privateJson(
        { error: 'Invalid Edition.' },
        400,
      )
    }

    // ========================================================
    // REQUEST ORIGIN
    //
    // Preserve the existing Edition API origin-validation
    // convention.
    //
    // Same-origin requests may omit the Origin header.
    //
    // Cross-origin browser requests must not receive
    // authenticated contribution ownership information.
    // ========================================================

    const origin =
      request.headers.get('origin')

    if (
      origin &&
      origin !== new URL(request.url).origin
    ) {
      return privateJson(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    const fetchSite =
      request.headers.get('sec-fetch-site')

    if (fetchSite === 'cross-site') {
      return privateJson(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    // ========================================================
    // AUTHENTICATION
    //
    // Use the existing server-side Supabase authentication
    // infrastructure.
    //
    // getUser() verifies the authenticated identity rather
    // than trusting browser-supplied ownership metadata.
    //
    // Service-role database access is performed only after
    // authentication succeeds.
    // ========================================================

    const supabase =
      await supabaseServerApi()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return privateJson(
        { error: 'Authentication required.' },
        401,
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — OWNER-SCOPED CONTRIBUTION LOOKUP
    //
    // Both filters are mandatory:
    //
    // - Requested Edition UUID
    // - Authenticated user's verified internal UUID
    //
    // Select only contribution IDs.
    //
    // Do not select or serialize contributor user IDs,
    // photographs, observations, or moderation metadata.
    //
    // Do not require submissions_open.
    //
    // Closing submissions must not prevent contributors
    // from managing their existing perspectives.
    //
    // Do not restrict ownership to approved contributions.
    //
    // Ownership remains valid regardless of publication
    // or moderation status.
    //
    // Public Edition eligibility is not required for
    // identifying the authenticated user's own records.
    //
    // This endpoint never exposes another user's records
    // or reveals whether an inaccessible Edition exists.
    // ========================================================

    const {
      data: ownedContributions,
      error: ownershipError,
    } = await communityDb
      .from('roam_editorial_edition_contributions')
      .select('id')
      .eq('edition_id', editionId)
      .eq('user_id', user.id)
      .order('created_at', {
        ascending: false,
      })
      .order('id', {
        ascending: false,
      })

    if (ownershipError) {
      console.error(
        '[Edition community ownership] Contribution lookup failed:',
        ownershipError,
      )

      return privateJson(
        {
          error:
            'Unable to verify contribution ownership.',
        },
        500,
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — MINIMAL OWNERSHIP RESPONSE
    //
    // Return contribution IDs only.
    //
    // An authenticated user without contributions receives
    // a successful empty array.
    //
    // No internal contributor identity, storage reference,
    // publication status, or additional contribution data
    // leaves the server.
    // ========================================================

    const contributionIds =
      (
        (ownedContributions ?? []) as
          OwnedContributionRow[]
      ).map(
        (contribution) => contribution.id,
      )

    return privateJson(
      {
        contributionIds,
      },
      200,
    )
  } catch (error) {
    // ========================================================
    // UNEXPECTED SERVER FAILURE
    //
    // Log diagnostic information on the server only.
    //
    // Do not expose database errors, authentication details,
    // stack traces, or internal infrastructure information
    // through the ownership response.
    // ========================================================

    console.error(
      '[Edition community ownership] Unexpected request failure:',
      error,
    )

    return privateJson(
      {
        error:
          'Unable to verify contribution ownership.',
      },
      500,
    )
  }
}
