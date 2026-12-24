import 'server-only'

import { NextResponse } from 'next/server'
import { z } from 'zod'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITORIAL_MEDIA_BUCKETS,
  EDITORIAL_MEDIA_LIMITS,
} from '@/lib/editorial/compositionContracts'

import {
  processEditorialMedia,
  validateEditorialOriginal,
} from '@/lib/editorial/compositionMediaProcessing.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type RouteContext = {
  params: Promise<{
    editionId: string
    assetId: string
  }>
}

const assetSchema = z.object({
  id: z.string().uuid(),
  edition_id: z.string().uuid(),

  media_type: z.enum(['image', 'video']),

  processing_status: z.enum([
    'pending_upload',
    'uploaded',
    'processing',
    'ready',
    'failed',
    'deleting',
  ]),

  processing_attempt_count:
    z.number().int().nonnegative(),

  original_storage_path: z.string(),
  original_mime_type: z.string().nullable(),
  file_size_bytes: z.number().nullable(),

  processed_storage_path: z.string().nullable(),
  poster_storage_path: z.string().nullable(),
})

const compositionSchema = z.object({
  edition: z.object({
    id: z.string().uuid(),
    composition_mode: z.literal('composable'),
    status: z.string(),
  }),

  revision: z.object({
    id: z.string().uuid(),
    status: z.string(),
  }).nullable(),

  mediaAssets: z.array(assetSchema),
})

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Vercel-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

class MediaRouteError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message)
  }
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: PRIVATE_HEADERS,
  })
}

function validateIds(
  editionId: string,
  assetId: string,
) {
  if (
    !z.string().uuid().safeParse(editionId).success ||
    !z.string().uuid().safeParse(assetId).success
  ) {
    throw new MediaRouteError(
      'Invalid editorial media identifiers.',
      400,
    )
  }
}

// ============================================================
// AUTHORIZED WORKING COMPOSITION LOOKUP
// ============================================================

async function loadWorkingAsset(
  editionId: string,
  assetId: string,
  actorId: string,
) {
  const { data, error } = await supabaseAdmin.rpc(
    'roam_editorial_get_revision_composition',
    {
      p_edition_id: editionId,
      p_actor_id: actorId,
      p_scope: 'working',
    },
  )

  if (error) {
    console.error(
      '[Editorial media] Composition lookup failed:',
      error,
    )

    if (
      error.code === '42501' ||
      error.code === 'PGRST202'
    ) {
      throw new MediaRouteError(
        'Editorial media is not yet enabled.',
        503,
      )
    }

    throw new MediaRouteError(
      'Editorial composition unavailable.',
      404,
    )
  }

  const composition =
    compositionSchema.parse(data)

  const asset = composition.mediaAssets.find(
    (item) =>
      item.id === assetId &&
      item.edition_id === editionId,
  )

  if (
    composition.edition.id !== editionId ||
    !composition.revision ||
    !asset
  ) {
    throw new MediaRouteError(
      'Editorial media asset not found.',
      404,
    )
  }

  return {
    composition,
    asset,
  }
}

// ============================================================
// EXISTING MEDIA LIFECYCLE RPC
// ============================================================

async function transitionAsset({
  editionId,
  assetId,
  actorId,
  expectedAttemptCount,
  action,
  payload,
}: {
  editionId: string
  assetId: string
  actorId: string
  expectedAttemptCount: number
  action: string
  payload: Record<string, unknown>
}) {
  const { error } = await supabaseAdmin.rpc(
    'roam_editorial_transition_media_asset',
    {
      p_edition_id: editionId,
      p_asset_id: assetId,
      p_actor_id: actorId,
      p_expected_attempt_count: expectedAttemptCount,
      p_action: action,
      p_payload: payload,
    },
  )

  if (error) {
    console.error(
      '[Editorial media] Lifecycle transition failed:',
      {
        editionId,
        assetId,
        action,
        error,
      },
    )

    throw new MediaRouteError(
      'Could not update editorial media processing state.',
      409,
    )
  }
}

// ============================================================
// POST — PROCESS UPLOADED ORIGINAL
// ============================================================

export async function POST(
  request: Request,
  context: RouteContext,
) {
  let ownedAttempt: number | null = null

  let editionId: string | null = null
  let assetId: string | null = null
  let actorId: string | null = null

  try {
    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    actorId = auth.user.id

    if (
      request.headers.get('origin') !==
      new URL(request.url).origin
    ) {
      return json(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    const params = await context.params

    editionId = params.editionId
    assetId = params.assetId

    validateIds(
      editionId,
      assetId,
    )

    const { composition, asset } =
      await loadWorkingAsset(
        editionId,
        assetId,
        actorId,
      )

    if (
      composition.edition.status === 'archived' ||
      composition.revision?.status !== 'draft'
    ) {
      return json(
        {
          error:
            'Media processing requires an editable working revision.',
        },
        409,
      )
    }

    if (asset.processing_status === 'ready') {
      return json({
        assetId,
        processingStatus: 'ready',
      })
    }

    if (
      asset.processing_status !== 'pending_upload' &&
      asset.processing_status !== 'uploaded'
    ) {
      return json(
        {
          error:
            'This media asset is not available for processing.',
        },
        409,
      )
    }

    const basePath =
      `${editionId}/${assetId}`

    const originalPath =
      `${basePath}/original`

    if (
      asset.original_storage_path !== originalPath
    ) {
      throw new MediaRouteError(
        'Invalid original storage path.',
        409,
      )
    }

    // ========================================================
    // DOWNLOAD PRIVATE ORIGINAL
    // ========================================================

    const {
      data: original,
      error: downloadError,
    } = await supabaseAdmin.storage
      .from(EDITORIAL_MEDIA_BUCKETS.originals)
      .download(originalPath)

    if (downloadError || !original) {
      throw new MediaRouteError(
        'The original media file has not been uploaded.',
        409,
      )
    }

    if (
      original.size === 0 ||
      original.size >
        EDITORIAL_MEDIA_LIMITS.maximumOriginalBytes
    ) {
      throw new MediaRouteError(
        'Invalid original media size.',
        400,
      )
    }

    const mimeType =
      original.type.toLowerCase().split(';')[0].trim()

    const mediaType =
      mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('image/')
          ? 'image'
          : null

    if (
      !mediaType ||
      mediaType !== asset.media_type
    ) {
      throw new MediaRouteError(
        'The original file does not match the registered media type.',
        400,
      )
    }

    const buffer = Buffer.from(
      await original.arrayBuffer(),
    )

    try {
      await validateEditorialOriginal(
        buffer,
        mimeType,
      )
    } catch {
      throw new MediaRouteError(
        'The uploaded original is not a supported media file.',
        400,
      )
    }

    // ========================================================
    // CONFIRM VERIFIED ORIGINAL
    // ========================================================

    if (
      asset.processing_status === 'pending_upload'
    ) {
      await transitionAsset({
        editionId,
        assetId,
        actorId,

        expectedAttemptCount:
          asset.processing_attempt_count,

        action: 'confirm_upload',

        payload: {
          original_mime_type: mimeType,
          file_size_bytes: buffer.length,
        },
      })
    } else if (
      asset.original_mime_type !== mimeType ||
      asset.file_size_bytes !== buffer.length
    ) {
      throw new MediaRouteError(
        'Previously verified original metadata has changed.',
        409,
      )
    }

    // ========================================================
    // RESERVE PROCESSING ATTEMPT
    // ========================================================

    await transitionAsset({
      editionId,
      assetId,
      actorId,

      expectedAttemptCount:
        asset.processing_attempt_count,

      action: 'start_processing',

      payload: {},
    })

    ownedAttempt =
      asset.processing_attempt_count + 1

    // ========================================================
    // PROCESS ORIGINAL
    // ========================================================

    const processed =
      await processEditorialMedia(
        buffer,
        mimeType,
      )

    const processedPath =
      processed.mimeType === 'image/webp'
        ? `${basePath}/image.webp`
        : `${basePath}/video.mp4`

    const processedBucket =
      supabaseAdmin.storage.from(
        EDITORIAL_MEDIA_BUCKETS.processed,
      )

    const { error: uploadError } =
      await processedBucket.upload(
        processedPath,
        processed.buffer,
        {
          contentType: processed.mimeType,
          upsert: false,
        },
      )

    if (uploadError) {
      throw new Error(
        'Processed media storage upload failed.',
      )
    }

    if (processed.poster) {
      const { error: posterError } =
        await processedBucket.upload(
          `${basePath}/poster.webp`,
          processed.poster,
          {
            contentType: 'image/webp',
            upsert: false,
          },
        )

      if (posterError) {
        throw new Error(
          'Video poster storage upload failed.',
        )
      }
    }

    // ========================================================
    // FINALIZE VERIFIED MEDIA
    // ========================================================

    await transitionAsset({
      editionId,
      assetId,
      actorId,

      expectedAttemptCount: ownedAttempt,

      action: 'complete_processing',

      payload: {
        processed_file_size_bytes:
          processed.buffer.length,

        width: processed.width,
        height: processed.height,

        ...(processed.durationSeconds !== undefined
          ? {
              duration_seconds:
                processed.durationSeconds,
            }
          : {}),
      },
    })

    ownedAttempt = null

    return json({
      assetId,
      processingStatus: 'ready',
    })
  } catch (error) {
    console.error(
      '[Editorial media] Processing failed:',
      error,
    )

    // Only mark a processing attempt failed if
    // this request successfully reserved it.

    if (
      editionId &&
      assetId &&
      actorId &&
      ownedAttempt !== null
    ) {
      await transitionAsset({
        editionId,
        assetId,
        actorId,

        expectedAttemptCount: ownedAttempt,

        action: 'fail_processing',

        payload: {
          processing_error_code:
            'media_processing_failed',
        },
      }).catch((transitionError) => {
        console.error(
          '[Editorial media] Failure reporting failed:',
          transitionError,
        )
      })
    }

    if (error instanceof MediaRouteError) {
      return json(
        { error: error.message },
        error.status,
      )
    }

    return json(
      {
        error:
          'Media processing failed. Verify the file format, dimensions and video duration, then try another upload.',
      },
      422,
    )
  }
}

// ============================================================
// GET — AUTHORIZED ADMIN MEDIA PREVIEW
//
// Returns a temporary Storage URL for a processed asset.
// Original media is never exposed by this endpoint.
// ============================================================

export async function GET(
  request: Request,
  context: RouteContext,
) {
  try {
    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const {
      editionId,
      assetId,
    } = await context.params

    validateIds(
      editionId,
      assetId,
    )

    const { asset } =
      await loadWorkingAsset(
        editionId,
        assetId,
        auth.user.id,
      )

    if (asset.processing_status !== 'ready') {
      return json(
        { error: 'Editorial media is not ready.' },
        404,
      )
    }

    const kind =
      new URL(request.url)
        .searchParams.get('kind') ?? 'media'

    if (kind !== 'media' && kind !== 'poster') {
      return json(
        { error: 'Invalid media preview type.' },
        400,
      )
    }

    const basePath =
      `${editionId}/${assetId}`

    const expectedPath =
      kind === 'poster'
        ? `${basePath}/poster.webp`
        : asset.media_type === 'image'
          ? `${basePath}/image.webp`
          : `${basePath}/video.mp4`

    const storagePath =
      kind === 'poster'
        ? asset.poster_storage_path
        : asset.processed_storage_path

    if (
      storagePath !== expectedPath ||
      (
        kind === 'poster' &&
        asset.media_type !== 'video'
      )
    ) {
      return json(
        { error: 'Media preview unavailable.' },
        404,
      )
    }

    const { data, error } =
      await supabaseAdmin.storage
        .from(EDITORIAL_MEDIA_BUCKETS.processed)
        .createSignedUrl(storagePath, 900)

    if (error || !data) {
      return json(
        { error: 'Could not load media preview.' },
        500,
      )
    }

    return NextResponse.redirect(
      data.signedUrl,
      {
        status: 307,
        headers: PRIVATE_HEADERS,
      },
    )
  } catch (error) {
    if (error instanceof MediaRouteError) {
      return json(
        { error: error.message },
        error.status,
      )
    }

    console.error(
      '[Editorial media] Preview failed:',
      error,
    )

    return json(
      { error: 'Editorial media preview unavailable.' },
      500,
    )
  }
}