import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  SIGNATURE_PLACES_MAX_COUNT,
  SIGNATURE_PLACE_PROMPT_KEYS,
  SIGNATURE_PLACE_PROMPTS,
  getSignaturePlacePromptLabel,
  isSignaturePlacePromptKey,
} from './constants'

import {
  signaturePlaceSelectionSchema,
  signaturePlaceVenueIdSchema,
  signaturePlacesSaveSchema,
  validateSignaturePlacesSaveInput,
} from './schemas'

import type {
  SignaturePlaceSelectionInput,
} from './types'

/* =========================================================
 * Fixtures
 * ======================================================= */

const VENUE_IDS = [
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
] as const

const VALID_SELECTIONS:
  SignaturePlaceSelectionInput[] = [
    {
      venue_id: VENUE_IDS[0],

      prompt_key:
        'my_default_answer',
    },
    {
      venue_id: VENUE_IDS[1],

      prompt_key:
        'somewhere_that_feeds_my_curiosity',
    },
    {
      venue_id: VENUE_IDS[2],

      prompt_key:
        'where_i_lose_track_of_time',
    },
    {
      venue_id: VENUE_IDS[3],

      prompt_key:
        'somewhere_id_take_you',
    },
  ]

/* =========================================================
 * Configuration
 * ======================================================= */

describe(
  'Signature places configuration',
  () => {
    it(
      'enforces a maximum of four selections',
      () => {
        expect(
          SIGNATURE_PLACES_MAX_COUNT
        ).toBe(4)
      }
    )

    it(
      'provides exactly 35 predefined prompts',
      () => {
        expect(
          SIGNATURE_PLACE_PROMPT_KEYS
        ).toHaveLength(35)

        expect(
          SIGNATURE_PLACE_PROMPTS
        ).toHaveLength(35)
      }
    )

    it(
      'provides unique prompt keys',
      () => {
        expect(
          new Set(
            SIGNATURE_PLACE_PROMPT_KEYS
          ).size
        ).toBe(
          SIGNATURE_PLACE_PROMPT_KEYS.length
        )
      }
    )

    it(
      'provides a non-empty label for every prompt',
      () => {
        for (
          const prompt of
          SIGNATURE_PLACE_PROMPTS
        ) {
          expect(
            prompt.label.trim().length
          ).toBeGreaterThan(0)
        }
      }
    )

    it(
      'resolves prompt labels correctly',
      () => {
        expect(
          getSignaturePlacePromptLabel(
            'my_default_answer'
          )
        ).toBe(
          'My default answer'
        )
      }
    )

    it(
      'recognizes approved prompt keys',
      () => {
        expect(
          isSignaturePlacePromptKey(
            'my_default_answer'
          )
        ).toBe(true)
      }
    )

    it(
      'rejects unknown prompt keys',
      () => {
        expect(
          isSignaturePlacePromptKey(
            'unknown_prompt'
          )
        ).toBe(false)
      }
    )

    it(
      'rejects inherited object properties as prompt keys',
      () => {
        expect(
          isSignaturePlacePromptKey(
            'toString'
          )
        ).toBe(false)

        expect(
          isSignaturePlacePromptKey(
            '__proto__'
          )
        ).toBe(false)
      }
    )
  }
)

/* =========================================================
 * Venue identity
 * ======================================================= */

describe(
  'signaturePlaceVenueIdSchema',
  () => {
    it(
      'accepts a canonical venue UUID',
      () => {
        expect(
          signaturePlaceVenueIdSchema
            .safeParse(
              VENUE_IDS[0]
            ).success
        ).toBe(true)
      }
    )

    it(
      'normalizes uppercase UUIDs',
      () => {
        expect(
          signaturePlaceVenueIdSchema.parse(
            VENUE_IDS[0].toUpperCase()
          )
        ).toBe(
          VENUE_IDS[0]
        )
      }
    )

    it.each([
      '',
      'not-a-uuid',
      '00000000-0000-0000-0000-000000000000',
      null,
      undefined,
      123,
    ])(
      'rejects invalid venue identifier %p',
      (value) => {
        expect(
          signaturePlaceVenueIdSchema
            .safeParse(
              value
            ).success
        ).toBe(false)
      }
    )
  }
)

/* =========================================================
 * Individual selections
 * ======================================================= */

describe(
  'signaturePlaceSelectionSchema',
  () => {
    it(
      'accepts a valid venue and prompt',
      () => {
        expect(
          signaturePlaceSelectionSchema
            .safeParse(
              VALID_SELECTIONS[0]
            ).success
        ).toBe(true)
      }
    )

    it(
      'rejects an unknown prompt',
      () => {
        expect(
          signaturePlaceSelectionSchema
            .safeParse({
              venue_id:
                VENUE_IDS[0],

              prompt_key:
                'unknown_prompt',
            }).success
        ).toBe(false)
      }
    )

    it(
      'rejects a missing prompt',
      () => {
        expect(
          signaturePlaceSelectionSchema
            .safeParse({
              venue_id:
                VENUE_IDS[0],
            }).success
        ).toBe(false)
      }
    )

    it(
      'rejects a missing venue identifier',
      () => {
        expect(
          signaturePlaceSelectionSchema
            .safeParse({
              prompt_key:
                'my_default_answer',
            }).success
        ).toBe(false)
      }
    )

    it.each([
      'user_id',
      'position',
      'cover',
      'name',
      'city',
      'is_public',
      'creator_mode_enabled',
    ])(
      'rejects unauthorized field %s',
      (field) => {
        expect(
          signaturePlaceSelectionSchema
            .safeParse({
              ...VALID_SELECTIONS[0],

              [field]:
                'unauthorized',
            }).success
        ).toBe(false)
      }
    )
  }
)

/* =========================================================
 * Complete settings payload
 * ======================================================= */

describe(
  'signaturePlacesSaveSchema',
  () => {
    it(
      'accepts an empty array to clear selections',
      () => {
        expect(
          signaturePlacesSaveSchema.parse(
            []
          )
        ).toEqual([])
      }
    )

    it.each([
      1,
      2,
      3,
      4,
    ])(
      'accepts %i valid selections',
      (count) => {
        const result =
          signaturePlacesSaveSchema
            .safeParse(
              VALID_SELECTIONS.slice(
                0,
                count
              )
            )

        expect(
          result.success
        ).toBe(true)
      }
    )

    it(
      'preserves selection order',
      () => {
        const reversed = [
          ...VALID_SELECTIONS,
        ].reverse()

        expect(
          signaturePlacesSaveSchema.parse(
            reversed
          )
        ).toEqual(reversed)
      }
    )

    it(
      'rejects more than four selections',
      () => {
        const result =
          signaturePlacesSaveSchema
            .safeParse([
              ...VALID_SELECTIONS,

              {
                venue_id:
                  VENUE_IDS[4],

                prompt_key:
                  'my_morning_ritual',
              },
            ])

        expect(
          result.success
        ).toBe(false)
      }
    )

    it(
      'rejects duplicate venues',
      () => {
        const result =
          signaturePlacesSaveSchema
            .safeParse([
              VALID_SELECTIONS[0],

              {
                venue_id:
                  VALID_SELECTIONS[0]
                    .venue_id,

                prompt_key:
                  'my_morning_ritual',
              },
            ])

        expect(
          result.success
        ).toBe(false)

        if (result.success) {
          throw new Error(
            'Expected validation failure.'
          )
        }

        expect(
          result.error.issues
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: [
                1,
                'venue_id',
              ],

              message:
                'The same venue cannot be selected twice.',
            }),
          ])
        )
      }
    )

    it(
      'rejects duplicate venues regardless of UUID casing',
      () => {
        const result =
          signaturePlacesSaveSchema
            .safeParse([
              VALID_SELECTIONS[0],

              {
                venue_id:
                  VENUE_IDS[0]
                    .toUpperCase(),

                prompt_key:
                  'my_morning_ritual',
              },
            ])

        expect(
          result.success
        ).toBe(false)
      }
    )

    it(
      'rejects duplicate prompts',
      () => {
        const result =
          signaturePlacesSaveSchema
            .safeParse([
              VALID_SELECTIONS[0],

              {
                venue_id:
                  VENUE_IDS[1],

                prompt_key:
                  VALID_SELECTIONS[0]
                    .prompt_key,
              },
            ])

        expect(
          result.success
        ).toBe(false)

        if (result.success) {
          throw new Error(
            'Expected validation failure.'
          )
        }

        expect(
          result.error.issues
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              path: [
                1,
                'prompt_key',
              ],

              message:
                'The same prompt cannot be selected twice.',
            }),
          ])
        )
      }
    )

    it.each([
      null,
      undefined,
      {},
      '',
      123,
    ])(
      'rejects non-array payload %p',
      (value) => {
        expect(
          signaturePlacesSaveSchema
            .safeParse(
              value
            ).success
        ).toBe(false)
      }
    )
  }
)

/* =========================================================
 * Validation helper
 * ======================================================= */

describe(
  'validateSignaturePlacesSaveInput',
  () => {
    it(
      'returns normalized selections for valid input',
      () => {
        const result =
          validateSignaturePlacesSaveInput(
            VALID_SELECTIONS
          )

        expect(
          result
        ).toEqual({
          success: true,

          data:
            VALID_SELECTIONS,
        })
      }
    )

    it(
      'accepts clearing all signature places',
      () => {
        expect(
          validateSignaturePlacesSaveInput(
            []
          )
        ).toEqual({
          success: true,

          data: [],
        })
      }
    )

    it(
      'returns a user-facing error for invalid input',
      () => {
        expect(
          validateSignaturePlacesSaveInput(
            [
              {
                venue_id:
                  'invalid-id',

                prompt_key:
                  'my_default_answer',
              },
            ]
          )
        ).toEqual({
          success: false,

          error:
            'Invalid venue identifier.',
        })
      }
    )
  }
)