import 'server-only'

import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'

import {
  EDITION_COVER_MEDIA_LIMITS,
  buildEditionCoverStoragePath,
  isEditionCoverScope,
  isEditionCoverUuid,
  parseEditionCoverStoragePath,
  validateEditionCoverImageFile,
  type EditionCoverOwner,
} from '@/lib/editorial/editionCoverMedia'

import {
  EditionCoverImageValidationError,
  processEditionCoverImage,
  uploadEditionCoverImage,
} from '@/lib/editorial/editionCoverMedia.server'

import {
  buildAdminEditionCoverResponse,
  cleanupUnreferencedEditionCover,
  isEditionCoverMutationResult,
  loadAdminEditionCover,
  saveEditionCoverReference,
} from '@/lib/editorial/editionCoverAccess.server'

import {
  rejectNonLegacyEditorialEdition,
} from '@/lib/editorial/legacyEditionGuard.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{
    editionId: string
    scope: string
  }>
}

type DatabaseError = {
  code?: string
  message?: string
}

const MAX_MULTIPART_BYTES =
  EDITION_COVER_MEDIA_LIMITS.maximumInputBytes + 64 * 1024

const MAX_JSON_BYTES = 4 * 1024

// Conservative response-body limit for serverless delivery.
const MAX_DELIVERABLE_IMAGE_BYTES = 4 * 1024 * 1024

class RequestBodyTooLargeError extends Error {}

// ============================================================
// EDITION COVER — PRIVATE ADMINISTRATIVE RESPONSES
// ============================================================

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
      'Vary': 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function isAllowedMutationOrigin(request: Request): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return false
  }

  const origin = request.headers.get('origin')

  if (!origin) {
    return true
  }

  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

async function resolveOwner(
  context: RouteContext,
): Promise<EditionCoverOwner | null> {
  const { editionId, scope } = await context.params

  if (
    !isEditionCoverUuid(editionId) ||
    !isEditionCoverScope(scope)
  ) {
    return null
  }

  return {
    editionId: editionId.toLowerCase(),
    scope,
  }
}

// ============================================================
// EDITION COVER — BOUNDED REQUEST BODY
//
// Enforce the actual streamed request size, not only the
// optional Content-Length header.
// ============================================================

async function readBoundedBody(
  request: Request,
  maximumBytes: number,
): Promise<Uint8Array> {
  const contentLength = request.headers.get('content-length')

  if (
    contentLength !== null &&
    Number(contentLength) > maximumBytes
  ) {
    throw new RequestBodyTooLargeError()
  }

  if (!request.body) {
    return new Uint8Array(0)
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      totalBytes += value.byteLength

      if (totalBytes > maximumBytes) {
        await reader.cancel().catch(() => undefined)
        throw new RequestBodyTooLargeError()
      }

      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const body = new Uint8Array(totalBytes)
  let offset = 0

  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }

  return body
}

// ============================================================
// EDITION COVER — EXPECTED ASSET VALIDATION
//
// The administrator must submit the currently observed
// asset UUID, or null when no photograph is configured.
//
// This prevents stale administrative interfaces from
// silently replacing a more recent photograph.
// ============================================================

function parseExpectedAssetId(
  value: unknown,
): { valid: true; assetId: string | null } | { valid: false } {
  if (value === null || value === '') {
    return {
      valid: true,
      assetId: null,
    }
  }

  if (!isEditionCoverUuid(value)) {
    return { valid: false }
  }

  return {
    valid: true,
    assetId: value.toLowerCase(),
  }
}

function getExpectedStoragePath(
  owner: EditionCoverOwner,
  assetId: string | null,
): string | null {
  if (!assetId) {
    return null
  }

  return buildEditionCoverStoragePath({
    ...owner,
    assetId,
  })
}

// ============================================================
// EDITION COVER — DATABASE ERROR HANDLING
// ============================================================

function isConfirmedMutationRejection(
  error: DatabaseError,
): boolean {
  return (
    [
      'edition_cover_admin_required',
      'edition_cover_invalid_edition',
      'edition_cover_invalid_scope',
      'edition_cover_invalid_storage_path',
      'edition_cover_invalid_expected_path',
      'edition_cover_edition_not_found',
      'edition_cover_editorial_not_editable',
      'edition_cover_fieldwork_ineligible',
      'edition_cover_fieldwork_not_found',
      'edition_cover_concurrent_update',
      'edition_cover_storage_object_not_found',
    ].includes(error.message ?? '') &&
    ['P0001', '22023'].includes(error.code ?? '')
  )
}

function mutationError(error: DatabaseError) {
  switch (error.message) {
    case 'edition_cover_edition_not_found':
      return json({ error: 'Edition not found.' }, 404)

    case 'edition_cover_fieldwork_not_found':
      return json({
        error: 'Save the Fieldwork configuration before uploading a cover photograph.',
      }, 404)

    case 'edition_cover_editorial_not_editable':
      return json({
        error: 'Only draft Editions can have their cover photograph changed.',
      }, 409)

    case 'edition_cover_fieldwork_ineligible':
      return json({
        error: 'This Edition is no longer eligible for Fieldwork cover changes.',
      }, 409)

    case 'edition_cover_concurrent_update':
      return json({
        error: 'The cover photograph has changed. Refresh the cover settings and try again.',
      }, 409)

    case 'edition_cover_storage_object_not_found':
      return json({
        error: 'The uploaded photograph could not be verified.',
      }, 500)

    case 'edition_cover_admin_required':
      return json({
        error: 'Administrative authorization is required.',
      }, 403)

    case 'edition_cover_invalid_edition':
    case 'edition_cover_invalid_scope':
    case 'edition_cover_invalid_storage_path':
    case 'edition_cover_invalid_expected_path':
      return json({
        error: 'Invalid cover photograph configuration.',
      }, 400)
  }

  if (error.code === '40001' || error.code === '40P01') {
    return json({
      error: 'The Edition changed during this operation. Refresh and try again.',
    }, 409)
  }

  return json({
    error: 'Could not confirm the cover update. Refresh the cover settings before trying again.',
  }, 500)
}

// ============================================================
// EDITION COVER — GET CONFIGURATION
// ============================================================

export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const owner = await resolveOwner(context)

    if (!owner) {
      return json({
        error: 'Invalid Edition cover destination.',
      }, 400)
    }

    // ========================================================
    // LEGACY EDITIONS — COMPOSABLE EDITION ISOLATION
    //
    // Legacy editorial covers remain managed through this
    // endpoint exclusively for legacy Editions.
    //
    // Fieldwork cover configuration remains independent
    // and is deliberately excluded from this restriction.
    // ========================================================

    if (owner.scope === 'editorial') {
      const legacyGuardResponse =
        await rejectNonLegacyEditorialEdition(
          owner.editionId,
        )

      if (legacyGuardResponse) {
        return legacyGuardResponse
      }
    }

    const cover = await loadAdminEditionCover(owner)

    if (!cover) {
      return json({
        error: 'Edition or Fieldwork configuration not found.',
      }, 404)
    }

    return json({
      cover: buildAdminEditionCoverResponse(cover),
    })
  } catch (error) {
    console.error('[Edition cover] GET failed:', error)

    return json({
      error: 'Could not load cover photograph settings.',
    }, 500)
  }
}

// ============================================================
// EDITION COVER — POST UPLOAD OR REPLACE
//
// multipart/form-data:
//
// photo: File
// expectedAssetId: UUID or empty string
//
// No client-controlled Storage paths are accepted.
// ============================================================

export async function POST(
  request: Request,
  context: RouteContext,
) {
  try {
    if (!isAllowedMutationOrigin(request)) {
      return json({
        error: 'Cross-origin requests are not permitted.',
      }, 403)
    }

    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const owner = await resolveOwner(context)

    if (!owner) {
      return json({
        error: 'Invalid Edition cover destination.',
      }, 400)
    }

    // ========================================================
    // LEGACY EDITIONS — COMPOSABLE EDITION ISOLATION
    //
    // Prevent legacy editorial cover uploads and replacements
    // from bypassing composable revision media associations.
    //
    // Fieldwork uploads and replacements retain their
    // existing independent authorization and lifecycle.
    // ========================================================

    if (owner.scope === 'editorial') {
      const legacyGuardResponse =
        await rejectNonLegacyEditorialEdition(
          owner.editionId,
        )

      if (legacyGuardResponse) {
        return legacyGuardResponse
      }
    }

    const currentCover = await loadAdminEditionCover(owner)

    if (!currentCover) {
      return json({
        error: 'Edition or Fieldwork configuration not found.',
      }, 404)
    }

    if (!currentCover.editable) {
      return json({
        error: 'This Edition is not currently eligible for cover changes.',
      }, 409)
    }

    const contentType = request.headers.get('content-type') ?? ''

    if (
      contentType.split(';')[0].trim().toLowerCase() !==
      'multipart/form-data'
    ) {
      return json({
        error: 'Upload the cover photograph using multipart form data.',
      }, 415)
    }

    let formData: FormData

    try {
      const body = await readBoundedBody(
        request,
        MAX_MULTIPART_BYTES,
      )

      formData = await new Response(
        Uint8Array.from(body),
        {
          headers: {
            'Content-Type': contentType,
          },
        },
      ).formData()
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        return json({
          error: 'Your cover photograph must be 4 MB or smaller.',
        }, 413)
      }

      return json({
        error: 'Invalid photograph upload.',
      }, 400)
    }

    const fields = Array.from(formData.keys())

    if (
      fields.length !== 2 ||
      formData.getAll('photo').length !== 1 ||
      formData.getAll('expectedAssetId').length !== 1
    ) {
      return json({
        error: 'Provide one photograph and the current cover identity.',
      }, 400)
    }

    const photo = formData.get('photo')

    if (!photo || typeof photo === 'string') {
      return json({
        error: 'Choose a cover photograph.',
      }, 400)
    }

    const expected = parseExpectedAssetId(
      formData.get('expectedAssetId'),
    )

    if (!expected.valid) {
      return json({
        error: 'Invalid current cover identity.',
      }, 400)
    }

    const expectedStoragePath = getExpectedStoragePath(
      owner,
      expected.assetId,
    )

    if (currentCover.storagePath !== expectedStoragePath) {
      return json({
        error: 'The cover has changed. Refresh the cover settings before uploading.',
      }, 409)
    }

    const validationError = validateEditionCoverImageFile(photo)

    if (validationError) {
      return json({
        error: validationError,
      }, photo.size > EDITION_COVER_MEDIA_LIMITS.maximumInputBytes
        ? 413
        : 400)
    }

    // ========================================================
    // PROCESS PHOTOGRAPH
    // ========================================================

    const image = await processEditionCoverImage(photo)

    if (image.size > MAX_DELIVERABLE_IMAGE_BYTES) {
      return json({
        error: 'The processed photograph is too large. Choose a smaller photograph.',
      }, 413)
    }

    // ========================================================
    // UPLOAD NEW PRIVATE STORAGE OBJECT
    //
    // Always generate a fresh asset UUID.
    // Never overwrite or reattach an older photograph.
    // ========================================================

    const identity = {
      ...owner,
      assetId: randomUUID(),
    }

    const storagePath = await uploadEditionCoverImage({
      identity,
      image,
    })

    // ========================================================
    // SAVE PROTECTED COVER REFERENCE
    //
    // If the mutation outcome is ambiguous, retain the
    // photograph rather than risk deleting a committed cover.
    // ========================================================

    const { data, error: saveError } =
      await saveEditionCoverReference({
        owner,
        adminUserId: auth.user.id,
        storagePath,
        expectedStoragePath,
      })

    if (saveError) {
      console.error('[Edition cover] Reference update failed:', {
        editionId: owner.editionId,
        scope: owner.scope,
        error: saveError,
      })

      if (isConfirmedMutationRejection(saveError)) {
        await cleanupUnreferencedEditionCover({
          owner,
          storagePath,
        })
      }

      return mutationError(saveError)
    }

    if (
      !isEditionCoverMutationResult(
        data,
        owner,
        expectedStoragePath,
        storagePath,
      )
    ) {
      console.error('[Edition cover] Unexpected mutation result:', {
        editionId: owner.editionId,
        scope: owner.scope,
      })

      return json({
        error: 'Could not confirm the cover update. Refresh before uploading again.',
      }, 500)
    }

    // ========================================================
    // CLEAN UP REPLACED PHOTOGRAPH AFTER CONFIRMED COMMIT
    // ========================================================

    let cleanupPending = false

    if (
      data.previous_storage_path &&
      data.previous_storage_path !== storagePath
    ) {
      cleanupPending = !await cleanupUnreferencedEditionCover({
        owner,
        storagePath: data.previous_storage_path,
      })
    }

    // ========================================================
    // CONFIRMED SUCCESS
    // ========================================================

    return json({
      saved: true,
      cleanupPending,
      cover: buildAdminEditionCoverResponse({
        ...currentCover,
        storagePath,
      }),
      message: expectedStoragePath
        ? 'Cover photograph replaced.'
        : 'Cover photograph uploaded.',
    }, 201)
  } catch (error) {
    if (error instanceof EditionCoverImageValidationError) {
      return json({
        error: error.message,
      }, 400)
    }

    console.error('[Edition cover] POST failed:', error)

    return json({
      error: 'Could not confirm the cover upload. Refresh the cover settings before trying again.',
    }, 500)
  }
}

// ============================================================
// EDITION COVER — DELETE PHOTOGRAPH
//
// JSON:
//
// { expectedAssetId: string | null }
//
// Remove only the currently configured photograph.
// Restore the original palette automatically.
// ============================================================

export async function DELETE(
  request: Request,
  context: RouteContext,
) {
  try {
    if (!isAllowedMutationOrigin(request)) {
      return json({
        error: 'Cross-origin requests are not permitted.',
      }, 403)
    }

    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const owner = await resolveOwner(context)

    if (!owner) {
      return json({
        error: 'Invalid Edition cover destination.',
      }, 400)
    }

    // ========================================================
    // LEGACY EDITIONS — COMPOSABLE EDITION ISOLATION
    //
    // Prevent composable editorial covers from entering
    // the legacy cover removal and Storage cleanup workflow.
    //
    // Fieldwork cover removal remains entirely independent
    // and retains its existing safeguards.
    // ========================================================

    if (owner.scope === 'editorial') {
      const legacyGuardResponse =
        await rejectNonLegacyEditorialEdition(
          owner.editionId,
        )

      if (legacyGuardResponse) {
        return legacyGuardResponse
      }
    }

    const contentType = request.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase()

    if (contentType !== 'application/json') {
      return json({
        error: 'Cover removal requires a JSON request.',
      }, 415)
    }

    let body: unknown

    try {
      const bytes = await readBoundedBody(
        request,
        MAX_JSON_BYTES,
      )

      body = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      )
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        return json({
          error: 'The removal request is too large.',
        }, 413)
      }

      return json({
        error: 'Invalid cover removal request.',
      }, 400)
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !Object.prototype.hasOwnProperty.call(body, 'expectedAssetId')
    ) {
      return json({
        error: 'Provide the current cover identity.',
      }, 400)
    }

    const expected = parseExpectedAssetId(
      (body as Record<string, unknown>).expectedAssetId,
    )

    if (!expected.valid) {
      return json({
        error: 'Invalid current cover identity.',
      }, 400)
    }

    const currentCover = await loadAdminEditionCover(owner)

    if (!currentCover) {
      return json({
        error: 'Edition or Fieldwork configuration not found.',
      }, 404)
    }

    if (!currentCover.editable) {
      return json({
        error: 'This Edition is not currently eligible for cover changes.',
      }, 409)
    }

    const expectedStoragePath = getExpectedStoragePath(
      owner,
      expected.assetId,
    )

    if (currentCover.storagePath !== expectedStoragePath) {
      return json({
        error: 'The cover has changed. Refresh before removing it.',
      }, 409)
    }

    const { data, error: saveError } =
      await saveEditionCoverReference({
        owner,
        adminUserId: auth.user.id,
        storagePath: null,
        expectedStoragePath,
      })

    if (saveError) {
      console.error('[Edition cover] Removal failed:', {
        editionId: owner.editionId,
        scope: owner.scope,
        error: saveError,
      })

      return mutationError(saveError)
    }

    if (
      !isEditionCoverMutationResult(
        data,
        owner,
        expectedStoragePath,
        null,
      )
    ) {
      return json({
        error: 'Could not confirm cover removal. Refresh before trying again.',
      }, 500)
    }

    let cleanupPending = false

    if (data.previous_storage_path) {
      cleanupPending = !await cleanupUnreferencedEditionCover({
        owner,
        storagePath: data.previous_storage_path,
      })
    }

    return json({
      removed: true,
      changed: data.changed,
      cleanupPending,
      cover: buildAdminEditionCoverResponse({
        ...currentCover,
        storagePath: null,
      }),
      message: data.changed
        ? 'Cover photograph removed. Original palette restored.'
        : 'No custom cover photograph is configured.',
    })
  } catch (error) {
    console.error('[Edition cover] DELETE failed:', error)

    return json({
      error: 'Could not confirm cover removal. Refresh the cover settings before trying again.',
    }, 500)
  }
}