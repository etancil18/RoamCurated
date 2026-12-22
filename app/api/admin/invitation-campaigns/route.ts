// app/api/admin/invitation-campaigns/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  requireVenueAdmin,
} from '@/lib/admin/requireVenueAdmin'

import {
  INVITATION_CAMPAIGN_ROUTES,
} from '@/lib/invitation-campaigns/constants'

import {
  createInvitationCampaignSchema,
  createInvitationCampaignResponseSchema,
  formatInvitationCampaignValidationError,
  invitationCampaignAdminListQuerySchema,
  listInvitationCampaignsResponseSchema,
} from '@/lib/invitation-campaigns/schemas'

import {
  InvitationCampaignAdminError,
  listInvitationCampaigns,
  saveInvitationCampaignDraft,
} from '@/lib/invitation-campaigns/adminCampaigns.server'

import type {
  CreateInvitationCampaignResponse,
  InvitationCampaignApiErrorCode,
  InvitationCampaignApiErrorResponse,
  InvitationCampaignValidationIssue,
  ListInvitationCampaignsResponse,
} from '@/lib/invitation-campaigns/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

const MAX_REQUEST_BODY_BYTES =
  128 * 1024

const NO_STORE_HEADERS = {
  'Cache-Control':
    'private, no-store, no-cache, must-revalidate',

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

  'X-Robots-Tag':
    'noindex, nofollow, noarchive, nosnippet',

  'Referrer-Policy':
    'no-referrer',
} as const

function apiError({
  status,
  code,
  error,
  details,
}: {
  status: number
  code: InvitationCampaignApiErrorCode
  error: string
  details?: InvitationCampaignValidationIssue[]
}) {
  const body:
    InvitationCampaignApiErrorResponse = {
      success: false,

      code,

      error,

      ...(details !== undefined
        ? {
            details,
          }
        : {}),
    }

  return NextResponse.json(
    body,
    {
      status,

      headers:
        NO_STORE_HEADERS,
    }
  )
}

function handleRouteError(
  error: unknown,
  operation:
    | 'list'
    | 'create'
) {
  if (
    error instanceof
    InvitationCampaignAdminError
  ) {
    return apiError({
      status:
        error.status,

      code:
        error.code,

      error:
        error.message,

      details:
        error.status < 500
          ? error.details
          : undefined,
    })
  }

  console.error(
    '[admin/invitation-campaigns] Unexpected route error:',
    {
      operation,

      errorName:
        error instanceof Error
          ? error.name
          : 'UnknownError',
    }
  )

  return apiError({
    status: 500,

    code:
      'INTERNAL_ERROR',

    error:
      operation === 'list'
        ? 'Invitation campaigns could not be retrieved.'
        : 'The invitation campaign operation could not be completed. Refresh the workspace before retrying.',
  })
}

function readQueryParameters(
  request: Request
): Record<string, string> {
  const url =
    new URL(request.url)

  const parameters:
    Record<string, string> =
      Object.create(null)

  const seen =
    new Set<string>()

  for (
    const [key, value] of
    url.searchParams.entries()
  ) {
    if (
      seen.has(key)
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Duplicate query parameters are not permitted.',

        code:
          'INVALID_REQUEST',

        status: 400,
      })
    }

    seen.add(key)

    parameters[key] =
      value
  }

  return parameters
}

function assertSameOriginMutation(
  request: Request
): void {
  const requestUrl =
    new URL(request.url)

  const origin =
    request.headers.get(
      'origin'
    )

  const fetchSite =
    request.headers.get(
      'sec-fetch-site'
    )

  if (
    fetchSite === 'cross-site' ||
    fetchSite === 'same-site'
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Cross-origin campaign mutations are not permitted.',

      code:
        'FORBIDDEN',

      status: 403,
    })
  }

  if (
    origin !== null &&
    origin !== requestUrl.origin
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Cross-origin campaign mutations are not permitted.',

      code:
        'FORBIDDEN',

      status: 403,
    })
  }
}

function assertJsonContentType(
  request: Request
): void {
  const contentType =
    request.headers
      .get('content-type')
      ?.split(';')[0]
      ?.trim()
      .toLowerCase()

  if (
    contentType !==
    'application/json'
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'Content-Type must be application/json.',

      code:
        'UNSUPPORTED_MEDIA_TYPE',

      status: 415,
    })
  }
}

function requestBodyTooLarge():
  InvitationCampaignAdminError {
  return new InvitationCampaignAdminError({
    message:
      'The invitation campaign request exceeds the permitted size.',

    code:
      'INVALID_REQUEST',

    status: 413,
  })
}

async function readJsonBody(
  request: Request
): Promise<unknown> {
  assertJsonContentType(
    request
  )

  const contentLength =
    request.headers.get(
      'content-length'
    )

  if (
    contentLength !== null
  ) {
    if (
      !/^[0-9]+$/.test(
        contentLength
      )
    ) {
      throw new InvitationCampaignAdminError({
        message:
          'Invalid request content length.',

        code:
          'INVALID_REQUEST',

        status: 400,
      })
    }

    const declaredLength =
      Number(contentLength)

    if (
      !Number.isSafeInteger(
        declaredLength
      ) ||

      declaredLength >
        MAX_REQUEST_BODY_BYTES
    ) {
      throw requestBodyTooLarge()
    }
  }

  if (
    !request.body
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'An invitation campaign request body is required.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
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

  const chunks:
    string[] = []

  let receivedBytes = 0

  let completed = false

  // Enforce the limit against actual streamed bytes,
  // including requests without a Content-Length header.

  try {
    while (true) {
      const {
        done,
        value,
      } = await reader.read()

      if (done) {
        completed = true
        break
      }

      receivedBytes +=
        value.byteLength

      if (
        receivedBytes >
        MAX_REQUEST_BODY_BYTES
      ) {
        throw requestBodyTooLarge()
      }

      chunks.push(
        decoder.decode(
          value,
          {
            stream: true,
          }
        )
      )
    }

    chunks.push(
      decoder.decode()
    )
  } catch (error) {
    if (
      error instanceof
      InvitationCampaignAdminError
    ) {
      throw error
    }

    throw new InvitationCampaignAdminError({
      message:
        'The request body could not be read as valid UTF-8 JSON.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  } finally {
    if (!completed) {
      try {
        await reader.cancel()
      } catch {
        // Preserve the original request error.
      }
    }

    reader.releaseLock()
  }

  const rawBody =
    chunks.join('')

  if (
    rawBody.trim().length === 0
  ) {
    throw new InvitationCampaignAdminError({
      message:
        'An invitation campaign request body is required.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }

  try {
    return JSON.parse(
      rawBody
    ) as unknown
  } catch {
    throw new InvitationCampaignAdminError({
      message:
        'The request body must contain valid JSON.',

      code:
        'INVALID_REQUEST',

      status: 400,
    })
  }
}

/**
 * GET /api/admin/invitation-campaigns
 */
export async function GET(
  request: Request
) {
  try {
    const auth =
      await requireVenueAdmin()

    if (auth.ok === false) {
      const status =
        auth.response.status === 401
          ? 401
          : 403

      return apiError({
        status,

        code:
          status === 401
            ? 'UNAUTHORIZED'
            : 'FORBIDDEN',

        error:
          status === 401
            ? 'You must be signed in.'
            : 'Admin access required.',
      })
    }

    const queryParameters =
      readQueryParameters(
        request
      )

    const parsedQuery =
      invitationCampaignAdminListQuerySchema.safeParse(
        queryParameters
      )

    if (
      !parsedQuery.success
    ) {
      return apiError({
        status: 400,

        code:
          'INVALID_REQUEST',

        error:
          'Invalid invitation campaign list parameters.',

        details:
          formatInvitationCampaignValidationError(
            parsedQuery.error
          ),
      })
    }

    const result =
      await listInvitationCampaigns(
        parsedQuery.data
      )

    const response:
      ListInvitationCampaignsResponse = {
        success: true,

        data:
          result,
      }

    const parsedResponse =
      listInvitationCampaignsResponseSchema.safeParse(
        response
      )

    if (
      !parsedResponse.success ||
      !parsedResponse.data.success
    ) {
      console.error(
        '[admin/invitation-campaigns] Invalid campaign list response.'
      )

      return apiError({
        status: 500,

        code:
          'INTERNAL_ERROR',

        error:
          'Invitation campaigns could not be retrieved.',
      })
    }

    return NextResponse.json(
      parsedResponse.data,
      {
        status: 200,

        headers:
          NO_STORE_HEADERS,
      }
    )
  } catch (error) {
    return handleRouteError(
      error,
      'list'
    )
  }
}

/**
 * POST /api/admin/invitation-campaigns
 *
 * Creates a campaign draft only. Activation requires
 * a separate authorized lifecycle operation.
 */
export async function POST(
  request: Request
) {
  try {
    const auth =
      await requireVenueAdmin()

    if (auth.ok === false) {
      const status =
        auth.response.status === 401
          ? 401
          : 403

      return apiError({
        status,

        code:
          status === 401
            ? 'UNAUTHORIZED'
            : 'FORBIDDEN',

        error:
          status === 401
            ? 'You must be signed in.'
            : 'Admin access required.',
      })
    }

    assertSameOriginMutation(
      request
    )

    const body =
      await readJsonBody(
        request
      )

    const parsedRequest =
      createInvitationCampaignSchema.safeParse(
        body
      )

    if (
      !parsedRequest.success
    ) {
      return apiError({
        status: 400,

        code:
          'INVALID_REQUEST',

        error:
          'Invalid invitation campaign draft.',

        details:
          formatInvitationCampaignValidationError(
            parsedRequest.error
          ),
      })
    }

    const result =
      await saveInvitationCampaignDraft({
        actorUserId:
          auth.user.id,

        campaignId:
          null,

        expectedRevision:
          null,

        input:
          parsedRequest.data,
      })

    const response:
      CreateInvitationCampaignResponse = {
        success: true,

        data:
          result,
      }

    const parsedResponse =
      createInvitationCampaignResponseSchema.safeParse(
        response
      )

    if (
      !parsedResponse.success ||
      !parsedResponse.data.success
    ) {
      console.error(
        '[admin/invitation-campaigns] Campaign created but response validation failed.'
      )

      return apiError({
        status: 500,

        code:
          'INTERNAL_ERROR',

        error:
          'The campaign was created, but its response could not be completed. Refresh the workspace before retrying.',
      })
    }

    return NextResponse.json(
      parsedResponse.data,
      {
        status: 201,

        headers: {
          ...NO_STORE_HEADERS,

          Location:
            INVITATION_CAMPAIGN_ROUTES.adminDetail(
              result.mutation.campaignId
            ),
        },
      }
    )
  } catch (error) {
    return handleRouteError(
      error,
      'create'
    )
  }
}