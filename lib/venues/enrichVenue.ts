import type { Venue } from '@/types/venue'

/* ------------------------------------------------ */
/* Helpers                                          */
/* ------------------------------------------------ */

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') return Number(value)
  return 0
}

function normalizeTypes(
  value: Venue['type']
): string[] {

  if (!value) return []

  if (Array.isArray(value)) {
    return value.map(v => String(v).trim())
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map(v => v.trim())
      .filter(Boolean)
  }

  return []
}

function normalizeTags(
  value: Venue['tags']
): string | undefined {

  if (!value) return undefined

  if (Array.isArray(value)) {
    return value.join(', ')
  }

  if (typeof value === 'string') {
    return value
  }

  return undefined
}

/* ------------------------------------------------ */
/* Venue Enrichment                                 */
/* ------------------------------------------------ */

export function enrichVenue(
  venue: Partial<Venue>
): Venue {

  const lat = toNumber(venue.lat)
  const lon = toNumber(venue.lon)

  const types = normalizeTypes(venue.type)

  const tags = normalizeTags(venue.tags)

  return {

    id:
      venue.id ??
      `temp-${venue.slug ?? venue.name ?? Math.random()}`,

    name:
      venue.name ??
      'Unnamed Venue',

    link:
      venue.link ??
      venue.instagram_handle ??
      '#',

    lat,
    lon,

    slug: venue.slug ?? undefined,

    vibe: venue.vibe ?? undefined,

    type: types,

    cover: venue.cover ?? undefined,

    instagram_handle:
      venue.instagram_handle ?? undefined,

    tags,

    tier:
      venue.tier ?? undefined,

    city:
      venue.city ?? undefined,

    neighborhood:
      venue.neighborhood ?? undefined,

    /* time logic */

    openNow:
      venue.openNow ?? undefined,

    hours:
      venue.hours ?? undefined,

    hoursNumeric:
      venue.hoursNumeric ?? undefined,

    dayParts:
      venue.dayParts ?? undefined,

    timeCategory:
      venue.timeCategory ?? undefined,

    energyRamp:
      venue.energyRamp ?? undefined,

    /* UX */

    price:
      venue.price ?? undefined,

    duration:
      venue.duration ?? undefined,

    /* events */

    dateEvents:
      venue.dateEvents ?? undefined,

    _has_upcoming_events:
      venue._has_upcoming_events ?? undefined,

    liveEvent:
      venue.liveEvent ?? undefined,

    event_id:
      venue.event_id ?? undefined,

    eventCategory:
      venue.eventCategory ?? undefined,

    starts_at:
      venue.starts_at ?? undefined,

    ends_at:
      venue.ends_at ?? undefined,

    /* scoring */

    _score:
      venue._score ?? undefined,

    _eventBoost:
      venue._eventBoost ?? undefined,

    scoreBoost:
      venue.scoreBoost ?? undefined,
  }
}

/* ------------------------------------------------ */
/* Batch Utility                                    */
/* ------------------------------------------------ */

export function enrichVenues(
  venues: Partial<Venue>[]
): Venue[] {

  return venues.map(enrichVenue)
}

/* ------------------------------------------------ */
/* Explicit module anchor (SSR / TS safety)         */
/* ------------------------------------------------ */

export {}