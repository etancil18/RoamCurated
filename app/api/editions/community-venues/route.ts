
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

const venueDb =
  supabaseAdmin as unknown as SupabaseClient

const MIN_QUERY_LENGTH = 2
const MAX_QUERY_LENGTH = 80
const MAX_RESULTS = 12

// Escape characters with special meaning in SQL LIKE patterns.
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

// ============================================================
// COMMUNITY'S EDITION — CANONICAL VENUE SEARCH
//
// Read-only discovery for venue-based community answers.
//
// Returns only:
// - id
// - name
// - city
//
// Never accepts arbitrary URLs as venue identity.
// Never creates contributions or Inspired Outings.
// ============================================================

export async function GET(request: Request) {
  const url = new URL(request.url)
  const query = (url.searchParams.get('q') ?? '').trim()

  if (
    query.length < MIN_QUERY_LENGTH ||
    query.length > MAX_QUERY_LENGTH
  ) {
    return NextResponse.json(
      {
        error: 'Search using 2 to 80 characters.',
      },
      { status: 400 },
    )
  }

  const {
    data,
    error,
  } = await venueDb
    .from('venues')
    .select('id, name, city')
    .not('name', 'is', null)
    .ilike(
      'name',
      `%${escapeLikePattern(query)}%`,
    )
    .order('name', {
      ascending: true,
    })
    .limit(MAX_RESULTS)

  if (error) {
    console.error(
      '[Community venues] Search failed:',
      error,
    )

    return NextResponse.json(
      { error: 'Unable to search places.' },
      { status: 500 },
    )
  }

  const venues = (data ?? [])
    .filter(
      (venue) =>
        typeof venue.id === 'string' &&
        typeof venue.name === 'string' &&
        venue.name.trim().length > 0,
    )
    .map((venue) => ({
      id: venue.id as string,
      name: venue.name as string,
      city:
        typeof venue.city === 'string'
          ? venue.city
          : null,
    }))

  return NextResponse.json(
    { venues },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  )
}
