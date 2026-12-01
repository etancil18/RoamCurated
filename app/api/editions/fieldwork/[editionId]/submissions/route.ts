
import 'server-only'

import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServerApi } from '@/lib/supabase/server-api'

import {
  FIELDWORK_LIMITS,
  isFieldworkUuid,
  validateFieldworkRecommendation,
} from '@/lib/editorial/editionFieldworkValidation'

import {
  getPublicEditionFieldwork,
} from '@/lib/editorial/publicEditionFieldwork.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// ============================================================
// ROAM EDITIONS — FIELDWORK RECOMMENDATION SUBMISSIONS
//
// Authenticated, private editorial recommendations for
// explicitly announced upcoming Roam Editions.
//
// Fieldwork recommendations remain private editorial
// research until reviewed by an authorized administrator.
//
// A successful submission does not:
//
// - Publish a community perspective
// - Publish the canonical Edition
// - Modify editorial slides
// - Automatically include a recommended venue
// - Establish public contributor attribution
// - Generate signed Edition referrals
// - Record Inspired Outings
// - Create public Community's Edition contributions
//
// All persisted recommendation mutations are delegated to
// the protected transactional Fieldwork database function.
// ============================================================

const fieldworkDb =
  supabaseAdmin as unknown as SupabaseClient

const SUBMIT_RECOMMENDATION_FUNCTION =
  'submit_edition_fieldwork_recommendation'

// ============================================================
// FIELDWORK — REQUEST SIZE LIMIT
//
// Initial Fieldwork recommendations contain only:
//
// - Canonical venue UUID
// - Personal observation of up to 400 characters
//
// Allow sufficient room for JSON serialization, Unicode,
// escaped characters, and normal request formatting.
//
// This limit is enforced against the actual request stream,
// not solely against the browser-supplied Content-Length.
//
// Photograph and Flow attachments are not supported by this
// initial text-based recommendation endpoint.
// ============================================================

const MAX_REQUEST_BYTES = 16 * 1024

// ============================================================
// FIELDWORK — ROUTE CONTRACT
// ============================================================

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

// ============================================================
// FIELDWORK — REQUEST BODY RESULT
// ============================================================

type RequestBodyResult =
  | {
      ok: true
      data: unknown
    }
  | {
      ok: false
      status: 400 | 413
      error: string
    }

// ============================================================
// FIELDWORK — DATABASE ERROR CONTRACT
// ============================================================

type FieldworkDatabaseError = {
  code?: string
  message?: string
}

// ============================================================
// FIELDWORK — PRIVATE RESPONSE PROTECTION
//
// Recommendation submission responses are specific to the
// authenticated contributor.
//
// Do not allow browser, intermediary, or shared cache reuse.
//
// Never expose internal database exceptions.
// ============================================================

function json(
  body: unknown,
  status = 200,
  additionalHeaders?: Record<string, string>,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control':
        'private, no-store, max-age=0, must-revalidate',
      'Vary': 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff',
      ...additionalHeaders,
    },
  })
}

// ============================================================
// FIELDWORK — SAME-ORIGIN REQUEST PROTECTION
//
// Reject explicitly cross-origin browser requests.
//
// Requests without an Origin header remain compatible with
// authenticated same-origin and non-browser clients.
//
// Authentication is independently enforced through the
// existing Supabase server authentication infrastructure.
// ============================================================

function isAllowedMutationOrigin(
  request: Request,
): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')

  if (fetchSite === 'cross-site') {
    return false
  }

  const origin = request.headers.get('origin')

  if (!origin) {
    return true
  }

  try {
    return (
      new URL(origin).origin ===
      new URL(request.url).origin
    )
  } catch {
    return false
  }
}

// ============================================================
// FIELDWORK — BOUNDED JSON REQUEST BODY
//
// Reject oversized bodies before allocating unnecessary
// memory or invoking the database.
//
// Validate UTF-8 before parsing JSON.
//
// Content-Length is an early rejection optimization only.
// Actual streamed bytes remain authoritative.
//
// This also protects requests that omit Content-Length or
// use streamed request bodies.
// ============================================================

async function readBoundedJson(
  request: Request,
): Promise<RequestBodyResult> {
  const contentLength = request.headers.get(
    'content-length',
  )

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid request body.',
      }
    }

    const declaredBytes = Number(contentLength)

    if (
      !Number.isSafeInteger(declaredBytes) ||
      declaredBytes > MAX_REQUEST_BYTES
    ) {
      return {
        ok: false,
        status: 413,
        error: 'The recommendation is too large.',
      }
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid request body.',
    }
  }

  const reader = request.body.getReader()

  const chunks: Uint8Array[] = []

  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) {
        break
      }

      if (!value) {
        continue
      }

      totalBytes += value.byteLength

      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined)

        return {
          ok: false,
          status: 413,
          error: 'The recommendation is too large.',
        }
      }

      chunks.push(value)
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Unable to read the request body.',
    }
  } finally {
    reader.releaseLock()
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid request body.',
    }
  }

  const bytes = new Uint8Array(totalBytes)

  let offset = 0

  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    const text = new TextDecoder('utf-8', {
      fatal: true,
    }).decode(bytes)

    const data: unknown = JSON.parse(text)

    return {
      ok: true,
      data,
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Invalid JSON body.',
    }
  }
}

// ============================================================
// FIELDWORK — DATABASE MUTATION ERROR HANDLING
//
// Match explicit exceptions emitted by:
//
// public.submit_edition_fieldwork_recommendation()
//
// The installed database function remains authoritative for
// eligibility, geography, duplicates, and submission limits.
//
// Do not expose raw PostgreSQL exceptions, constraint
// diagnostics, contributor identities, or private content.
// ============================================================

function recommendationMutationError(
  error: FieldworkDatabaseError,
): NextResponse {
  switch (error.message) {
    case 'fieldwork_authentication_required':
      return json(
        {
          error: 'Sign in to share your recommendation.',
        },
        401,
      )

    case 'fieldwork_edition_not_found':
    case 'fieldwork_edition_ineligible':
      return json(
        {
          error: 'Fieldwork Edition unavailable.',
        },
        404,
      )

    case 'fieldwork_submissions_closed':
      return json(
        {
          error:
            'Recommendations are currently closed for this Fieldwork Edition.',
        },
        403,
      )

    case 'fieldwork_invalid_observation':
      return json(
        {
          error:
            'Share an observation between 1 and 400 characters.',
        },
        400,
      )

    case 'fieldwork_venue_not_found':
      return json(
        {
          error: 'Select an existing Roam place.',
        },
        400,
      )

    case 'fieldwork_venue_city_mismatch':
      return json(
        {
          error:
            'Select a place within this Fieldwork Edition’s geographic market.',
        },
        400,
      )

    case 'fieldwork_duplicate_recommendation':
      return json(
        {
          error:
            'You have already recommended this place for this Fieldwork Edition.',
        },
        409,
      )

    case 'fieldwork_daily_submission_limit':
      return json(
        {
          error:
            'You can share up to three recommendations per Fieldwork Edition within 24 hours. Please return later.',
        },
        429,
      )

    case 'fieldwork_submission_interval_limit':
      return json(
        {
          error:
            'Please wait at least one minute between recommendations.',
        },
        429,
        {
          'Retry-After': String(
            FIELDWORK_LIMITS.minimumSubmissionIntervalSeconds,
          ),
        },
      )
  }

  // ==========================================================
  // FIELDWORK — CONCURRENT DATABASE OPERATIONS
  //
  // A serialization failure or deadlock may require a fresh
  // request after the contributor refreshes the current
  // Fieldwork announcement.
  // ==========================================================

  if (
    error.code === '40001' ||
    error.code === '40P01'
  ) {
    return json(
      {
        error:
          'Fieldwork settings changed during your submission. Refresh the Edition and try again.',
      },
      409,
    )
  }

  // ==========================================================
  // FIELDWORK — DATABASE VALIDATION FALLBACK
  //
  // Database constraints remain authoritative even when
  // shared application validation has already succeeded.
  // ==========================================================

  if (
    error.code === '23514' ||
    error.code === '23502' ||
    error.code === '22023' ||
    error.code === '22001' ||
    error.code === '22P02' ||
    error.code === '22P05'
  ) {
    return json(
      {
        error:
          'The recommendation contains invalid values.',
      },
      400,
    )
  }

  // ==========================================================
  // FIELDWORK — ACTIVE DUPLICATE INDEX FALLBACK
  //
  // The protected function provides an explicit duplicate
  // error before insertion.
  //
  // The partial unique index remains a final safeguard.
  // Match its exact verified name rather than treating
  // every possible unique violation as a duplicate venue.
  // ==========================================================

  if (
    error.code === '23505' &&
    error.message?.includes(
      'edition_fieldwork_active_author_venue_uidx',
    )
  ) {
    return json(
      {
        error:
          'You have already recommended this place for this Fieldwork Edition.',
      },
      409,
    )
  }

  // ==========================================================
  // FIELDWORK — UNEXPECTED DATABASE FAILURE
  //
  // Do not assume an ambiguous transport or database error
  // guarantees that no recommendation was persisted.
  // ==========================================================

  return json(
    {
      error:
        'Could not confirm your recommendation. Please refresh the Edition before trying again.',
    },
    500,
  )
}

// ============================================================
// POST /api/editions/fieldwork/[editionId]/submissions
//
// Authenticated contributors only.
//
// Expected JSON:
//
// {
//   venueId: string,
//   observation: string
// }
//
// The authenticated contributor identity originates
// exclusively from Supabase auth.getUser().
//
// The canonical Edition identity originates exclusively
// from the validated route parameter.
//
// The browser cannot establish:
//
// - Contributor identity
// - Edition identity
// - Geographic market
// - Review status
// - Review metadata
// - Publication state
// - Submission timestamps
//
// The protected database function independently enforces:
//
// - Canonical Edition existence and eligibility
// - Explicit Fieldwork announcement
// - Open recommendation submissions
// - Canonical venue existence
// - Exact canonical venue geography
// - Observation length
// - Active duplicate protection
// - Three recommendations per rolling 24 hours
// - Minimum 60 seconds between recommendations
// - Atomic recommendation and submission-history writes
// ============================================================

export async function POST(
  request: Request,
  context: RouteContext,
) {
  try {
    // ========================================================
    // FIELDWORK — REQUEST ORIGIN
    // ========================================================

    if (!isAllowedMutationOrigin(request)) {
      return json(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    // ========================================================
    // FIELDWORK — CANONICAL EDITION IDENTITY
    // ========================================================

    const { editionId } = await context.params

    if (!isFieldworkUuid(editionId)) {
      return json(
        { error: 'Invalid Edition.' },
        400,
      )
    }

    const normalizedEditionId = editionId.toLowerCase()

    // ========================================================
    // FIELDWORK — VERIFIED CONTRIBUTOR AUTHENTICATION
    //
    // Reuse the same server authentication infrastructure
    // as the existing Community's Edition contribution route.
    //
    // Never trust a browser-supplied contributor identifier
    // or an unverified session payload.
    // ========================================================

    const supabase = await supabaseServerApi()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return json(
        {
          error: 'Sign in to share your recommendation.',
        },
        401,
      )
    }

    // ========================================================
    // FIELDWORK — REQUEST CONTENT TYPE
    //
    // Initial recommendations accept JSON only.
    //
    // Multipart photograph uploads and Flow attachments
    // require their own established storage and lifecycle
    // contracts before being accepted.
    // ========================================================

    const contentType = request.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase()

    if (contentType !== 'application/json') {
      return json(
        {
          error:
            'Fieldwork recommendations must be submitted as JSON.',
        },
        415,
      )
    }

    // ========================================================
    // FIELDWORK — BOUNDED REQUEST BODY VALIDATION
    // ========================================================

    const body = await readBoundedJson(request)

    if (!body.ok) {
      return json(
        { error: body.error },
        body.status,
      )
    }

    // ========================================================
    // FIELDWORK — SHARED RECOMMENDATION VALIDATION
    //
    // Reject unexpected properties, invalid venue UUIDs,
    // empty observations, and excessive observation lengths.
    //
    // Only the validated venue ID and normalized observation
    // are passed to the protected database function.
    // ========================================================

    const validation = validateFieldworkRecommendation(
      body.data,
    )

    if (!validation.ok) {
      return json(
        { error: validation.error },
        400,
      )
    }

    // ========================================================
    // FIELDWORK — PUBLIC ANNOUNCEMENT ELIGIBILITY
    //
    // Independently establish that the requested Fieldwork
    // announcement is publicly visible before submitting.
    //
    // This preliminary check provides consistent public
    // visibility behavior and avoids exposing the existence
    // of private Fieldwork configurations.
    //
    // It is not the authoritative mutation boundary.
    //
    // The protected database function revalidates eligibility
    // and availability after obtaining its transaction locks.
    // ========================================================

    const announcement = await getPublicEditionFieldwork(
      normalizedEditionId,
    )

    if (!announcement) {
      return json(
        { error: 'Fieldwork Edition unavailable.' },
        404,
      )
    }

    if (!announcement.submissionsOpen) {
      return json(
        {
          error:
            'Recommendations are currently closed for this Fieldwork Edition.',
        },
        403,
      )
    }

    // ========================================================
    // FIELDWORK — PROTECTED TRANSACTIONAL SUBMISSION
    //
    // Do not directly insert into Fieldwork submissions or
    // submission history tables.
    //
    // Do not independently perform an application-level
    // count followed by a separate database insert.
    //
    // The installed RPC serializes eligibility and submission
    // operations against the canonical Edition row.
    //
    // Recommendation creation and durable submission history
    // are persisted within the same database transaction.
    //
    // Geographic validation uses the actual canonical venue
    // record, not a city supplied by the browser.
    // ========================================================

    const { data: submissionId, error: submissionError } =
      await fieldworkDb.rpc(
        SUBMIT_RECOMMENDATION_FUNCTION,
        {
          p_edition_id: announcement.editionId,
          p_user_id: user.id,
          p_venue_id: validation.data.venueId,
          p_observation: validation.data.observation,
        },
      )

    if (submissionError) {
      const errorResponse = recommendationMutationError(
        submissionError,
      )

      // Expected validation, availability, duplicate, and
      // submission-limit failures do not need server error
      // logs.
      //
      // Unexpected failures are logged without observations,
      // contributor identities, or raw database diagnostics.

      if (errorResponse.status >= 500) {
        console.error(
          '[Fieldwork submissions] Recommendation RPC failed:',
          {
            editionId: normalizedEditionId,
            code: submissionError.code,
          },
        )
      }

      return errorResponse
    }

    // ========================================================
    // FIELDWORK — VERIFY PERSISTED SUBMISSION IDENTITY
    //
    // The protected database function returns the newly
    // created recommendation UUID.
    //
    // An unexpected RPC response must not be reported as
    // confirmed success.
    // ========================================================

    if (!isFieldworkUuid(submissionId)) {
      console.error(
        '[Fieldwork submissions] Unexpected RPC result:',
        {
          editionId: normalizedEditionId,
        },
      )

      return json(
        {
          error:
            'Could not confirm your recommendation. Please refresh the Edition before trying again.',
        },
        500,
      )
    }

    // ========================================================
    // FIELDWORK — PRIVATE RECOMMENDATION SUCCESS
    //
    // A successful recommendation remains private editorial
    // research with the initial status of submitted.
    //
    // Never imply immediate public publication.
    //
    // Return only the newly created recommendation identity,
    // its initial review state, and a contributor-facing
    // confirmation message.
    // ========================================================

    return json(
      {
        submissionId: submissionId.toLowerCase(),
        status: 'submitted',
        message:
          'Thank you for helping shape this upcoming Edition!',
      },
      201,
    )
  } catch (error) {
    console.error(
      '[Fieldwork submissions] Unexpected submission failure:',
      error instanceof Error
        ? error.name
        : 'Database or server error',
    )

    return json(
      {
        error:
          'Could not confirm your recommendation. Please refresh the Edition before trying again.',
      },
      500,
    )
  }
}
