import 'server-only'

import { NextResponse } from 'next/server'
import { z } from 'zod'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITORIAL_MEDIA_BUCKETS,
  EDITORIAL_MEDIA_LIMITS,
  EDITORIAL_MEDIA_SOURCE_MIME_TYPES,
} from '@/lib/editorial/compositionContracts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

const uploadSchema = z.object({
  revisionId: z.string().uuid(),

  expectedEditVersion: z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER),

  mimeType: z.string().refine(
    (value) =>
      EDITORIAL_MEDIA_SOURCE_MIME_TYPES.some(
        (mimeType) => mimeType === value,
      ),
    'Unsupported editorial media format.',
  ),

  fileSizeBytes: z.number()
    .int()
    .positive()
    .max(
      EDITORIAL_MEDIA_LIMITS.maximumOriginalBytes,
    ),
}).strict()

const registeredAssetSchema = z.object({
  asset: z.object({
    id: z.string().uuid(),
    edition_id: z.string().uuid(),
    media_type: z.enum(['image', 'video']),
    processing_status: z.literal('pending_upload'),
    original_storage_path: z.string(),
  }),

  original_bucket: z.literal(
    EDITORIAL_MEDIA_BUCKETS.originals,
  ),

  original_storage_path: z.string(),
})

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

// ============================================================
// COMPOSABLE EDITIONS — AUTHORIZE PRIVATE ORIGINAL UPLOAD
// ============================================================

export async function POST(
  request: Request,
  context: RouteContext,
) {
  try {
    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const origin = request.headers.get('origin')

    if (origin !== new URL(request.url).origin) {
      return json(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    const { editionId } = await context.params

    if (!z.string().uuid().safeParse(editionId).success) {
      return json(
        { error: 'Invalid Edition ID.' },
        400,
      )
    }

    const rawBody = await request.text()

    if (rawBody.length > 4096) {
      return json(
        { error: 'Request body is too large.' },
        413,
      )
    }

    let input: unknown

    try {
      input = JSON.parse(rawBody)
    } catch {
      return json(
        { error: 'Invalid JSON request.' },
        400,
      )
    }

    const validation = uploadSchema.safeParse(input)

    if (!validation.success) {
      return json(
        {
          error:
            'Invalid media format, file size or revision information.',
        },
        400,
      )
    }

    const {
      revisionId,
      expectedEditVersion,
      mimeType,
    } = validation.data

    const mediaType = mimeType.startsWith('video/')
      ? 'video'
      : 'image'

    // ========================================================
    // REGISTER ASSET
    //
    // Existing RPC verifies the composable Edition,
    // working draft and expected revision edit version.
    // ========================================================

    const { data, error } = await supabaseAdmin.rpc(
      'roam_editorial_register_media_asset',
      {
        p_edition_id: editionId,
        p_revision_id: revisionId,
        p_actor_id: auth.user.id,
        p_expected_edit_version: expectedEditVersion,
        p_media_type: mediaType,
      },
    )

    if (error) {
      console.error(
        '[editorial/composition/media] Registration failed:',
        error,
      )

      if (
        error.code === '42501' ||
        error.code === 'PGRST202'
      ) {
        return json(
          { error: 'Editorial media is not yet enabled.' },
          503,
        )
      }

      if (
        error.code === '55000' ||
        error.code === '40001'
      ) {
        return json(
          {
            error:
              'The working revision is unavailable or has changed.',
          },
          409,
        )
      }

      return json(
        { error: 'Could not register editorial media.' },
        500,
      )
    }

    const registered =
      registeredAssetSchema.safeParse(data)

    if (!registered.success) {
      return json(
        { error: 'Invalid registered media response.' },
        500,
      )
    }

    const {
      asset,
      original_bucket: bucket,
      original_storage_path: path,
    } = registered.data

    const expectedPath =
      `${editionId}/${asset.id}/original`

    if (
      asset.edition_id !== editionId ||
      asset.media_type !== mediaType ||
      asset.original_storage_path !== expectedPath ||
      path !== expectedPath
    ) {
      return json(
        { error: 'Invalid editorial media storage path.' },
        500,
      )
    }

    // ========================================================
    // SIGN ORIGINAL UPLOAD
    //
    // No public bucket access.
    // No overwrite permission.
    // No service role credentials returned.
    // ========================================================

    const {
      data: signedUpload,
      error: signingError,
    } = await supabaseAdmin.storage
      .from(bucket)
      .createSignedUploadUrl(path, {
        upsert: false,
      })

    if (signingError || !signedUpload) {
      console.error(
        '[editorial/composition/media] Upload signing failed:',
        signingError,
      )

      return json(
        { error: 'Could not authorize media upload.' },
        500,
      )
    }

    return json(
      {
        assetId: asset.id,
        bucket,
        path,
        token: signedUpload.token,
        mimeType,
      },
      201,
    )
  } catch (error) {
    console.error(
      '[editorial/composition/media] Unexpected error:',
      error,
    )

    return json(
      { error: 'Unexpected editorial media upload error.' },
      500,
    )
  }
}