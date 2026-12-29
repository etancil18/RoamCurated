import { z } from 'zod'

import {
  SIGNATURE_PLACES_MAX_COUNT,
  SIGNATURE_PLACE_PROMPT_KEYS,
  SIGNATURE_PLACE_VENUE_ID_PATTERN,
} from './constants'

import type {
  SignaturePlaceSelectionInput,
  SignaturePlacesSaveInput,
} from './types'

/* =========================================================
 * Primitive schemas
 * ======================================================= */

/**
 * Canonical venue identifiers.
 *
 * Uses the same UUID version and variant requirements
 * as the existing Explore eligibility evaluator.
 *
 * Normalization makes duplicate UUID checks
 * case-insensitive.
 */

export const signaturePlaceVenueIdSchema =
  z
    .string()
    .regex(
      SIGNATURE_PLACE_VENUE_ID_PATTERN,
      'Invalid venue identifier.'
    )
    .transform(
      (value) => value.toLowerCase()
    )

export const signaturePlacePromptKeySchema =
  z.enum(
    SIGNATURE_PLACE_PROMPT_KEYS
  )

/* =========================================================
 * Individual selection
 *
 * Deliberately rejects user_id, position, cover images,
 * venue names and other client-supplied metadata.
 * ======================================================= */

export const signaturePlaceSelectionSchema =
  z
    .object({
      venue_id:
        signaturePlaceVenueIdSchema,

      prompt_key:
        signaturePlacePromptKeySchema,
    })
    .strict()

/* =========================================================
 * Complete ordered save payload
 *
 * Valid selection counts: zero through four.
 *
 * An empty array clears all saved selections.
 * ======================================================= */

export const signaturePlacesSaveSchema =
  z
    .array(
      signaturePlaceSelectionSchema
    )
    .max(
      SIGNATURE_PLACES_MAX_COUNT,

      `Select no more than ${SIGNATURE_PLACES_MAX_COUNT} places.`
    )
    .superRefine(
      (selections, context) => {
        const seenVenueIds =
          new Set<string>()

        const seenPromptKeys =
          new Set<string>()

        selections.forEach(
          (selection, index) => {
            if (
              seenVenueIds.has(
                selection.venue_id
              )
            ) {
              context.addIssue({
                code:
                  z.ZodIssueCode.custom,

                path: [
                  index,
                  'venue_id',
                ],

                message:
                  'The same venue cannot be selected twice.',
              })
            } else {
              seenVenueIds.add(
                selection.venue_id
              )
            }

            if (
              seenPromptKeys.has(
                selection.prompt_key
              )
            ) {
              context.addIssue({
                code:
                  z.ZodIssueCode.custom,

                path: [
                  index,
                  'prompt_key',
                ],

                message:
                  'The same prompt cannot be selected twice.',
              })
            } else {
              seenPromptKeys.add(
                selection.prompt_key
              )
            }
          }
        )
      }
    )

/* =========================================================
 * Compile-time schema contracts
 * ======================================================= */

export type SignaturePlaceSelectionSchemaOutput =
  z.output<
    typeof signaturePlaceSelectionSchema
  >

export type SignaturePlacesSaveSchemaOutput =
  z.output<
    typeof signaturePlacesSaveSchema
  >

/* =========================================================
 * Validation result
 * ======================================================= */

export type SignaturePlacesValidationResult =
  | {
      success: true

      data: SignaturePlacesSaveInput
    }
  | {
      success: false

      error: string
    }

/* =========================================================
 * Public validation helper
 * ======================================================= */

export function validateSignaturePlacesSaveInput(
  input: unknown
): SignaturePlacesValidationResult {
  const result =
    signaturePlacesSaveSchema.safeParse(
      input
    )

  if (!result.success) {
    return {
      success: false,

      error:
        result.error.issues[0]?.message ??
        'Your selected places are invalid.',
    }
  }

  const data: SignaturePlaceSelectionInput[] =
    result.data

  return {
    success: true,

    data,
  }
}