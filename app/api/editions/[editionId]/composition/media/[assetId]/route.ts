import 'server-only'

import { NextResponse } from 'next/server'
import { z } from 'zod'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITORIAL_MEDIA_BUCKETS,
} from '@/lib/editorial/compositionContracts'

import {
  loadPublicCompositionSnapshot,
} from '@/lib/editorial/publicComposition.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{
    editionId: string
    assetId: string
  }>
}

const HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Vercel-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

function unavailable() {
  return NextResponse.json(
    {
      error: 'Editorial media unavailable.',
    },
    {
      status: 404,
      headers: HEADERS,
    },
  )
}

export async function GET(
  request: Request,
  context: RouteContext,
) {
  try {

    const {
      editionId,
      assetId,
    } = await context.params

    if (
      !z.string().uuid().safeParse(editionId).success ||
      !z.string().uuid().safeParse(assetId).success
    ) {
      return unavailable()
    }

    const kind =
      new URL(request.url)
        .searchParams.get('kind') ?? 'media'

    if (
      kind !== 'media' &&
      kind !== 'poster'
    ) {
      return unavailable()
    }

    const composition =
      await loadPublicCompositionSnapshot(
        editionId,
      )

    if (!composition) {
      return unavailable()
    }

    // Only assets associated with the current
    // approved published revision are returned.

    const asset =
      composition.media.find(
        (item) => item.id === assetId,
      )

    if (!asset) {
      return unavailable()
    }

    if (
      kind === 'poster' &&
      asset.type !== 'video'
    ) {
      return unavailable()
    }

    const filename =
      kind === 'poster'
        ? 'poster.webp'
        : asset.type === 'image'
          ? 'image.webp'
          : 'video.mp4'

    const path =
      `${editionId}/${assetId}/${filename}`

    const { data, error } =
      await supabaseAdmin.storage
        .from(
          EDITORIAL_MEDIA_BUCKETS.processed,
        )
        .createSignedUrl(
          path,
          300,
        )

    if (error || !data) {
      return unavailable()
    }

    return NextResponse.redirect(
      data.signedUrl,
      {
        status: 307,
        headers: HEADERS,
      },
    )

  } catch (error) {

    console.error(
      '[Public editorial media] Delivery failed:',
      error,
    )

    return NextResponse.json(
      {
        error: 'Editorial media unavailable.',
      },
      {
        status: 503,
        headers: HEADERS,
      },
    )

  }
}