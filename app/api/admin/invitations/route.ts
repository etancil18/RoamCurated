// app/api/admin/invitations/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  INVITATION_REQUEST_LIMITS,
} from '@/lib/invitations/constants'

import {
  invitationAdminListQuerySchema,
  createInvitationDraftRequestSchema,
  invitationAdminListResponseSchema,
  saveInvitationDraftResponseSchema,
  getInvitationDraftFieldErrors,
} from '@/lib/invitations/schemas'

import {
  listAdminInvitations,
  createAdminInvitationDraft,
  AdminInvitationError,
  toAdminInvitationApiError,
  getAdminInvitationErrorStatus,
} from '@/lib/invitations/adminInvitations.server'

import {
  getInvitationApplicationOrigin,
} from '@/lib/invitations/tokens.server'

import type {
  InvitationApiError,
  InvitationApiFailure,
  InvitationApiSuccess,
  InvitationAdminListData,
  InvitationAdminListQuery,
  CreateInvitationDraftRequest,
  SaveInvitationDraftRpcResult,
} from '@/lib/invitations/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

const MAX_QUERY_STRING_LENGTH = 2048

const MAX_REQUEST_BODY_BYTES =
  INVITATION_REQUEST_LIMITS.draftBodyMaxBytes

const ALLOWED_QUERY_PARAMETERS = new Set([
  'search',
  'status',
  'page',
  'pageSize',
])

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

function successResponse<T>(
  data: T,
  status = 200,
  additionalHeaders?: HeadersInit
): NextResponse<InvitationApiSuccess<T>> {
  return NextResponse.json(
    {
      ok: true,
      data,
    },
    {
      status,

      headers:
        createResponseHeaders(
          additionalHeaders
        ),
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
  error: unknown,
  operation: 'list' | 'create'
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
      '[api/admin/invitations] Operation failed.',
      {
        operation,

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
  request: Request,
  requireOrigin: boolean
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
    requireOrigin &&
    !submittedOrigin
  ) {
    throw new AdminInvitationError(
      'invalid_origin',

      'A trusted request origin is required.',

      403
    )
  }

  if (
    submittedOrigin === null &&
    !requireOrigin
  ) {
    return
  }

  if (
    !submittedOrigin ||
    submittedOrigin === 'null'
  ) {
    throw new AdminInvitationError(
      'invalid_origin',

      'Invalid administrative request origin.',

      403
    )
  }

  const trustedOrigin =
    getInvitationApplicationOrigin()

  // Compare against server-controlled configuration,
  // never incoming Host or X-Forwarded-Host headers.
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
 * Query parameter validation
 * ======================================================= */

function parseListQuery(
  request: Request
): InvitationAdminListQuery {
  const url =
    new URL(request.url)

  if (
    url.search.length >
    MAX_QUERY_STRING_LENGTH
  ) {
    throw new AdminInvitationError(
      'invalid_request',

      'The invitation search request is too large.',

      400
    )
  }

  const parameters =
    url.searchParams

  const seenParameters =
    new Set<string>()

  const input: Record<string, string> = {}

  for (const [key, value] of parameters.entries()) {
    if (
      !ALLOWED_QUERY_PARAMETERS.has(key)
    ) {
      throw new AdminInvitationError(
        'invalid_request',

        'The invitation search contains an unsupported parameter.',

        400
      )
    }

    if (
      seenParameters.has(key)
    ) {
      throw new AdminInvitationError(
        'invalid_request',

        'Duplicate invitation search parameters are not permitted.',

        400
      )
    }

    seenParameters.add(key)

    input[key] = value
  }

  const result =
    invitationAdminListQuerySchema.safeParse(
      input
    )

  if (!result.success) {
    throw new AdminInvitationError(
      'validation_failed',

      'Review the invitation search and pagination parameters.',

      400
    )
  }

  return result.data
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

  if (!contentType) {
    throw new AdminInvitationError(
      'invalid_request',

      'Content-Type must be application/json.',

      415
    )
  }

  const mediaType =
    contentType
      .split(';', 1)[0]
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

    'The invitation draft exceeds the supported request size.',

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

/**
 * Enforce the body limit while reading the request stream.
 * Content-Length alone is not a reliable size boundary.
 */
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

      'An invitation draft request body is required.',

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

      'The invitation request body could not be read.',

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

      'An invitation draft request body is required.',

      400
    )
  }

  const rawBody =
    textChunks.join('')

  try {
    return JSON.parse(
      rawBody
    ) as unknown
  } catch {
    throw new AdminInvitationError(
      'invalid_request',

      'The invitation request contains invalid JSON.',

      400
    )
  }
}

function parseCreateDraftRequest(
  input: unknown
): CreateInvitationDraftRequest {
  const result =
    createInvitationDraftRequestSchema.safeParse(
      input
    )

  if (!result.success) {
    throw new AdminInvitationError(
      'validation_failed',

      'Review the invitation draft before continuing.',

      400,

      {
        fieldErrors:
          getInvitationDraftFieldErrors(
            result.error
          ),
      }
    )
  }

  return result.data
}

/* =========================================================
 * Response contract validation
 * ======================================================= */

function validateListResponse(
  data: InvitationAdminListData
): InvitationAdminListData {
  const result =
    invitationAdminListResponseSchema.safeParse({
      ok: true,
      data,
    })

  if (
    !result.success ||
    result.data.ok !== true
  ) {
    throw new AdminInvitationError(
      'database_error',

      'Invitation information could not be verified.',

      503
    )
  }

  return result.data.data
}

function validateCreateDraftResponse(
  data: SaveInvitationDraftRpcResult
): SaveInvitationDraftRpcResult {
  const result =
    saveInvitationDraftResponseSchema.safeParse({
      ok: true,
      data,
    })

  if (
    !result.success ||
    result.data.ok !== true ||
    result.data.data.outcome !== 'created'
  ) {
    throw new AdminInvitationError(
      'database_error',

      'Draft creation could not be confirmed. Refresh the invitation list before trying again.',

      503
    )
  }

  return result.data.data
}

/* =========================================================
 * GET /api/admin/invitations
 * ======================================================= */

export async function GET(
  request: Request
): Promise<NextResponse> {
  try {
    assertTrustedRequestOrigin(
      request,
      false
    )

    const query =
      parseListQuery(
        request
      )

    // The service independently verifies administrator
    // authorization before accessing protected records.
    const data =
      await listAdminInvitations(
        query
      )

    return successResponse(
      validateListResponse(
        data
      )
    )
  } catch (error) {
    return handleRouteError(
      error,
      'list'
    )
  }
}

/* =========================================================
 * POST /api/admin/invitations
 * ======================================================= */

export async function POST(
  request: Request
): Promise<NextResponse> {
  try {
    assertTrustedRequestOrigin(
      request,
      true
    )

    const body =
      await readBoundedJsonBody(
        request
      )

    const draft =
      parseCreateDraftRequest(
        body
      )

    const data =
      await createAdminInvitationDraft(
        draft
      )

    const validatedData =
      validateCreateDraftResponse(
        data
      )

    return successResponse(
      validatedData,

      201
    )
  } catch (error) {
    return handleRouteError(
      error,
      'create'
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
        'GET, POST',
    }
  )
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
            'GET, POST',
        }),
    }
  )
}