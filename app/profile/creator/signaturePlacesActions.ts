'use server'

import {
  revalidatePath,
} from 'next/cache'

import {
  createServerClient,
} from '@/lib/supabase/server'

import {
  validateSignaturePlacesSaveInput,
} from '@/lib/profile/signaturePlaces/schemas'

import type {
  SaveSignaturePlacesResult,
} from '@/lib/profile/signaturePlaces/types'

/* =========================================================
 * Signature places persistence
 *
 * Guarantees:
 *
 * - Authentication derived from the existing session
 * - Runtime validation of the complete save payload
 * - No arbitrary client-supplied profile identifier
 * - Atomic persistence through the dedicated RPC
 * - No Creator Mode activation requirement
 * - No service-role access
 * - No mutation of existing creator settings
 * - No XP, reputation or venue visit side effects
 * ======================================================= */

export async function saveSignaturePlacesAction(
  input: unknown
): Promise<SaveSignaturePlacesResult> {
  const validation =
    validateSignaturePlacesSaveInput(
      input
    )

  if (!validation.success) {
    return {
      success: false,

      error:
        validation.error,
    }
  }

  try {
    const supabase =
      await createServerClient()

    /* =================================================
     * Authentication
     * ================================================= */

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError) {
      console.error(
        '[saveSignaturePlacesAction] Authentication failed:',
        {
          code:
            authError.code,

          message:
            authError.message,
        }
      )

      return {
        success: false,

        error:
          'Your session could not be verified. Please refresh the page and try again.',
      }
    }

    if (!user) {
      return {
        success: false,

        error:
          'You must be signed in to save your places.',
      }
    }

    /* =================================================
     * Load active profile identity
     *
     * Username is used exclusively for revalidation.
     *
     * The database RPC independently verifies ownership
     * and active profile status.
     * ================================================= */

    const {
      data: profile,
      error: profileError,
    } = await supabase
      .from('profiles')
      .select(`
        username
      `)
      .eq(
        'id',
        user.id
      )
      .is(
        'deleted_at',
        null
      )
      .maybeSingle()

    if (profileError) {
      console.error(
        '[saveSignaturePlacesAction] Profile query failed:',
        {
          code:
            profileError.code,

          message:
            profileError.message,
        }
      )

      return {
        success: false,

        error:
          'Unable to load your profile. Please try again.',
      }
    }

    if (!profile) {
      return {
        success: false,

        error:
          'An active profile is required to save your places.',
      }
    }

    /* =================================================
     * Atomic persistence
     *
     * Array order determines the saved position.
     *
     * An empty array removes every saved selection.
     *
     * No user identifier is passed to the RPC.
     * ================================================= */

    const {
      data: savedCount,
      error: saveError,
    } = await supabase.rpc(
      'roam_save_signature_places',

      {
        p_places:
          validation.data.map(
            (selection) => ({
              venue_id:
                selection.venue_id,

              prompt_key:
                selection.prompt_key,
            })
          ),
      }
    )

    if (saveError) {
      console.error(
        '[saveSignaturePlacesAction] Persistence failed:',
        {
          code:
            saveError.code,

          message:
            saveError.message,
        }
      )

      if (
        saveError.code === '42501'
      ) {
        return {
          success: false,

          error:
            'You are not authorized to save these places.',
        }
      }

      if (
        saveError.code === '22023'
      ) {
        return {
          success: false,

          error:
            'One or more of your selections are invalid or no longer available. Please review your places.',
        }
      }

      return {
        success: false,

        error:
          'Your places could not be saved. Please try again.',
      }
    }

    /* =================================================
     * Response integrity
     * ================================================= */

    if (
      savedCount !==
      validation.data.length
    ) {
      console.error(
        '[saveSignaturePlacesAction] Unexpected save response:',
        {
          expectedCount:
            validation.data.length,

          returnedCount:
            savedCount,
        }
      )

      return {
        success: false,

        error:
          'Your save could not be confirmed. Please refresh the page before making further changes.',
      }
    }

    /* =================================================
     * Revalidate affected routes
     *
     * Cache revalidation is intentionally separated
     * from persistence failure handling.
     *
     * A revalidation failure must not be reported
     * as a failed database mutation.
     * ================================================= */

    try {
      revalidatePath(
        '/profile'
      )

      revalidatePath(
        '/profile/creator'
      )

      const username =
        profile.username?.trim()

      if (username) {
        revalidatePath(
          `/u/${encodeURIComponent(
            username
          )}`
        )
      }
    } catch (error) {
      console.warn(
        '[saveSignaturePlacesAction] Places saved, but route revalidation failed:',
        error
      )
    }

    return {
      success: true,

      savedCount,
    }

  } catch (error) {
    console.error(
      '[saveSignaturePlacesAction] Unexpected failure:',
      error
    )

    return {
      success: false,

      error:
        'Something went wrong while saving your places. Please refresh the page and try again.',
    }
  }
}