import 'server-only'

import { NextResponse } from 'next/server'

import {
  supabaseAdmin,
} from '@/lib/supabase/admin'

/* ============================================================
 * ROAM EDITIONS — LEGACY ADMINISTRATIVE COMPATIBILITY
 *
 * Existing legacy administrative routes must not operate
 * against revision-based composable Editions.
 *
 * This safeguard is called AFTER the route's existing
 * administrator authentication and identifier validation.
 *
 * It does not replace authentication or authorization.
 *
 * Shared Edition features remain independently accessible.
 * ============================================================ */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function errorResponse(
  message: string,
  status: number,
) {
  return NextResponse.json(
    {
      error: message,
    },
    {
      status,

      headers: {
        'Cache-Control':
          'private, no-store, max-age=0',

        'X-Content-Type-Options':
          'nosniff',
      },
    },
  )
}

/* ============================================================
 * VERIFY LEGACY EDITION ELIGIBILITY
 *
 * Returns null when normal legacy operation may continue.
 *
 * Returns an HTTP response when the requested operation
 * must be rejected.
 *
 * Composable Editions must be managed through the
 * dedicated editorial composition service.
 * ============================================================ */

export async function rejectNonLegacyEditorialEdition(
  editionId: string,
): Promise<NextResponse | null> {
  if (
    !UUID_PATTERN.test(editionId)
  ) {
    return errorResponse(
      'Invalid Edition ID.',
      400,
    )
  }

  try {
    const {
      data,
      error,
    } = await supabaseAdmin
      .from('roam_editorial_editions')
      .select('id, composition_mode')
      .eq('id', editionId)
      .maybeSingle()

    if (error) {
      console.error(
        '[Legacy Edition guard] Lookup failed:',
        error,
      )

      return errorResponse(
        'Unable to verify Edition compatibility.',
        500,
      )
    }

    if (!data) {
      return errorResponse(
        'Edition not found.',
        404,
      )
    }

    if (
      data.composition_mode !== 'legacy'
    ) {
      return errorResponse(
        'This Edition must be managed through the Editorial Composer.',
        409,
      )
    }

    return null
  } catch (error) {
    console.error(
      '[Legacy Edition guard] Unexpected lookup failure:',
      error,
    )

    return errorResponse(
      'Unable to verify Edition compatibility.',
      500,
    )
  }
}