
import 'server-only'

import { NextResponse } from 'next/server'

import type { SupabaseClient } from '@supabase/supabase-js'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  isFieldworkUuid,
  isEditionEligibleForFieldwork,
  validateFieldworkConfiguration,
  type FieldworkVenueCityKey,
  type FieldworkEditionEligibility,
  type ValidatedFieldworkConfiguration,
} from '@/lib/editorial/editionFieldworkValidation'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

// ============================================================
// ROAM EDITIONS — FIELDWORK ADMINISTRATION
//
// Protected administrative endpoint for pre-publication
// editorial participation.
//
// Supports:
//
// - Retrieve existing Fieldwork configuration
// - Create Fieldwork configuration
// - Update explicitly public announcement copy
// - Announce or withdraw upcoming Editions
// - Open or close recommendations
//
// Does not:
//
// - Publish canonical Editions
// - Modify editorial status
// - Modify editorial slides
// - Change creator permission requirements
// - Publish private recommendations
// - Create published community contributions
// - Record Inspired Outings
//
// All mutations are delegated to the existing protected
// transactional Fieldwork database function.
// ============================================================

const fieldworkDb =
  supabaseAdmin as unknown as SupabaseClient

const EDITIONS_TABLE =
  'roam_editorial_editions'

const FIELDWORK_TABLE =
  'roam_editorial_edition_fieldwork'

const SAVE_CONFIGURATION_FUNCTION =
  'save_edition_fieldwork_configuration'

// ============================================================
// FIELDWORK — ROUTE CONTRACT
// ============================================================

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

// ============================================================
// FIELDWORK — CANONICAL EDITION CONTRACT
//
// Retrieve only the Edition information necessary for
// administrative identification and eligibility.
//
// Private draft editorial descriptions, slides, and creator
// permission information are not required by this endpoint.
// ============================================================

type FieldworkEditionRow =
  FieldworkEditionEligibility & {
    id: string
    title: string
    city: string | null
  }

const EDITION_SELECT = `
  id,
  title,
  city,
  status,
  is_public,
  published_at
`

// ============================================================
// FIELDWORK — ADMINISTRATIVE CONFIGURATION CONTRACT
//
// Configuration is retrieved independently of public
// announcement visibility.
//
// Administrators must be able to inspect unannounced,
// withdrawn, closed, and historical Fieldwork configurations.
//
// Public readers use their own restricted read model.
// ============================================================

type FieldworkConfigurationRow = {
  edition_id: string
  title: string
  subtitle: string | null
  city: string
  venue_city_key: FieldworkVenueCityKey
  description: string
  question: string
  is_announced: boolean
  submissions_open: boolean
  announced_at: string | null
  created_at: string
  updated_at: string
}

const FIELDWORK_SELECT = `
  edition_id,
  title,
  subtitle,
  city,
  venue_city_key,
  description,
  question,
  is_announced,
  submissions_open,
  announced_at,
  created_at,
  updated_at
`

// ============================================================
// FIELDWORK — DATABASE ERROR CONTRACT
//
// Translate known database errors into appropriate
// administrative responses.
//
// Unexpected database details remain server-side.
// ============================================================

type FieldworkDatabaseError = {
  code?: string
  message?: string
  details?: string
  hint?: string
}

// ============================================================
// FIELDWORK — PRIVATE ADMINISTRATIVE RESPONSE
//
// Never cache administrative configuration or unpublished
// editorial eligibility information.
//
// Do not expose internal database exceptions.
// ============================================================

function json(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control':
        'private, no-store, max-age=0, must-revalidate',

      'Vary': 'Cookie, Authorization',

      'X-Content-Type-Options': 'nosniff',
    },
  })
}

// ============================================================
// FIELDWORK — SAME-ORIGIN MUTATION PROTECTION
//
// Administrative mutations are intended to originate from
// Roam's own authenticated interface.
//
// Reject explicitly cross-origin browser requests.
//
// Missing Origin headers are permitted for compatible
// same-origin and non-browser authenticated clients.
//
// Authentication remains independently enforced through
// requireVenueAdmin().
// ============================================================

function isAllowedMutationOrigin(
  request: Request,
): boolean {
  const fetchSite =
    request.headers.get('sec-fetch-site')

  if (fetchSite === 'cross-site') {
    return false
  }

  const origin =
    request.headers.get('origin')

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
// FIELDWORK — CANONICAL EDITION LOOKUP
//
// Administrative callers may inspect existing Editions
// independently of public publication eligibility.
//
// Fieldwork eligibility is evaluated separately.
//
// Never use this administrative lookup to expose unpublished
// Editions through a public route.
// ============================================================

async function loadEdition(
  editionId: string,
): Promise<FieldworkEditionRow | null> {
  const { data, error } = await fieldworkDb
    .from(EDITIONS_TABLE)
    .select(EDITION_SELECT)
    .eq('id', editionId)
    .maybeSingle<FieldworkEditionRow>()

  if (error) {
    throw error
  }

  return data ?? null
}

// ============================================================
// FIELDWORK — CONFIGURATION LOOKUP
//
// Missing configuration is an expected administrative state.
//
// Creating a canonical draft Edition does not automatically
// create or announce Fieldwork.
// ============================================================

async function loadFieldworkConfiguration(
  editionId: string,
): Promise<FieldworkConfigurationRow | null> {
  const { data, error } = await fieldworkDb
    .from(FIELDWORK_TABLE)
    .select(FIELDWORK_SELECT)
    .eq('edition_id', editionId)
    .maybeSingle<FieldworkConfigurationRow>()

  if (error) {
    throw error
  }

  return data ?? null
}

// ============================================================
// FIELDWORK — ADMINISTRATIVE RESPONSE MAPPING
//
// Explicitly return only the administrative information
// required by the Fieldwork management interface.
//
// Do not expose internal creator or administrator user IDs.
//
// Preserve the canonical Edition identity independently
// of announcement-specific public copy.
// ============================================================

function fieldworkResponse(
  edition: FieldworkEditionRow,
  configuration: FieldworkConfigurationRow | null,
) {
  return {
    edition: {
      id: edition.id,
      title: edition.title,
      city: edition.city,
      status: edition.status,
      is_public: edition.is_public,
      published_at: edition.published_at,
    },

    eligible:
      isEditionEligibleForFieldwork(edition),

    fieldwork: configuration
      ? {
          edition_id:
            configuration.edition_id,

          title:
            configuration.title,

          subtitle:
            configuration.subtitle,

          city:
            configuration.city,

          venue_city_key:
            configuration.venue_city_key,

          description:
            configuration.description,

          question:
            configuration.question,

          is_announced:
            configuration.is_announced,

          submissions_open:
            configuration.submissions_open,

          announced_at:
            configuration.announced_at,

          created_at:
            configuration.created_at,

          updated_at:
            configuration.updated_at,
        }
      : null,
  }
}

// ============================================================
// FIELDWORK — DATABASE MUTATION ERROR HANDLING
//
// Match explicit exception messages emitted by the verified
// save_edition_fieldwork_configuration() function.
//
// Never return raw database exceptions, SQL details,
// internal identifiers, or constraint diagnostics.
// ============================================================

function configurationMutationError(
  error: FieldworkDatabaseError,
): NextResponse {
  switch (error.message) {
    case 'fieldwork_edition_not_found':
      return json(
        {
          error: 'Edition not found.',
        },
        404,
      )

    case 'fieldwork_edition_ineligible':
      return json(
        {
          error:
            'Fieldwork is available only for eligible Editions that have never been published.',
        },
        409,
      )

    case 'fieldwork_invalid_availability':
      return json(
        {
          error:
            'Announce this Fieldwork Edition before opening recommendations.',
        },
        400,
      )

    case 'fieldwork_invalid_city':
      return json(
        {
          error:
            'Select a supported Fieldwork city.',
        },
        400,
      )

    case 'fieldwork_city_change_blocked':
      return json(
        {
          error:
            'The Fieldwork city cannot be changed after recommendations have been submitted.',
        },
        409,
      )

    case 'fieldwork_admin_required':
      return json(
        {
          error:
            'Administrative authorization is required.',
        },
        403,
      )
  }

  // Database validation remains authoritative even when
  // shared application validation has already succeeded.

  if (
    error.code === '23514' ||
    error.code === '23502' ||
    error.code === '22023' ||
    error.code === '22001' ||
    error.code === '22P02'
  ) {
    return json(
      {
        error:
          'The Fieldwork configuration contains invalid values.',
      },
      400,
    )
  }

  // A concurrent transaction may require the administrator
  // to refresh the Edition and retry the operation.

  if (
    error.code === '40001' ||
    error.code === '40P01'
  ) {
    return json(
      {
        error:
          'Fieldwork settings changed during this operation. Refresh the Edition and try again.',
      },
      409,
    )
  }

  return json(
    {
      error:
        'Could not save Fieldwork settings.',
    },
    500,
  )
}

// ============================================================
// FIELDWORK — PROTECTED TRANSACTIONAL CONFIGURATION SAVE
//
// The existing database function independently enforces:
//
// - Canonical Edition existence
// - Pre-publication Fieldwork eligibility
// - Announcement and submission availability
// - Supported canonical venue geography
// - Geographic consistency after recommendations exist
// - Transactional locking against publication changes
//
// Administrator identity originates exclusively from
// requireVenueAdmin(), never from the request body.
//
// The service role has no direct table mutation privileges.
// All configuration writes use this protected RPC.
// ============================================================

async function saveFieldworkConfiguration({
  editionId,
  adminUserId,
  configuration,
}: {
  editionId: string
  adminUserId: string
  configuration: ValidatedFieldworkConfiguration
}) {
  return fieldworkDb.rpc(
    SAVE_CONFIGURATION_FUNCTION,
    {
      p_edition_id:
        editionId,

      p_admin_user_id:
        adminUserId,

      p_title:
        configuration.title,

      p_subtitle:
        configuration.subtitle,

      p_city:
        configuration.city,

      p_venue_city_key:
        configuration.venue_city_key,

      p_description:
        configuration.description,

      p_question:
        configuration.question,

      p_is_announced:
        configuration.is_announced,

      p_submissions_open:
        configuration.submissions_open,
    },
  )
}

// ============================================================
// GET /api/venue-admin/editorial/[editionId]/fieldwork
//
// Admin-only Fieldwork configuration retrieval.
//
// Returns:
//
// {
//   edition: {
//     id,
//     title,
//     city,
//     status,
//     is_public,
//     published_at
//   },
//   eligible: boolean,
//   fieldwork: configuration | null
// }
//
// Existing Fieldwork configuration remains administratively
// readable after publication or withdrawal.
//
// Missing configuration is not an error.
// ============================================================

export async function GET(
  _request: Request,
  context: RouteContext,
) {
  try {
    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    const { editionId } =
      await context.params

    if (!isFieldworkUuid(editionId)) {
      return json(
        {
          error: 'Invalid edition ID.',
        },
        400,
      )
    }

    const normalizedEditionId =
      editionId.toLowerCase()

    const edition = await loadEdition(
      normalizedEditionId,
    )

    if (!edition) {
      return json(
        {
          error: 'Edition not found.',
        },
        404,
      )
    }

    const configuration =
      await loadFieldworkConfiguration(
        normalizedEditionId,
      )

    return json(
      fieldworkResponse(
        edition,
        configuration,
      ),
    )
  } catch (error) {
    console.error(
      '[editorial/fieldwork] GET failed:',
      error,
    )

    return json(
      {
        error:
          'Could not load Fieldwork settings.',
      },
      500,
    )
  }
}

// ============================================================
// PATCH /api/venue-admin/editorial/[editionId]/fieldwork
//
// Admin-only Fieldwork configuration creation and update.
//
// Expected request:
//
// {
//   title: string,
//   subtitle: string | null,
//   venue_city_key: FieldworkVenueCityKey,
//   description: string,
//   question: string,
//   is_announced: boolean,
//   submissions_open: boolean
// }
//
// This endpoint uses a complete configuration replacement,
// not a partial field merge.
//
// The public display city is derived from the validated
// canonical venue market.
//
// Never accept administrator identity, Edition identity,
// publication state, or audit metadata from the request body.
//
// All persisted eligibility and concurrency rules remain
// authoritative within the protected database function.
// ============================================================

export async function PATCH(
  request: Request,
  context: RouteContext,
) {
  try {
    // ========================================================
    // FIELDWORK — REQUEST ORIGIN
    // ========================================================

    if (!isAllowedMutationOrigin(request)) {
      return json(
        {
          error:
            'Cross-origin requests are not permitted.',
        },
        403,
      )
    }

    // ========================================================
    // FIELDWORK — ADMINISTRATIVE AUTHORIZATION
    //
    // Reuse the existing Roam venue administration
    // authorization boundary.
    // ========================================================

    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return auth.response
    }

    // ========================================================
    // FIELDWORK — CANONICAL EDITION IDENTITY
    // ========================================================

    const { editionId } =
      await context.params

    if (!isFieldworkUuid(editionId)) {
      return json(
        {
          error: 'Invalid edition ID.',
        },
        400,
      )
    }

    const normalizedEditionId =
      editionId.toLowerCase()

    // ========================================================
    // FIELDWORK — REQUEST CONTENT TYPE
    //
    // Configuration mutations accept JSON only.
    // ========================================================

    const contentType =
      request.headers
        .get('content-type')
        ?.split(';')[0]
        .trim()
        .toLowerCase()

    if (contentType !== 'application/json') {
      return json(
        {
          error:
            'Fieldwork settings must be submitted as JSON.',
        },
        415,
      )
    }

    // ========================================================
    // FIELDWORK — SHARED CONFIGURATION VALIDATION
    //
    // Reject unexpected request fields and invalid public
    // announcement copy before invoking the database.
    // ========================================================

    let body: unknown

    try {
      body = await request.json()
    } catch {
      return json(
        {
          error: 'Invalid JSON body.',
        },
        400,
      )
    }

    const validation =
      validateFieldworkConfiguration(body)

    if (!validation.ok) {
      return json(
        {
          error: validation.error,
        },
        400,
      )
    }

    // ========================================================
    // FIELDWORK — PRELIMINARY ELIGIBILITY CHECK
    //
    // Provide immediate administrative feedback for Editions
    // that cannot participate in Fieldwork.
    //
    // This is not the authoritative mutation boundary.
    //
    // The protected RPC independently revalidates eligibility
    // after acquiring its canonical Edition transaction lock.
    // ========================================================

    const edition = await loadEdition(
      normalizedEditionId,
    )

    if (!edition) {
      return json(
        {
          error: 'Edition not found.',
        },
        404,
      )
    }

    if (!isEditionEligibleForFieldwork(edition)) {
      return json(
        {
          error:
            'Fieldwork is available only for eligible Editions that have never been published.',
        },
        409,
      )
    }

    // ========================================================
    // FIELDWORK — SAVE PROTECTED CONFIGURATION
    //
    // The administrator's identity comes exclusively from
    // the verified authorization result.
    //
    // Do not directly insert or update Fieldwork tables.
    // ========================================================

    const {
      data: savedEditionId,
      error: saveError,
    } = await saveFieldworkConfiguration({
      editionId: normalizedEditionId,
      adminUserId: auth.user.id,
      configuration: validation.data,
    })

    if (saveError) {
      console.error(
        '[editorial/fieldwork] Configuration save failed:',
        {
          editionId: normalizedEditionId,
          adminUserId: auth.user.id,
          error: saveError,
        },
      )

      return configurationMutationError(
        saveError,
      )
    }

    if (
      typeof savedEditionId !== 'string' ||
      savedEditionId.toLowerCase() !==
        normalizedEditionId
    ) {
      console.error(
        '[editorial/fieldwork] Unexpected configuration save result:',
        {
          editionId: normalizedEditionId,
          adminUserId: auth.user.id,
        },
      )

      return json(
        {
          error:
            'Could not confirm the Fieldwork save. Refresh the Edition before trying again.',
        },
        500,
      )
    }

    // ========================================================
    // FIELDWORK — POST-MUTATION READBACK
    //
    // The protected database function has successfully
    // completed the configuration mutation.
    //
    // Retrieve the latest persisted configuration and
    // canonical Edition state.
    //
    // Do not incorrectly report a database mutation failure
    // if only the subsequent readback fails.
    //
    // The administrator can refresh to recover the latest
    // persisted configuration.
    // ========================================================

    try {
      const [
        updatedEdition,
        configuration,
      ] = await Promise.all([
        loadEdition(
          normalizedEditionId,
        ),

        loadFieldworkConfiguration(
          normalizedEditionId,
        ),
      ])

      if (
        !updatedEdition ||
        !configuration
      ) {
        console.warn(
          '[editorial/fieldwork] Configuration saved but readback unavailable:',
          {
            editionId: normalizedEditionId,
          },
        )

        return json({
          saved: true,
          editionId: normalizedEditionId,
          refreshRequired: true,
          message:
            'Fieldwork settings were saved. Refresh the Edition to retrieve the latest configuration.',
        })
      }

      return json({
        ...fieldworkResponse(
          updatedEdition,
          configuration,
        ),

        saved: true,

        refreshRequired: false,

        message:
          'Fieldwork settings saved.',
      })
    } catch (readbackError) {
      console.error(
        '[editorial/fieldwork] Configuration saved but readback failed:',
        {
          editionId: normalizedEditionId,
          error: readbackError,
        },
      )

      return json({
        saved: true,
        editionId: normalizedEditionId,
        refreshRequired: true,
        message:
          'Fieldwork settings were saved. Refresh the Edition to retrieve the latest configuration.',
      })
    }
  } catch (error) {
    console.error(
      '[editorial/fieldwork] PATCH failed:',
      error,
    )

    return json(
      {
        error:
          'Could not confirm the Fieldwork save. Refresh the Edition before trying again.',
      },
      500,
    )
  }
}
