
import 'server-only'

import sharp from 'sharp'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITION_COVER_MEDIA_BUCKET,
  EDITION_COVER_MEDIA_LIMITS,
  EDITION_COVER_OUTPUT_MIME_TYPE,
  buildEditionCoverStoragePath,
  isEditionCoverStoragePath,
  validateEditionCoverImageFile,
  type EditionCoverIdentity,
  type EditionCoverOwner,
} from '@/lib/editorial/editionCoverMedia'

// ============================================================
// ROAM EDITIONS — SERVER-SIDE COVER PHOTOGRAPHY
//
// Responsible for:
//
// - Actual image content validation
// - Safe image decoding
// - Orientation correction
// - EXIF and GPS metadata removal
// - WebP normalization
// - Private storage uploads
// - Canonical storage path validation
// - Private photograph retrieval
// - Authorized storage cleanup
//
// Does not modify:
//
// - Existing Roam branding
// - Sticker configuration
// - Editorial typography
// - Editorial palettes
// - Venue slides
// - Context slides
// - Closing slides
// - Publication rules
// - Fieldwork availability
//
// Authorization, publication eligibility and database
// mutations remain the responsibility of the calling
// server endpoints.
// ============================================================

export type ProcessedEditionCoverImage = {
  buffer: Buffer
  contentType: typeof EDITION_COVER_OUTPUT_MIME_TYPE
  width: number
  height: number
  size: number
}

export type StoredEditionCoverImage = {
  buffer: Buffer
  contentType: typeof EDITION_COVER_OUTPUT_MIME_TYPE
  size: number
}

export class EditionCoverImageValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EditionCoverImageValidationError'
  }
}

// ============================================================
// EDITION COVER — ACTUAL IMAGE FORMAT VALIDATION
//
// Browser-provided MIME types are not authoritative.
//
// Sharp identifies AVIF through the HEIF image container.
// Require AV1 compression to distinguish AVIF from HEIC.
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
// EDITION COVER — ANIMATED PNG DETECTION
//
// Inspect actual PNG chunk boundaries for animation-control
// metadata instead of searching arbitrary compressed bytes.
// ============================================================

function containsPngAnimation(buffer: Buffer): boolean {
  if (buffer.length < 8) {
    return false
  }

  let offset = 8

  while (offset + 12 <= buffer.length) {
    const chunkLength = buffer.readUInt32BE(offset)
    const chunkType = buffer.toString(
      'ascii',
      offset + 4,
      offset + 8,
    )

    const nextOffset = offset + 12 + chunkLength

    if (nextOffset > buffer.length) {
      throw new EditionCoverImageValidationError(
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
// EDITION COVER — IMAGE PROCESSING
//
// Output:
//
// - WebP
// - Maximum 2000 x 2500 pixels
// - Original aspect ratio preserved
// - No upscaling
// - Orientation corrected
// - Input metadata removed
//
// The renderer performs the existing portrait cover crop.
// No branding or typography is embedded into the image.
// ============================================================

export async function processEditionCoverImage(
  file: Blob,
): Promise<ProcessedEditionCoverImage> {
  const validationError = validateEditionCoverImageFile(file)

  if (validationError) {
    throw new EditionCoverImageValidationError(validationError)
  }

  const inputBuffer = Buffer.from(await file.arrayBuffer())

  if (
    inputBuffer.length <= 0 ||
    inputBuffer.length >
      EDITION_COVER_MEDIA_LIMITS.maximumInputBytes
  ) {
    throw new EditionCoverImageValidationError(
      'Your cover photograph must be nonempty and 4 MB or smaller.',
    )
  }

  try {
    const image = sharp(inputBuffer, {
      failOn: 'warning',
      limitInputPixels:
        EDITION_COVER_MEDIA_LIMITS.maximumInputPixels,
      animated: false,
    })

    const metadata = await image.metadata()

    if (
      !matchesDecodedImageFormat({
        declaredMimeType: file.type,
        decodedFormat: metadata.format,
        compression: metadata.compression,
      })
    ) {
      throw new EditionCoverImageValidationError(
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
      throw new EditionCoverImageValidationError(
        'That photograph has invalid image dimensions.',
      )
    }

    if (
      width * height >
      EDITION_COVER_MEDIA_LIMITS.maximumInputPixels
    ) {
      throw new EditionCoverImageValidationError(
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
      throw new EditionCoverImageValidationError(
        'Animated images are not supported. Choose a still photograph.',
      )
    }

    // Sharp removes input metadata by default.
    // Do not preserve original EXIF or GPS metadata.

    const {
      data: processedBuffer,
      info,
    } = await image
      .rotate()
      .resize({
        width: EDITION_COVER_MEDIA_LIMITS.maximumWidth,
        height: EDITION_COVER_MEDIA_LIMITS.maximumHeight,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality: EDITION_COVER_MEDIA_LIMITS.webpQuality,
      })
      .toBuffer({
        resolveWithObject: true,
      })

    if (
      processedBuffer.length <= 0 ||
      processedBuffer.length >
        EDITION_COVER_MEDIA_LIMITS.maximumStoredBytes ||
      info.format !== 'webp' ||
      info.width <= 0 ||
      info.height <= 0 ||
      info.width > EDITION_COVER_MEDIA_LIMITS.maximumWidth ||
      info.height > EDITION_COVER_MEDIA_LIMITS.maximumHeight
    ) {
      throw new EditionCoverImageValidationError(
        'That photograph could not be prepared for the editorial cover.',
      )
    }

    return {
      buffer: processedBuffer,
      contentType: EDITION_COVER_OUTPUT_MIME_TYPE,
      width: info.width,
      height: info.height,
      size: processedBuffer.length,
    }
  } catch (error) {
    if (error instanceof EditionCoverImageValidationError) {
      throw error
    }

    console.warn(
      '[Edition cover media] Image processing failed:',
      error,
    )

    throw new EditionCoverImageValidationError(
      'Unable to read that photograph. Choose a valid JPG, PNG, WebP, or AVIF image.',
    )
  }
}

// ============================================================
// EDITION COVER — PROCESSED WEBP VALIDATION
//
// Verify the normalized image signature before storage
// or delivery.
// ============================================================

function hasWebpSignature(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
}

// ============================================================
// EDITION COVER — PRIVATE PHOTOGRAPH UPLOAD
//
// Call only after administrative authorization and
// preliminary Edition eligibility verification.
//
// Every uploaded photograph receives a new asset UUID.
// Existing storage objects are never overwritten.
// ============================================================

export async function uploadEditionCoverImage({
  identity,
  image,
}: {
  identity: EditionCoverIdentity
  image: ProcessedEditionCoverImage
}): Promise<string> {
  const storagePath = buildEditionCoverStoragePath(identity)

  if (
    image.contentType !== EDITION_COVER_OUTPUT_MIME_TYPE ||
    image.buffer.length <= 0 ||
    image.buffer.length >
      EDITION_COVER_MEDIA_LIMITS.maximumStoredBytes ||
    image.size !== image.buffer.length ||
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width <= 0 ||
    image.height <= 0 ||
    image.width > EDITION_COVER_MEDIA_LIMITS.maximumWidth ||
    image.height > EDITION_COVER_MEDIA_LIMITS.maximumHeight ||
    !hasWebpSignature(image.buffer)
  ) {
    throw new Error('Invalid processed Edition cover photograph.')
  }

  const { error: uploadError } = await supabaseAdmin.storage
    .from(EDITION_COVER_MEDIA_BUCKET)
    .upload(storagePath, image.buffer, {
      contentType: EDITION_COVER_OUTPUT_MIME_TYPE,
      cacheControl: '60',
      upsert: false,
    })

  if (uploadError) {
    console.error(
      '[Edition cover media] Photograph upload failed:',
      {
        editionId: identity.editionId,
        scope: identity.scope,
        error: uploadError,
      },
    )

    throw new Error('Unable to upload the cover photograph.')
  }

  return storagePath
}

// ============================================================
// EDITION COVER — PRIVATE PHOTOGRAPH RETRIEVAL
//
// Call only after the appropriate server endpoint verifies:
//
// - Administrative authorization; or
// - Current public Edition eligibility; or
// - Current public Fieldwork eligibility.
//
// The endpoint must also confirm that the requested asset
// is still the configured cover for the owning Edition.
//
// This helper does not independently authorize publication.
// ============================================================

export async function downloadEditionCoverImage({
  owner,
  storagePath,
}: {
  owner: EditionCoverOwner
  storagePath: string | null
}): Promise<StoredEditionCoverImage | null> {
  if (!storagePath) {
    return null
  }

  if (!isEditionCoverStoragePath(storagePath, owner)) {
    console.warn(
      '[Edition cover media] Invalid photograph reference:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
      },
    )

    return null
  }

  const { data, error: downloadError } =
    await supabaseAdmin.storage
      .from(EDITION_COVER_MEDIA_BUCKET)
      .download(storagePath)

  if (downloadError || !data) {
    console.warn(
      '[Edition cover media] Photograph retrieval failed:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
        error: downloadError,
      },
    )

    return null
  }

  if (
    data.size <= 0 ||
    data.size > EDITION_COVER_MEDIA_LIMITS.maximumStoredBytes ||
    data.type !== EDITION_COVER_OUTPUT_MIME_TYPE
  ) {
    console.warn(
      '[Edition cover media] Invalid stored photograph:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
      },
    )

    return null
  }

  const buffer = Buffer.from(await data.arrayBuffer())

  if (
    buffer.length !== data.size ||
    buffer.length <= 0 ||
    buffer.length > EDITION_COVER_MEDIA_LIMITS.maximumStoredBytes ||
    !hasWebpSignature(buffer)
  ) {
    console.warn(
      '[Edition cover media] Invalid stored WebP contents:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
      },
    )

    return null
  }

  return {
    buffer,
    contentType: EDITION_COVER_OUTPUT_MIME_TYPE,
    size: buffer.length,
  }
}

// ============================================================
// EDITION COVER — PRIVATE STORAGE CLEANUP
//
// Use only after the caller has established that the object
// is no longer referenced by the owning Edition.
//
// Never call following an ambiguous database mutation
// without first establishing the actual persisted state.
//
// Never delete arbitrary or cross-Edition storage paths.
// ============================================================

export async function removeEditionCoverImage({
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
    console.warn(
      '[Edition cover media] Refused invalid cleanup reference:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
      },
    )

    return false
  }

  try {
    const { error: cleanupError } = await supabaseAdmin.storage
      .from(EDITION_COVER_MEDIA_BUCKET)
      .remove([storagePath])

    if (cleanupError) {
      console.error(
        '[Edition cover media] Photograph cleanup failed:',
        {
          editionId: owner.editionId,
          scope: owner.scope,
          error: cleanupError,
        },
      )

      return false
    }

    return true
  } catch (error) {
    console.error(
      '[Edition cover media] Unexpected cleanup failure:',
      {
        editionId: owner.editionId,
        scope: owner.scope,
        error,
      },
    )

    return false
  }
}
