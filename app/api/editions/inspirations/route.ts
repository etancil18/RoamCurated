
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServerApi } from '@/lib/supabase/server-api'

import { getPublicEdition } from '@/lib/editorial/publicEditions'

import {
  verifyEditionReferral,
} from '@/lib/editorial/editionReferral.server'

export const runtime = 'nodejs'

const inspirationDb =
  supabaseAdmin as unknown as SupabaseClient

export async function POST(request: Request) {
  const supabase = await supabaseServerApi()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 },
    )
  }

  // Browser requests must originate from the same site.
  const origin = request.headers.get('origin')

  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json(
      { error: 'Invalid request origin.' },
      { status: 403 },
    )
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 },
    )
  }

  const token =
    body &&
    typeof body === 'object' &&
    'referral' in body
      ? body.referral
      : null

  const referral = verifyEditionReferral(token)

  if (!referral) {
    return NextResponse.json(
      { error: 'Invalid or expired Edition referral.' },
      { status: 400 },
    )
  }

  // getPublicEdition enforces the EXISTING publication
  // rules: public, published, approved and permitted status.
  const edition = await getPublicEdition(
    referral.editionId,
  )

  if (!edition) {
    return NextResponse.json(
      { error: 'Edition unavailable.' },
      { status: 404 },
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — VERIFIED SOURCE ELIGIBILITY
  //
  // Original curated referrals:
  //   Must reference a venue in the original Edition items.
  //
  // Community referrals:
  //   Must contain a signed contributionId.
  //   The community must be enabled.
  //   The contribution must remain approved.
  //   Its Edition and venue must match the signed referral.
  //
  // A failed community referral must not fall back to
  // original curated venue eligibility.
  //
  // This preserves original Edition attribution while
  // introducing precise community-answer attribution.
  // ==========================================================

  let contributionId: string | null = null

  if (referral.contributionId) {
    // ========================================================
    // COMMUNITY'S EDITION — ENABLED COMMUNITY CHECK
    //
    // Read-only validation; submissions_open is intentionally
    // irrelevant because previously approved answers may
    // remain browsable after submissions close.
    // ========================================================

    const {
      data: communityConfig,
      error: communityConfigError,
    } = await inspirationDb
      .from('roam_editorial_edition_community_config')
      .select('edition_id')
      .eq('edition_id', referral.editionId)
      .eq('is_enabled', true)
      .maybeSingle()

    if (communityConfigError) {
      console.error(
        '[Edition inspirations] Community configuration lookup failed:',
        communityConfigError,
      )

      return NextResponse.json(
        { error: 'Unable to validate Edition community.' },
        { status: 500 },
      )
    }

    if (!communityConfig) {
      return NextResponse.json(
        { error: 'Edition community unavailable.' },
        { status: 403 },
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — APPROVED CONTRIBUTION CHECK
    //
    // All three identifiers must match:
    // - Signed contribution ID
    // - Signed Edition ID
    // - Signed venue ID
    //
    // Only currently approved contributions qualify.
    // ========================================================

    const {
      data: contribution,
      error: contributionError,
    } = await inspirationDb
      .from('roam_editorial_edition_contributions')
      .select('id')
      .eq('id', referral.contributionId)
      .eq('edition_id', referral.editionId)
      .eq('venue_id', referral.venueId)
      .eq('status', 'approved')
      .maybeSingle()

    if (contributionError) {
      console.error(
        '[Edition inspirations] Contribution lookup failed:',
        contributionError,
      )

      return NextResponse.json(
        { error: 'Unable to validate community answer.' },
        { status: 500 },
      )
    }

    if (!contribution) {
      return NextResponse.json(
        {
          error:
            'This community answer is no longer available.',
        },
        { status: 400 },
      )
    }

    contributionId = contribution.id
  } else {
    // ========================================================
    // ORIGINAL EDITION — EXISTING VENUE MEMBERSHIP RULE
    //
    // Unchanged eligibility for signed referrals generated
    // from the original editorial venue slides.
    // ========================================================

    const belongsToEdition = edition.items.some(
      (item) => item.venue_id === referral.venueId,
    )

    if (!belongsToEdition) {
      return NextResponse.json(
        { error: 'Venue does not belong to this Edition.' },
        { status: 400 },
      )
    }
  }

  // Server-controlled UTC date, matching our unique
  // constraint on Edition + user + venue + day.
  const eventDay = new Date()
    .toISOString()
    .slice(0, 10)

  const { error } = await inspirationDb
    .from('roam_editorial_edition_inspirations')
    .insert({
      edition_id: referral.editionId,
      user_id: user.id,
      venue_id: referral.venueId,

      // ======================================================
      // COMMUNITY'S EDITION — SOURCE ATTRIBUTION
      //
      // Original editorial referrals store null.
      // Approved community referrals store the validated
      // contribution ID.
      //
      // Daily uniqueness remains unchanged.
      // ======================================================

      contribution_id: contributionId,
      event_day: eventDay,
    })

  if (error) {
    // PostgreSQL unique-constraint violation:
    // an Inspired Outing is already recorded today.
    if (error.code === '23505') {
      return NextResponse.json({
        recorded: false,
        duplicate: true,
      })
    }

    console.error(
      '[Edition inspirations] Insert failed:',
      error,
    )

    return NextResponse.json(
      { error: 'Unable to record inspiration.' },
      { status: 500 },
    )
  }

  return NextResponse.json({
    recorded: true,
    duplicate: false,
  })
}
