
import 'server-only'

import {
  buildEditionCoverStoragePath,
  isEditionCoverScope,
  isEditionCoverUuid,
} from '@/lib/editorial/editionCoverMedia'

import {
  downloadEditionCoverImage,
} from '@/lib/editorial/editionCoverMedia.server'

import {
  loadPublicEditionCover,
} from '@/lib/editorial/editionCoverAccess.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{
    editionId: string
    scope: string
    assetId: string
  }>
}

const PUBLIC_HEADERS = {
  'Cache-Control': 'no-store, max-age=0, must-revalidate',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

function emptyResponse(status: number) {
  return new Response(null, {
    status,
    headers: PUBLIC_HEADERS,
  })
}

// ============================================================
// EDITION COVER — PUBLIC PHOTOGRAPH DELIVERY
//
// Public canonical Edition photographs require:
//
// - is_public = true
// - published_at is not null
// - approved_at is not null
// - status is approved or archived
//
// Public Fieldwork photographs require:
//
// - Explicit Fieldwork announcement
// - Announcement timestamp
// - Canonical Edition has never been published
// - Canonical Edition remains eligible for Fieldwork
//
// Closed Fieldwork recommendations do not hide the cover.
//
// Only the currently configured photograph is accessible.
// ============================================================

export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const {
      editionId,
      scope,
      assetId,
    } = await context.params

    if (
      !isEditionCoverUuid(editionId) ||
      !isEditionCoverScope(scope) ||
      !isEditionCoverUuid(assetId)
    ) {
      return emptyResponse(404)
    }

    const owner = {
      editionId: editionId.toLowerCase(),
      scope,
    }

    const storagePath = buildEditionCoverStoragePath({
      ...owner,
      assetId: assetId.toLowerCase(),
    })

    // ========================================================
    // VERIFY CURRENT PUBLIC ELIGIBILITY AND COVER IDENTITY
    //
    // Never expose draft canonical Edition artwork through
    // the independently authorized Fieldwork announcement.
    // ========================================================

    const currentStoragePath = await loadPublicEditionCover(
      owner,
    )

    if (currentStoragePath !== storagePath) {
      return emptyResponse(404)
    }

    // ========================================================
    // RETRIEVE PRIVATE STORAGE OBJECT
    // ========================================================

    const image = await downloadEditionCoverImage({
      owner,
      storagePath,
    })

    if (!image) {
      return emptyResponse(404)
    }

    // ========================================================
    // REVALIDATE BEFORE DELIVERY
    //
    // An administrator may have replaced the photograph,
    // withdrawn Fieldwork, or unpublished the Edition
    // while the private Storage object was being retrieved.
    // ========================================================

    const confirmedStoragePath =
      await loadPublicEditionCover(owner)

    if (confirmedStoragePath !== storagePath) {
      return emptyResponse(404)
    }

    return new Response(
      Uint8Array.from(image.buffer),
      {
        status: 200,
        headers: {
          ...PUBLIC_HEADERS,
          'Content-Type': image.contentType,
          'Content-Length': String(image.size),
          'Content-Disposition': 'inline; filename="cover.webp"',
        },
      },
    )
  } catch (error) {
    console.error(
      '[Edition cover] Public image delivery failed:',
      error,
    )

    return emptyResponse(500)
  }
}
