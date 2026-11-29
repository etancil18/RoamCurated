
import 'server-only'

import sharp from 'sharp'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITION_COMMUNITY_MEDIA_BUCKET,
  EDITION_COMMUNITY_MEDIA_LIMITS,
  EDITION_COMMUNITY_OUTPUT_MIME_TYPE,
  buildEditionCommunityPhotoStoragePath,
  isEditionCommunityPhotoStoragePath,
  validateEditionCommunityPhotoFile,
} from '@/lib/editorial/editionCommunityMedia'

// ============================================================
// COMMUNITY'S EDITION — SERVER-SIDE PERSONAL PHOTOGRAPHY
//
// Responsible for:
// - Actual photograph content validation
// - Safe image decoding
// - Orientation correction
// - Metadata removal
// - WebP normalization
// - Private storage uploads
// - Canonical photograph ownership validation
// - Expiring signed image URLs
// - Compensating storage cleanup
//
// This module does not modify:
// - Original Edition content
// - Canonical venue photography
// - Creator collection media
// - Profile avatars
// - Flow snapshots
// - Inspired Outings
// - Existing publication or authentication logic
//
// IMPORTANT:
//
// Upload only after the contribution endpoint has verified
// authentication, Edition eligibility, submission availability,
// canonical venue identity, duplicate protection and limits.
//
// Resolve public photograph URLs only after the public reader
// has independently verified Edition and contribution visibility.
// ============================================================

const PHOTO_SIGNED_URL_TTL_SECONDS =
  15 * 60

// ============================================================
// COMMUNITY'S EDITION — MEDIA CONTRACTS
// ============================================================

type CommunityPhotoIdentity = {
  userId: string
  editionId: string
  contributionId: string
}

export type ProcessedEditionCommunityPhoto = {
  buffer: Buffer
  contentType: typeof EDITION_COMMUNITY_OUTPUT_MIME_TYPE
  width: number
  height: number
  size: number
}

// ============================================================
// COMMUNITY'S EDITION — MEDIA ERRORS
//
// Distinguish invalid user-supplied photographs from
// unexpected infrastructure and storage failures.
// ============================================================

export class EditionCommunityPhotoValidationError
  extends Error {
  constructor(message: string) {
    super(message)

    this.name =
      'EditionCommunityPhotoValidationError'
  }
}

// ============================================================
// COMMUNITY'S EDITION — ACTUAL IMAGE FORMAT VALIDATION
//
// Browser-provided MIME types are not authoritative.
//
// Sharp identifies AVIF through the HEIF image container.
// Verify AV1 compression to distinguish AVIF from HEIC.
//
// Reject unsupported formats and animated PNG photographs
// before the image is processed.
// ============================================================

function matchesDecodedImageFormat({
  declaredMimeType,
  decodedFormat,
  compression,
}: {
  declaredMimeType: string
  decodedFormat: string | undefined
  compression: string | undefined
}): boolean {
  switch (declaredMimeType) {
    case 'image/jpeg':
      return decodedFormat === 'jpeg'

    case 'image/png':
      return decodedFormat === 'png'

    case 'image/webp':
      return decodedFormat === 'webp'

    case 'image/avif':
      return (
        decodedFormat === 'heif' &&
        compression === 'av1'
      )

    default:
      return false
  }
}

// ============================================================
// COMMUNITY'S EDITION — ANIMATED PNG DETECTION
//
// APNG uses an acTL animation-control chunk.
//
// Inspect PNG chunk boundaries rather than searching for
// arbitrary text inside compressed image data.
//
// Other supported multi-frame formats are checked using
// decoded image metadata.
// ============================================================

function containsPngAnimation(
  buffer: Buffer,
): boolean {
  if (buffer.length < 8) {
    return false
  }

  let offset = 8

  while (offset + 12 <= buffer.length) {
    const chunkLength =
      buffer.readUInt32BE(offset)

    const chunkType =
      buffer.toString(
        'ascii',
        offset + 4,
        offset + 8,
      )

    const nextOffset =
      offset + 12 + chunkLength

    if (nextOffset > buffer.length) {
      throw new EditionCommunityPhotoValidationError(
        'That PNG photograph could not be read.',
      )
    }

    if (chunkType === 'acTL') {
      return true
    }

    if (chunkType === 'IEND') {
      return false
    }

    offset = nextOffset
  }

  return false
}

// ============================================================
// COMMUNITY'S EDITION — PHOTOGRAPH PROCESSING
//
// Validate the supplied file before storage.
//
// The original image is never persisted.
//
// Output:
// - WebP
// - Maximum 1600 x 1600 pixels
// - Original aspect ratio preserved
// - No upscaling
// - Orientation corrected
// - EXIF, GPS and other input metadata removed
// ============================================================

export async function processEditionCommunityPhoto(
  file: Blob,
): Promise<ProcessedEditionCommunityPhoto> {
  const validationError =
    validateEditionCommunityPhotoFile(file)

  if (validationError) {
    throw new EditionCommunityPhotoValidationError(
      validationError,
    )
  }

  const inputBuffer = Buffer.from(
    await file.arrayBuffer(),
  )

  if (
    inputBuffer.length <= 0 ||
    inputBuffer.length >
      EDITION_COMMUNITY_MEDIA_LIMITS.maximumInputBytes
  ) {
    throw new EditionCommunityPhotoValidationError(
      'Your photograph must be nonempty and 4 MB or smaller.',
    )
  }

  try {
    const image = sharp(inputBuffer, {
      failOn: 'warning',

      limitInputPixels:
        EDITION_COMMUNITY_MEDIA_LIMITS.maximumInputPixels,

      animated: false,
    })

    const metadata =
      await image.metadata()

    if (
      !matchesDecodedImageFormat({
        declaredMimeType: file.type,
        decodedFormat: metadata.format,
        compression: metadata.compression,
      })
    ) {
      throw new EditionCommunityPhotoValidationError(
        'The photograph contents do not match a supported image format.',
      )
    }

    const width = metadata.width
    const height = metadata.height

    if (
      !width ||
      !height ||
      width <= 0 ||
      height <= 0
    ) {
      throw new EditionCommunityPhotoValidationError(
        'That photograph has invalid image dimensions.',
      )
    }

    if (
      width * height >
      EDITION_COMMUNITY_MEDIA_LIMITS.maximumInputPixels
    ) {
      throw new EditionCommunityPhotoValidationError(
        'That photograph has excessively large dimensions. Choose a smaller image.',
      )
    }

    if (
      (metadata.pages ?? 1) > 1 ||
      (
        metadata.format === 'png' &&
        containsPngAnimation(inputBuffer)
      )
    ) {
      throw new EditionCommunityPhotoValidationError(
        'Animated images are not supported. Choose a still photograph.',
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — NORMALIZED PHOTOGRAPH OUTPUT
    //
    // Sharp removes input metadata by default.
    //
    // Do not add keepMetadata(), withMetadata(), or
    // withExif() here. Community photographs must not
    // retain original EXIF or GPS information.
    // ========================================================

    const {
      data: processedBuffer,
      info,
    } = await image
      .rotate()
      .resize({
        width:
          EDITION_COMMUNITY_MEDIA_LIMITS.maximumWidth,

        height:
          EDITION_COMMUNITY_MEDIA_LIMITS.maximumHeight,

        fit: 'inside',

        withoutEnlargement: true,
      })
      .webp({
        quality:
          EDITION_COMMUNITY_MEDIA_LIMITS.webpQuality,
      })
      .toBuffer({
        resolveWithObject: true,
      })

    if (
      processedBuffer.length <= 0 ||
      processedBuffer.length >
        EDITION_COMMUNITY_MEDIA_LIMITS.maximumStoredBytes ||
      info.format !== 'webp' ||
      info.width <= 0 ||
      info.height <= 0 ||
      info.width >
        EDITION_COMMUNITY_MEDIA_LIMITS.maximumWidth ||
      info.height >
        EDITION_COMMUNITY_MEDIA_LIMITS.maximumHeight
    ) {
      throw new EditionCommunityPhotoValidationError(
        'That photograph could not be prepared for publication.',
      )
    }

    return {
      buffer: processedBuffer,

      contentType:
        EDITION_COMMUNITY_OUTPUT_MIME_TYPE,

      width: info.width,

      height: info.height,

      size: processedBuffer.length,
    }
  } catch (error) {
    if (
      error instanceof
      EditionCommunityPhotoValidationError
    ) {
      throw error
    }

    console.warn(
      '[Edition community media] Photograph processing failed:',
      error,
    )

    throw new EditionCommunityPhotoValidationError(
      'Unable to read that photograph. Choose a valid JPG, PNG, WebP, or AVIF image.',
    )
  }
}

// ============================================================
// COMMUNITY'S EDITION — PRIVATE PHOTOGRAPH UPLOAD
//
// The caller provides only server-verified identities.
//
// The destination is derived internally. Arbitrary
// client-controlled paths are never accepted.
//
// A photograph cannot overwrite an existing object.
// ============================================================

export async function uploadEditionCommunityPhoto({
  identity,
  photo,
}: {
  identity: CommunityPhotoIdentity
  photo: ProcessedEditionCommunityPhoto
}): Promise<string> {
  const storagePath =
    buildEditionCommunityPhotoStoragePath(
      identity,
    )

  if (
    photo.contentType !==
      EDITION_COMMUNITY_OUTPUT_MIME_TYPE ||
    photo.buffer.length <= 0 ||
    photo.buffer.length >
      EDITION_COMMUNITY_MEDIA_LIMITS.maximumStoredBytes
  ) {
    throw new Error(
      'Invalid processed community photograph.',
    )
  }

  const { error: uploadError } =
    await supabaseAdmin.storage
      .from(EDITION_COMMUNITY_MEDIA_BUCKET)
      .upload(
        storagePath,
        photo.buffer,
        {
          contentType:
            EDITION_COMMUNITY_OUTPUT_MIME_TYPE,

          cacheControl: '60',

          upsert: false,
        },
      )

  if (uploadError) {
    console.error(
      '[Edition community media] Photograph upload failed:',
      uploadError,
    )

    throw new Error(
      'Unable to upload your photograph.',
    )
  }

  return storagePath
}

// ============================================================
// COMMUNITY'S EDITION — PUBLIC PHOTOGRAPH RESOLUTION
//
// Call only for contributions independently verified
// as publicly visible by the public community reader.
//
// Validate that the stored photograph belongs to this
// exact contributor, Edition and contribution.
//
// The bucket remains private. Return only an expiring
// signed URL, never a raw storage path as a public field.
//
// Missing or inaccessible media does not prevent
// the observation from remaining publicly visible.
// ============================================================

export async function resolveEditionCommunityPhotoUrl({
  identity,
  storagePath,
}: {
  identity: CommunityPhotoIdentity
  storagePath: string | null
}): Promise<string | null> {
  if (!storagePath) {
    return null
  }

  if (
    !isEditionCommunityPhotoStoragePath(
      storagePath,
      identity,
    )
  ) {
    console.warn(
      '[Edition community media] Invalid photograph ownership reference:',
      {
        contributionId:
          identity.contributionId,
      },
    )

    return null
  }

  try {
    const {
      data,
      error: signedUrlError,
    } = await supabaseAdmin.storage
      .from(EDITION_COMMUNITY_MEDIA_BUCKET)
      .createSignedUrl(
        storagePath,
        PHOTO_SIGNED_URL_TTL_SECONDS,
      )

    if (
      signedUrlError ||
      !data?.signedUrl
    ) {
      console.warn(
        '[Edition community media] Photograph URL resolution failed:',
        {
          contributionId:
            identity.contributionId,

          error:
            signedUrlError,
        },
      )

      return null
    }

    return data.signedUrl
  } catch (error) {
    console.warn(
      '[Edition community media] Unexpected photograph URL resolution failure:',
      {
        contributionId:
          identity.contributionId,

        error,
      },
    )

    return null
  }
}

// ============================================================
// COMMUNITY'S EDITION — PHOTOGRAPH CLEANUP
//
// Used when a newly uploaded photograph cannot be
// associated with a successfully persisted contribution.
//
// Also provides a reusable primitive for future
// authenticated photograph removal.
//
// The caller must independently verify authorization
// and that deleting the photograph is appropriate.
//
// Never delete arbitrary storage paths.
// ============================================================

export async function removeEditionCommunityPhoto({
  identity,
  storagePath,
}: {
  identity: CommunityPhotoIdentity
  storagePath: string | null
}): Promise<boolean> {
  if (!storagePath) {
    return true
  }

  if (
    !isEditionCommunityPhotoStoragePath(
      storagePath,
      identity,
    )
  ) {
    console.warn(
      '[Edition community media] Refused invalid photograph cleanup reference:',
      {
        contributionId:
          identity.contributionId,
      },
    )

    return false
  }

  try {
    const { error: cleanupError } =
      await supabaseAdmin.storage
        .from(EDITION_COMMUNITY_MEDIA_BUCKET)
        .remove([storagePath])

    if (cleanupError) {
      console.error(
        '[Edition community media] Photograph cleanup failed:',
        {
          contributionId:
            identity.contributionId,

          error:
            cleanupError,
        },
      )

      return false
    }

    return true
  } catch (error) {
    console.error(
      '[Edition community media] Unexpected photograph cleanup failure:',
      {
        contributionId:
          identity.contributionId,

        error,
      },
    )

    return false
  }
}
