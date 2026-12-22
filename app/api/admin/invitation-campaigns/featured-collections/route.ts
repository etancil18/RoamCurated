// app/api/admin/invitation-campaigns/featured-collections/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  requireVenueAdmin,
} from '@/lib/admin/requireVenueAdmin'

import {
  InvitationCampaignFeaturedCollectionError,
  searchInvitationCampaignFeaturedCollections,
} from '@/lib/invitation-campaigns/featuredCollection.server'

import {
  formatInvitationCampaignValidationError,
  invitationCampaignFeaturedCollectionSearchQuerySchema,
  searchInvitationCampaignFeaturedCollectionsResponseSchema,
} from '@/lib/invitation-campaigns/schemas'

import type {
  InvitationCampaignApiErrorCode,
  InvitationCampaignApiErrorResponse,
  InvitationCampaignValidationIssue,
  SearchInvitationCampaignFeaturedCollectionsResponse,
} from '@/lib/invitation-campaigns/types'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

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

  Vary:
    'Cookie, Authorization',

  'X-Content-Type-Options':
    'nosniff',

  'X-Robots-Tag':
    'noindex, nofollow, noarchive',
}

const ALLOWED_QUERY_PARAMETERS =
  new Set([
    'search',
    'city',
    'page',
    'pageSize',
  ])

function errorResponse({
  code,
  message,
  status,
  details,
}: {
  code: InvitationCampaignApiErrorCode
  message: string
  status: number
  details?: InvitationCampaignValidationIssue[]
}) {
  const body:
    InvitationCampaignApiErrorResponse = {
      success: false,

      code,

      error:
        message,

      ...(details && details.length > 0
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
        RESPONSE_HEADERS,
    }
  )
}

function validateQueryParameters(
  parameters: URLSearchParams
): InvitationCampaignValidationIssue[] {
  const issues:
    InvitationCampaignValidationIssue[] =
      []

  const seenParameters =
    new Set<string>()

  parameters.forEach(
    (_value, key) => {
      if (
        !ALLOWED_QUERY_PARAMETERS.has(
          key
        )
      ) {
        issues.push({
          path:
            'query',

          message:
            'Unsupported featured Collection search parameter.',
        })

        return
      }

      if (
        seenParameters.has(key)
      ) {
        issues.push({
          path:
            key,

          message:
            'Query parameters must be supplied only once.',
        })

        return
      }

      seenParameters.add(
        key
      )
    }
  )

  return issues
}

export async function GET(
  request: Request
) {
  try {
    const authorization =
      await requireVenueAdmin()

    if (
      authorization.ok === false
    ) {
      const status =
        authorization.response.status === 401
          ? 401
          : 403

      return errorResponse({
        code:
          status === 401
            ? 'UNAUTHORIZED'
            : 'FORBIDDEN',

        message:
          status === 401
            ? 'You must be signed in.'
            : 'Admin access required.',

        status,
      })
    }

    const requestUrl =
      new URL(
        request.url
      )

    const parameters =
      requestUrl.searchParams

    const parameterIssues =
      validateQueryParameters(
        parameters
      )

    if (
      parameterIssues.length > 0
    ) {
      return errorResponse({
        code:
          'INVALID_REQUEST',

        message:
          'Invalid featured Collection search parameters.',

        status:
          400,

        details:
          parameterIssues,
      })
    }

    const parsedQuery =
      invitationCampaignFeaturedCollectionSearchQuerySchema.safeParse({
        search:
          parameters.get('search') ??
          undefined,

        city:
          parameters.get('city') ??
          undefined,

        page:
          parameters.get('page') ??
          undefined,

        pageSize:
          parameters.get('pageSize') ??
          undefined,
      })

    if (!parsedQuery.success) {
      return errorResponse({
        code:
          'INVALID_REQUEST',

        message:
          'Invalid featured Collection search request.',

        status:
          400,

        details:
          formatInvitationCampaignValidationError(
            parsedQuery.error
          ),
      })
    }

    // The service independently verifies administrative
    // access and Collection owner eligibility.

    const result =
      await searchInvitationCampaignFeaturedCollections(
        parsedQuery.data
      )

    const response:
      SearchInvitationCampaignFeaturedCollectionsResponse = {
        success: true,

        data:
          result,
      }

    const parsedResponse =
      searchInvitationCampaignFeaturedCollectionsResponseSchema.safeParse(
        response
      )

    if (!parsedResponse.success) {
      console.error(
        '[invitation-campaigns/featured-collections] Invalid response projection.'
      )

      return errorResponse({
        code:
          'INTERNAL_ERROR',

        message:
          'Featured Collections could not be retrieved.',

        status:
          500,
      })
    }

    return NextResponse.json(
      parsedResponse.data,
      {
        status:
          200,

        headers:
          RESPONSE_HEADERS,
      }
    )
  } catch (error) {
    if (
      error instanceof
      InvitationCampaignFeaturedCollectionError
    ) {
      return errorResponse({
        code:
          error.code,

        message:
          error.message,

        status:
          error.status,
      })
    }

    console.error(
      '[invitation-campaigns/featured-collections] Unexpected discovery failure.'
    )

    return errorResponse({
      code:
        'INTERNAL_ERROR',

      message:
        'Something went wrong while retrieving featured Collections. Please try again.',

      status:
        500,
    })
  }
}