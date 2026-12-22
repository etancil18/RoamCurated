// lib/invitations/context.server.ts

import 'server-only'

import {
  createHmac,
  timingSafeEqual,
} from 'node:crypto'

import { cookies } from 'next/headers'

import type { NextResponse } from 'next/server'

import {
  INVITATION_CONTEXT_CONFIG,
} from './constants'

import {
  invitationContinuationContextSchema,
  resolvableInvitationRecordSchema,
} from './schemas'

import type {
  InvitationContinuationContext,
  InvitationContextReadResult,
  ResolvableInvitationRecord,
} from './types'

const CONTEXT_SECRET_ENV =
  'ROAM_INVITATION_CONTEXT_SECRET'

const CONTEXT_SECRET_BYTES = 32

const CONTEXT_SIGNATURE_BYTES = 32

const CONTEXT_MAX_COOKIE_LENGTH = 1024

const CONTEXT_MAX_PAYLOAD_BYTES = 512

const CONTEXT_ENCODING = 'base64url'

const CONTEXT_SIGNING_ALGORITHM = 'sha256'

const CONTEXT_SIGNING_DOMAIN =
  'roam:tastemaker-invitation:continuation'

const CONTEXT_FORMAT_VERSION =
  `v${INVITATION_CONTEXT_CONFIG.version}`

const BASE64URL_PATTERN =
  /^[A-Za-z0-9_-]+$/

const FORMAT_VERSION_PATTERN =
  /^v[1-9][0-9]{0,5}$/

export type InvitationContextErrorCode =
  | 'invalid_configuration'
  | 'invalid_invitation'
  | 'invitation_expired'
  | 'context_generation_failed'

export class InvitationContextError extends Error {
  readonly code: InvitationContextErrorCode

  constructor(
    code: InvitationContextErrorCode,
    message: string
  ) {
    super(message)

    this.name = 'InvitationContextError'
    this.code = code
  }
}

function getCurrentUnixTimestamp(): number {
  return Math.floor(Date.now() / 1000)
}

function isLocalDevelopmentEnvironment(): boolean {
  const deploymentEnvironment =
    process.env.VERCEL_ENV?.trim()

  return (
    process.env.NODE_ENV === 'development' &&
    (
      !deploymentEnvironment ||
      deploymentEnvironment === 'development'
    )
  )
}

function shouldUseSecureCookie(): boolean {
  return !isLocalDevelopmentEnvironment()
}

export function getInvitationContextCookieName():
  string {
  return shouldUseSecureCookie()
    ? INVITATION_CONTEXT_CONFIG.productionCookieName
    : INVITATION_CONTEXT_CONFIG.developmentCookieName
}

function getInvitationContextCookieOptions() {
  return {
    httpOnly:
      INVITATION_CONTEXT_CONFIG.cookieHttpOnly,

    secure:
      shouldUseSecureCookie(),

    sameSite:
      INVITATION_CONTEXT_CONFIG.cookieSameSite,

    path:
      INVITATION_CONTEXT_CONFIG.cookiePath,
  } as const
}

function decodeCanonicalBase64Url(
  value: string,
  maxBytes: number
): Buffer | null {
  if (
    value.length === 0 ||
    value.length > Math.ceil(maxBytes * 4 / 3) ||
    !BASE64URL_PATTERN.test(value)
  ) {
    return null
  }

  try {
    const decoded = Buffer.from(
      value,
      CONTEXT_ENCODING
    )

    if (
      decoded.length === 0 ||
      decoded.length > maxBytes ||
      decoded.toString(CONTEXT_ENCODING) !== value
    ) {
      return null
    }

    return decoded
  } catch {
    return null
  }
}

/**
 * Use a dedicated 256-bit signing secret. Never fall back
 * to Supabase credentials or another application secret.
 */
function getInvitationContextSigningKey():
  Buffer {
  const configuredSecret =
    process.env[CONTEXT_SECRET_ENV]

  if (!configuredSecret) {
    throw new InvitationContextError(
      'invalid_configuration',
      'Invitation continuation signing is not configured.'
    )
  }

  const signingKey =
    decodeCanonicalBase64Url(
      configuredSecret,
      CONTEXT_SECRET_BYTES
    )

  if (
    signingKey === null ||
    signingKey.length !== CONTEXT_SECRET_BYTES
  ) {
    throw new InvitationContextError(
      'invalid_configuration',
      'Invitation continuation signing configuration is invalid.'
    )
  }

  return signingKey
}

function generateContextSignature(
  formatVersion: string,
  encodedPayload: string
): Buffer {
  const signingKey =
    getInvitationContextSigningKey()

  return createHmac(
    CONTEXT_SIGNING_ALGORITHM,
    signingKey
  )
    .update(
      CONTEXT_SIGNING_DOMAIN,
      'utf8'
    )
    .update('\n', 'utf8')
    .update(
      formatVersion,
      'utf8'
    )
    .update('.', 'utf8')
    .update(
      encodedPayload,
      'utf8'
    )
    .digest()
}

function signaturesMatch(
  candidate: Buffer,
  expected: Buffer
): boolean {
  if (
    candidate.length !== CONTEXT_SIGNATURE_BYTES ||
    expected.length !== CONTEXT_SIGNATURE_BYTES
  ) {
    return false
  }

  return timingSafeEqual(
    candidate,
    expected
  )
}

function parseInvitationExpiration(
  value: string
): number {
  const normalized = value
    .replace(' ', 'T')
    .replace(
      /([+-]\d{2})$/,
      '$1:00'
    )
    .replace(
      /([+-]\d{2})(\d{2})$/,
      '$1:$2'
    )

  return Date.parse(normalized)
}

/**
 * Only call this after trusted resolution of the original
 * invitation credential. Structural record validation
 * does not independently establish credential possession.
 */
export function createInvitationContinuationContext(
  invitation: ResolvableInvitationRecord
): InvitationContinuationContext {
  const result =
    resolvableInvitationRecordSchema.safeParse(
      invitation
    )

  if (!result.success) {
    throw new InvitationContextError(
      'invalid_invitation',
      'Invitation is unavailable for continuation.'
    )
  }

  const record = result.data

  if (record.status === 'issued') {
    const invitationExpiration =
      parseInvitationExpiration(
        record.expires_at
      )

    if (
      !Number.isFinite(
        invitationExpiration
      )
    ) {
      throw new InvitationContextError(
        'invalid_invitation',
        'Invitation expiration is invalid.'
      )
    }

    if (
      invitationExpiration <= Date.now()
    ) {
      throw new InvitationContextError(
        'invitation_expired',
        'Invitation has expired.'
      )
    }
  }

  const issuedAt =
    getCurrentUnixTimestamp()

  const context: InvitationContinuationContext = {
    version:
      INVITATION_CONTEXT_CONFIG.version,

    invitationId:
      record.id,

    credentialVersion:
      record.credential_version,

    issuedAt,

    expiresAt:
      issuedAt +
      INVITATION_CONTEXT_CONFIG.ttlSeconds,
  }

  const parsedContext =
    invitationContinuationContextSchema.safeParse(
      context
    )

  if (!parsedContext.success) {
    throw new InvitationContextError(
      'context_generation_failed',
      'Could not establish invitation continuation.'
    )
  }

  return parsedContext.data
}

function serializeInvitationContinuationContext(
  context: InvitationContinuationContext
): string {
  const parsedContext =
    invitationContinuationContextSchema.safeParse(
      context
    )

  if (!parsedContext.success) {
    throw new InvitationContextError(
      'context_generation_failed',
      'Invalid invitation continuation context.'
    )
  }

  const payload = Buffer.from(
    JSON.stringify(
      parsedContext.data
    ),
    'utf8'
  )

  if (
    payload.length === 0 ||
    payload.length > CONTEXT_MAX_PAYLOAD_BYTES
  ) {
    throw new InvitationContextError(
      'context_generation_failed',
      'Invitation continuation exceeds its supported size.'
    )
  }

  const encodedPayload =
    payload.toString(
      CONTEXT_ENCODING
    )

  const encodedSignature =
    generateContextSignature(
      CONTEXT_FORMAT_VERSION,
      encodedPayload
    ).toString(
      CONTEXT_ENCODING
    )

  const serialized = [
    CONTEXT_FORMAT_VERSION,
    encodedPayload,
    encodedSignature,
  ].join('.')

  if (
    serialized.length >
    CONTEXT_MAX_COOKIE_LENGTH
  ) {
    throw new InvitationContextError(
      'context_generation_failed',
      'Invitation continuation exceeds its supported size.'
    )
  }

  return serialized
}

/**
 * Authenticate the serialized payload before decoding
 * its JSON contents or trusting any context claims.
 */
export function verifyInvitationContinuationContext(
  value: unknown
): InvitationContextReadResult {
  if (
    value === undefined ||
    value === null ||
    value === ''
  ) {
    return {
      ok: false,
      reason: 'missing',
    }
  }

  if (
    typeof value !== 'string' ||
    value.length > CONTEXT_MAX_COOKIE_LENGTH
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  const segments = value.split('.')

  if (segments.length !== 3) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  const formatVersion = segments[0]
  const encodedPayload = segments[1]
  const encodedSignature = segments[2]

  if (
    !formatVersion ||
    !encodedPayload ||
    !encodedSignature ||
    !FORMAT_VERSION_PATTERN.test(
      formatVersion
    )
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  if (
    formatVersion !==
    CONTEXT_FORMAT_VERSION
  ) {
    return {
      ok: false,
      reason: 'unsupported_version',
    }
  }

  const candidateSignature =
    decodeCanonicalBase64Url(
      encodedSignature,
      CONTEXT_SIGNATURE_BYTES
    )

  if (
    candidateSignature === null ||
    candidateSignature.length !==
      CONTEXT_SIGNATURE_BYTES
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  if (
    encodedPayload.length >
      Math.ceil(
        CONTEXT_MAX_PAYLOAD_BYTES * 4 / 3
      ) ||
    !BASE64URL_PATTERN.test(
      encodedPayload
    )
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  const expectedSignature =
    generateContextSignature(
      formatVersion,
      encodedPayload
    )

  if (
    !signaturesMatch(
      candidateSignature,
      expectedSignature
    )
  ) {
    return {
      ok: false,
      reason: 'invalid_authenticity',
    }
  }

  const decodedPayload =
    decodeCanonicalBase64Url(
      encodedPayload,
      CONTEXT_MAX_PAYLOAD_BYTES
    )

  if (decodedPayload === null) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  let payload: unknown

  try {
    payload = JSON.parse(
      decodedPayload.toString('utf8')
    )
  } catch {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  if (
    'version' in payload &&
    payload.version !==
      INVITATION_CONTEXT_CONFIG.version
  ) {
    return {
      ok: false,
      reason: 'unsupported_version',
    }
  }

  const parsedContext =
    invitationContinuationContextSchema.safeParse(
      payload
    )

  if (!parsedContext.success) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  const context =
    parsedContext.data

  const now =
    getCurrentUnixTimestamp()

  if (
    context.issuedAt > now
  ) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  if (
    context.expiresAt <= now
  ) {
    return {
      ok: false,
      reason: 'expired',
    }
  }

  return {
    ok: true,
    context,
  }
}

/**
 * Called by the initial credential resolution Route Handler.
 *
 * Attach the cookie directly to the clean redirect response
 * rather than writing it during Server Component rendering.
 */
export function setInvitationContinuationContext(
  response: NextResponse,
  invitation: ResolvableInvitationRecord
): InvitationContinuationContext {
  const context =
    createInvitationContinuationContext(
      invitation
    )

  const serializedContext =
    serializeInvitationContinuationContext(
      context
    )

  const remainingSeconds =
    context.expiresAt -
    getCurrentUnixTimestamp()

  if (remainingSeconds <= 0) {
    throw new InvitationContextError(
      'context_generation_failed',
      'Invitation continuation expired before it could be established.'
    )
  }

  response.cookies.set(
    getInvitationContextCookieName(),

    serializedContext,

    {
      ...getInvitationContextCookieOptions(),

      maxAge:
        remainingSeconds,

      expires:
        new Date(
          context.expiresAt * 1000
        ),
    }
  )

  return context
}

export async function readInvitationContinuationContext():
  Promise<InvitationContextReadResult> {
  const cookieStore =
    await cookies()

  const matchingCookies =
    cookieStore.getAll(
      getInvitationContextCookieName()
    )

  if (matchingCookies.length === 0) {
    return {
      ok: false,
      reason: 'missing',
    }
  }

  if (matchingCookies.length !== 1) {
    return {
      ok: false,
      reason: 'malformed',
    }
  }

  return verifyInvitationContinuationContext(
    matchingCookies[0]?.value
  )
}

/**
 * Bind a rendered claim confirmation to the context that
 * produced it. Opening another invitation in a separate
 * browser tab can replace the current continuation cookie.
 */
export function matchesInvitationContinuationContext(
  current: InvitationContinuationContext,
  expected: InvitationContinuationContext
): boolean {
  return (
    current.version === expected.version &&

    current.invitationId === expected.invitationId &&

    current.credentialVersion ===
      expected.credentialVersion &&

    current.issuedAt === expected.issuedAt &&

    current.expiresAt === expected.expiresAt
  )
}

/**
 * Verify credential continuity against a freshly resolved
 * database record. The caller must separately evaluate
 * lifecycle availability, recipient identity and legal
 * eligibility.
 */
export function matchesInvitationCredentialVersion(
  context: InvitationContinuationContext,
  invitation: ResolvableInvitationRecord
): boolean {
  return (
    context.invitationId === invitation.id &&

    context.credentialVersion ===
      invitation.credential_version
  )
}

/**
 * Cookie removal must use the same name and path as issuance.
 */
export function clearInvitationContinuationContextOnResponse(
  response: NextResponse
): void {
  response.cookies.set(
    getInvitationContextCookieName(),

    '',

    {
      ...getInvitationContextCookieOptions(),

      maxAge: 0,

      expires: new Date(0),
    }
  )
}

/**
 * Only invoke from a Server Action or Route Handler.
 * Server Components may read cookies but cannot mutate them.
 */
export async function clearInvitationContinuationContext():
  Promise<void> {
  const cookieStore =
    await cookies()

  cookieStore.set(
    getInvitationContextCookieName(),

    '',

    {
      ...getInvitationContextCookieOptions(),

      maxAge: 0,

      expires: new Date(0),
    }
  )
}