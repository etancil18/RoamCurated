import 'server-only'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  validateEditorialDraft,
  type EditorialDraftInput,
} from '@/lib/editorial/draftValidation'

import type {
  EditorialJsonObject,
  EditorialMutationContext,
  EditorialRevisionMetadataPatch,
  EditorialPageOperation,
  EditorialBlockOperation,
  EditorialMediaType,
  EditorialMediaUsageRole,
  EditorialReferenceType,
  EditorialRevisionStatusAction,
} from '@/lib/editorial/compositionContracts'


/* ============================================================
 * ROAM EDITORIAL COMPOSITION
 *
 * Authorized server-side interface to the composable
 * editorial database functions.
 *
 * Database foundation: Migrations 008–016.
 *
 * This service is intentionally independent of the
 * existing legacy editorial administration routes.
 * ============================================================ */


/* ============================================================
 * SUPPORTED DATABASE OPERATIONS
 * ============================================================ */

type EditorialCompositionRpcName =
  | 'roam_editorial_create_composable_edition'
  | 'roam_editorial_get_or_create_working_revision'
  | 'roam_editorial_update_revision_metadata'
  | 'roam_editorial_mutate_pages'
  | 'roam_editorial_mutate_blocks'
  | 'roam_editorial_set_revision_media'
  | 'roam_editorial_set_revision_reference'
  | 'roam_editorial_validate_revision_readiness'
  | 'roam_editorial_transition_revision_status'
  | 'roam_editorial_publish_revision'
  | 'roam_editorial_set_composable_visibility'
  | 'roam_editorial_register_media_asset'


/* ============================================================
 * SERVICE ERRORS
 *
 * Database diagnostics remain server-side.
 * Public API routes will translate these errors into
 * appropriate and sanitized HTTP responses.
 * ============================================================ */

export class EditorialCompositionRpcError extends Error {
  readonly code: string

  readonly rpcName: EditorialCompositionRpcName

  readonly databaseMessage: string

  constructor({
    rpcName,
    code,
    databaseMessage,
  }: {
    rpcName: EditorialCompositionRpcName
    code: string
    databaseMessage: string
  }) {
    super('Editorial composition operation failed.')

    this.name = 'EditorialCompositionRpcError'

    this.rpcName = rpcName

    this.code = code

    this.databaseMessage = databaseMessage
  }
}


export class EditorialCompositionInputError extends Error {
  constructor(message: string) {
    super(message)

    this.name = 'EditorialCompositionInputError'
  }
}


/* ============================================================
 * PRIVATE DATABASE RPC EXECUTOR
 *
 * Only explicitly supported editorial RPC functions
 * can be called through this module.
 *
 * No database access is exposed directly to the client.
 * ============================================================ */

async function callCompositionRpc(
  rpcName: EditorialCompositionRpcName,

  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const {
    data,
    error,
  } = await supabaseAdmin.rpc(
    rpcName,
    args,
  )

  if (error) {
    throw new EditorialCompositionRpcError({
      rpcName,

      code: error.code ?? 'unknown',

      databaseMessage:
        error.message ??
        'Unknown database error.',
    })
  }

  const result: unknown = data

  if (
    result === null ||

    typeof result !== 'object' ||

    Array.isArray(result)
  ) {
    throw new EditorialCompositionRpcError({
      rpcName,

      code: 'invalid_rpc_response',

      databaseMessage:
        'Expected a JSON object from the editorial database function.',
    })
  }

  return result as Record<string, unknown>
}


/* ============================================================
 * REVISION VERSION VALIDATION
 *
 * PostgreSQL stores edit_version as bigint.
 *
 * Reject values that JavaScript cannot represent
 * as safe integers before sending a mutation.
 * ============================================================ */

function validateExpectedEditVersion(
  value: number,
): number {
  if (
    !Number.isSafeInteger(value) ||

    value < 0
  ) {
    throw new EditorialCompositionInputError(
      'A valid expected edit version is required.',
    )
  }

  return value
}


/* ============================================================
 * PRIVATE AUTHORIZED SERVICE FACTORY
 *
 * The actor ID is established by requireVenueAdmin().
 * It is not accepted from API request bodies.
 * ============================================================ */

function createAuthorizedCompositionService(
  actorId: string,
) {

  /* ========================================================
   * SHARED WORKING REVISION MUTATION PARAMETERS
   * ====================================================== */

  function mutationParameters(
    context: EditorialMutationContext,
  ) {
    return {
      p_edition_id:
        context.editionId,

      p_revision_id:
        context.revisionId,

      p_actor_id:
        actorId,

      p_expected_edit_version:
        validateExpectedEditVersion(
          context.expectedEditVersion,
        ),
    }
  }


  return {

    /* ======================================================
     * CREATE COMPOSABLE EDITION
     *
     * Migration 008
     * ==================================================== */

    async createEdition(
      input: EditorialDraftInput,
    ) {
      const validation =
        validateEditorialDraft(
          input,
          'create',
        )

      if (!validation.ok) {
        throw new EditorialCompositionInputError(
          validation.error,
        )
      }

      const {
        edition_type,
        title,
        subtitle,
        description,
        city,
        theme_key,
      } = validation.data

      if (!edition_type || !title) {
        throw new EditorialCompositionInputError(
          'Edition type and title are required.',
        )
      }

      return callCompositionRpc(
        'roam_editorial_create_composable_edition',

        {
          p_actor_id:
            actorId,

          p_edition_type:
            edition_type,

          p_title:
            title,

          p_subtitle:
            subtitle ?? null,

          p_description:
            description ?? null,

          p_city:
            city ?? null,

          p_theme_key:
            theme_key ?? null,
        },
      )
    },


    /* ======================================================
     * GET OR CREATE WORKING REVISION
     *
     * Migration 008
     * ==================================================== */

    async getOrCreateWorkingRevision({
      editionId,

      expectedPublishedRevisionId,
    }: {
      editionId: string

      expectedPublishedRevisionId:
        string | null
    }) {
      return callCompositionRpc(
        'roam_editorial_get_or_create_working_revision',

        {
          p_edition_id:
            editionId,

          p_actor_id:
            actorId,

          p_expected_published_revision_id:
            expectedPublishedRevisionId,
        },
      )
    },


    /* ======================================================
     * UPDATE REVISION METADATA
     *
     * Migration 009
     * ==================================================== */

    async updateRevisionMetadata({
      context,

      patch,
    }: {
      context: EditorialMutationContext

      patch: EditorialRevisionMetadataPatch
    }) {
      return callCompositionRpc(
        'roam_editorial_update_revision_metadata',

        {
          ...mutationParameters(context),

          p_patch:
            patch,
        },
      )
    },


    /* ======================================================
     * PAGE COMPOSITION MUTATIONS
     *
     * Migration 010
     *
     * Supported:
     * - Create
     * - Update
     * - Reorder
     * - Delete
     * ==================================================== */

    async mutatePages({
      context,

      operation,

      pageId,

      payload,
    }: {
      context: EditorialMutationContext

      operation: EditorialPageOperation

      pageId: string | null

      payload: EditorialJsonObject
    }) {
      return callCompositionRpc(
        'roam_editorial_mutate_pages',

        {
          ...mutationParameters(context),

          p_operation:
            operation,

          p_page_id:
            pageId,

          p_payload:
            payload,
        },
      )
    },


    /* ======================================================
     * BLOCK COMPOSITION MUTATIONS
     *
     * Migration 011
     *
     * Supported:
     * - Create
     * - Update
     * - Reorder
     * - Move
     * - Delete
     * ==================================================== */

    async mutateBlocks({
      context,

      pageId,

      operation,

      blockId,

      payload,
    }: {
      context: EditorialMutationContext

      pageId: string

      operation: EditorialBlockOperation

      blockId: string | null

      payload: EditorialJsonObject
    }) {
      return callCompositionRpc(
        'roam_editorial_mutate_blocks',

        {
          ...mutationParameters(context),

          p_page_id:
            pageId,

          p_operation:
            operation,

          p_block_id:
            blockId,

          p_payload:
            payload,
        },
      )
    },


    /* ======================================================
     * MEDIA ASSOCIATIONS
     *
     * Migration 012
     * ==================================================== */

    async setRevisionMedia({
      context,

      usageRole,

      pageId,

      blockId,

      assetId,
    }: {
      context: EditorialMutationContext

      usageRole: EditorialMediaUsageRole

      pageId: string | null

      blockId: string | null

      assetId: string | null
    }) {
      return callCompositionRpc(
        'roam_editorial_set_revision_media',

        {
          ...mutationParameters(context),

          p_usage_role:
            usageRole,

          p_page_id:
            pageId,

          p_block_id:
            blockId,

          p_asset_id:
            assetId,
        },
      )
    },


    /* ======================================================
     * EDITORIAL REFERENCES
     *
     * Migration 012
     * ==================================================== */

    async setRevisionReference({
      context,

      pageId,

      blockId,

      referenceId,

      referenceType,

      targetId,
    }: {
      context: EditorialMutationContext

      pageId: string

      blockId: string | null

      referenceId: string | null

      referenceType:
        EditorialReferenceType | null

      targetId: string | null
    }) {
      return callCompositionRpc(
        'roam_editorial_set_revision_reference',

        {
          ...mutationParameters(context),

          p_page_id:
            pageId,

          p_block_id:
            blockId,

          p_reference_id:
            referenceId,

          p_reference_type:
            referenceType,

          p_target_id:
            targetId,
        },
      )
    },


    /* ======================================================
     * VALIDATE REVISION READINESS
     *
     * Migration 013
     * ==================================================== */

    async validateRevisionReadiness({
      editionId,

      revisionId,
    }: {
      editionId: string

      revisionId: string
    }) {
      const result = await callCompositionRpc(
        'roam_editorial_validate_revision_readiness',

        {
          p_edition_id:
            editionId,

          p_revision_id:
            revisionId,
        },
      )

      if (result.structurally_ready !== true) {
        throw new EditorialCompositionRpcError({
          rpcName:
            'roam_editorial_validate_revision_readiness',

          code:
            'invalid_readiness_response',

          databaseMessage:
            'The expected structural readiness result was not returned.',
        })
      }

      return result
    },


    /* ======================================================
     * REVISION APPROVAL WORKFLOW
     *
     * Migration 013
     * ==================================================== */

    async transitionRevisionStatus({
      context,

      action,
    }: {
      context: EditorialMutationContext

      action: EditorialRevisionStatusAction
    }) {
      return callCompositionRpc(
        'roam_editorial_transition_revision_status',

        {
          ...mutationParameters(context),

          p_action:
            action,
        },
      )
    },


    /* ======================================================
     * ATOMIC REVISION PUBLICATION
     *
     * Migration 014
     * ==================================================== */

    async publishRevision({
      context,

      expectedPublishedRevisionId,

      expectedIsPublic,
    }: {
      context: EditorialMutationContext

      expectedPublishedRevisionId:
        string | null

      expectedIsPublic: boolean
    }) {
      return callCompositionRpc(
        'roam_editorial_publish_revision',

        {
          ...mutationParameters(context),

          p_expected_published_revision_id:
            expectedPublishedRevisionId,

          p_expected_is_public:
            expectedIsPublic,
        },
      )
    },


    /* ======================================================
     * EDITION PUBLICATION VISIBILITY
     *
     * Migration 014
     * ==================================================== */

    async setPublicationVisibility({
      editionId,

      expectedPublishedRevisionId,

      expectedIsPublic,

      isPublic,
    }: {
      editionId: string

      expectedPublishedRevisionId:
        string | null

      expectedIsPublic: boolean

      isPublic: boolean
    }) {
      return callCompositionRpc(
        'roam_editorial_set_composable_visibility',

        {
          p_edition_id:
            editionId,

          p_actor_id:
            actorId,

          p_expected_published_revision_id:
            expectedPublishedRevisionId,

          p_expected_is_public:
            expectedIsPublic,

          p_is_public:
            isPublic,
        },
      )
    },


    /* ======================================================
     * REGISTER MEDIA ASSET
     *
     * Migration 016
     *
     * Establishes a pending upload.
     *
     * Does not upload files or mark media ready.
     * Those operations belong to the forthcoming trusted
     * media processing service.
     * ==================================================== */

    async registerMediaAsset({
      context,

      mediaType,
    }: {
      context: EditorialMutationContext

      mediaType: EditorialMediaType
    }) {
      return callCompositionRpc(
        'roam_editorial_register_media_asset',

        {
          ...mutationParameters(context),

          p_media_type:
            mediaType,
        },
      )
    },

  }
}


/* ============================================================
 * AUTHORIZED COMPOSITION SERVICE TYPE
 * ============================================================ */

export type EditorialCompositionService =
  ReturnType<
    typeof createAuthorizedCompositionService
  >


/* ============================================================
 * AUTHENTICATED ADMIN SERVICE ENTRY POINT
 *
 * All callers must obtain their service through this
 * function.
 *
 * Unauthorized callers never receive a composition
 * service instance.
 * ============================================================ */

export async function requireEditorialCompositionService() {
  const auth = await requireVenueAdmin()

  if (!auth.ok) {
    return {
      ok: false as const,

      response:
        auth.response,
    }
  }

  return {
    ok: true as const,

    user:
      auth.user,

    service:
      createAuthorizedCompositionService(
        auth.user.id,
      ),
  }
}