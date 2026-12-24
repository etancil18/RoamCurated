import 'server-only'

import { NextResponse } from 'next/server'

import {
  readEditorialComposition,
} from '@/lib/editorial/compositionRead.server'


export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'


type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}


/* ============================================================
 * GET /api/venue-admin/editorial/[editionId]/composition
 *
 * Optional query parameter:
 *
 *   ?scope=working
 *   ?scope=published
 *
 * Defaults to the working revision.
 *
 * Admin-only.
 * Read-only.
 * Explicitly excludes legacy Editions.
 * ============================================================ */

export async function GET(
  request: Request,

  context: RouteContext,
) {
  try {

    const { editionId } =
      await context.params


    const scope =
      new URL(request.url)
        .searchParams
        .get('scope')
      ?? 'working'


    const result =
      await readEditorialComposition({
        editionId,

        scope,
      })


    if (!result.ok) {
      return result.response
    }


    return NextResponse.json(
      {
        composition:
          result.composition,
      },
      {
        headers: {
          'Cache-Control':
            'private, no-store, max-age=0',

          'X-Content-Type-Options':
            'nosniff',
        },
      },
    )

  } catch (error) {

    console.error(
      '[venue-admin/editorial/composition] GET failed:',

      error,
    )

    return NextResponse.json(
      {
        error:
          'Could not load editorial composition.',
      },
      {
        status: 500,

        headers: {
          'Cache-Control':
            'private, no-store, max-age=0',

          'X-Content-Type-Options':
            'nosniff',
        },
      },
    )
  }
}