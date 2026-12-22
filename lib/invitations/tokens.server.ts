// lib/invitations/tokens.server.ts

import 'server-only'

import {
  randomBytes,
  createHash,
  timingSafeEqual,
} from 'node:crypto'

import {
  INVITATION_CREDENTIAL_CONFIG,
  INVITATION_ROUTES,
} from './constants'

import {
  invitationTokenSchema,
  invitationTokenHashSchema,
  generatedInvitationCredentialSchema,
} from './schemas'

import type {
  GeneratedInvitationCredential,
  InvitationTokenHash,
} from './types'

/* =========================================================
 * Trusted application origin
 * ======================================================= */

const PRODUCTION_APP_ORIGIN =
  'https://app.roamcurated.com'

const LOCAL_DEVELOPMENT_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
])

const CONTROL_CHARACTER_PATTERN =
  /[\u0000-\u001f\u007f]/

const INVALID_ORIGIN_CHARACTERS_PATTERN =
  /[\s\\]/

/* =========================================================
 * Credential errors
 * ======================================================= */

export type InvitationCredentialErrorCode =
  | 'invalid_credential'
  | 'invalid_credential_hash'
  | 'credential_generation_failed'
  | 'invalid_application_origin'

export class InvitationCredentialError extends Error {
  readonly code: InvitationCredentialErrorCode

  constructor(
    code: InvitationCredentialErrorCode,
    message: string
  ) {
    super(message)

    this.name = 'InvitationCredentialError'

    this.code = code
  }
}

/* =========================================================
 * Canonical credential validation
 * ======================================================= */

/**
 * Node's Base64url decoder accepts some noncanonical
 * representations. Decode and re-encode to ensure that
 * exactly one token string represents each credential.
 */
export function isCanonicalInvitationToken(
  value: unknown
): value is string {
  if (typeof value !== 'string') {
    return false
  }

  if (
    value.length !==
    INVITATION_CREDENTIAL_CONFIG.tokenLength
  ) {
    return false
  }

  if (
    !invitationTokenSchema.safeParse(value).success
  ) {
    return false
  }

  try {
    const decoded = Buffer.from(
      value,
      INVITATION_CREDENTIAL_CONFIG.encoding
    )

    if (
      decoded.length !==
      INVITATION_CREDENTIAL_CONFIG.randomBytes
    ) {
      return false
    }

    const canonical = decoded.toString(
      INVITATION_CREDENTIAL_CONFIG.encoding
    )

    return canonical === value
  } catch {
    return false
  }
}

export function isValidInvitationTokenHash(
  value: unknown
): value is InvitationTokenHash {
  if (typeof value !== 'string') {
    return false
  }

  if (
    value.length !==
    INVITATION_CREDENTIAL_CONFIG.hashLength
  ) {
    return false
  }

  return invitationTokenHashSchema
    .safeParse(value)
    .success
}

export function assertCanonicalInvitationToken(
  value: unknown
): asserts value is string {
  if (!isCanonicalInvitationToken(value)) {
    throw new InvitationCredentialError(
      'invalid_credential',
      'Invalid invitation credential.'
    )
  }
}

export function assertValidInvitationTokenHash(
  value: unknown
): asserts value is InvitationTokenHash {
  if (!isValidInvitationTokenHash(value)) {
    throw new InvitationCredentialError(
      'invalid_credential_hash',
      'Invalid invitation credential hash.'
    )
  }
}

/* =========================================================
 * SHA-256 credential hashing
 * ======================================================= */

/**
 * Hash the canonical encoded token string, not its decoded
 * binary representation. Issuance and resolution must use
 * the same hashing contract.
 */
export function hashInvitationToken(
  rawToken: unknown
): InvitationTokenHash {
  assertCanonicalInvitationToken(rawToken)

  const tokenHash = createHash(
    INVITATION_CREDENTIAL_CONFIG.hashAlgorithm
  )
    .update(rawToken, 'utf8')
    .digest(
      INVITATION_CREDENTIAL_CONFIG.hashEncoding
    )

  assertValidInvitationTokenHash(tokenHash)

  return tokenHash
}

/**
 * Non-throwing validation for untrusted incoming credentials.
 */
export function tryHashInvitationToken(
  rawToken: unknown
): InvitationTokenHash | null {
  if (!isCanonicalInvitationToken(rawToken)) {
    return null
  }

  return hashInvitationToken(rawToken)
}

/* =========================================================
 * Cryptographically secure credential generation
 * ======================================================= */

export function generateInvitationCredential():
  GeneratedInvitationCredential {
  let rawToken: string

  try {
    rawToken = randomBytes(
      INVITATION_CREDENTIAL_CONFIG.randomBytes
    ).toString(
      INVITATION_CREDENTIAL_CONFIG.encoding
    )
  } catch {
    throw new InvitationCredentialError(
      'credential_generation_failed',
      'Could not generate a secure invitation credential.'
    )
  }

  if (!isCanonicalInvitationToken(rawToken)) {
    throw new InvitationCredentialError(
      'credential_generation_failed',
      'Generated invitation credential is invalid.'
    )
  }

  const tokenHash = hashInvitationToken(
    rawToken
  )

  const result =
    generatedInvitationCredentialSchema.safeParse({
      rawToken,
      tokenHash,
    })

  if (!result.success) {
    throw new InvitationCredentialError(
      'credential_generation_failed',
      'Generated invitation credential failed validation.'
    )
  }

  return {
    rawToken: result.data.rawToken,
    tokenHash: result.data.tokenHash,
  }
}

/* =========================================================
 * Timing-safe credential comparison
 * ======================================================= */

export function compareInvitationTokenHashes(
  candidateHash: unknown,
  expectedHash: unknown
): boolean {
  if (
    !isValidInvitationTokenHash(candidateHash) ||
    !isValidInvitationTokenHash(expectedHash)
  ) {
    return false
  }

  const candidateBuffer = Buffer.from(
    candidateHash,
    INVITATION_CREDENTIAL_CONFIG.hashEncoding
  )

  const expectedBuffer = Buffer.from(
    expectedHash,
    INVITATION_CREDENTIAL_CONFIG.hashEncoding
  )

  if (
    candidateBuffer.length !==
      INVITATION_CREDENTIAL_CONFIG.hashLength / 2 ||

    expectedBuffer.length !==
      INVITATION_CREDENTIAL_CONFIG.hashLength / 2 ||

    candidateBuffer.length !==
      expectedBuffer.length
  ) {
    return false
  }

  return timingSafeEqual(
    candidateBuffer,
    expectedBuffer
  )
}

export function verifyInvitationToken(
  rawToken: unknown,
  expectedHash: unknown
): boolean {
  if (
    !isCanonicalInvitationToken(rawToken) ||
    !isValidInvitationTokenHash(expectedHash)
  ) {
    return false
  }

  const candidateHash =
    hashInvitationToken(rawToken)

  return compareInvitationTokenHashes(
    candidateHash,
    expectedHash
  )
}

/* =========================================================
 * Application origin validation
 * ======================================================= */

function isProductionEnvironment(): boolean {
  const deploymentEnvironment =
    process.env.VERCEL_ENV?.trim()

  if (deploymentEnvironment) {
    return deploymentEnvironment === 'production'
  }

  return process.env.NODE_ENV === 'production'
}

function normalizeApplicationOrigin(
  value: string,
  allowLocalHttp: boolean
): string {
  const candidate = value.trim()

  if (
    candidate.length === 0 ||
    candidate.length > 2048 ||
    CONTROL_CHARACTER_PATTERN.test(candidate) ||
    INVALID_ORIGIN_CHARACTERS_PATTERN.test(candidate)
  ) {
    throw new InvitationCredentialError(
      'invalid_application_origin',
      'Invalid invitation application origin.'
    )
  }

  if (!/^https?:\/\//i.test(candidate)) {
    throw new InvitationCredentialError(
      'invalid_application_origin',
      'Invitation application origin must use HTTP or HTTPS.'
    )
  }

  let parsed: URL

  try {
    parsed = new URL(candidate)
  } catch {
    throw new InvitationCredentialError(
      'invalid_application_origin',
      'Invalid invitation application origin.'
    )
  }

  if (
    parsed.hostname.length === 0 ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    throw new InvitationCredentialError(
      'invalid_application_origin',
      'Invitation application origin cannot contain credentials, paths, query parameters or fragments.'
    )
  }

  const isLocalDevelopmentHost =
    LOCAL_DEVELOPMENT_HOSTNAMES.has(
      parsed.hostname.toLowerCase()
    )

  if (parsed.protocol === 'https:') {
    return parsed.origin
  }

  if (
    parsed.protocol === 'http:' &&
    allowLocalHttp &&
    isLocalDevelopmentHost
  ) {
    return parsed.origin
  }

  throw new InvitationCredentialError(
    'invalid_application_origin',
    'Invitation application origin must use HTTPS outside local development.'
  )
}

/**
 * Never derive credential delivery URLs from incoming Host,
 * Origin or X-Forwarded-Host request headers.
 */
export function getInvitationApplicationOrigin():
  string {
  const production =
    isProductionEnvironment()

  const configuredOrigin =
    process.env.ROAM_INVITATION_APP_ORIGIN?.trim()

  if (production) {
    const origin = normalizeApplicationOrigin(
      configuredOrigin || PRODUCTION_APP_ORIGIN,

      false
    )

    if (origin !== PRODUCTION_APP_ORIGIN) {
      throw new InvitationCredentialError(
        'invalid_application_origin',
        'Production invitation delivery must use the canonical Roam application origin.'
      )
    }

    return origin
  }

  if (configuredOrigin) {
    return normalizeApplicationOrigin(
      configuredOrigin,

      process.env.NODE_ENV === 'development'
    )
  }

  if (
    process.env.NODE_ENV === 'development' &&
    process.env.VERCEL_ENV !== 'preview'
  ) {
    return 'http://localhost:3000'
  }

  throw new InvitationCredentialError(
    'invalid_application_origin',
    'Invitation application origin must be explicitly configured for this environment.'
  )
}

/* =========================================================
 * Private invitation URL construction
 * ======================================================= */

/**
 * Raw credentials must only appear in the initial private
 * invitation URL and the one-time administrative delivery
 * response.
 */
export function buildInvitationUrl(
  rawToken: unknown
): string {
  assertCanonicalInvitationToken(rawToken)

  const origin =
    getInvitationApplicationOrigin()

  const expectedPath =
    `${INVITATION_ROUTES.base}/${rawToken}`

  const invitationUrl = new URL(
    expectedPath,
    origin
  )

  if (
    invitationUrl.origin !== origin ||
    invitationUrl.pathname !== expectedPath ||
    invitationUrl.search !== '' ||
    invitationUrl.hash !== '' ||
    invitationUrl.username !== '' ||
    invitationUrl.password !== ''
  ) {
    throw new InvitationCredentialError(
      'invalid_application_origin',
      'Could not construct a trusted invitation URL.'
    )
  }

  return invitationUrl.toString()
}

/* =========================================================
 * Credential delivery preparation
 * ======================================================= */

export type PreparedInvitationCredential = {
  rawToken: string

  tokenHash: InvitationTokenHash

  invitationUrl: string
}

/**
 * Prepare and validate delivery before executing an
 * issuance or rotation RPC, avoiding a committed credential
 * mutation followed by a URL configuration failure.
 */
export function prepareInvitationCredential():
  PreparedInvitationCredential {
  const credential =
    generateInvitationCredential()

  const invitationUrl =
    buildInvitationUrl(
      credential.rawToken
    )

  return {
    rawToken: credential.rawToken,

    tokenHash: credential.tokenHash,

    invitationUrl,
  }
}