
export const EDITION_COVER_MEDIA_BUCKET = 'edition-cover-media'

export const EDITION_COVER_MEDIA_LIMITS = {
  maximumInputBytes: 4 * 1024 * 1024,
  maximumStoredBytes: 5 * 1024 * 1024,
  maximumInputPixels: 40_000_000,
  maximumWidth: 2000,
  maximumHeight: 2500,
  webpQuality: 90,
} as const

export const EDITION_COVER_OUTPUT_MIME_TYPE = 'image/webp' as const

export const EDITION_COVER_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const

export const EDITION_COVER_IMAGE_ACCEPT =
  EDITION_COVER_IMAGE_MIME_TYPES.join(',')

export type EditionCoverImageMimeType =
  (typeof EDITION_COVER_IMAGE_MIME_TYPES)[number]

export const EDITION_COVER_SCOPES = [
  'editorial',
  'fieldwork',
] as const

export type EditionCoverScope =
  (typeof EDITION_COVER_SCOPES)[number]

export type EditionCoverIdentity = {
  editionId: string
  scope: EditionCoverScope
  assetId: string
}

export type EditionCoverOwner = {
  editionId: string
  scope: EditionCoverScope
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ============================================================
// EDITION COVER — SHARED VALIDATION
// ============================================================

export function isEditionCoverUuid(
  value: unknown,
): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function isEditionCoverScope(
  value: unknown,
): value is EditionCoverScope {
  return value === 'editorial' || value === 'fieldwork'
}

export function isEditionCoverImageMimeType(
  value: unknown,
): value is EditionCoverImageMimeType {
  return (
    typeof value === 'string' &&
    EDITION_COVER_IMAGE_MIME_TYPES.some(
      (mimeType) => mimeType === value,
    )
  )
}

export function validateEditionCoverImageFile(file: {
  size: number
  type: string
}): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Choose a nonempty cover photograph.'
  }

  if (file.size > EDITION_COVER_MEDIA_LIMITS.maximumInputBytes) {
    return 'Your cover photograph must be 4 MB or smaller.'
  }

  if (!isEditionCoverImageMimeType(file.type)) {
    return 'Choose a JPG, PNG, WebP, or AVIF photograph.'
  }

  return null
}

// ============================================================
// EDITION COVER — CANONICAL STORAGE PATH
//
// Format:
//
// {editionId}/{scope}/{assetId}.webp
//
// No arbitrary paths, external URLs or cross-Edition
// references are permitted.
// ============================================================

export function buildEditionCoverStoragePath({
  editionId,
  scope,
  assetId,
}: EditionCoverIdentity): string {
  if (
    !isEditionCoverUuid(editionId) ||
    !isEditionCoverScope(scope) ||
    !isEditionCoverUuid(assetId)
  ) {
    throw new Error('Invalid Edition cover identity.')
  }

  return [
    editionId.toLowerCase(),
    scope,
    `${assetId.toLowerCase()}.webp`,
  ].join('/')
}

export function parseEditionCoverStoragePath(
  storagePath: unknown,
): EditionCoverIdentity | null {
  if (typeof storagePath !== 'string') {
    return null
  }

  const segments = storagePath.split('/')

  if (segments.length !== 3) {
    return null
  }

  const [editionId, scope, filename] = segments

  if (
    !isEditionCoverUuid(editionId) ||
    !isEditionCoverScope(scope) ||
    !filename.endsWith('.webp')
  ) {
    return null
  }

  const assetId = filename.slice(0, -5)

  if (!isEditionCoverUuid(assetId)) {
    return null
  }

  const identity: EditionCoverIdentity = {
    editionId: editionId.toLowerCase(),
    scope,
    assetId: assetId.toLowerCase(),
  }

  if (buildEditionCoverStoragePath(identity) !== storagePath) {
    return null
  }

  return identity
}

export function isEditionCoverStoragePath(
  storagePath: unknown,
  owner: EditionCoverOwner,
): storagePath is string {
  if (
    !isEditionCoverUuid(owner.editionId) ||
    !isEditionCoverScope(owner.scope)
  ) {
    return false
  }

  const identity = parseEditionCoverStoragePath(storagePath)

  return (
    identity !== null &&
    identity.editionId === owner.editionId.toLowerCase() &&
    identity.scope === owner.scope
  )
}

// ============================================================
// EDITION COVER — CANONICAL DESIGN SETTINGS
//
// Read only the optional cover photograph reference.
//
// Never modify the existing palette, sticker configuration
// or any unrelated design settings.
// ============================================================

export function getEditionCoverStoragePath(
  editionId: string,
  designSettings: unknown,
): string | null {
  if (
    designSettings === null ||
    typeof designSettings !== 'object' ||
    Array.isArray(designSettings)
  ) {
    return null
  }

  const settings = designSettings as Record<string, unknown>
  const storagePath = settings.cover_image_storage_path

  return isEditionCoverStoragePath(storagePath, {
    editionId,
    scope: 'editorial',
  })
    ? storagePath
    : null
}

// ============================================================
// EDITION COVER — SAME-ORIGIN IMAGE ENDPOINTS
//
// Public and administrative image delivery remain separate.
//
// These helpers construct URLs only. Authorization and
// current visibility must be verified by the corresponding
// server endpoint before returning photograph bytes.
//
// Include the asset UUID to distinguish replaced artwork.
// ============================================================

export function buildPublicEditionCoverImageUrl(
  storagePath: unknown,
  owner: EditionCoverOwner,
): string | null {
  if (!isEditionCoverStoragePath(storagePath, owner)) {
    return null
  }

  const identity = parseEditionCoverStoragePath(storagePath)

  if (!identity) {
    return null
  }

  return [
    '/api/editions',
    encodeURIComponent(identity.editionId),
    'cover',
    identity.scope,
    encodeURIComponent(identity.assetId),
  ].join('/')
}

export function buildAdminEditionCoverImageUrl(
  storagePath: unknown,
  owner: EditionCoverOwner,
): string | null {
  if (!isEditionCoverStoragePath(storagePath, owner)) {
    return null
  }

  const identity = parseEditionCoverStoragePath(storagePath)

  if (!identity) {
    return null
  }

  return [
    '/api/venue-admin/editorial',
    encodeURIComponent(identity.editionId),
    'cover',
    identity.scope,
    encodeURIComponent(identity.assetId),
  ].join('/')
}
