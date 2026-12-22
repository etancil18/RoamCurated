// app/api/admin/invitations/[invitationId]/revoke/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  INVITATION_REQUEST_LIMITS,
} from '@/lib/invitations/constants'

import {
  invitationIdSchema,
  revokeInvitationRequestSchema,
  revokeInvitationResponseSchema,
} from '@/lib/invitations/schemas'

import {
  revokeAdminInvitation,
  AdminInvitationError,
  toAdminInvitationApiError,
  getAdminInvitationErrorStatus,
} from '@/lib/invitations/adminInvitations.server'

import {
  getInvitationApplicationOrigin,
} from '@/lib/invitations/tokens.server'

import type {
  InvitationId,
  InvitationApiError,
  InvitationApiFailure,
  InvitationApiSuccess,
  RevokeInvitationRequest,
  RevokeInvitationData,
} from '@/lib/invitations/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

type RouteContext = {
  params: Promise<{
    invitationId: string
  }>
}

const MAX_REQUEST_BODY_BYTES =
  INVITATION_REQUEST_LIMITS.lifecycleBodyMaxBytes

const RESPONSE_HEADERS = {
  'Cache-Control':
    'private, no-store, no-cache, max-age=0, must-revalidate',

  'CDN-Cache-Control':
    'no-store',

  'Vercel-CDN-Cache-Control':
    'no-store',

  Pragma:
    'no-cache',

  Expires:
    '0',

  'X-Content-Type-Options':
    'nosniff',

  'Referrer-Policy':
    'no-referrer',

  'X-Robots-Tag':
    'noindex, nofollow, noarchive',
} as const

/* =========================================================
 * Response helpers
 * ======================================================= */

function createResponseHeaders(
  additionalHeaders?: HeadersInit
): Headers {
  const headers =
    new Headers(additionalHeaders)

  for (const [key, value] of Object.entries(
    RESPONSE_HEADERS
  )) {
    headers.set(
      key,
      value
    )
  }

  headers.set(
    'Vary',
    'Cookie, Origin'
  )

  return headers
}

function successResponse(
  data: RevokeInvitationData
): NextResponse<
  InvitationApiSuccess<RevokeInvitationData>
> {
  return NextResponse.json(
    {
      ok: true,
      data,
    },
    {
      status: 200,

      headers:
        createResponseHeaders(),
    }
  )
}

function errorResponse(
  error: InvitationApiError,
  status: number,
  additionalHeaders?: HeadersInit
): NextResponse<InvitationApiFailure> {
  const headers =
    createResponseHeaders(
      additionalHeaders
    )

  if (
    error.retryAfterSeconds !== undefined &&

    Number.isSafeInteger(
      error.retryAfterSeconds
    ) &&

    error.retryAfterSeconds >= 0
  ) {
    headers.set(
      'Retry-After',

      String(
        error.retryAfterSeconds
      )
    )
  }

  return NextResponse.json(
    {
      ok: false,
      error,
    },
    {
      status,
      headers,
    }
  )
}

function handleRouteError(
  error: unknown
): NextResponse<InvitationApiFailure> {
  const status =
    getAdminInvitationErrorStatus(
      error
    )

  const apiError =
    toAdminInvitationApiError(
      error
    )

  if (status >= 500) {
    console.error(
      '[api/admin/invitations/revoke] Operation failed.',
      {
        code:
          apiError.code,

        status,
      }
    )
  }

  return errorResponse(
    apiError,
    status
  )
}

/* =========================================================
 * Request origin protection
 * ======================================================= */

function assertTrustedRequestOrigin(
  request: Request
): void {
  const submittedOrigin =
    request.headers.get('origin')

  const fetchSite =
    request.headers.get('sec-fetch-site')

  if (
    fetchSite === 'cross-site' ||
    fetchSite === 'same-site'
  ) {
    throw new AdminInvitationError(
      'invalid_origin',

      'Cross-origin administrative requests are not permitted.',

      403
    )
  }

  if (
    !submittedOrigin ||
    submittedOrigin === 'null'
  ) {
    throw new AdminInvitationError(
      'invalid_origin',

      'A trusted request origin is required.',

      403
    )
  }

  const trustedOrigin =
    getInvitationApplicationOrigin()

  if (
    submittedOrigin !== trustedOrigin
  ) {
    throw new AdminInvitationError(
      'invalid_origin',

      'Cross-origin administrative requests are not permitted.',

      403
    )
  }
}

/* =========================================================
 * Route parameter validation
 * ======================================================= */

async function parseInvitationId(
  context: RouteContext
): Promise<InvitationId> {
  const {
    invitationId,
  } = await context.params

  const result =
    invitationIdSchema.safeParse(
      invitationId
    )

  if (!result.success) {
    throw new AdminInvitationError(
      'invalid_request',

      'Invalid invitation identifier.',

      400
    )
  }

  return result.data.toLowerCase()
}

function assertNoQueryParameters(
  request: Request
): void {
  const url =
    new URL(request.url)

  if (
    url.searchParams.size > 0
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'Invitation revocation does not accept query parameters.',

      400
    )
  }
}

/* =========================================================
 * Request body validation
 * ======================================================= */

function assertJsonContentType(
  request: Request
): void {
  const contentType =
    request.headers.get(
      'content-type'
    )

  const mediaType =
    contentType
      ?.split(';', 1)[0]
      ?.trim()
      .toLowerCase()

  if (
    mediaType !==
    'application/json'
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'Content-Type must be application/json.',

      415
    )
  }
}

function assertSupportedContentEncoding(
  request: Request
): void {
  const contentEncoding =
    request.headers
      .get('content-encoding')
      ?.trim()
      .toLowerCase()

  if (
    contentEncoding &&
    contentEncoding !== 'identity'
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'Unsupported request content encoding.',

      415
    )
  }
}

function requestBodyTooLarge(): never {
  throw new AdminInvitationError(
    'request_too_large',

    'The invitation revocation request exceeds the supported request size.',

    413
  )
}

function assertDeclaredContentLength(
  request: Request
): void {
  const contentLength =
    request.headers.get(
      'content-length'
    )

  if (contentLength === null) {
    return
  }

  if (
    !/^\d+$/.test(
      contentLength
    )
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'Invalid request content length.',

      400
    )
  }

  const declaredBytes =
    Number(contentLength)

  if (
    !Number.isSafeInteger(
      declaredBytes
    ) ||

    declaredBytes >
      MAX_REQUEST_BODY_BYTES
  ) {
    requestBodyTooLarge()
  }
}

async function readBoundedJsonBody(
  request: Request
): Promise<unknown> {
  assertJsonContentType(
    request
  )

  assertSupportedContentEncoding(
    request
  )

  assertDeclaredContentLength(
    request
  )

  if (
    !request.body ||
    request.bodyUsed
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'An invitation revocation request body is required.',

      400
    )
  }

  const reader =
    request.body.getReader()

  const decoder =
    new TextDecoder(
      'utf-8',
      {
        fatal: true,
      }
    )

  let totalBytes = 0

  const textChunks: string[] = []

  let streamCompleted = false

  try {
    while (true) {
      const {
        done,
        value,
      } = await reader.read()

      if (done) {
        streamCompleted = true
        break
      }

      if (!value) {
        continue
      }

      totalBytes +=
        value.byteLength

      if (
        totalBytes >
        MAX_REQUEST_BODY_BYTES
      ) {
        requestBodyTooLarge()
      }

      textChunks.push(
        decoder.decode(
          value,
          {
            stream: true,
          }
        )
      )
    }

    textChunks.push(
      decoder.decode()
    )
  } catch (error) {
    if (
      error instanceof AdminInvitationError
    ) {
      throw error
    }

    throw new AdminInvitationError(
      'invalid_request',

      'The invitation revocation request could not be read.',

      400
    )
  } finally {
    if (!streamCompleted) {
      try {
        await reader.cancel()
      } catch {
        // Preserve the original request failure.
      }
    }

    reader.releaseLock()
  }

  if (totalBytes === 0) {
    throw new AdminInvitationError(
      'invalid_request',

      'An invitation revocation request body is required.',

      400
    )
  }

  try {
    return JSON.parse(
      textChunks.join('')
    ) as unknown
  } catch {
    throw new AdminInvitationError(
      'invalid_request',

      'The invitation revocation request contains invalid JSON.',

      400
    )
  }
}

/* =========================================================
 * Revocation request validation
 * ======================================================= */

function parseRevokeRequest(
  input: unknown
): RevokeInvitationRequest {
  const result =
    revokeInvitationRequestSchema.safeParse(
      input
    )

  if (!result.success) {
    const invalidExpectedState =
      result.error.issues.some(
        (issue) =>
          issue.path[0] ===
            'expectedUpdatedAt' ||

          issue.path[0] ===
            'expectedCredentialVersion'
      )

    throw new AdminInvitationError(
      'validation_failed',

      invalidExpectedState
        ? 'A valid issued invitation revision is required. Reload the invitation before withdrawing it.'
        : 'Review the invitation revocation request before continuing.',

      400
    )
  }

  return result.data
}

/* =========================================================
 * Authoritative revocation response
 * ======================================================= */

function unconfirmedRevocation(): never {
  throw new AdminInvitationError(
    'database_error',

    'Invitation revocation could not be confirmed. Reload its current state before attempting another operation.',

    503
  )
}

function validateRevokeResponse(
  data: RevokeInvitationData,
  invitationId: InvitationId,
  expectedCredentialVersion: number
): RevokeInvitationData {
  const result =
    revokeInvitationResponseSchema.safeParse({
      ok: true,
      data,
    })

  if (
    !result.success ||
    result.data.ok !== true
  ) {
    unconfirmedRevocation()
  }

  const revoked =
    result.data.data

  const {
    transition,
  } = revoked

  if (
    transition.invitationId.toLowerCase() !==
      invitationId.toLowerCase() ||

    transition.status !== 'revoked' ||

    transition.eventType !== 'revoked' ||

    transition.credentialVersion !==
      expectedCredentialVersion ||

    transition.revokedAt === null
  ) {
    unconfirmedRevocation()
  }

  return revoked
}

/* =========================================================
 * POST /api/admin/invitations/[invitationId]/revoke
 * ======================================================= */

export async function POST(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  try {
    assertTrustedRequestOrigin(
      request
    )

    assertNoQueryParameters(
      request
    )

    const invitationId =
      await parseInvitationId(
        context
      )

    const body =
      await readBoundedJsonBody(
        request
      )

    const revokeRequest =
      parseRevokeRequest(
        body
      )

    // Revocation does not depend on recipient eligibility,
    // venue availability or replacement credential generation.
    const data =
      await revokeAdminInvitation(
        invitationId,

        revokeRequest
      )

    const validatedData =
      validateRevokeResponse(
        data,

        invitationId,

        revokeRequest.expectedCredentialVersion
      )

    return successResponse(
      validatedData
    )
  } catch (error) {
    return handleRouteError(
      error
    )
  }
}

/* =========================================================
 * Unsupported methods
 * ======================================================= */

function methodNotAllowed():
  NextResponse<InvitationApiFailure> {
  return errorResponse(
    {
      code:
        'unsupported_method',

      message:
        'This request method is not supported.',
    },

    405,

    {
      Allow:
        'POST',
    }
  )
}

export async function GET():
  Promise<NextResponse> {
  return methodNotAllowed()
}

export async function PUT():
  Promise<NextResponse> {
  return methodNotAllowed()
}

export async function PATCH():
  Promise<NextResponse> {
  return methodNotAllowed()
}

export async function DELETE():
  Promise<NextResponse> {
  return methodNotAllowed()
}

export async function OPTIONS():
  Promise<NextResponse> {
  return methodNotAllowed()
}

export async function HEAD():
  Promise<Response> {
  return new Response(
    null,

    {
      status: 405,

      headers:
        createResponseHeaders({
          Allow:
            'POST',
        }),
    }
  )
}