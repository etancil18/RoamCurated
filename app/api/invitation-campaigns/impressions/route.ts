// app/api/invitation-campaigns/impressions/route.ts

import 'server-only'

import {
  INVITATION_CAMPAIGN_ANALYTICS_LIMITS,
  invitationCampaignAnalyticsBrowserRequestSchema,
} from '@/lib/invitation-campaigns/analytics'

import {
  recordInvitationCampaignBrowserImpression,
} from '@/lib/invitation-campaigns/analytics.server'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

export const revalidate = 0

export const fetchCache = 'force-no-store'

/* =========================================================
 * Endpoint limits
 *
 * No third-party service, environment configuration or
 * database migration is required by this route.
 *
 * Configure distributed rate limiting at the hosting edge
 * for this exact API path before public deployment.
 *
 * The in-flight cap below is only per server instance.
 * It is not a distributed or per-visitor rate limiter.
 * ======================================================= */

const BODY_READ_TIMEOUT_MS = 3_000

const MAX_IN_FLIGHT_REQUESTS = 24

const UNAVAILABLE_RETRY_SECONDS = 30

let inFlightRequests = 0

/* =========================================================
 * Opaque, non-cacheable HTTP responses
 *
 * Recorded, duplicate and ignored events are indistinguishable.
 * No campaign state, user identity or database details are
 * returned to the browser.
 * ======================================================= */

function emptyResponse(
  status: number,
  retryAfter?: number
): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })

  if (retryAfter !== undefined) {
    headers.set(
      'Retry-After',
      String(Math.max(1, Math.ceil(retryAfter)))
    )
  }

  return new Response(null, {
    status,
    headers,
  })
}

/* =========================================================
 * Browser request origin
 *
 * The invitation explicitly uses no-referrer. An opaque or
 * absent Origin is accepted only with same-origin Fetch
 * Metadata. Explicit foreign origins are always rejected.
 *
 * These checks are browser protections, not authentication
 * or proof that a request was sent by a human visitor.
 * ======================================================= */

function isSameOriginRequest(
  request: Request
): boolean {
  const origin =
    request.headers.get('origin')

  const fetchSite =
    request.headers.get('sec-fetch-site')

  if (
    fetchSite !== null &&
    fetchSite !== 'same-origin'
  ) {
    return false
  }

  const expectedOrigin =
    new URL(request.url).origin

  if (
    origin === null ||
    origin === 'null'
  ) {
    return fetchSite === 'same-origin'
  }

  return origin === expectedOrigin
}

/* =========================================================
 * Bounded JSON request body
 *
 * Content-Length is an early check only. The actual stream
 * is bounded independently, including chunked requests.
 * Never accept compressed request bodies at this endpoint.
 * ======================================================= */

type BodyResult =
  | { success: true; value: unknown }
  | { success: false; status: 400 | 408 | 413 | 415 }

async function readBoundedJson(
  request: Request
): Promise<BodyResult> {
  const contentType =
    request.headers
      .get('content-type')
      ?.split(';')[0]
      ?.trim()
      .toLowerCase()

  const contentEncoding =
    request.headers
      .get('content-encoding')
      ?.trim()
      .toLowerCase()

  if (
    contentType !== 'application/json' ||
    (
      contentEncoding !== undefined &&
      contentEncoding !== 'identity'
    )
  ) {
    return { success: false, status: 415 }
  }

  const maximumBytes =
    INVITATION_CAMPAIGN_ANALYTICS_LIMITS.maximumRequestBytes

  const contentLength =
    request.headers.get('content-length')

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { success: false, status: 400 }
    }

    const length = Number(contentLength)

    if (
      !Number.isSafeInteger(length) ||
      length > maximumBytes
    ) {
      return { success: false, status: 413 }
    }
  }

  if (!request.body) {
    return { success: false, status: 400 }
  }

  const reader = request.body.getReader()

  const chunks: Uint8Array[] = []

  let totalBytes = 0
  let timedOut = false

  const timer = setTimeout(() => {
    timedOut = true
    void reader.cancel().catch(() => undefined)
  }, BODY_READ_TIMEOUT_MS)

  try {
    while (true) {
      const { done, value } =
        await reader.read()

      if (timedOut) {
        return { success: false, status: 408 }
      }

      if (done) {
        break
      }

      totalBytes += value.byteLength

      if (totalBytes > maximumBytes) {
        void reader.cancel().catch(() => undefined)
        return { success: false, status: 413 }
      }

      chunks.push(value)
    }

    if (totalBytes === 0) {
      return { success: false, status: 400 }
    }

    const bytes = new Uint8Array(totalBytes)

    let offset = 0

    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    const decoded =
      new TextDecoder('utf-8', { fatal: true })
        .decode(bytes)

    const value: unknown =
      JSON.parse(decoded)

    return { success: true, value }
  } catch {
    return {
      success: false,
      status: timedOut ? 408 : 400,
    }
  } finally {
    clearTimeout(timer)
    reader.releaseLock()
  }
}

/* =========================================================
 * POST — public invitation campaign impressions
 *
 * No account or user UUID is required.
 * Authentication and campaign attribution occur exclusively
 * in the server module. No trusted conversion event can be
 * dispatched through this route.
 * ======================================================= */

export async function POST(
  request: Request
): Promise<Response> {
  try {
    if (!isSameOriginRequest(request)) {
      return emptyResponse(403)
    }

    // Local backpressure protects concurrent body reads,
    // campaign lookups and database writes in this instance.
    if (inFlightRequests >= MAX_IN_FLIGHT_REQUESTS) {
      return emptyResponse(429, 1)
    }

    inFlightRequests += 1

    try {
      const body =
        await readBoundedJson(request)

      if (body.success === false) {
        return emptyResponse(body.status)
      }

      const parsed =
        invitationCampaignAnalyticsBrowserRequestSchema.safeParse(
          body.value
        )

      if (!parsed.success) {
        return emptyResponse(400)
      }

      // The server module independently validates the event
      // and resolves campaign and current user attribution.
      const result =
        await recordInvitationCampaignBrowserImpression(
          parsed.data
        )

      switch (result.status) {
        case 'recorded':
        case 'duplicate':
        case 'ignored':
          return emptyResponse(204)

        case 'invalid':
          return emptyResponse(400)

        case 'failed':
          return emptyResponse(
            503,
            UNAVAILABLE_RETRY_SECONDS
          )
      }

      return emptyResponse(
        503,
        UNAVAILABLE_RETRY_SECONDS
      )
    } finally {
      inFlightRequests -= 1
    }
  } catch {
    return emptyResponse(
      503,
      UNAVAILABLE_RETRY_SECONDS
    )
  }
}