
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITION_COMMUNITY_MEDIA_BUCKET,
  EDITION_COMMUNITY_MEDIA_LIMITS,
  EDITION_COMMUNITY_OUTPUT_MIME_TYPE,
  isEditionCommunityPhotoStoragePath,
} from '@/lib/editorial/editionCommunityMedia'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ============================================================
// COMMUNITY'S EDITION — PUBLIC PHOTOGRAPH DELIVERY
//
// Serve eligible contribution photographs without exposing:
//
// - Internal contributor user IDs
// - Private storage object paths
// - Supabase signed storage URLs
// - Service-role credentials
//
// Photographs are identified exclusively through the
// public Edition ID and public contribution ID.
//
// Every request independently verifies:
//
// - Edition publication eligibility
// - Explicitly enabled community configuration
// - Approved contribution visibility
// - Contribution membership in the requested Edition
// - Canonical photograph ownership
//
// Closed submissions do not hide previously approved
// community answers or their photographs.
//
// This endpoint does not modify:
//
// - Original Edition content
// - Community contributions
// - Canonical venue photography
// - Inspired Outings
// - Flow functionality
// - Existing authentication or submission logic
// ============================================================

type RouteContext = {
  params: Promise<{
    editionId: string
    contributionId: string
  }>
}

type ContributionPhotoRow = {
  id: string
  edition_id: string
  user_id: string
  photo_storage_path: string | null
}

// ============================================================
// COMMUNITY'S EDITION — NONPUBLIC MEDIA RESPONSE
//
// Do not disclose whether a photograph exists for an
// unpublished Edition, rejected contribution, or otherwise
// inaccessible community answer.
// ============================================================

function photographUnavailable() {
  return NextResponse.json(
    {
      error: 'Photograph unavailable.',
    },
    {
      status: 404,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  )
}

// ============================================================
// COMMUNITY'S EDITION — PHOTOGRAPH DELIVERY FAILURE
//
// Infrastructure errors remain generic to the public.
// Internal storage references and database details must
// never be returned in the response.
// ============================================================

function photographDeliveryFailed() {
  return NextResponse.json(
    {
      error: 'Unable to load photograph.',
    },
    {
      status: 500,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  )
}

// ============================================================
// COMMUNITY'S EDITION — GET PUBLIC PHOTOGRAPH
// ============================================================

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  const {
    editionId,
    contributionId,
  } = await params

  if (
    !UUID_PATTERN.test(editionId) ||
    !UUID_PATTERN.test(contributionId)
  ) {
    return photographUnavailable()
  }

  try {
    // ========================================================
    // EDITION PUBLICATION ELIGIBILITY
    //
    // Mirror the existing public community reader's
    // publication requirements.
    //
    // Do not load the original Edition's venue slides,
    // creator content, or context slides merely to
    // serve a community photograph.
    // ========================================================

    const {
      data: edition,
      error: editionError,
    } = await communityDb
      .from('roam_editorial_editions')
      .select('id')
      .eq('id', editionId)
      .eq('is_public', true)
      .not('published_at', 'is', null)
      .not('approved_at', 'is', null)
      .in('status', [
        'approved',
        'archived',
      ])
      .maybeSingle()

    if (editionError) {
      console.error(
        '[Edition community photograph] Edition eligibility lookup failed:',
        editionError,
      )

      return photographDeliveryFailed()
    }

    if (!edition) {
      return photographUnavailable()
    }

    // ========================================================
    // COMMUNITY CONFIGURATION
    //
    // Community functionality must remain enabled.
    //
    // submissions_open is deliberately not checked:
    // closing submissions does not make previously
    // published community answers private.
    // ========================================================

    const {
      data: config,
      error: configError,
    } = await communityDb
      .from('roam_editorial_edition_community_config')
      .select('edition_id')
      .eq('edition_id', edition.id)
      .eq('is_enabled', true)
      .maybeSingle()

    if (configError) {
      console.error(
        '[Edition community photograph] Configuration lookup failed:',
        configError,
      )

      return photographDeliveryFailed()
    }

    if (!config) {
      return photographUnavailable()
    }

    // ========================================================
    // APPROVED CONTRIBUTION ELIGIBILITY
    //
    // The contribution must belong to the requested
    // Edition and remain publicly visible.
    //
    // Pending and rejected contributions are excluded.
    //
    // Internal contributor identity is read exclusively
    // for server-side storage ownership verification.
    // ========================================================

    const {
      data: contributionData,
      error: contributionError,
    } = await communityDb
      .from('roam_editorial_edition_contributions')
      .select(
        'id, edition_id, user_id, photo_storage_path',
      )
      .eq('id', contributionId)
      .eq('edition_id', edition.id)
      .eq('status', 'approved')
      .maybeSingle()

    if (contributionError) {
      console.error(
        '[Edition community photograph] Contribution lookup failed:',
        contributionError,
      )

      return photographDeliveryFailed()
    }

    const contribution =
      (contributionData ??
        null) as ContributionPhotoRow | null

    if (
      !contribution ||
      !contribution.photo_storage_path
    ) {
      return photographUnavailable()
    }

    // ========================================================
    // CANONICAL PHOTOGRAPH OWNERSHIP
    //
    // Never use a client-controlled storage path.
    //
    // The stored reference must match this exact
    // contributor, Edition and contribution identity.
    // ========================================================

    const storagePath =
      contribution.photo_storage_path

    if (
      !isEditionCommunityPhotoStoragePath(
        storagePath,
        {
          userId: contribution.user_id,
          editionId: contribution.edition_id,
          contributionId: contribution.id,
        },
      )
    ) {
      console.warn(
        '[Edition community photograph] Invalid photograph ownership reference:',
        {
          contributionId:
            contribution.id,
        },
      )

      return photographUnavailable()
    }

    // ========================================================
    // PRIVATE STORAGE PHOTOGRAPH DOWNLOAD
    //
    // Retrieve the processed WebP photograph server-side.
    //
    // Do not generate a redirect to a signed storage URL.
    //
    // Redirecting would expose the underlying storage
    // destination and internal contributor identifier.
    // ========================================================

    const {
      data: photograph,
      error: downloadError,
    } = await supabaseAdmin.storage
      .from(EDITION_COMMUNITY_MEDIA_BUCKET)
      .download(storagePath)

    if (downloadError || !photograph) {
      console.warn(
        '[Edition community photograph] Photograph download failed:',
        {
          contributionId:
            contribution.id,

          error:
            downloadError,
        },
      )

      return photographUnavailable()
    }

    // ========================================================
    // PROCESSED PHOTOGRAPH VALIDATION
    //
    // The dedicated bucket contains normalized WebP
    // photographs only.
    //
    // Reject unexpected content types, empty objects,
    // and objects exceeding the configured media limit.
    // ========================================================

    if (
      photograph.type !==
        EDITION_COMMUNITY_OUTPUT_MIME_TYPE ||
      photograph.size <= 0 ||
      photograph.size >
        EDITION_COMMUNITY_MEDIA_LIMITS.maximumStoredBytes
    ) {
      console.warn(
        '[Edition community photograph] Invalid stored photograph:',
        {
          contributionId:
            contribution.id,
        },
      )

      return photographUnavailable()
    }

    // ========================================================
    // PUBLIC PHOTOGRAPH RESPONSE
    //
    // Serve the photograph bytes directly.
    //
    // No internal contributor IDs, storage paths, or
    // signed Supabase URLs are included in the response.
    //
    // Disable response caching so subsequent requests
    // independently recheck publication eligibility.
    //
    // Previously delivered image bytes cannot be recalled
    // from an already loaded browser page.
    // ========================================================

    return new Response(
      photograph,
      {
        status: 200,

        headers: {
          'Content-Type':
            EDITION_COMMUNITY_OUTPUT_MIME_TYPE,

          'Content-Length':
            String(photograph.size),

          'Content-Disposition':
            'inline; filename="photo.webp"',

          'Cache-Control':
            'no-store',

          'X-Content-Type-Options':
            'nosniff',
        },
      },
    )
  } catch (error) {
    console.error(
      '[Edition community photograph] Unexpected delivery failure:',
      error,
    )

    return photographDeliveryFailed()
  }
}
