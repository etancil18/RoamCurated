import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  revalidatePath,
} from 'next/cache'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  saveSignaturePlacesAction,
} from './signaturePlacesActions'

/* =========================================================
 * Module mocks
 * ======================================================= */

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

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

const VALID_INPUT = [
  {
    venue_id: VENUE_ID,

    prompt_key:
      'my_default_answer',
  },
]

/* =========================================================
 * Supabase mock
 * ======================================================= */

function createMockSupabase({
  authenticated = true,

  authError = null,

  profile = {
    username: 'roamcreator',
  },

  profileError = null,

  savedCount = 1,

  saveError = null,
}: {
  authenticated?: boolean

  authError?: {
    code: string
    message: string
  } | null

  profile?: {
    username: string | null
  } | null

  profileError?: {
    code: string
    message: string
  } | null

  savedCount?: number | null

  saveError?: {
    code: string
    message: string
  } | null
} = {}) {
  const profileQuery = {
    select:
      vi.fn().mockReturnThis(),

    eq:
      vi.fn().mockReturnThis(),

    is:
      vi.fn().mockReturnThis(),

    maybeSingle:
      vi.fn().mockResolvedValue({
        data: profile,

        error: profileError,
      }),
  }

  const supabase = {
    auth: {
      getUser:
        vi.fn().mockResolvedValue({
          data: {
            user: authenticated
              ? { id: USER_ID }
              : null,
          },

          error: authError,
        }),
    },

    from:
      vi.fn().mockReturnValue(
        profileQuery
      ),

    rpc:
      vi.fn().mockResolvedValue({
        data: savedCount,

        error: saveError,
      }),
  }

  vi.mocked(
    createServerClient
  ).mockResolvedValue(
    supabase as unknown as Awaited<
      ReturnType<
        typeof createServerClient
      >
    >
  )

  return {
    supabase,

    profileQuery,
  }
}

/* =========================================================
 * Tests
 * ======================================================= */

describe(
  'saveSignaturePlacesAction',
  () => {
    beforeEach(() => {
      vi.resetAllMocks()
    })

    it(
      'saves valid selections without requiring Creator Mode',
      async () => {
        const {
          supabase,
          profileQuery,
        } =
          createMockSupabase()

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(result).toEqual({
          success: true,

          savedCount: 1,
        })

        expect(
          supabase.rpc
        ).toHaveBeenCalledWith(
          'roam_save_signature_places',

          {
            p_places:
              VALID_INPUT,
          }
        )

        expect(
          profileQuery.eq
        ).toHaveBeenCalledWith(
          'id',
          USER_ID
        )

        expect(
          profileQuery.is
        ).toHaveBeenCalledWith(
          'deleted_at',
          null
        )

        expect(
          supabase.from
        ).toHaveBeenCalledTimes(1)

        expect(
          supabase.from
        ).toHaveBeenCalledWith(
          'profiles'
        )
      }
    )

    it(
      'rejects unauthorized client-supplied ownership fields',
      async () => {
        const { supabase } =
          createMockSupabase()

        const result =
          await saveSignaturePlacesAction([
            {
              ...VALID_INPUT[0],

              user_id:
                USER_ID,
            },
          ])

        expect(
          result.success
        ).toBe(false)

        expect(
          createServerClient
        ).not.toHaveBeenCalled()

        expect(
          supabase.rpc
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'rejects unauthenticated users',
      async () => {
        const { supabase } =
          createMockSupabase({
            authenticated: false,
          })

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(
          result.success
        ).toBe(false)

        expect(
          supabase.rpc
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'rejects users without an active profile',
      async () => {
        const { supabase } =
          createMockSupabase({
            profile: null,
          })

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(
          result.success
        ).toBe(false)

        expect(
          supabase.rpc
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'supports clearing all saved selections',
      async () => {
        const { supabase } =
          createMockSupabase({
            savedCount: 0,
          })

        const result =
          await saveSignaturePlacesAction(
            []
          )

        expect(result).toEqual({
          success: true,

          savedCount: 0,
        })

        expect(
          supabase.rpc
        ).toHaveBeenCalledWith(
          'roam_save_signature_places',

          {
            p_places: [],
          }
        )
      }
    )

    it(
      'revalidates only the relevant profile paths',
      async () => {
        createMockSupabase()

        await saveSignaturePlacesAction(
          VALID_INPUT
        )

        expect(
          revalidatePath
        ).toHaveBeenCalledTimes(3)

        expect(
          revalidatePath
        ).toHaveBeenCalledWith(
          '/profile'
        )

        expect(
          revalidatePath
        ).toHaveBeenCalledWith(
          '/profile/creator'
        )

        expect(
          revalidatePath
        ).toHaveBeenCalledWith(
          '/u/roamcreator'
        )
      }
    )

    it(
      'allows saving without a public username',
      async () => {
        createMockSupabase({
          profile: {
            username: null,
          },
        })

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(
          result.success
        ).toBe(true)

        expect(
          revalidatePath
        ).toHaveBeenCalledTimes(2)
      }
    )

    it(
      'reports persistence failures without revalidating routes',
      async () => {
        createMockSupabase({
          savedCount: null,

          saveError: {
            code: '22023',

            message:
              'Selected venue is unavailable.',
          },
        })

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(
          result.success
        ).toBe(false)

        expect(
          revalidatePath
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'rejects unexpected save counts',
      async () => {
        createMockSupabase({
          savedCount: 0,
        })

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(
          result.success
        ).toBe(false)

        expect(
          revalidatePath
        ).not.toHaveBeenCalled()
      }
    )

    it(
      'does not report a successful database save as failed when revalidation throws',
      async () => {
        createMockSupabase()

        vi.mocked(
          revalidatePath
        ).mockImplementationOnce(
          () => {
            throw new Error(
              'Test revalidation failure'
            )
          }
        )

        const result =
          await saveSignaturePlacesAction(
            VALID_INPUT
          )

        expect(result).toEqual({
          success: true,

          savedCount: 1,
        })
      }
    )
  }
)