import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  creatorSettingsSchema,
  flattenCreatorSchemaError,
  getFirstCreatorSchemaError,
} from './schemas'

import type {
  CreatorSettingsInput,
} from './types'

const VALID_SOCIAL_LINK_ID =
  '11111111-1111-4111-8111-111111111111'

function createValidCreatorSettings(
  overrides: Partial<CreatorSettingsInput> = {}
): CreatorSettingsInput {
  return {
    creatorModeEnabled: true,
    showPublicExplorationMap: false,

    creatorHeadline:
      'Atlanta food and lifestyle creator',

    creatorBio:
      'I create local food, hospitality, and lifestyle content.',

    primaryCity:
      'Atlanta',

    availableForTravel: true,
    acceptingCollaborations: true,

    publicEmail:
      'creator@example.com',

    socialLinks: [
      {
        id: VALID_SOCIAL_LINK_ID,
        platform: 'instagram',
        url:
          'https://www.instagram.com/roamcreator',
        handle: 'roamcreator',
        sort_order: 0,
        is_public: true,
      },
    ],

    collaborationTagIds: [1],

    ...overrides,
  }
}

describe(
  'creatorSettingsSchema',
  () => {
    describe(
      'public exploration map visibility',
      () => {
        it(
          'accepts Creator Mode enabled with the public exploration map disabled',
          () => {
            const input =
              createValidCreatorSettings({
                creatorModeEnabled:
                  true,

                showPublicExplorationMap:
                  false,
              })

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .creatorModeEnabled
            ).toBe(true)

            expect(
              result.data
                .showPublicExplorationMap
            ).toBe(false)
          }
        )

        it(
          'accepts Creator Mode enabled with the public exploration map enabled',
          () => {
            const input =
              createValidCreatorSettings({
                creatorModeEnabled:
                  true,

                showPublicExplorationMap:
                  true,
              })

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .creatorModeEnabled
            ).toBe(true)

            expect(
              result.data
                .showPublicExplorationMap
            ).toBe(true)
          }
        )

        it(
          'accepts Creator Mode disabled with the public exploration map disabled',
          () => {
            const input =
              createValidCreatorSettings({
                creatorModeEnabled:
                  false,

                showPublicExplorationMap:
                  false,

                creatorHeadline:
                  null,

                socialLinks: [],

                collaborationTagIds:
                  [],
              })

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .creatorModeEnabled
            ).toBe(false)

            expect(
              result.data
                .showPublicExplorationMap
            ).toBe(false)
          }
        )

        it(
          'rejects the public exploration map when Creator Mode is disabled',
          () => {
            const input =
              createValidCreatorSettings({
                creatorModeEnabled:
                  false,

                showPublicExplorationMap:
                  true,

                creatorHeadline:
                  null,

                socialLinks: [],

                collaborationTagIds:
                  [],
              })

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors
                .showPublicExplorationMap
            ).toEqual([
              'Enable Creator Mode before publishing your exploration map.',
            ])

            expect(
              flattened.fieldErrors
                .creatorHeadline
            ).toBeUndefined()

            expect(
              flattened.fieldErrors
                .socialLinks
            ).toBeUndefined()

            expect(
              flattened.fieldErrors
                .collaborationTagIds
            ).toBeUndefined()
          }
        )
      }
    )

    describe(
      'public exploration map boolean normalization',
      () => {
        it.each([
          ['true', true],
          ['1', true],
          ['on', true],
          ['yes', true],
          [1, true],
          ['false', false],
          ['0', false],
          ['off', false],
          ['no', false],
          [0, false],
        ])(
          'normalizes showPublicExplorationMap value %p to %p',
          (
            rawValue,
            expectedValue
          ) => {
            const input = {
              ...createValidCreatorSettings(),

              showPublicExplorationMap:
                rawValue,
            }

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .showPublicExplorationMap
            ).toBe(expectedValue)
          }
        )

        it(
          'rejects a missing public exploration map setting',
          () => {
            const input = {
              ...createValidCreatorSettings(),
            } as Record<
              string,
              unknown
            >

            delete input
              .showPublicExplorationMap

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors
                .showPublicExplorationMap
            ).toBeDefined()
          }
        )

        it.each([
          null,
          undefined,
          'invalid',
          2,
          -1,
          {},
          [],
        ])(
          'rejects invalid showPublicExplorationMap value %p',
          (rawValue) => {
            const input = {
              ...createValidCreatorSettings(),

              showPublicExplorationMap:
                rawValue,
            }

            const result =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors
                .showPublicExplorationMap
            ).toBeDefined()
          }
        )
      }
    )

    describe(
      'Creator Mode requirements',
      () => {
        it(
          'still requires a headline when Creator Mode is enabled',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  creatorHeadline:
                    null,
                })
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors
                .creatorHeadline
            ).toEqual([
              'Add a creator headline before enabling Creator Mode.',
            ])
          }
        )

        /*
         * Creator participation and social link independence.
         *
         * An established external social media presence is
         * not required to activate Creator Mode.
         *
         * The complete settings payload and existing
         * validation contracts remain intact.
         */

        it(
          'accepts Creator Mode enabled without any social links',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  creatorModeEnabled:
                    true,

                  showPublicExplorationMap:
                    false,

                  socialLinks: [],
                })
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .creatorModeEnabled
            ).toBe(true)

            expect(
              result.data
                .socialLinks
            ).toEqual([])

            expect(
              result.data
                .showPublicExplorationMap
            ).toBe(false)
          }
        )

        it(
          'accepts Creator Mode enabled with exclusively private social links',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  socialLinks: [
                    {
                      id:
                        VALID_SOCIAL_LINK_ID,

                      platform:
                        'instagram',

                      url:
                        'https://www.instagram.com/roamcreator',

                      handle:
                        'roamcreator',

                      sort_order:
                        0,

                      is_public:
                        false,
                    },
                  ],
                })
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .creatorModeEnabled
            ).toBe(true)

            expect(
              result.data
                .socialLinks
            ).toHaveLength(1)

            expect(
              result.data
                .socialLinks[0]
            ).toMatchObject({
              id:
                VALID_SOCIAL_LINK_ID,

              platform:
                'instagram',

              url:
                'https://www.instagram.com/roamcreator',

              handle:
                'roamcreator',

              sort_order:
                0,

              is_public:
                false,
            })

            expect(
              result.data.socialLinks.filter(
                (link) =>
                  link.is_public
              )
            ).toHaveLength(0)
          }
        )

        it(
          'accepts Creator Mode activation with only the remaining required creator fields completed',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  creatorModeEnabled:
                    true,

                  showPublicExplorationMap:
                    false,

                  creatorHeadline:
                    'Exploring Atlanta through food and culture',

                  creatorBio:
                    null,

                  primaryCity:
                    null,

                  availableForTravel:
                    false,

                  acceptingCollaborations:
                    false,

                  publicEmail:
                    null,

                  socialLinks: [],

                  collaborationTagIds:
                    [1],
                })
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
            ).toMatchObject({
              creatorModeEnabled:
                true,

              showPublicExplorationMap:
                false,

              creatorHeadline:
                'Exploring Atlanta through food and culture',

              creatorBio:
                null,

              primaryCity:
                null,

              availableForTravel:
                false,

              acceptingCollaborations:
                false,

              publicEmail:
                null,

              socialLinks: [],

              collaborationTagIds:
                [1],
            })
          }
        )

        it(
          'continues to reject invalid social links when optionally supplied',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  socialLinks: [
                    {
                      id:
                        VALID_SOCIAL_LINK_ID,

                      platform:
                        'instagram',

                      url:
                        'not-a-valid-url',

                      handle:
                        'roamcreator',

                      sort_order:
                        0,

                      is_public:
                        false,
                    },
                  ],
                })
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors[
                'socialLinks.0.url'
              ]
            ).toBeDefined()
          }
        )

        it(
          'still requires at least one collaboration tag when Creator Mode is enabled',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  collaborationTagIds:
                    [],
                })
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.fieldErrors
                .collaborationTagIds
            ).toEqual([
              'Select at least one collaboration tag before enabling Creator Mode.',
            ])
          }
        )

        it(
          'does not require creator publication fields when Creator Mode is disabled',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  creatorModeEnabled:
                    false,

                  showPublicExplorationMap:
                    false,

                  creatorHeadline:
                    null,

                  socialLinks: [],

                  collaborationTagIds:
                    [],
                })
              )

            expect(
              result.success
            ).toBe(true)
          }
        )
      }
    )

    describe(
      'strict input handling',
      () => {
        it(
          'rejects unknown top-level settings fields',
          () => {
            const result =
              creatorSettingsSchema.safeParse({
                ...createValidCreatorSettings(),

                unexpectedField:
                  'should not be accepted',
              })

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            expect(
              result.error.issues.some(
                (issue) =>
                  issue.code ===
                  'unrecognized_keys'
              )
            ).toBe(true)
          }
        )

        /*
         * Optional social links do not convert the complete
         * settings contract into a partial-update contract.
         *
         * An explicit empty array represents the absence
         * of social links.
         */

        it(
          'rejects a missing social links array while permitting an empty array',
          () => {
            const input = {
              ...createValidCreatorSettings({
                socialLinks: [],
              }),
            } as Record<
              string,
              unknown
            >

            const emptyArrayResult =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              emptyArrayResult.success
            ).toBe(true)

            delete input.socialLinks

            const missingArrayResult =
              creatorSettingsSchema.safeParse(
                input
              )

            expect(
              missingArrayResult.success
            ).toBe(false)

            if (missingArrayResult.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                missingArrayResult.error
              )

            expect(
              flattened.fieldErrors
                .socialLinks
            ).toBeDefined()
          }
        )

        it(
          'deduplicates collaboration tag identifiers',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  collaborationTagIds: [
                    1,
                    1,
                    2,
                    2,
                  ],
                })
              )

            expect(
              result.success
            ).toBe(true)

            if (!result.success) {
              throw new Error(
                JSON.stringify(
                  result.error.flatten()
                )
              )
            }

            expect(
              result.data
                .collaborationTagIds
            ).toEqual([
              1,
              2,
            ])
          }
        )
      }
    )

    describe(
      'schema error helpers',
      () => {
        it(
          'returns the first schema error message',
          () => {
            const result =
              creatorSettingsSchema.safeParse(
                createValidCreatorSettings({
                  creatorModeEnabled:
                    false,

                  showPublicExplorationMap:
                    true,

                  creatorHeadline:
                    null,

                  socialLinks: [],

                  collaborationTagIds:
                    [],
                })
              )

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            expect(
              getFirstCreatorSchemaError(
                result.error
              )
            ).toBe(
              'Enable Creator Mode before publishing your exploration map.'
            )
          }
        )

        it(
          'flattens field errors without duplicate messages',
          () => {
            const result =
              creatorSettingsSchema.safeParse({
                ...createValidCreatorSettings(),

                socialLinks: [
                  {
                    id:
                      '11111111-1111-4111-8111-111111111111',

                    platform:
                      'instagram',

                    url:
                      'https://www.instagram.com/duplicate',

                    handle:
                      'duplicate',

                    sort_order:
                      0,

                    is_public:
                      true,
                  },

                  {
                    id:
                      '22222222-2222-4222-8222-222222222222',

                    platform:
                      'instagram',

                    url:
                      'https://www.instagram.com/duplicate',

                    handle:
                      'duplicate',

                    sort_order:
                      1,

                    is_public:
                      true,
                  },
                ],
              })

            expect(
              result.success
            ).toBe(false)

            if (result.success) {
              throw new Error(
                'Expected schema validation to fail.'
              )
            }

            const flattened =
              flattenCreatorSchemaError(
                result.error
              )

            expect(
              flattened.formErrors
            ).toEqual([])

            expect(
              flattened.fieldErrors[
                'socialLinks.0.platform'
              ]
            ).toEqual([
              'Only one link per social platform is allowed.',
            ])

            expect(
              flattened.fieldErrors[
                'socialLinks.1.platform'
              ]
            ).toEqual([
              'Only one link per social platform is allowed.',
            ])

            expect(
              flattened.fieldErrors[
                'socialLinks.1.url'
              ]
            ).toEqual([
              'This social URL has already been added.',
            ])
          }
        )
      }
    )
  }
)