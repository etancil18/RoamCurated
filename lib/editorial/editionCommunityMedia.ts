
/* =========================================================
 * COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
 *
 * Shared browser-safe media contract.
 *
 * Used by:
 * - EditionCommunitySubmission
 * - Authenticated contribution endpoint
 * - Server-side photograph processing
 * - Public community media resolution
 *
 * Does not modify or depend on creator collections,
 * profile avatars, Flow snapshots, or venue photography.
 * ======================================================= */

/* =========================================================
 * Storage
 * ======================================================= */

export const EDITION_COMMUNITY_MEDIA_BUCKET =
  'edition-community-media'

/* =========================================================
 * Limits
 * ======================================================= */

export const EDITION_COMMUNITY_MEDIA_LIMITS = {
  maximumPhotos: 1,

  maximumInputBytes:
    4 * 1024 * 1024,

  maximumStoredBytes:
    5 * 1024 * 1024,

  maximumInputPixels:
    40_000_000,

  maximumWidth:
    1600,

  maximumHeight:
    1600,

  webpQuality:
    85,
} as const

/* =========================================================
 * Supported input formats
 * ======================================================= */

export type EditionCommunityImageMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif'

export const EDITION_COMMUNITY_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const

export const EDITION_COMMUNITY_MEDIA_ACCEPT =
  EDITION_COMMUNITY_IMAGE_MIME_TYPES.join(',')

const SUPPORTED_IMAGE_MIME_TYPES =
  new Set<string>(
    EDITION_COMMUNITY_IMAGE_MIME_TYPES,
  )

/* =========================================================
 * Processed photograph format
 *
 * Uploaded photographs are normalized on the server.
 * Only the processed WebP output is persisted.
 * ======================================================= */

export const EDITION_COMMUNITY_OUTPUT_MIME_TYPE =
  'image/webp'

export const EDITION_COMMUNITY_OUTPUT_FILENAME =
  'photo.webp'

/* =========================================================
 * MIME validation
 *
 * This validates the declared input MIME type only.
 * Actual image contents must be independently decoded
 * and validated by the server-side processor.
 * ======================================================= */

export function isEditionCommunityImageMimeType(
  value: string,
): value is EditionCommunityImageMimeType {
  return SUPPORTED_IMAGE_MIME_TYPES.has(value)
}

/* =========================================================
 * Shared file validation
 *
 * Suitable for immediate browser feedback and initial
 * server-side request validation.
 *
 * Does not replace actual server-side image decoding.
 * ======================================================= */

export function validateEditionCommunityPhotoFile(
  file: {
    size: number
    type: string
  },
): string | null {
  if (
    !isEditionCommunityImageMimeType(file.type)
  ) {
    return 'Choose a JPG, PNG, WebP, or AVIF photograph.'
  }

  if (
    !Number.isFinite(file.size) ||
    file.size <= 0
  ) {
    return 'That photograph appears to be empty. Choose another image.'
  }

  if (
    file.size >
    EDITION_COMMUNITY_MEDIA_LIMITS.maximumInputBytes
  ) {
    return 'Your photograph must be 4 MB or smaller.'
  }

  return null
}

/* =========================================================
 * Canonical storage identity
 *
 * All storage paths are generated from trusted,
 * server-verified identifiers.
 *
 * The client cannot choose the storage path.
 * ======================================================= */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type EditionCommunityMediaIdentity = {
  userId: string
  editionId: string
  contributionId: string
}

/* =========================================================
 * Canonical storage path
 * ======================================================= */

export function buildEditionCommunityPhotoStoragePath({
  userId,
  editionId,
  contributionId,
}: EditionCommunityMediaIdentity): string {
  if (
    !UUID_PATTERN.test(userId) ||
    !UUID_PATTERN.test(editionId) ||
    !UUID_PATTERN.test(contributionId)
  ) {
    throw new Error(
      'Invalid community photograph storage identity.',
    )
  }

  return [
    userId.toLowerCase(),
    editionId.toLowerCase(),
    contributionId.toLowerCase(),
    EDITION_COMMUNITY_OUTPUT_FILENAME,
  ].join('/')
}

/* =========================================================
 * Stored photograph ownership validation
 *
 * A contribution can resolve only its own canonical
 * photograph object.
 *
 * Arbitrary URLs, unrelated storage objects, and
 * photographs belonging to other contributions are
 * not accepted.
 * ======================================================= */

export function isEditionCommunityPhotoStoragePath(
  storagePath: unknown,
  identity: EditionCommunityMediaIdentity,
): storagePath is string {
  if (
    typeof storagePath !== 'string' ||
    !storagePath
  ) {
    return false
  }

  try {
    return (
      storagePath ===
      buildEditionCommunityPhotoStoragePath(
        identity,
      )
    )
  } catch {
    return false
  }
}
