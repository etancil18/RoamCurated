import 'server-only'

import { NextResponse } from 'next/server'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'

import {
  InvitationCampaignAdminError,
  listInvitationCampaignEvents,
} from '@/lib/invitation-campaigns/adminCampaigns.server'

import {
  invitationCampaignAdminParamsSchema,
  invitationCampaignPaginationQuerySchema,
  listInvitationCampaignEventsResponseSchema,
  formatInvitationCampaignValidationError,
} from '@/lib/invitation-campaigns/schemas'

import type {
  ListInvitationCampaignEventsResponse,
} from '@/lib/invitation-campaigns/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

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
}

type RouteContext = {
  params: Promise<{
    campaignId: string
  }>
}

type ApiFailure = Extract<
  ListInvitationCampaignEventsResponse,
  {
    success: false
  }
>

function json(
  body: ListInvitationCampaignEventsResponse,

  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  )
}

function apiError({
  status,
  code,
  error,
  details,
}: {
  status: number

  code: ApiFailure['code']

  error: string

  details?: ApiFailure['details']
}) {
  return json(
    {
      success: false,

      code,

      error,

      ...(details !== undefined
        ? { details }
        : {}),
    },

    status
  )
}

function readQueryParameters(
  searchParams: URLSearchParams
): Record<string, string> | null {
  const parameters: Record<
    string,
    string
  > = Object.create(null)

  const encountered =
    new Set<string>()

  for (
    const [key, value]
    of searchParams.entries()
  ) {
    if (
      encountered.has(key)
    ) {
      return null
    }

    encountered.add(key)

    parameters[key] = value
  }

  return parameters
}

function handleRouteError(
  error: unknown
) {
  if (
    error instanceof
    InvitationCampaignAdminError
  ) {
    if (error.status >= 500) {
      console.error(
        '[admin/invitation-campaigns/events] Campaign event retrieval failed.',
        {
          code: error.code,
          status: error.status,
        }
      )

      return apiError({
        status: error.status,

        code: error.code,

        error:
          'Campaign lifecycle history could not be retrieved.',
      })
    }

    return apiError({
      status: error.status,

      code: error.code,

      error: error.message,

      details: error.details,
    })
  }

  console.error(
    '[admin/invitation-campaigns/events] Unexpected campaign event retrieval error.',
    {
      name:
        error instanceof Error
          ? error.name
          : 'UnknownError',
    }
  )

  return apiError({
    status: 500,

    code: 'INTERNAL_ERROR',

    error:
      'Campaign lifecycle history could not be retrieved.',
  })
}

/**
 * GET /api/admin/invitation-campaigns/[campaignId]/events
 *
 * Returns paginated, read-only campaign lifecycle history.
 */
export async function GET(
  request: Request,

  context: RouteContext,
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
            ? 'Authentication is required.'
            : 'Administrator access is required.',
      })
    }

    const rawParams =
      await context.params

    const parsedParams =
      invitationCampaignAdminParamsSchema.safeParse(
        rawParams
      )

    if (
      parsedParams.success === false
    ) {
      return apiError({
        status: 400,

        code: 'INVALID_REQUEST',

        error:
          'Invalid invitation campaign identifier.',

        details:
          formatInvitationCampaignValidationError(
            parsedParams.error
          ),
      })
    }

    const {
      campaignId,
    } = parsedParams.data

    const requestUrl =
      new URL(request.url)

    const queryParameters =
      readQueryParameters(
        requestUrl.searchParams
      )

    if (
      queryParameters === null
    ) {
      return apiError({
        status: 400,

        code: 'INVALID_REQUEST',

        error:
          'Duplicate query parameters are not permitted.',
      })
    }

    const parsedQuery =
      invitationCampaignPaginationQuerySchema.safeParse(
        queryParameters
      )

    if (
      parsedQuery.success === false
    ) {
      return apiError({
        status: 400,

        code: 'INVALID_REQUEST',

        error:
          'Invalid campaign lifecycle pagination parameters.',

        details:
          formatInvitationCampaignValidationError(
            parsedQuery.error
          ),
      })
    }

    const {
      page,
      pageSize,
    } = parsedQuery.data

    const result =
      await listInvitationCampaignEvents({
        campaignId,

        page,

        pageSize,
      })

    const response: ListInvitationCampaignEventsResponse = {
      success: true,

      data: result,
    }

    const validatedResponse =
      listInvitationCampaignEventsResponseSchema.safeParse(
        response
      )

    if (
      validatedResponse.success === false
    ) {
      console.error(
        '[admin/invitation-campaigns/events] Invalid campaign event response.',
        {
          issueCount:
            validatedResponse.error.issues.length,
        }
      )

      return apiError({
        status: 500,

        code: 'INTERNAL_ERROR',

        error:
          'Campaign lifecycle history could not be retrieved.',
      })
    }

    return json(
      validatedResponse.data,

      200
    )
  } catch (error) {
    return handleRouteError(error)
  }
}