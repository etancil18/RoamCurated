import 'server-only'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'

import {
  buildEditionCoverStoragePath,
  isEditionCoverScope,
  isEditionCoverUuid,
} from '@/lib/editorial/editionCoverMedia'

import {
  downloadEditionCoverImage,
} from '@/lib/editorial/editionCoverMedia.server'

import {
  loadAdminEditionCover,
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
    assetId: string
  }>
}

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
  'Vary': 'Cookie, Authorization',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

function emptyResponse(status: number) {
  return new Response(null, {
    status,
    headers: PRIVATE_HEADERS,
  })
}

// ============================================================
// EDITION COVER — PRIVATE ADMINISTRATIVE IMAGE DELIVERY
//
// Authentication and current cover ownership are verified
// independently on every request.
//
// Historical Editions remain available for authorized
// administrative preview and export.
//
// Never expose arbitrary private Storage objects.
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

    // ========================================================
    // LEGACY EDITIONS — COMPOSABLE EDITION ISOLATION
    //
    // Restrict legacy editorial cover delivery to legacy
    // Editions. Composable editorial media is delivered
    // through the dedicated composition media endpoints.
    //
    // Fieldwork photography remains independent and is
    // deliberately excluded from this restriction.
    //
    // Preserve existing private response headers and
    // empty-response conventions.
    // ========================================================

    if (scope === 'editorial') {
      const legacyGuardResponse =
        await rejectNonLegacyEditorialEdition(
          editionId,
        )

      if (legacyGuardResponse) {
        return emptyResponse(
          legacyGuardResponse.status,
        )
      }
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
    // VERIFY CURRENT CONFIGURED COVER
    // ========================================================

    const cover = await loadAdminEditionCover(owner)

    if (!cover || cover.storagePath !== storagePath) {
      return emptyResponse(404)
    }

    // ========================================================
    // DOWNLOAD PRIVATE PHOTOGRAPH
    // ========================================================

    const image = await downloadEditionCoverImage({
      owner,
      storagePath,
    })

    if (!image) {
      return emptyResponse(404)
    }

    // Revalidate after retrieval in case the photograph
    // was replaced or removed during the download.

    const currentCover = await loadAdminEditionCover(owner)

    if (
      !currentCover ||
      currentCover.storagePath !== storagePath
    ) {
      return emptyResponse(404)
    }

    return new Response(
      Uint8Array.from(image.buffer),
      {
        status: 200,
        headers: {
          ...PRIVATE_HEADERS,
          'Content-Type': image.contentType,
          'Content-Length': String(image.size),
          'Content-Disposition': 'inline; filename="cover.webp"',
        },
      },
    )
  } catch (error) {
    console.error(
      '[Edition cover] Administrative image delivery failed:',
      error,
    )

    return emptyResponse(500)
  }
}