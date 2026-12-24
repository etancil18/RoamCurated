import 'server-only'

import { z } from 'zod'
import { NextResponse } from 'next/server'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  EDITORIAL_COMPOSITION_MODES,
  EDITORIAL_EDITION_STATUSES,
  EDITORIAL_REVISION_STATUSES,
  EDITORIAL_CONTENT_SCHEMA_VERSION,
  EDITORIAL_PAGE_TYPES,
  EDITORIAL_BLOCK_TYPES,
  EDITORIAL_MEDIA_TYPES,
  EDITORIAL_MEDIA_PROCESSING_STATUSES,
  EDITORIAL_MEDIA_SOURCE_MIME_TYPES,
  EDITORIAL_MEDIA_PROCESSED_MIME_TYPES,
  EDITORIAL_MEDIA_USAGE_ROLES,
  EDITORIAL_REFERENCE_TYPES,
} from '@/lib/editorial/compositionContracts'


/* ============================================================
 * ROAM EDITORIAL COMPOSITION RETRIEVAL
 *
 * Admin-only composition access.
 *
 * Anonymous and authenticated public readers must use
 * a separate, sanitized publication read model.
 * ============================================================ */


/* ============================================================
 * SHARED RUNTIME VALIDATION
 * ============================================================ */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const uuidSchema =
  z.string().regex(UUID_PATTERN)

const nullableUuidSchema =
  uuidSchema.nullable()

const timestampSchema =
  z.string()

const nullableTimestampSchema =
  timestampSchema.nullable()

const nonnegativeIntegerSchema =
  z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)

const positiveIntegerSchema =
  nonnegativeIntegerSchema.min(1)

const jsonObjectSchema =
  z.record(
    z.string(),
    z.json(),
  )


/* ============================================================
 * COMPOSITION REQUEST SCHEMA
 * ============================================================ */

const compositionRequestSchema = z.object({
  editionId:
    uuidSchema,

  scope:
    z.enum([
      'working',
      'published',
    ]),
})

export type EditorialCompositionScope =
  'working' | 'published'


/* ============================================================
 * EDITION IDENTITY SCHEMA
 * ============================================================ */

const editionSchema = z.object({
  id: uuidSchema,

  composition_mode:
    z.enum(EDITORIAL_COMPOSITION_MODES),

  status:
    z.enum(EDITORIAL_EDITION_STATUSES),

  working_revision_id:
    nullableUuidSchema,

  published_revision_id:
    nullableUuidSchema,

  is_public:
    z.boolean(),

  published_at:
    nullableTimestampSchema,
})


/* ============================================================
 * REVISION SCHEMA
 * ============================================================ */

const revisionSchema = z.object({
  id: uuidSchema,

  edition_id: uuidSchema,

  revision_number:
    positiveIntegerSchema,

  based_on_revision_id:
    nullableUuidSchema,

  based_on_revision_number:
    positiveIntegerSchema.nullable(),

  status:
    z.enum(EDITORIAL_REVISION_STATUSES),

  title: z.string(),

  subtitle:
    z.string().nullable(),

  description:
    z.string().nullable(),

  city:
    z.string().nullable(),

  theme_key:
    z.string().nullable(),

  design_settings:
    jsonObjectSchema,

  author_presentation:
    jsonObjectSchema,

  content_schema_version:
    z.literal(
      EDITORIAL_CONTENT_SCHEMA_VERSION,
    ),

  edit_version:
    nonnegativeIntegerSchema,

  created_by:
    nullableUuidSchema,

  updated_by:
    nullableUuidSchema,

  approved_by:
    nullableUuidSchema,

  approved_at:
    nullableTimestampSchema,

  created_at:
    timestampSchema,

  updated_at:
    timestampSchema,
})


/* ============================================================
 * PAGE SCHEMA
 * ============================================================ */

const pageSchema = z.object({
  id: uuidSchema,

  revision_id:
    uuidSchema,

  page_key:
    uuidSchema,

  position:
    nonnegativeIntegerSchema,

  page_type:
    z.enum(EDITORIAL_PAGE_TYPES),

  layout_key:
    z.string(),

  presentation_settings:
    jsonObjectSchema,

  created_at:
    timestampSchema,

  updated_at:
    timestampSchema,
})


/* ============================================================
 * BLOCK SCHEMA
 * ============================================================ */

const blockSchema = z.object({
  id: uuidSchema,

  revision_id:
    uuidSchema,

  page_id:
    uuidSchema,

  block_key:
    uuidSchema,

  position:
    nonnegativeIntegerSchema,

  block_type:
    z.enum(EDITORIAL_BLOCK_TYPES),

  content:
    jsonObjectSchema,

  presentation_settings:
    jsonObjectSchema,

  created_at:
    timestampSchema,

  updated_at:
    timestampSchema,
})


/* ============================================================
 * MEDIA ASSET SCHEMA
 * ============================================================ */

const mediaAssetSchema = z.object({
  id: uuidSchema,

  edition_id:
    uuidSchema,

  media_type:
    z.enum(EDITORIAL_MEDIA_TYPES),

  processing_status:
    z.enum(
      EDITORIAL_MEDIA_PROCESSING_STATUSES,
    ),

  original_storage_path:
    z.string(),

  processed_storage_path:
    z.string().nullable(),

  poster_storage_path:
    z.string().nullable(),

  original_mime_type:
    z.enum(
      EDITORIAL_MEDIA_SOURCE_MIME_TYPES,
    ).nullable(),

  processed_mime_type:
    z.enum(
      EDITORIAL_MEDIA_PROCESSED_MIME_TYPES,
    ).nullable(),

  file_size_bytes:
    positiveIntegerSchema.nullable(),

  processed_file_size_bytes:
    positiveIntegerSchema.nullable(),

  width:
    positiveIntegerSchema.nullable(),

  height:
    positiveIntegerSchema.nullable(),

  duration_seconds:
    z.number()
      .positive()
      .nullable(),

  processing_attempt_count:
    nonnegativeIntegerSchema,

  processing_error_code:
    z.string().nullable(),

  uploaded_by:
    nullableUuidSchema,

  processed_at:
    nullableTimestampSchema,

  created_at:
    timestampSchema,

  updated_at:
    timestampSchema,
})


/* ============================================================
 * MEDIA ASSOCIATION SCHEMA
 * ============================================================ */

const mediaAssociationSchema = z.object({
  id: uuidSchema,

  edition_id:
    uuidSchema,

  revision_id:
    uuidSchema,

  asset_id:
    uuidSchema,

  page_id:
    nullableUuidSchema,

  block_id:
    nullableUuidSchema,

  usage_role:
    z.enum(EDITORIAL_MEDIA_USAGE_ROLES),

  created_at:
    timestampSchema,
})


/* ============================================================
 * EDITORIAL REFERENCE SCHEMA
 * ============================================================ */

const referenceSchema = z.object({
  id: uuidSchema,

  revision_id:
    uuidSchema,

  page_id:
    uuidSchema,

  block_id:
    nullableUuidSchema,

  reference_key:
    uuidSchema,

  reference_type:
    z.enum(EDITORIAL_REFERENCE_TYPES),

  venue_id:
    nullableUuidSchema,

  collection_id:
    nullableUuidSchema,

  created_at:
    timestampSchema,

  updated_at:
    timestampSchema,
})


/* ============================================================
 * COMPLETE ADMIN COMPOSITION RESPONSE
 *
 * A null revision represents a legitimate absence
 * of the requested working or published revision.
 * ============================================================ */

const compositionResponseSchema = z.object({
  edition:
    editionSchema,

  revision:
    revisionSchema.nullable(),

  pages:
    z.array(pageSchema),

  blocks:
    z.array(blockSchema),

  mediaAssets:
    z.array(mediaAssetSchema),

  mediaAssociations:
    z.array(mediaAssociationSchema),

  references:
    z.array(referenceSchema),
})

export type EditorialCompositionReadResult =
  z.infer<typeof compositionResponseSchema>


/* ============================================================
 * PRIVATE RESPONSE HELPER
 * ============================================================ */

function json(
  body: unknown,

  status = 200,
) {
  return NextResponse.json(body, {
    status,

    headers: {
      'Cache-Control':
        'private, no-store, max-age=0',

      'X-Content-Type-Options':
        'nosniff',
    },
  })
}


/* ============================================================
 * AUTHORIZED COMPOSITION RETRIEVAL
 * ============================================================ */

export async function readEditorialComposition({
  editionId,

  scope,
}: {
  editionId: string

  scope: string
}) {
  try {

    // Authorization must succeed before querying
    // the composition database function.

    const auth = await requireVenueAdmin()

    if (!auth.ok) {
      return {
        ok: false as const,

        response:
          auth.response,
      }
    }


    // Validate route parameters and composition scope.

    const requestValidation =
      compositionRequestSchema.safeParse({
        editionId,

        scope,
      })

    if (!requestValidation.success) {
      return {
        ok: false as const,

        response: json(
          {
            error:
              'Invalid Edition ID or composition scope.',
          },
          400,
        ),
      }
    }


    const input = requestValidation.data


    // Retrieve database composition using the
    // authenticated administrator's identity.

    const {
      data,
      error,
    } = await supabaseAdmin.rpc(
      'roam_editorial_get_revision_composition',

      {
        p_edition_id:
          input.editionId,

        p_actor_id:
          auth.user.id,

        p_scope:
          input.scope,
      },
    )


    if (error) {

      // The construction-phase execution restriction
      // remains in place until controlled integration.

      if (error.code === '42501') {
        return {
          ok: false as const,

          response: json(
            {
              error:
                'Editorial composition is currently unavailable.',
            },
            503,
          ),
        }
      }


      if (error.code === '55000') {
        if (
          error.message ===
          'The editorial Edition does not exist.'
        ) {
          return {
            ok: false as const,

            response: json(
              {
                error:
                  'Edition not found.',
              },
              404,
            ),
          }
        }

        if (
          error.message ===
          'Composition retrieval requires a composable Edition.'
        ) {
          return {
            ok: false as const,

            response: json(
              {
                error:
                  'This Edition uses the legacy editorial format.',
              },
              409,
            ),
          }
        }
      }


      console.error(
        '[editorial/composition-read] RPC failed:',

        {
          editionId:
            input.editionId,

          scope:
            input.scope,

          code:
            error.code,
        },
      )

      return {
        ok: false as const,

        response: json(
          {
            error:
              'Could not retrieve editorial composition.',
          },
          500,
        ),
      }
    }


    // Validate the actual database response.

    const responseValidation =
      compositionResponseSchema.safeParse(data)

    if (!responseValidation.success) {

      console.error(
        '[editorial/composition-read] Invalid composition response:',

        {
          editionId:
            input.editionId,

          scope:
            input.scope,

          issueCount:
            responseValidation.error.issues.length,
        },
      )

      return {
        ok: false as const,

        response: json(
          {
            error:
              'An invalid editorial composition was returned.',
          },
          500,
        ),
      }
    }


    const composition =
      responseValidation.data


    // Fail closed if the response does not match
    // the requested Edition and revision scope.

    const expectedRevisionId =
      input.scope === 'working'

        ? composition.edition.working_revision_id

        : composition.edition.published_revision_id


    const returnedRevisionId =
      composition.revision?.id ?? null


    if (
      composition.edition.id.toLowerCase() !==
        input.editionId.toLowerCase()

      || composition.edition.composition_mode !==
        'composable'

      || returnedRevisionId !== expectedRevisionId

      || (
        composition.revision !== null

        && composition.revision.edition_id !==
          composition.edition.id
      )

      || (
        input.scope === 'published'

        && composition.revision !== null

        && composition.revision.status !==
          'approved'
      )
    ) {

      return {
        ok: false as const,

        response: json(
          {
            error:
              'Editorial composition identity mismatch.',
          },
          500,
        ),
      }
    }


    return {
      ok: true as const,

      composition,
    }

  } catch (error) {

    console.error(
      '[editorial/composition-read] Unexpected error:',

      error,
    )

    return {
      ok: false as const,

      response: json(
        {
          error:
            'Unexpected error retrieving editorial composition.',
        },
        500,
      ),
    }
  }
}