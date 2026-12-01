
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  buildAdminEditionCoverImageUrl,
  buildPublicEditionCoverImageUrl,
  getEditionCoverStoragePath,
  isEditionCoverStoragePath,
  parseEditionCoverStoragePath,
  type EditionCoverOwner,
} from '@/lib/editorial/editionCoverMedia'

import {
  removeEditionCoverImage,
} from '@/lib/editorial/editionCoverMedia.server'

const coverDb = supabaseAdmin as unknown as SupabaseClient

const EDITIONS_TABLE = 'roam_editorial_editions'
const FIELDWORK_TABLE = 'roam_editorial_edition_fieldwork'

type EditionRow = {
  id: string
  status: string
  is_public: boolean
  published_at: string | null
  approved_at: string | null
  design_settings: unknown
}

type FieldworkCoverRow = {
  edition_id: string
  cover_image_storage_path: string | null
}

export type EditionCoverAccess = {
  editionId: string
  scope: EditionCoverOwner['scope']
  storagePath: string | null
  editable: boolean
}

export type EditionCoverMutationResult = {
  edition_id: string
  scope: EditionCoverOwner['scope']
  storage_path: string | null
  previous_storage_path: string | null
  changed: boolean
}

// ============================================================
// EDITION COVER — ADMINISTRATIVE ELIGIBILITY
// ============================================================

function isFieldworkEligible(edition: EditionRow): boolean {
  return (
    edition.is_public === false &&
    edition.published_at === null &&
    ['draft', 'in_review', 'approved'].includes(edition.status)
  )
}

function validateStoredReference(
  storagePath: unknown,
  owner: EditionCoverOwner,
): string | null {
  if (storagePath === null || storagePath === undefined) {
    return null
  }

  if (!isEditionCoverStoragePath(storagePath, owner)) {
    throw new Error('Invalid persisted Edition cover reference.')
  }

  return storagePath
}

// ============================================================
// EDITION COVER — PRIVATE ADMINISTRATIVE LOOKUP
//
// Call only after requireVenueAdmin() has succeeded.
//
// Historical cover references remain readable by admins.
// Editing eligibility is evaluated separately.
// ============================================================

export async function loadAdminEditionCover(
  owner: EditionCoverOwner,
): Promise<EditionCoverAccess | null> {
  const { data: edition, error: editionError } = await coverDb
    .from(EDITIONS_TABLE)
    .select('id, status, is_public, published_at, approved_at, design_settings')
    .eq('id', owner.editionId)
    .maybeSingle<EditionRow>()

  if (editionError) {
    throw editionError
  }

  if (!edition) {
    return null
  }

  if (owner.scope === 'editorial') {
    const settings = edition.design_settings as Record<string, unknown> | null

    const storagePath = validateStoredReference(
      settings?.cover_image_storage_path,
      owner,
    )

    return {
      editionId: edition.id,
      scope: owner.scope,
      storagePath,
      editable: edition.status === 'draft',
    }
  }

  const { data: fieldwork, error: fieldworkError } = await coverDb
    .from(FIELDWORK_TABLE)
    .select('edition_id, cover_image_storage_path')
    .eq('edition_id', owner.editionId)
    .maybeSingle<FieldworkCoverRow>()

  if (fieldworkError) {
    throw fieldworkError
  }

  if (!fieldwork) {
    return null
  }

  return {
    editionId: edition.id,
    scope: owner.scope,
    storagePath: validateStoredReference(
      fieldwork.cover_image_storage_path,
      owner,
    ),
    editable: isFieldworkEligible(edition),
  }
}

// ============================================================
// EDITION COVER — PUBLIC PHOTOGRAPH ELIGIBILITY
//
// Preserve existing publication rules.
//
// Never return canonical draft artwork through the public
// Fieldwork route. Fieldwork has its own cover reference.
// ============================================================

export async function loadPublicEditionCover(
  owner: EditionCoverOwner,
): Promise<string | null> {
  if (owner.scope === 'editorial') {
    const { data, error } = await coverDb
      .from(EDITIONS_TABLE)
      .select('id, design_settings')
      .eq('id', owner.editionId)
      .eq('is_public', true)
      .not('published_at', 'is', null)
      .not('approved_at', 'is', null)
      .in('status', ['approved', 'archived'])
      .maybeSingle<{
        id: string
        design_settings: unknown
      }>()

    if (error) {
      throw error
    }

    if (!data) {
      return null
    }

    return getEditionCoverStoragePath(
      data.id,
      data.design_settings,
    )
  }

  const { data, error } = await coverDb
    .from(FIELDWORK_TABLE)
    .select(`
      edition_id,
      cover_image_storage_path,
      edition:roam_editorial_editions!roam_editorial_edition_fieldwork_edition_id_fkey!inner(
        id
      )
    `)
    .eq('edition_id', owner.editionId)
    .eq('is_announced', true)
    .not('announced_at', 'is', null)
    .eq('edition.is_public', false)
    .is('edition.published_at', null)
    .in('edition.status', ['draft', 'in_review', 'approved'])
    .maybeSingle<FieldworkCoverRow>()

  if (error) {
    throw error
  }

  if (!data) {
    return null
  }

  return isEditionCoverStoragePath(
    data.cover_image_storage_path,
    owner,
  )
    ? data.cover_image_storage_path
    : null
}

// ============================================================
// EDITION COVER — ADMINISTRATIVE RESPONSE CONTRACT
//
// Return same-origin preview URLs rather than private
// Storage URLs or raw storage paths.
// ============================================================

export function buildAdminEditionCoverResponse(
  cover: EditionCoverAccess,
) {
  const identity = parseEditionCoverStoragePath(
    cover.storagePath,
  )

  return {
    editionId: cover.editionId,
    scope: cover.scope,
    editable: cover.editable,
    assetId: identity?.assetId ?? null,
    hasCustomCover: identity !== null,
    imageUrl: buildAdminEditionCoverImageUrl(
      cover.storagePath,
      cover,
    ),
  }
}

export function resolvePublicEditionCoverImageUrl(
  storagePath: unknown,
  owner: EditionCoverOwner,
): string | null {
  return buildPublicEditionCoverImageUrl(
    storagePath,
    owner,
  )
}

// ============================================================
// EDITION COVER — PROTECTED DATABASE MUTATION
//
// The database independently verifies eligibility,
// canonical ownership, object existence and concurrency.
// ============================================================

export async function saveEditionCoverReference({
  owner,
  adminUserId,
  storagePath,
  expectedStoragePath,
}: {
  owner: EditionCoverOwner
  adminUserId: string
  storagePath: string | null
  expectedStoragePath: string | null
}) {
  return coverDb.rpc('save_edition_cover_image', {
    p_edition_id: owner.editionId,
    p_admin_user_id: adminUserId,
    p_scope: owner.scope,
    p_storage_path: storagePath,
    p_expected_storage_path: expectedStoragePath,
  })
}

// ============================================================
// EDITION COVER — MUTATION RESULT VALIDATION
// ============================================================

export function isEditionCoverMutationResult(
  value: unknown,
  owner: EditionCoverOwner,
  expectedStoragePath: string | null,
  storagePath: string | null,
): value is EditionCoverMutationResult {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return false
  }

  const result = value as Record<string, unknown>

  return (
    result.edition_id === owner.editionId &&
    result.scope === owner.scope &&
    result.storage_path === storagePath &&
    result.previous_storage_path === expectedStoragePath &&
    result.changed === (
      expectedStoragePath !== storagePath
    )
  )
}

// ============================================================
// EDITION COVER — SAFE COMPENSATING CLEANUP
//
// Only remove a known, canonical object after confirming
// that it is no longer the current cover reference.
//
// Callers must not reuse previously uploaded asset IDs.
// ============================================================

export async function cleanupUnreferencedEditionCover({
  owner,
  storagePath,
}: {
  owner: EditionCoverOwner
  storagePath: string | null
}): Promise<boolean> {
  if (!storagePath) {
    return true
  }

  if (!isEditionCoverStoragePath(storagePath, owner)) {
    return false
  }

  try {
    const currentCover = await loadAdminEditionCover(owner)

    if (currentCover?.storagePath === storagePath) {
      return false
    }

    return removeEditionCoverImage({
      owner,
      storagePath,
    })
  } catch (error) {
    console.error(
      '[Edition cover access] Cleanup verification failed:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
        error,
      },
    )

    return false
  }
}
