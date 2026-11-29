
import 'server-only'

import {
  createHmac,
  timingSafeEqual,
} from 'node:crypto'

const REFERRAL_TTL_MS = 24 * 60 * 60 * 1000

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type EditionReferral = {
  editionId: string
  venueId: string
  issuedAt: number

  // ==========================================================
  // COMMUNITY'S EDITION — CONTRIBUTION ATTRIBUTION
  //
  // Optional identifier for an approved community answer.
  // Original Edition referrals omit this property entirely.
  // ==========================================================

  contributionId?: string
}

function getSecret(): string {
  const secret = process.env.EDITION_REFERRAL_SECRET

  if (!secret || secret.length < 32) {
    throw new Error(
      'EDITION_REFERRAL_SECRET must be configured on the server.',
    )
  }

  return secret
}

function sign(value: string): Buffer {
  return createHmac('sha256', getSecret())
    .update(value)
    .digest()
}

export function createEditionReferral({
  editionId,
  venueId,
  contributionId,
}: {
  editionId: string
  venueId: string

  // COMMUNITY'S EDITION — OPTIONAL SOURCE CONTRIBUTION
  contributionId?: string
}): string {
  if (
    !UUID_PATTERN.test(editionId) ||
    !UUID_PATTERN.test(venueId) ||

    // COMMUNITY'S EDITION — VALIDATE CONTRIBUTION ID
    (
      contributionId !== undefined &&
      !UUID_PATTERN.test(contributionId)
    )
  ) {
    throw new Error('Invalid Edition referral identifiers.')
  }

  const payload: EditionReferral = {
    editionId,
    venueId,
    issuedAt: Date.now(),

    // ========================================================
    // COMMUNITY'S EDITION — SIGNED ATTRIBUTION
    //
    // The conditional spread preserves the original JSON
    // payload shape for all non-community referrals.
    //
    // The contribution ID becomes part of the signed payload
    // and cannot be changed without invalidating the HMAC.
    // ========================================================

    ...(contributionId
      ? { contributionId }
      : {}),
  }

  const encoded = Buffer.from(
    JSON.stringify(payload),
  ).toString('base64url')

  const signedValue = `v1.${encoded}`
  const signature = sign(signedValue).toString('base64url')

  return `${signedValue}.${signature}`
}

export function verifyEditionReferral(
  token: unknown,
): EditionReferral | null {
  if (
    typeof token !== 'string' ||
    token.length > 1024
  ) {
    return null
  }

  const parts = token.split('.')

  if (
    parts.length !== 3 ||
    parts[0] !== 'v1' ||
    !parts[1] ||
    !parts[2]
  ) {
    return null
  }

  const signedValue = `${parts[0]}.${parts[1]}`

  const receivedSignature = Buffer.from(
    parts[2],
    'base64url',
  )

  const expectedSignature = sign(signedValue)

  if (
    receivedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(
      receivedSignature,
      expectedSignature,
    )
  ) {
    return null
  }

  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    ) as Partial<EditionReferral>

    if (
      typeof payload.editionId !== 'string' ||
      typeof payload.venueId !== 'string' ||
      !UUID_PATTERN.test(payload.editionId) ||
      !UUID_PATTERN.test(payload.venueId) ||
      typeof payload.issuedAt !== 'number' ||
      !Number.isSafeInteger(payload.issuedAt) ||

      // ======================================================
      // COMMUNITY'S EDITION — VERIFIED CONTRIBUTION ID
      //
      // Existing tokens have no contributionId and continue
      // passing the exact same validation rules as before.
      //
      // A supplied contributionId must be a valid UUID.
      // Its Edition, venue, and approval status are checked
      // separately by the Inspiration recording endpoint.
      // ======================================================

      (
        payload.contributionId !== undefined &&
        (
          typeof payload.contributionId !== 'string' ||
          !UUID_PATTERN.test(payload.contributionId)
        )
      )
    ) {
      return null
    }

    const age = Date.now() - payload.issuedAt

    if (age < 0 || age > REFERRAL_TTL_MS) {
      return null
    }

    return {
      editionId: payload.editionId,
      venueId: payload.venueId,
      issuedAt: payload.issuedAt,

      // COMMUNITY'S EDITION — PRESERVE VERIFIED SOURCE
      ...(payload.contributionId
        ? { contributionId: payload.contributionId }
        : {}),
    }
  } catch {
    return null
  }
}
