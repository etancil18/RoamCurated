
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServerApi } from '@/lib/supabase/server-api'

import {
  removeEditionCommunityPhoto,
} from '@/lib/editorial/editionCommunityMedia.server'

// ============================================================
// COMMUNITY'S EDITION — AUTHENTICATED PERSPECTIVE DELETION
//
// Permanently delete a contribution belonging exclusively
// to the currently authenticated user.
//
// Authorization requires an exact match across:
//
// - Contribution UUID
// - Edition UUID
// - Authenticated contributor UUID
//
// Never authorize deletion using a public username,
// client-supplied user ID, or frontend ownership assertion.
//
// Existing database infrastructure preserves:
//
// - Historical Inspired Outings
// - Durable submission rate-limit history
// - Pending personal photograph cleanup instructions
//
// This endpoint never modifies:
//
// - Original curated Edition items
// - Canonical venue records
// - Canonical venue cover photography
// - Other contributors' perspectives
// - Creator collection media
// - Profile avatars
// - Flow snapshots
//
// Submission availability and publication status do not
// restrict a contributor's right to remove their own answer.
// ============================================================

export const runtime = 'nodejs'

export const dynamic = 'force-dynamic'

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const CONTRIBUTIONS_TABLE =
  'roam_editorial_edition_contributions'

const PHOTO_CLEANUP_TABLE =
  'roam_editorial_edition_contribution_photo_cleanup'

// ============================================================
// COMMUNITY'S EDITION — PRIVATE RESPONSE BOUNDARY
//
// Deletion responses are specific to the authenticated
// session and must not be cached or shared between users.
//
// Apply these headers to successful and unsuccessful
// responses alike.
// ============================================================

const PRIVATE_RESPONSE_HEADERS = {
  'Cache-Control':
    'private, no-store, max-age=0, must-revalidate',

  Vary: 'Cookie, Authorization',

  'X-Content-Type-Options': 'nosniff',
}

type RouteContext = {
  params: Promise<{
    editionId: string
    contributionId: string
  }>
}

type DeletedContributionRow = {
  id: string
  edition_id: string
  user_id: string
  photo_storage_path: string | null
}

type PhotoCleanupRow = {
  contribution_id: string
  edition_id: string
  user_id: string
  photo_storage_path: string
  attempt_count: number
}

type DeletionResponse = {
  deleted: true
  contributionId: string
  photoCleanupPending: boolean
  message: string
}

type ErrorResponse = {
  error: string
}

// ============================================================
// COMMUNITY'S EDITION — PRIVATE JSON RESPONSE
// ============================================================

function privateJson(
  body: DeletionResponse | ErrorResponse,
  status: number,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: PRIVATE_RESPONSE_HEADERS,
    },
  )
}

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPH CLEANUP
//
// PostgreSQL contribution deletion and Supabase Storage
// removal are separate operations.
//
// The existing AFTER DELETE database trigger durably
// records photograph cleanup instructions in the same
// transaction that deletes the contribution.
//
// This helper attempts immediate physical storage removal.
//
// If storage cleanup fails, retain the durable queue record
// for subsequent reconciliation.
//
// A storage failure must never restore a deleted contribution
// or cause the endpoint to incorrectly report that its
// committed database deletion failed.
//
// Never accept a photograph path supplied by the browser.
// ============================================================

async function cleanupDeletedContributionPhoto(
  contribution: DeletedContributionRow,
): Promise<boolean> {
  if (!contribution.photo_storage_path) {
    return true
  }

  const identity = {
    userId: contribution.user_id,
    editionId: contribution.edition_id,
    contributionId: contribution.id,
  }

  try {
    // ========================================================
    // VERIFY DURABLE CLEANUP RECORD
    //
    // The contribution deletion trigger is responsible for
    // creating this record atomically with the deletion.
    //
    // Independently verify that the queued cleanup identity
    // and storage path match the deleted contribution.
    // ========================================================

    const {
      data: cleanupTask,
      error: cleanupLookupError,
    } = await communityDb
      .from(PHOTO_CLEANUP_TABLE)
      .select(
        'contribution_id, edition_id, user_id, photo_storage_path, attempt_count',
      )
      .eq(
        'contribution_id',
        contribution.id,
      )
      .eq(
        'edition_id',
        contribution.edition_id,
      )
      .eq(
        'user_id',
        contribution.user_id,
      )
      .eq(
        'photo_storage_path',
        contribution.photo_storage_path,
      )
      .maybeSingle<PhotoCleanupRow>()

    if (cleanupLookupError) {
      console.error(
        '[Edition contribution deletion] Photograph cleanup lookup failed:',
        {
          contributionId: contribution.id,
          error: cleanupLookupError,
        },
      )

      return false
    }

    if (!cleanupTask) {
      // A separate cleanup processor may already have
      // completed the task. Attempting removal again is
      // safe because the path belongs exclusively to the
      // deleted contribution and cannot be reused by a
      // normally generated contribution identity.

      const storageDeleted =
        await removeEditionCommunityPhoto({
          identity,
          storagePath:
            contribution.photo_storage_path,
        })

      if (!storageDeleted) {
        console.error(
          '[Edition contribution deletion] Photograph cleanup task unavailable:',
          {
            contributionId: contribution.id,
          },
        )
      }

      return storageDeleted
    }

    // ========================================================
    // RECORD IMMEDIATE CLEANUP ATTEMPT
    //
    // Update operational metadata without changing the
    // queued photograph identity.
    //
    // Use the existing attempt count as an optimistic
    // concurrency condition so competing cleanup processors
    // cannot overwrite a newer recorded attempt.
    //
    // Failure to update diagnostic metadata does not prevent
    // the authorized photograph removal attempt.
    // ========================================================

    const {
      error: cleanupAttemptError,
    } = await communityDb
      .from(PHOTO_CLEANUP_TABLE)
      .update({
        attempt_count:
          cleanupTask.attempt_count + 1,

        last_attempt_at:
          new Date().toISOString(),
      })
      .eq(
        'contribution_id',
        cleanupTask.contribution_id,
      )
      .eq(
        'edition_id',
        cleanupTask.edition_id,
      )
      .eq(
        'user_id',
        cleanupTask.user_id,
      )
      .eq(
        'photo_storage_path',
        cleanupTask.photo_storage_path,
      )
      .eq(
        'attempt_count',
        cleanupTask.attempt_count,
      )

    if (cleanupAttemptError) {
      console.error(
        '[Edition contribution deletion] Unable to record photograph cleanup attempt:',
        {
          contributionId: contribution.id,
          error: cleanupAttemptError,
        },
      )
    }

    // ========================================================
    // PHYSICAL PHOTOGRAPH REMOVAL
    //
    // Reuse the established server-side media helper.
    //
    // The helper independently validates that the storage
    // path belongs to this exact contributor, Edition and
    // contribution before removing the private WebP object.
    //
    // Canonical venue cover photography remains unaffected.
    // ========================================================

    const storageDeleted =
      await removeEditionCommunityPhoto({
        identity,
        storagePath:
          cleanupTask.photo_storage_path,
      })

    if (!storageDeleted) {
      // Retain the existing durable cleanup record.
      //
      // The contribution has already been permanently
      // deleted, so its public photograph endpoint can
      // no longer authorize subsequent image requests.

      return false
    }

    // ========================================================
    // COMPLETE DURABLE CLEANUP TASK
    //
    // Remove the queue record only after the storage helper
    // confirms successful photograph removal.
    //
    // Scope the mutation to the exact cleanup identity and
    // path associated with this deleted contribution.
    //
    // If queue finalization fails, preserve the record for
    // safe subsequent reconciliation.
    // ========================================================

    const {
      error: cleanupCompletionError,
    } = await communityDb
      .from(PHOTO_CLEANUP_TABLE)
      .delete()
      .eq(
        'contribution_id',
        cleanupTask.contribution_id,
      )
      .eq(
        'edition_id',
        cleanupTask.edition_id,
      )
      .eq(
        'user_id',
        cleanupTask.user_id,
      )
      .eq(
        'photo_storage_path',
        cleanupTask.photo_storage_path,
      )

    if (cleanupCompletionError) {
      console.error(
        '[Edition contribution deletion] Photograph cleanup finalization failed:',
        {
          contributionId: contribution.id,
          error: cleanupCompletionError,
        },
      )

      // The physical photograph was removed, but the
      // durable cleanup task may still require reconciliation.

      return false
    }

    return true
  } catch (cleanupError) {
    console.error(
      '[Edition contribution deletion] Unexpected photograph cleanup failure:',
      {
        contributionId: contribution.id,
        error: cleanupError,
      },
    )

    return false
  }
}

// ============================================================
// COMMUNITY'S EDITION — DELETE MY PERSPECTIVE
//
// DELETE /api/editions/[editionId]/contributions/[contributionId]
//
// Authenticate the requesting user and permanently delete
// only a contribution belonging to that verified identity.
//
// The database mutation itself must contain all ownership
// filters. A separate frontend check or earlier ownership
// lookup is never sufficient authorization.
//
// No client-supplied request body is required.
// ============================================================

export async function DELETE(
  request: Request,
  { params }: RouteContext,
) {
  try {
    const {
      editionId,
      contributionId,
    } = await params

    // ========================================================
    // REQUEST IDENTITY VALIDATION
    // ========================================================

    if (!UUID_PATTERN.test(editionId)) {
      return privateJson(
        { error: 'Invalid Edition.' },
        400,
      )
    }

    if (!UUID_PATTERN.test(contributionId)) {
      return privateJson(
        { error: 'Invalid perspective.' },
        400,
      )
    }

    // ========================================================
    // REQUEST ORIGIN
    //
    // Preserve the existing Edition API same-origin
    // validation convention.
    //
    // Reject explicitly cross-site browser requests.
    //
    // Same-origin requests and legitimate non-browser
    // requests may omit the Origin header.
    // ========================================================

    const origin =
      request.headers.get('origin')

    if (
      origin &&
      origin !== new URL(request.url).origin
    ) {
      return privateJson(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    const fetchSite =
      request.headers.get('sec-fetch-site')

    if (fetchSite === 'cross-site') {
      return privateJson(
        { error: 'Invalid request origin.' },
        403,
      )
    }

    // ========================================================
    // AUTHENTICATION
    //
    // Verify the authenticated identity through the existing
    // server-side Supabase authentication infrastructure.
    //
    // Never accept contributor identity from request bodies,
    // query parameters, usernames or client-side ownership
    // metadata.
    //
    // Service-role database access occurs only after
    // authentication succeeds.
    // ========================================================

    const supabase =
      await supabaseServerApi()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return privateJson(
        {
          error:
            'Sign in to delete your perspective.',
        },
        401,
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — ATOMIC OWNER-SCOPED DELETION
    //
    // The deletion itself independently enforces ownership
    // through all three required identifiers:
    //
    // - Exact contribution UUID
    // - Exact Edition UUID
    // - Verified authenticated contributor UUID
    //
    // No separate ownership lookup is necessary.
    //
    // DELETE ... RETURNING retrieves the authoritative
    // deleted contribution identity and photograph path.
    //
    // Do not require:
    //
    // - Public Edition availability
    // - Enabled community configuration
    // - Open submissions
    // - Approved contribution status
    //
    // A contributor retains the right to remove their own
    // answer regardless of its current publication state.
    //
    // Existing PostgreSQL infrastructure:
    //
    // 1. Preserves submission history independently of
    //    contribution deletion.
    //
    // 2. Sets associated Inspiration contribution_id
    //    references to NULL without deleting those events.
    //
    // 3. Queues personal photograph cleanup atomically
    //    through the existing AFTER DELETE trigger.
    //
    // No original curated Edition items, canonical venues,
    // or other contributors' perspectives are modified.
    // ========================================================

    const {
      data: deletedContribution,
      error: deletionError,
    } = await communityDb
      .from(CONTRIBUTIONS_TABLE)
      .delete()
      .eq(
        'id',
        contributionId,
      )
      .eq(
        'edition_id',
        editionId,
      )
      .eq(
        'user_id',
        user.id,
      )
      .select(
        'id, edition_id, user_id, photo_storage_path',
      )
      .maybeSingle<DeletedContributionRow>()

    if (deletionError) {
      console.error(
        '[Edition contribution deletion] Database deletion failed:',
        {
          contributionId,
          error: deletionError,
        },
      )

      return privateJson(
        {
          error:
            'Unable to delete your perspective. Please refresh the Edition and try again if it is still visible.',
        },
        500,
      )
    }

    if (!deletedContribution) {
      // Use the same response for:
      //
      // - Missing contribution
      // - Incorrect Edition
      // - Another contributor's answer
      // - Previously deleted contribution
      //
      // Do not disclose whether a non-owned contribution
      // exists or identify its actual owner.

      return privateJson(
        {
          error:
            'Perspective not found.',
        },
        404,
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — COMMITTED DELETION BOUNDARY
    //
    // The database has confirmed successful deletion.
    //
    // The answer is no longer eligible for the existing
    // approved-only public community reader.
    //
    // New requests to the existing contribution photograph
    // endpoint can no longer validate the contribution.
    //
    // Historical Inspired Outings and durable submission
    // event records remain preserved.
    //
    // Photograph cleanup is now independent of the
    // successful contribution deletion.
    // ========================================================

    let photoCleanupPending = false

    if (deletedContribution.photo_storage_path) {
      try {
        const photoCleanupCompleted =
          await cleanupDeletedContributionPhoto(
            deletedContribution,
          )

        photoCleanupPending =
          !photoCleanupCompleted
      } catch (cleanupError) {
        // Defensive post-deletion safeguard.
        //
        // Once the contribution deletion is confirmed,
        // never misrepresent it as unsuccessful solely
        // because subsequent media cleanup failed.

        photoCleanupPending = true

        console.error(
          '[Edition contribution deletion] Post-deletion cleanup failed:',
          {
            contributionId:
              deletedContribution.id,

            error:
              cleanupError,
          },
        )
      }
    }

    // ========================================================
    // COMMUNITY'S EDITION — DELETION CONFIRMATION
    //
    // Return only the deleted contribution's public UUID
    // and minimal operation status.
    //
    // Never serialize internal contributor UUIDs, private
    // storage paths, queue records or database errors.
    //
    // The client can remove the deleted perspective from
    // its local presentation and refresh the Edition's
    // server-rendered approved contribution collection.
    //
    // Photograph cleanup failures do not invalidate the
    // confirmed contribution deletion.
    // ========================================================

    return privateJson(
      {
        deleted: true,

        contributionId:
          deletedContribution.id,

        photoCleanupPending,

        message:
          'Your perspective has been removed.',
      },
      200,
    )
  } catch (error) {
    console.error(
      '[Edition contribution deletion] Unexpected request failure:',
      error,
    )

    return privateJson(
      {
        error:
          'Unable to delete your perspective. Please refresh the Edition and try again if it is still visible.',
      },
      500,
    )
  }
}
