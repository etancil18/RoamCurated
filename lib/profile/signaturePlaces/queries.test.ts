import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  getOwnSignaturePlaces,
  getPublicSignaturePlaces,
  safelyLoadPublicSignaturePlaces,
} from './queries'

/* =========================================================
 * Module mocks
 * ======================================================= */

vi.mock('server-only', () => ({}))

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(),
}))

/* =========================================================
 * Fixtures
 * ======================================================= */

const USER_ID =
  '11111111-1111-4111-8111-111111111111'

const VENUE_ID =
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

const SECOND_VENUE_ID =
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const VALID_PROFILE = {
  id: USER_ID,

  username:
    'roamcreator',

  is_public:
    true,
}

const VALID_SELECTION = {
  venue_id:
    VENUE_ID,

  prompt_key:
    'my_default_answer',

  position:
    1,
}

const VALID_VENUE = {
  id:
    VENUE_ID,

  name:
    'Sauced',

  city:
    'nyc',

  canonical_city:
    'nyc',

  address:
    null,

  cover:
    'img/venues/sauced-nyc.jpg',
}

/* =========================================================
 * Supabase mock
 * ======================================================= */

type QueryError = {
  code: string
  message: string
}

type MockQueryResult = {
  data: unknown

  error: QueryError | null
}

function createQuery(
  result: MockQueryResult
) {
  return {
    select:
      vi.fn().mockReturnThis(),

    eq:
      vi.fn().mockReturnThis(),

    is:
      vi.fn().mockReturnThis(),

    order:
      vi.fn().mockReturnThis(),

    maybeSingle:
      vi.fn().mockResolvedValue(
        result
      ),

    limit:
      vi.fn().mockResolvedValue(
        result
      ),

    in:
      vi.fn().mockResolvedValue(
        result
      ),
  }
}

function createMockSupabase({
  authenticated = true,

  profile = VALID_PROFILE,

  selections = [
    VALID_SELECTION,
  ],

  venues = [
    VALID_VENUE,
  ],

  profileError = null,

  selectionsError = null,

  venuesError = null,
}: {
  authenticated?: boolean

  profile?: unknown

  selections?: unknown[]

  venues?: unknown[]

  profileError?: QueryError | null

  selectionsError?: QueryError | null

  venuesError?: QueryError | null
} = {}) {
  const profileQuery =
    createQuery({
      data: profile,

      error:
        profileError,
    })

  const selectionsQuery =
    createQuery({
      data:
        selections,

      error:
        selectionsError,
    })

  const venuesQuery =
    createQuery({
      data:
        venues,

      error:
        venuesError,
    })

  const client = {
    auth: {
      getUser:
        vi.fn().mockResolvedValue({
          data: {
            user: authenticated
              ? { id: USER_ID }
              : null,
          },

          error: null,
        }),
    },

    from:
      vi.fn(
        (table: string) => {
          switch (table) {
            case 'profiles':
              return profileQuery

            case 'profile_signature_places':
              return selectionsQuery

            case 'venues':
              return venuesQuery

            default:
              throw new Error(
                `Unexpected table: ${table}`
              )
          }
        }
      ),
  }

  return {
    supabase:
      client as unknown as Parameters<
        typeof getPublicSignaturePlaces
      >[0]['supabase'],

    client,

    profileQuery,

    selectionsQuery,

    venuesQuery,
  }
}

/* =========================================================
 * Private owner read model
 * ======================================================= */

describe(
  'getOwnSignaturePlaces',
  () => {
    it(
      'loads the authenticated owners selections',
      async () => {
        const {
          supabase,
          selectionsQuery,
        } =
          createMockSupabase()

        const result =
          await getOwnSignaturePlaces({
            supabase,
          })

        expect(
          result.items
        ).toHaveLength(1)

        expect(
          result.canDisplayPublicly
        ).toBe(true)

        expect(
          selectionsQuery.eq
        ).toHaveBeenCalledWith(
          'user_id',
          USER_ID
        )

        expect(
          result.items[0].venue?.name
        ).toBe('Sauced')
      }
    )

    it(
      'rejects unauthenticated private reads',
      async () => {
        const { supabase } =
          createMockSupabase({
            authenticated: false,
          })

        await expect(
          getOwnSignaturePlaces({
            supabase,
          })
        ).rejects.toMatchObject({
          code:
            'AUTHENTICATION_REQUIRED',
        })
      }
    )

    it(
      'allows private profile owners to manage saved places',
      async () => {
        const { supabase } =
          createMockSupabase({
            profile: {
              ...VALID_PROFILE,

              is_public: false,
            },
          })

        const result =
          await getOwnSignaturePlaces({
            supabase,
          })

        expect(
          result.items
        ).toHaveLength(1)

        expect(
          result.canDisplayPublicly
        ).toBe(false)
      }
    )

    it(
      'preserves unavailable selections for removal',
      async () => {
        const { supabase } =
          createMockSupabase({
            venues: [
              {
                ...VALID_VENUE,

                city:
                  'oob',
              },
            ],
          })

        const result =
          await getOwnSignaturePlaces({
            supabase,
          })

        expect(
          result.items
        ).toEqual([
          {
            venueId:
              VENUE_ID,

            promptKey:
              'my_default_answer',

            venue: null,
          },
        ])
      }
    )

    it(
      'does not interpret a selection query failure as an empty editor',
      async () => {
        const { supabase } =
          createMockSupabase({
            selectionsError: {
              code:
                'TEST_ERROR',

              message:
                'Selection query failed.',
            },
          })

        await expect(
          getOwnSignaturePlaces({
            supabase,
          })
        ).rejects.toMatchObject({
          code:
            'SELECTIONS_QUERY_FAILED',
        })
      }
    )
  }
)

/* =========================================================
 * Public read model
 * ======================================================= */

describe(
  'getPublicSignaturePlaces',
  () => {
    it(
      'returns canonical venue metadata without requiring authentication',
      async () => {
        const {
          supabase,
          client,
          profileQuery,
        } =
          createMockSupabase({
            authenticated: false,
          })

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result
        ).toHaveLength(1)

        expect(
          client.auth.getUser
        ).not.toHaveBeenCalled()

        expect(
          result[0].venue
        ).toEqual({
          id:
            VENUE_ID,

          name:
            'Sauced',

          city:
            'nyc',

          canonicalCity:
            'nyc',

          address:
            null,

          cover:
            'img/venues/sauced-nyc.jpg',

          profileHref:
            `/venue-profile/${VENUE_ID}`,
        })

        expect(
          profileQuery.eq
        ).toHaveBeenCalledWith(
          'is_public',
          true
        )

        expect(
          profileQuery.is
        ).toHaveBeenCalledWith(
          'deleted_at',
          null
        )
      }
    )

    it(
      'does not load selections when the public profile is unavailable',
      async () => {
        const {
          supabase,
          selectionsQuery,
        } =
          createMockSupabase({
            profile: null,
          })

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result
        ).toEqual([])

        expect(
          selectionsQuery.select
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'hides selections when the profile has no username',
      async () => {
        const { supabase } =
          createMockSupabase({
            profile: {
              ...VALID_PROFILE,

              username: null,
            },
          })

        expect(
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })
        ).toEqual([])
      }
    )

    it(
      'does not query the venue inventory when no selections exist',
      async () => {
        const {
          supabase,
          venuesQuery,
        } =
          createMockSupabase({
            selections: [],
          })

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result
        ).toEqual([])

        expect(
          venuesQuery.select
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'excludes venues that have become ineligible',
      async () => {
        const { supabase } =
          createMockSupabase({
            venues: [
              {
                ...VALID_VENUE,

                city:
                  'oob',
              },
            ],
          })

        expect(
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })
        ).toEqual([])
      }
    )

    it(
      'allows eligible venues without cover imagery',
      async () => {
        const { supabase } =
          createMockSupabase({
            venues: [
              {
                ...VALID_VENUE,

                cover:
                  null,
              },
            ],
          })

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result
        ).toHaveLength(1)

        expect(
          result[0].venue.cover
        ).toBeNull()
      }
    )

    it(
      'preserves saved selection order independently of venue query order',
      async () => {
        const { supabase } =
          createMockSupabase({
            selections: [
              VALID_SELECTION,

              {
                venue_id:
                  SECOND_VENUE_ID,

                prompt_key:
                  'my_morning_ritual',

                position:
                  2,
              },
            ],

            venues: [
              {
                ...VALID_VENUE,

                id:
                  SECOND_VENUE_ID,

                name:
                  'Second Venue',
              },

              VALID_VENUE,
            ],
          })

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result.map(
            (place) =>
              place.venueId
          )
        ).toEqual([
          VENUE_ID,
          SECOND_VENUE_ID,
        ])
      }
    )

    it(
      'queries only the selected venue identifiers',
      async () => {
        const {
          supabase,
          venuesQuery,
        } =
          createMockSupabase()

        await getPublicSignaturePlaces({
          supabase,

          userId:
            USER_ID,
        })

        expect(
          venuesQuery.in
        ).toHaveBeenCalledWith(
          'id',

          [VENUE_ID]
        )

        const selectedColumns =
          venuesQuery.select.mock
            .calls[0]?.[0] as string

        expect(
          selectedColumns
        ).not.toContain(
          'access_token'
        )

        expect(
          selectedColumns
        ).not.toContain('*')
      }
    )

    it(
      'rejects malformed public profile identifiers without querying',
      async () => {
        const {
          supabase,
          client,
        } =
          createMockSupabase()

        const result =
          await getPublicSignaturePlaces({
            supabase,

            userId:
              'invalid-identifier',
          })

        expect(
          result
        ).toEqual([])

        expect(
          client.from
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'fails safely when public venue loading fails',
      async () => {
        const { supabase } =
          createMockSupabase({
            venuesError: {
              code:
                'TEST_ERROR',

              message:
                'Venue query failed.',
            },
          })

        const result =
          await safelyLoadPublicSignaturePlaces({
            supabase,

            userId:
              USER_ID,
          })

        expect(
          result
        ).toEqual([])
      }
    )
  }
)