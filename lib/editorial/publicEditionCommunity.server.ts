
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase/admin'

// ============================================================
// COMMUNITY'S EDITION — PUBLIC ANSWER REFERRALS
//
// Reuse the existing signed Edition referral system.
// Community venue eligibility must also be enforced by
// the Inspiration recording endpoint.
// ============================================================

import {
  createEditionReferral,
} from '@/lib/editorial/editionReferral.server'

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Reuse the original Edition's canonical image normalization.
//
// Validate contribution-specific photograph ownership before
// exposing a privacy-preserving public photograph endpoint.
//
// Never expose private storage paths, internal contributor
// user IDs, or signed Supabase Storage URLs.
// ============================================================

import {
  normalizeEditorialImageUrl,
} from '@/lib/editorial/publicEditions'

import {
  isEditionCommunityPhotoStoragePath,
} from '@/lib/editorial/editionCommunityMedia'

// ============================================================
// COMMUNITY'S EDITION — PUBLIC READ MODEL
//
// Reads only:
// - Explicitly enabled community configuration
// - Aggregate Inspired Outings count
// - Publicly visible community venue contributions
// - Canonical venue details
// - Public-facing contributor usernames
//
// PUBLICATION CONTRACT:
//
// Authenticated Roamers may publish valid answers immediately.
// The contribution endpoint assigns status = 'approved'.
//
// Here, 'approved' is the existing public visibility state;
// it does not require prior manual editorial approval.
//
// Rejected or hidden contributions remain excluded.
//
// Does not expose inspiration user IDs or raw events.
// Does not expose pending/rejected contributions.
// Does not change the existing Edition reader or loader.
//
// IMPORTANT:
// Call only after getPublicEdition(editionId) has
// successfully verified public publication eligibility.
// ============================================================

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ============================================================
// COMMUNITY'S EDITION — PUBLIC DISPLAY LIMIT
//
// Initial public read returns up to 12 visible answers.
// Pagination can be added independently later.
//
// Immediate publication does not change this display limit.
// ============================================================

const PUBLIC_CONTRIBUTION_LIMIT = 12

type CommunityConfigRow = {
  edition_id: string
  heading: string
  question: string
  is_enabled: boolean
  submissions_open: boolean
}

// ============================================================
// COMMUNITY'S EDITION — PUBLIC CONTRIBUTION TYPES
//
// Internal records retain author and venue identifiers
// only long enough to resolve safe public presentation.
//
// Do not return author user IDs to the public page.
// ============================================================

type ApprovedContributionRow = {
  id: string
  edition_id: string
  user_id: string
  venue_id: string
  observation: string
  featured_at: string | null
  created_at: string

  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
  //
  // Internal storage reference only.
  // Never return this field in the public contribution.
  photo_storage_path: string | null
}

type CommunityVenueRow = {
  id: string
  name: string | null
  city: string | null

  // COMMUNITY'S EDITION — CANONICAL VENUE PHOTOGRAPHY
  //
  // Used as the fallback when a contribution does not
  // contain an available personal photograph.
  cover: string | null
}

type CommunityContributorRow = {
  id: string
  username: string | null
}

// ============================================================
// COMMUNITY'S EDITION — PUBLIC CONTRIBUTION CONTRACT
//
// This contains only data intended for display.
//
// venueHref contains a signed, expiring Edition referral.
// The source contribution ID is deliberately retained for
// future contribution-level attribution and navigation.
//
// No pending moderation details or private user data.
// ============================================================

export type PublicEditionCommunityContribution = {
  id: string
  venueId: string
  venueName: string
  venueCity: string | null
  venueHref: string
  observation: string
  contributorUsername: string | null
  featuredAt: string | null

  // ==========================================================
  // COMMUNITY'S EDITION — PUBLIC PHOTOGRAPHY
  //
  // personalPhotoUrl:
  // Contribution-specific public photograph endpoint.
  //
  // venueCoverUrl:
  // Existing canonical venue cover, normalized using
  // the original Edition's image resolution function.
  //
  // Keep these sources separate so the presentation can
  // preserve accurate photograph provenance and attribution.
  //
  // Neither field exposes an internal media storage path.
  // ==========================================================

  personalPhotoUrl: string | null
  venueCoverUrl: string | null
}

export type PublicEditionCommunitySummary = {
  editionId: string
  heading: string
  question: string
  submissionsOpen: boolean
  inspiredOutings: number

  // COMMUNITY'S EDITION — PUBLICLY VISIBLE ANSWERS
  contributions: PublicEditionCommunityContribution[]
}

// ============================================================
// COMMUNITY'S EDITION — PUBLIC PERSONAL PHOTOGRAPH RESOLUTION
//
// Resolve only a contribution-specific public endpoint.
//
// Validate that the stored photograph reference belongs
// to the exact contributor, Edition and contribution.
//
// Do not return the storage path itself.
//
// Do not generate a signed Supabase Storage URL.
//
// The dedicated photograph endpoint independently checks
// public Edition eligibility, community configuration,
// approved contribution status, photograph ownership,
// and actual storage availability on every image request.
//
// This helper establishes a public photograph reference.
// It does not guarantee that the storage object still exists.
//
// The presentation layer must fall back to the canonical
// venue cover if the photograph fails to load.
// ============================================================

function resolvePublicCommunityPhotoUrl(
  contribution: ApprovedContributionRow,
): string | null {
  const storagePath =
    contribution.photo_storage_path

  if (!storagePath) {
    return null
  }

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
      '[Edition community] Invalid photograph ownership reference:',
      {
        contributionId: contribution.id,
      },
    )

    return null
  }

  return (
    `/api/editions/${encodeURIComponent(
      contribution.edition_id,
    )}/contributions/${encodeURIComponent(
      contribution.id,
    )}/photo`
  )
}

// ============================================================
// COMMUNITY'S EDITION — LOAD PUBLIC ANSWERS
//
// Only contributions with status = 'approved' are returned.
//
// The authenticated submission endpoint immediately assigns
// this status to valid new answers. No manual approval is
// required for publication.
//
// The same filter also allows contributions to be removed
// from public view later by changing their status.
//
// Featured contributions appear first, followed by
// other visible answers in reverse chronological order.
//
// Canonical venue records are resolved separately.
// A missing venue is never represented as a valid link.
//
// Only usernames are read from profiles.
// No email, full name, or private profile fields are read.
//
// A signed Edition referral is generated for each visible
// community venue, using the existing referral contract.
// ============================================================

async function loadApprovedCommunityContributions(
  editionId: string,
): Promise<PublicEditionCommunityContribution[]> {
  const {
    data: contributionData,
    error: contributionError,
  } = await communityDb
    .from('roam_editorial_edition_contributions')
    .select(
      `
        id,
        edition_id,
        user_id,
        venue_id,
        observation,
        featured_at,
        created_at,
        photo_storage_path
      `,
    )
    .eq('edition_id', editionId)
    .eq('status', 'approved')
    .order('featured_at', {
      ascending: false,
      nullsFirst: false,
    })
    .order('created_at', {
      ascending: false,
    })
    .order('id', {
      ascending: false,
    })
    .limit(PUBLIC_CONTRIBUTION_LIMIT)

  if (contributionError) {
    throw contributionError
  }

  const contributions =
    (contributionData ?? []) as ApprovedContributionRow[]

  if (contributions.length === 0) {
    return []
  }

  // ==========================================================
  // CANONICAL VENUE RESOLUTION
  //
  // The contribution's venue_id is authoritative.
  // Do not trust a stored venue name or arbitrary URL.
  // ==========================================================

  const venueIds = [
    ...new Set(
      contributions.map(
        (contribution) => contribution.venue_id,
      ),
    ),
  ]

  // ==========================================================
  // COMMUNITY'S EDITION — CANONICAL VENUE COVER
  //
  // Retrieve the existing venue cover alongside its
  // canonical name and city.
  //
  // No modifications are made to the venues table or
  // its existing photography.
  // ==========================================================

  const {
    data: venueData,
    error: venueError,
  } = await communityDb
    .from('venues')
    .select('id, name, city, cover')
    .in('id', venueIds)

  if (venueError) {
    throw venueError
  }

  const venues =
    (venueData ?? []) as CommunityVenueRow[]

  const venueMap = new Map(
    venues.map((venue) => [venue.id, venue]),
  )

  // ==========================================================
  // PUBLIC CONTRIBUTOR IDENTITY
  //
  // Resolve usernames only. A missing username is rendered
  // anonymously by the public UI as "Roamer".
  //
  // Internal user IDs never leave this server helper.
  // ==========================================================

  const userIds = [
    ...new Set(
      contributions.map(
        (contribution) => contribution.user_id,
      ),
    ),
  ]

  const {
    data: contributorData,
    error: contributorError,
  } = await communityDb
    .from('profiles')
    .select('id, username')
    .in('id', userIds)

  if (contributorError) {
    throw contributorError
  }

  const contributors =
    (contributorData ?? []) as CommunityContributorRow[]

  const contributorMap = new Map(
    contributors.map(
      (contributor) => [
        contributor.id,
        contributor,
      ],
    ),
  )

  // ==========================================================
  // PUBLIC PRESENTATION
  //
  // Preserve the visible contribution order.
  // Do not expose contributions with missing venues.
  //
  // Each link carries a signed Edition referral.
  // ==========================================================

  const publicContributions:
    PublicEditionCommunityContribution[] = []

  for (const contribution of contributions) {
    const venue = venueMap.get(
      contribution.venue_id,
    )

    if (
      !venue ||
      !venue.name ||
      !venue.name.trim()
    ) {
      continue
    }

    const contributor = contributorMap.get(
      contribution.user_id,
    )

    // ========================================================
    // COMMUNITY'S EDITION — PRECISE SOURCE ATTRIBUTION
    //
    // The signed referral identifies the exact publicly
    // visible contribution that recommended this venue.
    //
    // The Inspiration endpoint must independently verify
    // that this contribution remains approved and matches
    // both the Edition and venue.
    //
    // Original curated Edition referrals are unaffected.
    // ========================================================

    const referral = createEditionReferral({
      editionId,
      venueId: contribution.venue_id,
      contributionId: contribution.id,
    })

    const params = new URLSearchParams({
      edition_ref: referral,
    })

    // ========================================================
    // COMMUNITY'S EDITION — PHOTOGRAPHY RESOLUTION
    //
    // Resolve personal and canonical venue photography
    // independently.
    //
    // Personal photography retains its exact contribution
    // identity and never borrows another Roamer's photograph.
    //
    // Canonical venue covers reuse the existing original
    // Edition image normalization behavior.
    //
    // Preserve both sources for presentation-level fallback:
    //
    // 1. Eligible personal photograph
    // 2. Canonical venue cover
    // 3. Typography-only presentation
    //
    // Photograph availability does not determine whether
    // an approved observation remains publicly visible.
    // ========================================================

    const personalPhotoUrl =
      resolvePublicCommunityPhotoUrl(
        contribution,
      )

    const venueCoverUrl =
      normalizeEditorialImageUrl(
        venue.cover,
      )

    publicContributions.push({
      id: contribution.id,
      venueId: contribution.venue_id,
      venueName: venue.name,
      venueCity: venue.city ?? null,
      venueHref:
        `/venue-profile/${encodeURIComponent(
          contribution.venue_id,
        )}?${params.toString()}`,
      observation: contribution.observation,
      contributorUsername:
        contributor?.username?.trim() || null,
      featuredAt: contribution.featured_at,

      // COMMUNITY'S EDITION — PUBLIC PHOTOGRAPHY
      personalPhotoUrl,
      venueCoverUrl,
    })
  }

  return publicContributions
}

export async function getPublicEditionCommunitySummary(
  editionId: string,
): Promise<PublicEditionCommunitySummary | null> {
  if (!UUID_PATTERN.test(editionId)) {
    return null
  }

  // Fail closed unless the Edition itself remains public.
  // This prevents accidental disclosure if this helper
  // is called independently of the normal Edition page.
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
    .in('status', ['approved', 'archived'])
    .maybeSingle()

  if (editionError) throw editionError

  if (!edition) {
    return null
  }

  const {
    data: configData,
    error: configError,
  } = await communityDb
    .from('roam_editorial_edition_community_config')
    .select(
      'edition_id, heading, question, is_enabled, submissions_open',
    )
    .eq('edition_id', editionId)
    .eq('is_enabled', true)
    .maybeSingle()

  if (configError) throw configError

  if (!configData) {
    return null
  }

  const config = configData as CommunityConfigRow

  const {
    count,
    error: countError,
  } = await communityDb
    .from('roam_editorial_edition_inspirations')
    .select('id', {
      count: 'exact',
      head: true,
    })
    .eq('edition_id', editionId)

  if (countError) throw countError

  // ==========================================================
  // COMMUNITY'S EDITION — IMMEDIATELY PUBLISHED ANSWERS
  //
  // Additive load after the existing public eligibility,
  // community configuration, and inspiration count checks.
  //
  // Valid community submissions are inserted directly with
  // status = 'approved' by the authenticated POST endpoint.
  //
  // This existing approved-only reader therefore displays
  // those answers without an editorial review step.
  //
  // Pending, rejected, or otherwise nonpublic answers
  // remain excluded from the public Edition page.
  // ==========================================================

  const contributions =
    await loadApprovedCommunityContributions(
      editionId,
    )

  return {
    editionId: config.edition_id,
    heading: config.heading,
    question: config.question,
    submissionsOpen: config.submissions_open,
    inspiredOutings: count ?? 0,

    // COMMUNITY'S EDITION — PUBLICLY VISIBLE ANSWERS
    contributions,
  }
}
