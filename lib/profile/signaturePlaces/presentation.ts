/* =========================================================
 * Signature places presentation helpers
 *
 * Presentation only.
 *
 * No venue queries, mutations, eligibility decisions
 * or profile authorization logic.
 * ======================================================= */

const CITY_DISPLAY_LABELS: Record<string, string> = {
  atl:
    'Atlanta',

  nyc:
    'New York City',

  la:
    'Los Angeles',

  london:
    'London',

  ldn:
    'London',

  lisbon:
    'Lisbon',

  porto:
    'Porto',

  rome:
    'Rome',
}

/* =========================================================
 * City presentation
 * ======================================================= */

export function formatSignaturePlaceCity({
  city,
  canonicalCity,
}: {
  city: string
  canonicalCity?: string | null
}): string {
  const normalizedCanonicalCity =
    canonicalCity
      ?.trim()
      .toLowerCase()

  if (
    normalizedCanonicalCity &&
    CITY_DISPLAY_LABELS[
      normalizedCanonicalCity
    ]
  ) {
    return CITY_DISPLAY_LABELS[
      normalizedCanonicalCity
    ]
  }

  const normalizedCity =
    city.trim()

  if (!normalizedCity) {
    return ''
  }

  const knownLabel =
    CITY_DISPLAY_LABELS[
      normalizedCity.toLowerCase()
    ]

  if (knownLabel) {
    return knownLabel
  }

  return normalizedCity
    .replace(/[_-]+/g, ' ')
    .replace(
      /\b\w/g,
      (character) =>
        character.toUpperCase()
    )
}

/* =========================================================
 * Canonical cover presentation
 *
 * Supports existing local venue cover paths and
 * HTTP/HTTPS cover URLs.
 *
 * No substitute or externally sourced venue imagery.
 * ======================================================= */

export function resolveSignaturePlaceCoverSrc(
  cover: string | null | undefined
): string | null {
  if (
    typeof cover !== 'string'
  ) {
    return null
  }

  const normalized =
    cover.trim()

  if (!normalized) {
    return null
  }

  if (
    normalized.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(
      normalized
    )
  ) {
    return null
  }

  if (
    normalized.startsWith('//')
  ) {
    return null
  }

  if (
    /^https?:\/\//i.test(
      normalized
    )
  ) {
    try {
      const url =
        new URL(normalized)

      if (
        url.username ||
        url.password
      ) {
        return null
      }

      return normalized

    } catch {
      return null
    }
  }

  if (
    /^[a-z][a-z0-9+.-]*:/i.test(
      normalized
    )
  ) {
    return null
  }

  if (
    normalized
      .split('/')
      .includes('..')
  ) {
    return null
  }

  if (
    normalized.startsWith('/')
  ) {
    return normalized
  }

  return `/${normalized}`
}