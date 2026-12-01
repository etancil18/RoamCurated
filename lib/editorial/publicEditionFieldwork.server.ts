
import 'server-only'

import type {
  SupabaseClient,
} from '@supabase/supabase-js'

import {
  supabaseAdmin,
} from '@/lib/supabase/admin'

import {
  isFieldworkUuid,
  isFieldworkVenueCityKey,
  type FieldworkVenueCityKey,
} from '@/lib/editorial/editionFieldworkValidation'

import {
  buildPublicEditionCoverImageUrl,
} from '@/lib/editorial/editionCoverMedia'

// ============================================================
// ROAM EDITIONS — PUBLIC FIELDWORK READ MODEL
//
// Public announcements for explicitly authorized,
// pre-publication editorial initiatives.
//
// This module does not:
//
// - Expose unpublished editorial slides
// - Expose private draft editorial content
// - Expose private recommendations
// - Expose contributor identities
// - Expose administrative identities
// - Change Edition publication eligibility
// - Record Inspired Outings
// - Generate signed published Edition referrals
// - Create or modify Fieldwork configurations
//
// Public Fieldwork announcements are independent of
// authentication.
//
// All announcement visibility requirements are enforced
// server-side.
// ============================================================

// ============================================================
// FIELDWORK — SERVER DATABASE CLIENT
//
// Reuse the existing service-role infrastructure.
//
// The Fieldwork tables deliberately deny direct access to
// anonymous and authenticated browser clients.
//
// Only explicitly selected public announcement fields
// are returned by this read model.
// ============================================================

const fieldworkDb =
  supabaseAdmin as unknown as SupabaseClient

const FIELDWORK_TABLE =
  'roam_editorial_edition_fieldwork'

// ============================================================
// FIELDWORK — PUBLIC ANNOUNCEMENT SELECT
//
// Join the canonical Edition solely to enforce its
// current eligibility for pre-publication Fieldwork.
//
// Do not select private editorial descriptions, slides,
// items, design settings, creator permissions, or
// administrative audit fields.
//
// Use the verified Fieldwork Edition foreign key.
// ============================================================

const PUBLIC_FIELDWORK_SELECT = `
  edition_id,
  title,
  subtitle,
  city,
  venue_city_key,
  description,
  question,
  submissions_open,
  announced_at,
  cover_image_storage_path,
  edition:roam_editorial_editions!roam_editorial_edition_fieldwork_edition_id_fkey!inner(
    id
  )
`

// ============================================================
// FIELDWORK — DATABASE READ CONTRACT
//
// Internal representation of explicitly selected
// announcement fields.
//
// The related canonical Edition is used for filtering only
// and is not exposed through the public response contract.
// ============================================================

type PublicFieldworkRow = {
  edition_id: string
  title: string
  subtitle: string | null
  city: string
  venue_city_key: string
  description: string
  question: string
  submissions_open: boolean
  announced_at: string | null
  cover_image_storage_path: string | null
}

// ============================================================
// FIELDWORK — PUBLIC ANNOUNCEMENT CONTRACT
//
// Safe for presentation through:
//
// - Editions collection
// - Individual Fieldwork page
// - Fieldwork sharing
// - Edition-scoped venue search
// - Authenticated recommendation interface
//
// No private contributor or administrator identifiers.
// ============================================================

export type PublicEditionFieldwork = {
  editionId: string
  title: string
  subtitle: string | null
  city: string
  venueCityKey: FieldworkVenueCityKey
  description: string
  question: string
  submissionsOpen: boolean
  announcedAt: string

  // Independent custom Fieldwork cover photograph.
  // NULL retains the existing Fieldwork color preset.
  coverImageUrl: string | null
}

// ============================================================
// FIELDWORK — PUBLIC ROW NORMALIZATION
//
// Explicit field-by-field mapping prevents additional
// database properties from accidentally entering the
// public announcement contract.
// ============================================================

function normalizePublicFieldwork(
  row: PublicFieldworkRow,
): PublicEditionFieldwork | null {
  if (
    !isFieldworkUuid(row.edition_id) ||
    !isFieldworkVenueCityKey(row.venue_city_key) ||
    !row.announced_at ||
    Number.isNaN(
      Date.parse(row.announced_at),
    )
  ) {
    return null
  }

  if (
    typeof row.title !== 'string' ||
    !row.title.trim() ||
    typeof row.city !== 'string' ||
    !row.city.trim() ||
    typeof row.description !== 'string' ||
    !row.description.trim() ||
    typeof row.question !== 'string' ||
    !row.question.trim() ||
    typeof row.submissions_open !== 'boolean'
  ) {
    return null
  }

  // ==========================================================
  // FIELDWORK — CUSTOM COVER PHOTOGRAPHY
  //
  // Resolve only the independent Fieldwork cover reference.
  //
  // Never retrieve or expose canonical draft editorial artwork.
  // Never return private Storage paths or signed Storage URLs.
  //
  // The public image endpoint independently revalidates
  // announcement visibility and current photograph ownership.
  //
  // Missing or invalid references retain the existing
  // Fieldwork gradient background.
  // ==========================================================

  const coverImageUrl = buildPublicEditionCoverImageUrl(
    row.cover_image_storage_path,
    {
      editionId: row.edition_id,
      scope: 'fieldwork',
    },
  )

  return {
    editionId: row.edition_id,
    title: row.title,
    subtitle: row.subtitle,
    city: row.city,
    venueCityKey: row.venue_city_key,
    description: row.description,
    question: row.question,
    submissionsOpen: row.submissions_open,
    announcedAt: row.announced_at,
    coverImageUrl,
  }
}

// ============================================================
// FIELDWORK — SHARED PUBLIC ELIGIBILITY QUERY
//
// A Fieldwork announcement is public only when:
//
// 1. The administrator explicitly announced it.
// 2. An announcement timestamp exists.
// 3. The canonical Edition is not publicly published.
// 4. The canonical Edition has never been published.
// 5. The canonical Edition remains in an eligible status.
//
// Closed submissions do not hide an announced Fieldwork
// initiative.
//
// Previously published Editions cannot reappear as Fieldwork
// after being unpublished.
//
// Independently revalidate these conditions on every read,
// even though the database also closes Fieldwork when an
// Edition becomes ineligible.
// ============================================================

function createPublicFieldworkQuery() {
  return fieldworkDb
    .from(FIELDWORK_TABLE)
    .select(PUBLIC_FIELDWORK_SELECT)
    .eq('is_announced', true)
    .not('announced_at', 'is', null)
    .eq('edition.is_public', false)
    .is('edition.published_at', null)
    .in('edition.status', [
      'draft',
      'in_review',
      'approved',
    ])
}

// ============================================================
// FIELDWORK — PUBLIC COLLECTION
//
// Used by the existing Editions library to display
// explicitly announced upcoming editorial initiatives.
//
// Ordering:
//
// - Most recent original announcement first
// - Stable Edition UUID tie-breaker
//
// The initial collection is bounded to 100 announcements.
//
// This does not retrieve private recommendations or
// determine published Edition archive counts.
//
// Database failures propagate to the caller so they can
// be distinguished from a genuinely empty collection.
//
// The existing Editions library integration must isolate
// Fieldwork retrieval failures from published archive access.
// ============================================================

const MAX_PUBLIC_FIELDWORK_ANNOUNCEMENTS = 100

export async function getPublicEditionFieldworkCollection():
  Promise<PublicEditionFieldwork[]> {
  const { data, error } =
    await createPublicFieldworkQuery()
      .order('announced_at', {
        ascending: false,
      })
      .order('edition_id', {
        ascending: true,
      })
      .limit(
        MAX_PUBLIC_FIELDWORK_ANNOUNCEMENTS,
      )

  if (error) {
    console.error(
      '[PublicEditionFieldwork] Collection retrieval failed:',
      error,
    )

    throw error
  }

  const rows =
    (data ?? []) as unknown as PublicFieldworkRow[]

  const announcements: PublicEditionFieldwork[] = []

  for (const row of rows) {
    const announcement =
      normalizePublicFieldwork(row)

    if (announcement) {
      announcements.push(
        announcement,
      )
    }
  }

  return announcements
}

// ============================================================
// FIELDWORK — INDIVIDUAL PUBLIC ANNOUNCEMENT
//
// Used by:
//
// /editions/fieldwork/[editionId]
//
// And the corresponding Edition-scoped public venue
// search endpoint.
//
// Missing, withdrawn, published, archived, or otherwise
// ineligible Fieldwork announcements return null.
//
// Invalid UUIDs are rejected before querying the database.
//
// Closed submissions remain publicly readable.
// ============================================================

export async function getPublicEditionFieldwork(
  editionId: string,
): Promise<PublicEditionFieldwork | null> {
  if (!isFieldworkUuid(editionId)) {
    return null
  }

  const { data, error } =
    await createPublicFieldworkQuery()
      .eq(
        'edition_id',
        editionId.toLowerCase(),
      )
      .maybeSingle()

  if (error) {
    console.error(
      '[PublicEditionFieldwork] Announcement retrieval failed:',
      {
        editionId,
        error,
      },
    )

    throw error
  }

  if (!data) {
    return null
  }

  return normalizePublicFieldwork(
    data as unknown as PublicFieldworkRow,
  )
}
