// app/api/admin/invitation-campaigns/[campaignId]/claims/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  requireVenueAdmin,
} from '@/lib/admin/requireVenueAdmin'

import {
  formatInvitationCampaignValidationError,
  invitationCampaignAdminParamsSchema,
  invitationCampaignPaginationQuerySchema,
  listInvitationCampaignClaimsResponseSchema,
} from '@/lib/invitation-campaigns/schemas'

import {
  InvitationCampaignAdminError,
  listInvitationCampaignClaims,
} from '@/lib/invitation-campaigns/adminCampaigns.server'

import type {
  InvitationCampaignApiErrorCode,
  InvitationCampaignApiErrorResponse,
  InvitationCampaignValidationIssue,
  ListInvitationCampaignClaimsResponse,
} from '@/lib/invitation-campaigns/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

type RouteContext = {
  params: Promise<{
    campaignId: string
  }>
}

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
  error: unknown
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
    '[admin/invitation-campaigns/claims] Unexpected route error:',
    {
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
      'Campaign participation history could not be retrieved.',
  })
}

async function requireCampaignId(
  context: RouteContext
): Promise<string> {
  const parameters =
    await context.params

  const parsed =
    invitationCampaignAdminParamsSchema.safeParse(
      parameters
    )

  if (!parsed.success) {
    throw new InvitationCampaignAdminError({
      message:
        'Invalid invitation campaign ID.',

      code:
        'INVALID_REQUEST',

      status: 400,

      details:
        formatInvitationCampaignValidationError(
          parsed.error
        ),
    })
  }

  return parsed.data.campaignId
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

/**
 * GET /api/admin/invitation-campaigns/[campaignId]/claims
 *
 * Returns paginated historical participation records
 * without exposing recipient contact information.
 */
export async function GET(
  request: Request,

  context: RouteContext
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

    const campaignId =
      await requireCampaignId(
        context
      )

    const queryParameters =
      readQueryParameters(
        request
      )

    const parsedQuery =
      invitationCampaignPaginationQuerySchema.safeParse(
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
          'Invalid campaign participation pagination parameters.',

        details:
          formatInvitationCampaignValidationError(
            parsedQuery.error
          ),
      })
    }

    const result =
      await listInvitationCampaignClaims({
        campaignId,

        page:
          parsedQuery.data.page,

        pageSize:
          parsedQuery.data.pageSize,
      })

    const response:
      ListInvitationCampaignClaimsResponse = {
        success: true,

        data:
          result,
      }

    const parsedResponse =
      listInvitationCampaignClaimsResponseSchema.safeParse(
        response
      )

    if (
      !parsedResponse.success ||
      !parsedResponse.data.success
    ) {
      console.error(
        '[admin/invitation-campaigns/claims] Invalid campaign participation response.'
      )

      return apiError({
        status: 500,

        code:
          'INTERNAL_ERROR',

        error:
          'Campaign participation history could not be retrieved.',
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
      error
    )
  }
}