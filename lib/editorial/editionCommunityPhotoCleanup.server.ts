
import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  isEditionCommunityPhotoStoragePath,
} from '@/lib/editorial/editionCommunityMedia'

import {
  removeEditionCommunityPhoto,
} from '@/lib/editorial/editionCommunityMedia.server'

// ============================================================
// COMMUNITY'S EDITION — DURABLE PHOTOGRAPH CLEANUP
//
// Process outstanding personal photograph cleanup tasks
// created by the contribution deletion database trigger.
//
// PostgreSQL contribution deletion and Supabase Storage
// removal are separate operations.
//
// The durable cleanup queue preserves the instructions
// required to remove personal photographs when:
//
// - Immediate photograph cleanup fails
// - Supabase Storage is temporarily unavailable
// - A deletion request is interrupted
// - Queue finalization fails after storage removal
// - An account or Edition is permanently deleted
//
// This module is exclusively server-side.
//
// It never modifies:
//
// - Existing community contributions
// - Original curated Edition items
// - Canonical venue records
// - Canonical venue cover photography
// - Inspired Outings
// - Submission event history
// - Creator collection media
// - Profile avatars
// - Flow snapshots
//
// Only canonical, contribution-specific photographs from
// the dedicated community media bucket may be removed.
//
// This module does not schedule itself.
//
// Invoke the batch processor through trusted, authenticated
// server-side maintenance infrastructure.
// ============================================================

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const CONTRIBUTIONS_TABLE =
  'roam_editorial_edition_contributions'

const PHOTO_CLEANUP_TABLE =
  'roam_editorial_edition_contribution_photo_cleanup'

// ============================================================
// COMMUNITY'S EDITION — CLEANUP PROCESSING LIMITS
//
// Bound the amount of work performed by each invocation.
//
// Process tasks sequentially to avoid uncontrolled storage
// request concurrency.
//
// Scan more candidates than the requested processing limit
// because some outstanding tasks may still be subject to
// retry backoff.
//
// The processing time budget is cooperative. It prevents
// starting additional work after the budget is exhausted,
// but cannot interrupt an already-running Storage request.
// ============================================================

const DEFAULT_BATCH_SIZE = 20

const MAX_BATCH_SIZE = 100

const DEFAULT_SCAN_LIMIT = 200

const MAX_SCAN_LIMIT = 1000

const DEFAULT_PROCESSING_BUDGET_MS =
  20 * 1000

const MAX_PROCESSING_BUDGET_MS =
  60 * 1000

// ============================================================
// COMMUNITY'S EDITION — CLEANUP RETRY POLICY
//
// The first retry becomes eligible 60 seconds after the
// previous recorded cleanup attempt.
//
// Subsequent attempts use exponential backoff:
//
// Attempt 1: 1 minute
// Attempt 2: 2 minutes
// Attempt 3: 4 minutes
// Attempt 4: 8 minutes
//
// Continue increasing the delay up to a maximum of 6 hours.
//
// Outstanding tasks are never automatically discarded.
//
// A repeatedly failing cleanup task must remain available
// for reconciliation and operational investigation.
// ============================================================

const MIN_RETRY_DELAY_MS =
  60 * 1000

const MAX_RETRY_DELAY_MS =
  6 * 60 * 60 * 1000

const MAX_RETRY_EXPONENT = 16

const MAX_POSTGRES_INTEGER =
  2_147_483_647

// ============================================================
// COMMUNITY'S EDITION — CLEANUP CONTRACTS
// ============================================================

type PhotoCleanupRow = {
  contribution_id: string
  edition_id: string
  user_id: string
  photo_storage_path: string
  created_at: string
  attempt_count: number
  last_attempt_at: string | null
}

type ClaimedPhotoCleanupRow = {
  contribution_id: string
  attempt_count: number
  last_attempt_at: string
}

type PhotoCleanupOutcome =
  | 'completed'
  | 'deferred'
  | 'already_processed'
  | 'failed'
  | 'blocked'

export type EditionCommunityPhotoCleanupOptions = {
  batchSize?: number
  scanLimit?: number
  processingBudgetMs?: number
}

export type EditionCommunityPhotoCleanupResult = {
  scanned: number
  eligible: number
  attempted: number
  completed: number
  deferred: number
  alreadyProcessed: number
  failed: number
  blocked: number
  scanLimitReached: boolean
  batchLimitReached: boolean
  processingBudgetReached: boolean
  queueReadFailed: boolean
  durationMs: number
}

type PhotoCleanupAttemptResult = {
  outcome: PhotoCleanupOutcome
  attempted: boolean
}

// ============================================================
// COMMUNITY'S EDITION — PROCESSING OPTION NORMALIZATION
//
// Maintenance callers may request smaller batches or shorter
// execution budgets.
//
// Never allow invalid or unbounded option values to produce
// excessive database or Storage workloads.
// ============================================================

function normalizePositiveInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 1
  ) {
    return fallback
  }

  return Math.min(
    Math.floor(value),
    maximum,
  )
}

// ============================================================
// COMMUNITY'S EDITION — CLEANUP RESULT INITIALIZATION
// ============================================================

function createCleanupResult():
  EditionCommunityPhotoCleanupResult {
  return {
    scanned: 0,
    eligible: 0,
    attempted: 0,
    completed: 0,
    deferred: 0,
    alreadyProcessed: 0,
    failed: 0,
    blocked: 0,
    scanLimitReached: false,
    batchLimitReached: false,
    processingBudgetReached: false,
    queueReadFailed: false,
    durationMs: 0,
  }
}

// ============================================================
// COMMUNITY'S EDITION — CLEANUP RETRY BACKOFF
//
// Limit exponential growth before exponentiation to avoid
// numerical overflow for long-lived cleanup tasks.
// ============================================================

function getRetryDelayMs(
  attemptCount: number,
): number {
  const normalizedAttemptCount =
    Number.isFinite(attemptCount)
      ? Math.max(
          1,
          Math.floor(attemptCount),
        )
      : 1

  const exponent = Math.min(
    normalizedAttemptCount - 1,
    MAX_RETRY_EXPONENT,
  )

  return Math.min(
    MIN_RETRY_DELAY_MS * 2 ** exponent,
    MAX_RETRY_DELAY_MS,
  )
}

// ============================================================
// COMMUNITY'S EDITION — CLEANUP RETRY ELIGIBILITY
//
// A task without a previous attempt is immediately eligible.
//
// Previously attempted tasks become eligible when their
// retry backoff expires.
//
// The durable last_attempt_at timestamp also provides a
// temporary processing lease if a previous worker was
// interrupted before completing its Storage operation.
// ============================================================

function isCleanupTaskEligible(
  task: PhotoCleanupRow,
  now: number,
): boolean {
  if (!task.last_attempt_at) {
    return true
  }

  const lastAttemptAt =
    new Date(
      task.last_attempt_at,
    ).getTime()

  if (!Number.isFinite(lastAttemptAt)) {
    return true
  }

  const retryDelayMs =
    getRetryDelayMs(
      task.attempt_count,
    )

  return (
    now - lastAttemptAt >= retryDelayMs
  )
}

// ============================================================
// COMMUNITY'S EDITION — CANONICAL CLEANUP IDENTITY
//
// Derive the photograph identity exclusively from the
// trusted database cleanup record.
//
// Never accept arbitrary storage paths from maintenance
// requests or browser-supplied input.
// ============================================================

function getCleanupIdentity(
  task: PhotoCleanupRow,
) {
  return {
    userId: task.user_id,
    editionId: task.edition_id,
    contributionId: task.contribution_id,
  }
}

// ============================================================
// COMMUNITY'S EDITION — CLEANUP TASK CLAIMING
//
// Claim a cleanup attempt through a conditional database
// update.
//
// Match the original task identity, attempt count and
// previous attempt timestamp.
//
// If another processor has already changed or removed the
// task, this update returns no row.
//
// This provides optimistic concurrency protection without
// requiring changes to the existing cleanup queue schema.
//
// It is not an exactly-once distributed execution guarantee.
// Storage cleanup remains safe to retry because the target
// is an immutable, contribution-specific object path.
// ============================================================

async function claimCleanupTask(
  task: PhotoCleanupRow,
): Promise<
  | {
      claimed: true
      row: ClaimedPhotoCleanupRow
    }
  | {
      claimed: false
      failed: boolean
    }
> {
  try {
    const nextAttemptCount =
      Math.min(
        task.attempt_count + 1,
        MAX_POSTGRES_INTEGER,
      )

    const attemptedAt =
      new Date().toISOString()

    let claimQuery =
      communityDb
        .from(PHOTO_CLEANUP_TABLE)
        .update({
          attempt_count:
            nextAttemptCount,

          last_attempt_at:
            attemptedAt,
        })
        .eq(
          'contribution_id',
          task.contribution_id,
        )
        .eq(
          'edition_id',
          task.edition_id,
        )
        .eq(
          'user_id',
          task.user_id,
        )
        .eq(
          'photo_storage_path',
          task.photo_storage_path,
        )
        .eq(
          'attempt_count',
          task.attempt_count,
        )

    // Match the previous timestamp as well as the attempt
    // count to prevent competing workers from claiming the
    // same version of the cleanup task.

    claimQuery =
      task.last_attempt_at === null
        ? claimQuery.is(
            'last_attempt_at',
            null,
          )
        : claimQuery.eq(
            'last_attempt_at',
            task.last_attempt_at,
          )

    const {
      data: claimedTask,
      error: claimError,
    } = await claimQuery
      .select(
        'contribution_id, attempt_count, last_attempt_at',
      )
      .maybeSingle<ClaimedPhotoCleanupRow>()

    if (claimError) {
      console.error(
        '[Edition community photo cleanup] Cleanup task claim failed:',
        {
          contributionId:
            task.contribution_id,

          error:
            claimError,
        },
      )

      return {
        claimed: false,
        failed: true,
      }
    }

    if (!claimedTask) {
      return {
        claimed: false,
        failed: false,
      }
    }

    return {
      claimed: true,
      row: claimedTask,
    }
  } catch (error) {
    console.error(
      '[Edition community photo cleanup] Unexpected cleanup claim failure:',
      {
        contributionId:
          task.contribution_id,

        error,
      },
    )

    return {
      claimed: false,
      failed: true,
    }
  }
}

// ============================================================
// COMMUNITY'S EDITION — VERIFY PHOTOGRAPH IS UNREFERENCED
//
// Before physical Storage removal, independently verify:
//
// - The original contribution no longer exists.
// - No existing contribution references the queued
//   photograph storage path.
//
// Never delete a photograph while its ownership or current
// database reference remains uncertain.
//
// A failed verification preserves the cleanup task.
// ============================================================

async function verifyPhotographUnreferenced(
  task: PhotoCleanupRow,
): Promise<
  'unreferenced' | 'referenced' | 'failed'
> {
  try {
    const {
      data: existingContribution,
      error: contributionError,
    } = await communityDb
      .from(CONTRIBUTIONS_TABLE)
      .select('id')
      .eq(
        'id',
        task.contribution_id,
      )
      .maybeSingle()

    if (contributionError) {
      console.error(
        '[Edition community photo cleanup] Contribution verification failed:',
        {
          contributionId:
            task.contribution_id,

          error:
            contributionError,
        },
      )

      return 'failed'
    }

    if (existingContribution) {
      console.warn(
        '[Edition community photo cleanup] Refused cleanup for an existing contribution:',
        {
          contributionId:
            task.contribution_id,
        },
      )

      return 'referenced'
    }

    const {
      data: photographReference,
      error: photographReferenceError,
    } = await communityDb
      .from(CONTRIBUTIONS_TABLE)
      .select('id')
      .eq(
        'photo_storage_path',
        task.photo_storage_path,
      )
      .limit(1)
      .maybeSingle()

    if (photographReferenceError) {
      console.error(
        '[Edition community photo cleanup] Photograph reference verification failed:',
        {
          contributionId:
            task.contribution_id,

          error:
            photographReferenceError,
        },
      )

      return 'failed'
    }

    if (photographReference) {
      console.warn(
        '[Edition community photo cleanup] Refused cleanup for a referenced photograph:',
        {
          contributionId:
            task.contribution_id,
        },
      )

      return 'referenced'
    }

    return 'unreferenced'
  } catch (error) {
    console.error(
      '[Edition community photo cleanup] Unexpected photograph verification failure:',
      {
        contributionId:
          task.contribution_id,

        error,
      },
    )

    return 'failed'
  }
}

// ============================================================
// COMMUNITY'S EDITION — COMPLETE CLEANUP TASK
//
// Remove the durable cleanup record only after the existing
// Storage removal helper confirms successful removal.
//
// Match the exact claimed task version.
//
// If a competing worker has already removed or advanced
// the task, do not modify its newer state.
//
// An unsuccessful queue finalization leaves the task
// available for a future reconciliation attempt.
// ============================================================

async function completeCleanupTask(
  task: PhotoCleanupRow,
  claimedTask: ClaimedPhotoCleanupRow,
): Promise<
  'completed' | 'already_processed' | 'failed'
> {
  try {
    const {
      data: completedTask,
      error: completionError,
    } = await communityDb
      .from(PHOTO_CLEANUP_TABLE)
      .delete()
      .eq(
        'contribution_id',
        task.contribution_id,
      )
      .eq(
        'edition_id',
        task.edition_id,
      )
      .eq(
        'user_id',
        task.user_id,
      )
      .eq(
        'photo_storage_path',
        task.photo_storage_path,
      )
      .eq(
        'attempt_count',
        claimedTask.attempt_count,
      )
      .eq(
        'last_attempt_at',
        claimedTask.last_attempt_at,
      )
      .select('contribution_id')
      .maybeSingle<{
        contribution_id: string
      }>()

    if (completionError) {
      console.error(
        '[Edition community photo cleanup] Cleanup task finalization failed:',
        {
          contributionId:
            task.contribution_id,

          error:
            completionError,
        },
      )

      return 'failed'
    }

    if (!completedTask) {
      return 'already_processed'
    }

    return 'completed'
  } catch (error) {
    console.error(
      '[Edition community photo cleanup] Unexpected cleanup finalization failure:',
      {
        contributionId:
          task.contribution_id,

        error,
      },
    )

    return 'failed'
  }
}

// ============================================================
// COMMUNITY'S EDITION — PROCESS ONE CLEANUP TASK
//
// Processing sequence:
//
// 1. Verify retry eligibility.
// 2. Claim the exact task version.
// 3. Validate canonical photograph ownership.
// 4. Verify no existing contribution references the object.
// 5. Remove the photograph through the existing media helper.
// 6. Finalize the claimed durable cleanup task.
//
// Any unsuccessful operation retains the cleanup task.
//
// No original contribution is recreated or modified.
// ============================================================

async function processCleanupTask(
  task: PhotoCleanupRow,
): Promise<PhotoCleanupAttemptResult> {
  let attempted = false

  try {
    if (
      !isCleanupTaskEligible(
        task,
        Date.now(),
      )
    ) {
      return {
        outcome: 'deferred',
        attempted: false,
      }
    }

    // ========================================================
    // CLAIM CLEANUP ATTEMPT
    //
    // Claim before validating and processing the task so
    // blocked or repeatedly failing tasks also participate
    // in the retry backoff policy.
    // ========================================================

    const claim =
      await claimCleanupTask(task)

    if (!claim.claimed) {
      return {
        outcome: claim.failed
          ? 'failed'
          : 'already_processed',

        attempted: false,
      }
    }

    attempted = true

    // ========================================================
    // CANONICAL PHOTOGRAPH OWNERSHIP
    // ========================================================

    const identity =
      getCleanupIdentity(task)

    if (
      !isEditionCommunityPhotoStoragePath(
        task.photo_storage_path,
        identity,
      )
    ) {
      console.error(
        '[Edition community photo cleanup] Blocked noncanonical photograph cleanup task:',
        {
          contributionId:
            task.contribution_id,
        },
      )

      return {
        outcome: 'blocked',
        attempted,
      }
    }

    // ========================================================
    // VERIFY NO LIVE CONTRIBUTION REFERENCES THE OBJECT
    // ========================================================

    const referenceState =
      await verifyPhotographUnreferenced(
        task,
      )

    if (
      referenceState === 'referenced'
    ) {
      return {
        outcome: 'blocked',
        attempted,
      }
    }

    if (
      referenceState === 'failed'
    ) {
      return {
        outcome: 'failed',
        attempted,
      }
    }

    // ========================================================
    // PHYSICAL STORAGE REMOVAL
    //
    // Reuse the existing canonical-path-validated media
    // removal helper.
    //
    // Never delete directly from storage.objects.
    // ========================================================

    const storageDeleted =
      await removeEditionCommunityPhoto({
        identity,

        storagePath:
          task.photo_storage_path,
      })

    if (!storageDeleted) {
      // Preserve the durable cleanup task.
      //
      // Its recorded attempt metadata controls when it
      // becomes eligible for another cleanup attempt.

      return {
        outcome: 'failed',
        attempted,
      }
    }

    // ========================================================
    // FINALIZE SUCCESSFUL STORAGE CLEANUP
    // ========================================================

    const completion =
      await completeCleanupTask(
        task,
        claim.row,
      )

    return {
      outcome: completion,
      attempted,
    }
  } catch (error) {
    console.error(
      '[Edition community photo cleanup] Unexpected task processing failure:',
      {
        contributionId:
          task.contribution_id,

        error,
      },
    )

    return {
      outcome: 'failed',
      attempted,
    }
  }
}

// ============================================================
// COMMUNITY'S EDITION — PROCESS OUTSTANDING PHOTO CLEANUP
//
// Public server-side maintenance entry point.
//
// Outstanding cleanup tasks are loaded in bounded batches.
//
// Prioritize tasks that have never been attempted, followed
// by tasks with the oldest previous attempt timestamps.
//
// Apply exponential retry eligibility before processing.
//
// Tasks are processed sequentially.
//
// A failed task must not prevent independent tasks from
// being processed during the same maintenance invocation.
//
// Return operational counts only.
//
// Never return internal contributor IDs, photograph storage
// paths, raw database errors, or cleanup task contents.
// ============================================================

export async function
  processEditionCommunityPhotoCleanup(
    options: EditionCommunityPhotoCleanupOptions = {},
  ): Promise<EditionCommunityPhotoCleanupResult> {
  const startedAt = Date.now()

  const result =
    createCleanupResult()

  const batchSize =
    normalizePositiveInteger(
      options.batchSize,
      DEFAULT_BATCH_SIZE,
      MAX_BATCH_SIZE,
    )

  const requestedScanLimit =
    normalizePositiveInteger(
      options.scanLimit,
      DEFAULT_SCAN_LIMIT,
      MAX_SCAN_LIMIT,
    )

  const scanLimit =
    Math.max(
      batchSize,
      requestedScanLimit,
    )

  const processingBudgetMs =
    normalizePositiveInteger(
      options.processingBudgetMs,
      DEFAULT_PROCESSING_BUDGET_MS,
      MAX_PROCESSING_BUDGET_MS,
    )

  try {
    // ========================================================
    // LOAD OUTSTANDING CLEANUP TASKS
    //
    // Unattempted tasks are prioritized.
    //
    // Previously attempted tasks must be at least one
    // minute old before they can qualify for any retry.
    //
    // The full exponential backoff is independently
    // evaluated below for each returned task.
    //
    // This prevents freshly claimed tasks from consuming
    // the entire bounded candidate scan.
    // ========================================================

    const earliestRetryAt =
      new Date(
        Date.now() - MIN_RETRY_DELAY_MS,
      ).toISOString()

    const {
      data: cleanupTasks,
      error: queueReadError,
    } = await communityDb
      .from(PHOTO_CLEANUP_TABLE)
      .select(
        'contribution_id, edition_id, user_id, photo_storage_path, created_at, attempt_count, last_attempt_at',
      )
      .or(
        `last_attempt_at.is.null,last_attempt_at.lte.${earliestRetryAt}`,
      )
      .order(
        'last_attempt_at',
        {
          ascending: true,
          nullsFirst: true,
        },
      )
      .order(
        'created_at',
        {
          ascending: true,
        },
      )
      .order(
        'contribution_id',
        {
          ascending: true,
        },
      )
      .limit(scanLimit)

    if (queueReadError) {
      result.queueReadFailed = true

      console.error(
        '[Edition community photo cleanup] Unable to load outstanding cleanup tasks:',
        queueReadError,
      )

      return result
    }

    const tasks =
      (
        cleanupTasks ?? []
      ) as PhotoCleanupRow[]

    result.scanned =
      tasks.length

    result.scanLimitReached =
      tasks.length >= scanLimit

    // ========================================================
    // EVALUATE RETRY ELIGIBILITY
    // ========================================================

    const eligibilityTime =
      Date.now()

    const eligibleTasks =
      tasks.filter((task) =>
        isCleanupTaskEligible(
          task,
          eligibilityTime,
        ),
      )

    result.eligible =
      eligibleTasks.length

    result.deferred =
      tasks.length -
      eligibleTasks.length

    // ========================================================
    // BOUNDED SEQUENTIAL PROCESSING
    //
    // Limit total task-processing operations, including
    // failed claims and blocked tasks.
    //
    // Avoid starting additional work when the cooperative
    // processing time budget has expired.
    // ========================================================

    let processedTaskCount = 0

    for (const task of eligibleTasks) {
      if (
        processedTaskCount >= batchSize
      ) {
        result.batchLimitReached = true
        break
      }

      if (
        Date.now() - startedAt >=
          processingBudgetMs
      ) {
        result.processingBudgetReached = true
        break
      }

      processedTaskCount += 1

      const taskResult =
        await processCleanupTask(
          task,
        )

      if (taskResult.attempted) {
        result.attempted += 1
      }

      switch (taskResult.outcome) {
        case 'completed':
          result.completed += 1
          break

        case 'deferred':
          result.deferred += 1
          break

        case 'already_processed':
          result.alreadyProcessed += 1
          break

        case 'failed':
          result.failed += 1
          break

        case 'blocked':
          result.blocked += 1
          break
      }
    }

    return result
  } catch (error) {
    result.queueReadFailed = true

    console.error(
      '[Edition community photo cleanup] Unexpected cleanup batch failure:',
      error,
    )

    return result
  } finally {
    result.durationMs =
      Math.max(
        0,
        Date.now() - startedAt,
      )

    if (
      result.scanned > 0 ||
      result.queueReadFailed
    ) {
      console.info(
        '[Edition community photo cleanup] Cleanup batch completed:',
        result,
      )
    }
  }
}
