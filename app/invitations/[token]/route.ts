// app/invitations/[token]/route.ts

import 'server-only'

import { NextResponse } from 'next/server'

import {
  INVITATION_ROUTES,
} from '@/lib/invitations/constants'

import {
  isCanonicalInvitationToken,
  getInvitationApplicationOrigin,
} from '@/lib/invitations/tokens.server'

import {
  setInvitationContinuationContext,
  clearInvitationContinuationContextOnResponse,
} from '@/lib/invitations/context.server'

import {
  resolveInvitationFromToken,
  InvitationResolutionError,
} from '@/lib/invitations/resolveInvitation.server'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

type RouteContext = {
  params: Promise<{
    token: string
  }>
}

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

  'Referrer-Policy':
    'no-referrer',

  'X-Content-Type-Options':
    'nosniff',

  'X-Robots-Tag':
    'noindex, nofollow, noarchive, nosnippet',

  'X-Frame-Options':
    'DENY',

  'Content-Security-Policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
} as const

function createResponseHeaders(
  additionalHeaders?: HeadersInit
): Headers {
  const headers =
    new Headers(additionalHeaders)

  for (
    const [key, value] of
    Object.entries(RESPONSE_HEADERS)
  ) {
    headers.set(
      key,
      value
    )
  }

  headers.set(
    'Vary',
    'Cookie'
  )

  return headers
}

function applyResponseHeaders(
  response: NextResponse
): NextResponse {
  for (
    const [key, value] of
    createResponseHeaders().entries()
  ) {
    response.headers.set(
      key,
      value
    )
  }

  return response
}

function createWelcomeRedirect(
  trustedOrigin: string,
  temporarilyUnavailable = false
): NextResponse {
  const destination =
    new URL(
      INVITATION_ROUTES.welcome,

      trustedOrigin
    )

  if (temporarilyUnavailable) {
    destination.searchParams.set(
      'state',
      'temporarily_unavailable'
    )
  }

  return applyResponseHeaders(
    NextResponse.redirect(
      destination,

      303
    )
  )
}

function createUnavailableInvitationRedirect(
  trustedOrigin: string
): NextResponse {
  const response =
    createWelcomeRedirect(
      trustedOrigin
    )

  clearInvitationContinuationContextOnResponse(
    response
  )

  return response
}

function createTemporaryFailureRedirect(
  trustedOrigin: string
): NextResponse {
  const response =
    createWelcomeRedirect(
      trustedOrigin,

      true
    )

  clearInvitationContinuationContextOnResponse(
    response
  )

  return response
}

function createServiceUnavailableResponse():
  NextResponse {
  return new NextResponse(
    'Private invitations are temporarily unavailable. Please try again later.',

    {
      status:
        503,

      headers:
        createResponseHeaders({
          'Content-Type':
            'text/plain; charset=utf-8',
        }),
    }
  )
}

function isExplicitPrefetchRequest(
  request: Request
): boolean {
  const purposeHeaders = [
    request.headers.get('purpose'),
    request.headers.get('sec-purpose'),
    request.headers.get('x-purpose'),
  ]

  const hasSpeculativePurpose =
    purposeHeaders.some(
      (value) =>
        typeof value === 'string' &&

        value
          .toLowerCase()
          .split(/[\s,;]+/)
          .some(
            (purpose) =>
              purpose === 'prefetch' ||
              purpose === 'prerender'
          )
    )

  return (
    hasSpeculativePurpose ||

    request.headers.get(
      'next-router-prefetch'
    ) === '1' ||

    request.headers.get(
      'next-router-segment-prefetch'
    ) !== null
  )
}

function createPrefetchResponse():
  NextResponse {
  return new NextResponse(
    null,

    {
      status:
        204,

      headers:
        createResponseHeaders(),
    }
  )
}

function logResolutionFailure(
  error: unknown
): void {
  // Never log the request URL, credential, cookie,
  // recipient information or raw database exception.
  console.error(
    '[invitations/token] Invitation resolution failed.',

    {
      code:
        error instanceof InvitationResolutionError
          ? error.code
          : 'temporarily_unavailable',

      status:
        error instanceof InvitationResolutionError
          ? error.status
          : 503,
    }
  )
}

export async function GET(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  if (
    isExplicitPrefetchRequest(
      request
    )
  ) {
    return createPrefetchResponse()
  }

  let trustedOrigin: string

  try {
    trustedOrigin =
      getInvitationApplicationOrigin()
  } catch {
    console.error(
      '[invitations/token] Trusted application origin is unavailable.'
    )

    return createServiceUnavailableResponse()
  }

  try {
    const {
      token,
    } = await context.params

    if (
      !isCanonicalInvitationToken(
        token
      )
    ) {
      return createUnavailableInvitationRedirect(
        trustedOrigin
      )
    }

    const resolution =
      await resolveInvitationFromToken(
        token
      )

    if (
      resolution.ok === false
    ) {
      return createUnavailableInvitationRedirect(
        trustedOrigin
      )
    }

    const response =
      createWelcomeRedirect(
        trustedOrigin
      )

    // Only an authoritative credential resolution may
    // establish a new protected continuation context.
    setInvitationContinuationContext(
      response,

      resolution.invitation
    )

    return response
  } catch (error) {
    logResolutionFailure(
      error
    )

    try {
      return createTemporaryFailureRedirect(
        trustedOrigin
      )
    } catch {
      return createServiceUnavailableResponse()
    }
  }
}

/**
 * HEAD requests must not establish continuation cookies
 * or disclose whether the supplied credential exists.
 */
export async function HEAD():
  Promise<NextResponse> {
  return new NextResponse(
    null,

    {
      status:
        204,

      headers:
        createResponseHeaders(),
    }
  )
}

function methodNotAllowed():
  NextResponse {
  return new NextResponse(
    null,

    {
      status:
        405,

      headers:
        createResponseHeaders({
          Allow:
            'GET, HEAD',
        }),
    }
  )
}

export async function POST():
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