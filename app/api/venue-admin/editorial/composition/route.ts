import 'server-only'

import { NextResponse } from 'next/server'
import { z } from 'zod'

import {
  requireEditorialCompositionService,
  EditorialCompositionInputError,
  EditorialCompositionRpcError,
  type EditorialCompositionService,
} from '@/lib/editorial/compositionService.server'

import type {
  EditorialMutationContext,
} from '@/lib/editorial/compositionContracts'

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

/* ============================================================
 * ROAM EDITORIAL COMPOSITION — MUTATION ENDPOINT
 *
 * POST /api/venue-admin/editorial/composition
 *
 * Dedicated administrative mutation endpoint for composable
 * Editions.
 *
 * Reuses the existing authorized composition service and
 * database functions established in Migrations 008–016.
 *
 * Existing legacy editorial routes remain unchanged.
 *
 * Media uploads and processing continue through their
 * dedicated endpoints.
 * ============================================================ */

const MAXIMUM_REQUEST_BYTES =
  256 * 1024

const RESPONSE_HEADERS = {
  'Cache-Control':
    'private, no-store, max-age=0',

  'X-Content-Type-Options':
    'nosniff',
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/* ============================================================
 * SHARED REQUEST SCHEMAS
 * ============================================================ */

const uuidSchema =
  z.string().regex(UUID_PATTERN)

const nullableUuidSchema =
  uuidSchema.nullable()

const expectedEditVersionSchema =
  z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)

const jsonObjectSchema =
  z.record(
    z.string(),
    z.json(),
  )

const editionTypeSchema =
  z.enum([
    'roam_curated',
    'featured_collection',
  ])

const pageOperationSchema =
  z.enum([
    'create',
    'update',
    'reorder',
    'delete',
  ])

const blockOperationSchema =
  z.enum([
    'create',
    'update',
    'reorder',
    'move',
    'delete',
  ])

const mediaUsageRoleSchema =
  z.enum([
    'cover',
    'page_background',
    'block',
  ])

const referenceTypeSchema =
  z.enum([
    'venue',
    'collection',
  ])

const revisionStatusActionSchema =
  z.enum([
    'submit_for_review',
    'return_to_draft',
    'approve',
  ])

/* ============================================================
 * SHARED WORKING REVISION MUTATION CONTEXT
 *
 * The administrator's actor ID is deliberately not part
 * of the public request contract.
 *
 * It is established independently by the authorized
 * composition service.
 * ============================================================ */

const mutationContextShape = {
  editionId:
    uuidSchema,

  revisionId:
    uuidSchema,

  expectedEditVersion:
    expectedEditVersionSchema,
}

/* ============================================================
 * EDITORIAL METADATA PATCH
 *
 * Only revision metadata fields supported by Migration 009
 * may be supplied through this operation.
 *
 * No direct publication, approval, lineage or revision
 * identity mutations are accepted.
 * ============================================================ */

const metadataPatchSchema =
  z.strictObject({
    title:
      z.string()
        .trim()
        .min(1)
        .max(160)
        .optional(),

    subtitle:
      z.string()
        .max(300)
        .nullable()
        .optional(),

    description:
      z.string()
        .max(2000)
        .nullable()
        .optional(),

    city:
      z.string()
        .max(160)
        .nullable()
        .optional(),

    theme_key:
      z.string()
        .max(80)
        .nullable()
        .optional(),
  }).refine(
    (patch) =>
      Object.keys(patch).length > 0,

    {
      message:
        'No editable metadata fields were supplied.',
    },
  )

/* ============================================================
 * COMPOSABLE EDITION CREATION
 * ============================================================ */

const createEditionSchema =
  z.strictObject({
    action:
      z.literal('create_edition'),

    edition_type:
      editionTypeSchema,

    title:
      z.string()
        .trim()
        .min(1)
        .max(160),

    subtitle:
      z.string()
        .max(300)
        .nullable()
        .optional(),

    description:
      z.string()
        .max(2000)
        .nullable()
        .optional(),

    city:
      z.string()
        .max(160)
        .nullable()
        .optional(),

    theme_key:
      z.string()
        .max(80)
        .nullable()
        .optional(),
  })

/* ============================================================
 * WORKING REVISION CREATION
 * ============================================================ */

const getOrCreateWorkingRevisionSchema =
  z.strictObject({
    action:
      z.literal(
        'get_or_create_working_revision',
      ),

    editionId:
      uuidSchema,

    expectedPublishedRevisionId:
      nullableUuidSchema,
  })

/* ============================================================
 * REVISION METADATA MUTATION
 * ============================================================ */

const updateMetadataSchema =
  z.strictObject({
    action:
      z.literal('update_metadata'),

    ...mutationContextShape,

    patch:
      metadataPatchSchema,
  })

/* ============================================================
 * PAGE MUTATIONS
 *
 * Operation-specific payload validation remains
 * authoritative in Migration 010.
 * ============================================================ */

const mutatePagesSchema =
  z.strictObject({
    action:
      z.literal('mutate_pages'),

    ...mutationContextShape,

    operation:
      pageOperationSchema,

    pageId:
      nullableUuidSchema,

    payload:
      jsonObjectSchema,
  })

/* ============================================================
 * BLOCK MUTATIONS
 *
 * Operation-specific payload validation remains
 * authoritative in Migration 011.
 * ============================================================ */

const mutateBlocksSchema =
  z.strictObject({
    action:
      z.literal('mutate_blocks'),

    ...mutationContextShape,

    pageId:
      uuidSchema,

    operation:
      blockOperationSchema,

    blockId:
      nullableUuidSchema,

    payload:
      jsonObjectSchema,
  })

/* ============================================================
 * MEDIA ASSOCIATIONS
 *
 * A null asset ID represents media removal.
 * Actual uploads and processing remain separate.
 * ============================================================ */

const setMediaSchema =
  z.strictObject({
    action:
      z.literal('set_media'),

    ...mutationContextShape,

    usageRole:
      mediaUsageRoleSchema,

    pageId:
      nullableUuidSchema,

    blockId:
      nullableUuidSchema,

    assetId:
      nullableUuidSchema,
  })

/* ============================================================
 * EDITORIAL REFERENCES
 * ============================================================ */

const setReferenceSchema =
  z.strictObject({
    action:
      z.literal('set_reference'),

    ...mutationContextShape,

    pageId:
      uuidSchema,

    blockId:
      nullableUuidSchema,

    referenceId:
      nullableUuidSchema,

    referenceType:
      referenceTypeSchema.nullable(),

    targetId:
      nullableUuidSchema,
  })

/* ============================================================
 * STRUCTURAL READINESS VALIDATION
 *
 * Readiness checks do not modify a revision and therefore
 * do not require an expected edit version.
 * ============================================================ */

const validateReadinessSchema =
  z.strictObject({
    action:
      z.literal('validate_readiness'),

    editionId:
      uuidSchema,

    revisionId:
      uuidSchema,
  })

/* ============================================================
 * EDITORIAL REVIEW AND APPROVAL
 *
 * The transport field is statusAction to distinguish the
 * requested revision transition from the endpoint action.
 * ============================================================ */

const transitionStatusSchema =
  z.strictObject({
    action:
      z.literal('transition_status'),

    ...mutationContextShape,

    statusAction:
      revisionStatusActionSchema,
  })

/* ============================================================
 * ATOMIC REVISION PUBLICATION
 *
 * Matches the existing publishRevision service contract.
 * ============================================================ */

const publishRevisionSchema =
  z.strictObject({
    action:
      z.literal('publish_revision'),

    ...mutationContextShape,

    expectedPublishedRevisionId:
      nullableUuidSchema,

    expectedIsPublic:
      z.boolean(),
  })

/* ============================================================
 * PUBLICATION VISIBILITY
 *
 * Visibility belongs to the Edition and does not require
 * an active working revision.
 *
 * Matches the existing setPublicationVisibility contract.
 * ============================================================ */

const setVisibilitySchema =
  z.strictObject({
    action:
      z.literal('set_visibility'),

    editionId:
      uuidSchema,

    expectedPublishedRevisionId:
      nullableUuidSchema,

    expectedIsPublic:
      z.boolean(),

    isPublic:
      z.boolean(),
  })

/* ============================================================
 * SUPPORTED EDITORIAL MUTATIONS
 *
 * Strict discriminated union.
 *
 * Unexpected actions and unexpected top-level fields
 * are rejected before a database operation can execute.
 * ============================================================ */

const compositionMutationSchema =
  z.discriminatedUnion(
    'action',
    [
      createEditionSchema,

      getOrCreateWorkingRevisionSchema,

      updateMetadataSchema,

      mutatePagesSchema,

      mutateBlocksSchema,

      setMediaSchema,

      setReferenceSchema,

      validateReadinessSchema,

      transitionStatusSchema,

      publishRevisionSchema,

      setVisibilitySchema,
    ],
  )

type CompositionMutation =
  z.infer<
    typeof compositionMutationSchema
  >

/* ============================================================
 * RESPONSE HELPERS
 * ============================================================ */

function errorResponse(
  message: string,
  status: number,
) {
  return NextResponse.json(
    {
      error: message,
    },
    {
      status,

      headers:
        RESPONSE_HEADERS,
    },
  )
}

class EditorialRequestError extends Error {
  readonly status: number

  constructor(
    message: string,

    status: number,
  ) {
    super(message)

    this.name =
      'EditorialRequestError'

    this.status =
      status
  }
}

/* ============================================================
 * BOUNDED JSON BODY READER
 *
 * Editorial mutations are small structured JSON requests.
 *
 * Photographs and videos are uploaded directly through
 * the dedicated Storage upload workflow.
 *
 * Enforce the maximum request size on the actual body,
 * including requests without a Content-Length header.
 * ============================================================ */

async function readRequestJson(
  request: Request,
): Promise<unknown> {
  const contentType =
    request.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase()

  if (
    contentType !== 'application/json'
  ) {
    throw new EditorialRequestError(
      'An application/json request body is required.',
      415,
    )
  }

  const contentLength =
    request.headers.get(
      'content-length',
    )

  if (
    contentLength !== null &&
    Number(contentLength) >
      MAXIMUM_REQUEST_BYTES
  ) {
    throw new EditorialRequestError(
      'Editorial request is too large.',
      413,
    )
  }

  if (!request.body) {
    throw new EditorialRequestError(
      'An editorial request body is required.',
      400,
    )
  }

  const reader =
    request.body.getReader()

  const decoder =
    new TextDecoder(
      'utf-8',
      {
        fatal: true,
      },
    )

  let bytesRead = 0

  let body = ''

  try {
    while (true) {
      const {
        done,
        value,
      } = await reader.read()

      if (done) {
        break
      }

      bytesRead += value.byteLength

      if (
        bytesRead >
        MAXIMUM_REQUEST_BYTES
      ) {
        await reader.cancel().catch(
          () => undefined,
        )

        throw new EditorialRequestError(
          'Editorial request is too large.',
          413,
        )
      }

      body += decoder.decode(
        value,
        {
          stream: true,
        },
      )
    }

    body += decoder.decode()
  } catch (error) {
    if (
      error instanceof EditorialRequestError
    ) {
      throw error
    }

    throw new EditorialRequestError(
      'Unable to read editorial request body.',
      400,
    )
  } finally {
    reader.releaseLock()
  }

  try {
    return JSON.parse(body) as unknown
  } catch {
    throw new EditorialRequestError(
      'Invalid editorial JSON request.',
      400,
    )
  }
}

/* ============================================================
 * WORKING REVISION CONTEXT RESOLUTION
 * ============================================================ */

function getMutationContext(
  input: EditorialMutationContext,
): EditorialMutationContext {
  return {
    editionId:
      input.editionId,

    revisionId:
      input.revisionId,

    expectedEditVersion:
      input.expectedEditVersion,
  }
}

/* ============================================================
 * EXPLICIT SERVICE DISPATCH
 *
 * Each validated transport action maps to one existing
 * authorized composition service method.
 *
 * The client cannot supply a database function name or
 * arbitrary RPC parameters.
 * ============================================================ */

async function dispatchMutation(
  service: EditorialCompositionService,

  input: CompositionMutation,
): Promise<Record<string, unknown>> {
  switch (input.action) {
    case 'create_edition':
      return service.createEdition({
        edition_type:
          input.edition_type,

        title:
          input.title,

        subtitle:
          input.subtitle ?? null,

        description:
          input.description ?? null,

        city:
          input.city ?? null,

        theme_key:
          input.theme_key ?? null,
      })

    case 'get_or_create_working_revision':
      return service.getOrCreateWorkingRevision({
        editionId:
          input.editionId,

        expectedPublishedRevisionId:
          input.expectedPublishedRevisionId,
      })

    case 'update_metadata':
      return service.updateRevisionMetadata({
        context:
          getMutationContext(input),

        patch:
          input.patch,
      })

    case 'mutate_pages':
      return service.mutatePages({
        context:
          getMutationContext(input),

        operation:
          input.operation,

        pageId:
          input.pageId,

        payload:
          input.payload,
      })

    case 'mutate_blocks':
      return service.mutateBlocks({
        context:
          getMutationContext(input),

        pageId:
          input.pageId,

        operation:
          input.operation,

        blockId:
          input.blockId,

        payload:
          input.payload,
      })

    case 'set_media':
      return service.setRevisionMedia({
        context:
          getMutationContext(input),

        usageRole:
          input.usageRole,

        pageId:
          input.pageId,

        blockId:
          input.blockId,

        assetId:
          input.assetId,
      })

    case 'set_reference':
      return service.setRevisionReference({
        context:
          getMutationContext(input),

        pageId:
          input.pageId,

        blockId:
          input.blockId,

        referenceId:
          input.referenceId,

        referenceType:
          input.referenceType,

        targetId:
          input.targetId,
      })

    case 'validate_readiness':
      return service.validateRevisionReadiness({
        editionId:
          input.editionId,

        revisionId:
          input.revisionId,
      })

    case 'transition_status':
      return service.transitionRevisionStatus({
        context:
          getMutationContext(input),

        action:
          input.statusAction,
      })

    case 'publish_revision':
      return service.publishRevision({
        context:
          getMutationContext(input),

        expectedPublishedRevisionId:
          input.expectedPublishedRevisionId,

        expectedIsPublic:
          input.expectedIsPublic,
      })

    case 'set_visibility':
      return service.setPublicationVisibility({
        editionId:
          input.editionId,

        expectedPublishedRevisionId:
          input.expectedPublishedRevisionId,

        expectedIsPublic:
          input.expectedIsPublic,

        isPublic:
          input.isPublic,
      })
  }
}

/* ============================================================
 * APPROVED EDITORIAL VALIDATION MESSAGES
 *
 * Allow only explicitly recognized, administrator-facing
 * structural validation messages to leave the server.
 *
 * These messages match the existing revision readiness
 * validator established in Migration 013.
 *
 * Database details, constraint names, function internals
 * and unexpected database errors remain server-side.
 * ============================================================ */

const SAFE_EDITORIAL_MESSAGES =
  new Set<string>([
    'An editorial revision requires at least one page.',

    'Editorial page positions must form a contiguous sequence.',

    'Editorial block positions must form a contiguous sequence within each page.',

    'The editorial revision contains no substantive content.',

    'One or more editorial text blocks are empty or invalid.',

    'One or more rich-text blocks are empty.',

    'One or more author profile blocks are empty.',

    'One or more image or video blocks lack matching media.',

    'One or more attached media assets are not ready.',

    'One or more media placements are incompatible.',

    'One or more reference blocks lack a single matching reference.',

    'One or more editorial reference placements are incompatible.',

    'One or more referenced venues are unavailable.',

    'One or more referenced Collections are unavailable or not public.',
  ])

/* ============================================================
 * DATABASE ERROR TRANSLATION
 *
 * Existing composition service errors preserve internal
 * diagnostics for server-side investigation.
 *
 * The client receives only appropriate, sanitized
 * editorial responses.
 * ============================================================ */

function handleCompositionRpcError(
  error: EditorialCompositionRpcError,
) {
  console.error(
    '[venue-admin/editorial/composition] RPC failed:',
    {
      rpc:
        error.rpcName,

      code:
        error.code,

      message:
        error.databaseMessage,
    },
  )

  if (
    error.code === '55000' &&
    SAFE_EDITORIAL_MESSAGES.has(
      error.databaseMessage,
    )
  ) {
    return errorResponse(
      error.databaseMessage,
      409,
    )
  }

  switch (error.code) {
    case '22023':
    case '22P02':
    case '22001':
    case '23502':
      return errorResponse(
        'Invalid editorial operation or content. Check the supplied values.',
        400,
      )

    case '23503':
      return errorResponse(
        'A referenced editorial record is unavailable or cannot be modified.',
        409,
      )

    case '23505':
      return errorResponse(
        'The requested editorial change conflicts with existing content. Refresh the composition and try again.',
        409,
      )

    case '23514':
      return errorResponse(
        'The requested editorial change does not satisfy the required editorial rules.',
        409,
      )

    case '55000':
      return errorResponse(
        'This operation is unavailable in the Edition’s current state. Refresh the composition and check its revision status.',
        409,
      )

    case '40001':
    case '40P01':
    case '55P03':
      return errorResponse(
        'The editorial composition changed or is temporarily busy. Refresh the composition and try again.',
        409,
      )

    case '42501':
    case 'PGRST202':
      return errorResponse(
        'Editorial composition operations are currently unavailable.',
        503,
      )

    default:
      return errorResponse(
        'Could not complete the editorial operation.',
        500,
      )
  }
}

/* ============================================================
 * POST — AUTHENTICATED EDITORIAL MUTATION
 *
 * Request sequence:
 *
 * 1. Verify same-origin browser request.
 * 2. Authenticate administrator.
 * 3. Read bounded JSON body.
 * 4. Validate the explicit action contract.
 * 5. Execute the authorized composition service method.
 * 6. Return the mutation result.
 *
 * No direct editorial table writes occur within this route.
 * ============================================================ */

export async function POST(
  request: Request,
) {
  try {
    const origin =
      request.headers.get('origin')

    const requestOrigin =
      new URL(request.url).origin

    // This endpoint is intended for the authenticated,
    // same-origin administrative composer.
    if (
      !origin ||
      origin !== requestOrigin
    ) {
      return errorResponse(
        'Invalid request origin.',
        403,
      )
    }

    /* ======================================================
     * AUTHENTICATED ADMIN SERVICE
     *
     * The service establishes actor identity from the
     * existing venue-admin authentication mechanism.
     * ==================================================== */

    const authorization =
      await requireEditorialCompositionService()

    if (!authorization.ok) {
      return authorization.response
    }

    /* ======================================================
     * REQUEST VALIDATION
     * ==================================================== */

    const body =
      await readRequestJson(request)

    const parsed =
      compositionMutationSchema.safeParse(
        body,
      )

    if (!parsed.success) {
      return errorResponse(
        'Invalid editorial mutation request. Check the action and required fields.',
        400,
      )
    }

    /* ======================================================
     * AUTHORIZED MUTATION
     * ==================================================== */

    const result =
      await dispatchMutation(
        authorization.service,

        parsed.data,
      )

    return NextResponse.json(
      {
        result,
      },
      {
        headers:
          RESPONSE_HEADERS,
      },
    )
  } catch (error) {
    /* ======================================================
     * REQUEST-LEVEL INPUT ERRORS
     * ==================================================== */

    if (
      error instanceof EditorialRequestError
    ) {
      return errorResponse(
        error.message,
        error.status,
      )
    }

    /* ======================================================
     * EXISTING COMPOSITION SERVICE VALIDATION ERRORS
     * ==================================================== */

    if (
      error instanceof EditorialCompositionInputError
    ) {
      return errorResponse(
        error.message,
        400,
      )
    }

    /* ======================================================
     * DATABASE OPERATION ERRORS
     * ==================================================== */

    if (
      error instanceof EditorialCompositionRpcError
    ) {
      return handleCompositionRpcError(
        error,
      )
    }

    /* ======================================================
     * UNEXPECTED SERVER ERRORS
     * ==================================================== */

    console.error(
      '[venue-admin/editorial/composition] POST failed:',
      error,
    )

    return errorResponse(
      'Could not complete the editorial operation.',
      500,
    )
  }
}