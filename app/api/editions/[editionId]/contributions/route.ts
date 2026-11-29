
import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Generate a trusted contribution identity before uploading
// an optional contribution-specific photograph.
// ============================================================

import { randomUUID } from 'node:crypto'

import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServerApi } from '@/lib/supabase/server-api'
import { getPublicEdition } from '@/lib/editorial/publicEditions'

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Reuse the dedicated community media infrastructure.
//
// Existing creator media, avatars, Flow snapshots and
// canonical venue photography remain completely unaffected.
// ============================================================

import {
  EDITION_COMMUNITY_MEDIA_LIMITS,
  buildEditionCommunityPhotoStoragePath,
  validateEditionCommunityPhotoFile,
} from '@/lib/editorial/editionCommunityMedia'

import {
  EditionCommunityPhotoValidationError,
  processEditionCommunityPhoto,
  uploadEditionCommunityPhoto,
  removeEditionCommunityPhoto,
} from '@/lib/editorial/editionCommunityMedia.server'

export const runtime = 'nodejs'

const communityDb =
  supabaseAdmin as unknown as SupabaseClient

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MAX_OBSERVATION_LENGTH = 400

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY REQUEST LIMIT
//
// Allow room for multipart boundaries, the canonical venue
// identifier, and the existing observation.
//
// The photograph itself remains subject to the stricter
// maximumInputBytes limit in the shared media contract.
//
// Content-Length is an early rejection mechanism only.
// Deployment-level request limits remain necessary.
// ============================================================

const MAX_MULTIPART_REQUEST_BYTES =
  EDITION_COMMUNITY_MEDIA_LIMITS.maximumInputBytes +
  64 * 1024

// ============================================================
// COMMUNITY'S EDITION — IMMEDIATE PUBLICATION SAFEGUARDS
//
// Allow up to three submissions per authenticated user,
// per Edition, within a rolling 24-hour window.
//
// Also require at least 60 seconds between submissions
// for that user and Edition.
//
// Submission history is maintained independently of
// deletable community contributions.
//
// Deleting an answer must not reset either rate limit.
//
// These application-level checks reject ineligible requests
// before photograph processing or storage uploads.
//
// The database submission trigger independently enforces
// both limits and records successful submission history
// within the contribution insertion transaction.
//
// Infrastructure throttling remains necessary for broader
// production abuse protection.
// ============================================================

const MAX_DAILY_SUBMISSIONS = 3

const SUBMISSION_WINDOW_MS =
  24 * 60 * 60 * 1000

const MIN_SUBMISSION_INTERVAL_MS =
  60 * 1000

type RouteContext = {
  params: Promise<{
    editionId: string
  }>
}

// ============================================================
// COMMUNITY'S EDITION — SUBMIT AN OTHER ANSWER
//
// Authenticated users only.
// Venue-based answers for the initial release.
//
// Valid submissions publish immediately as "approved".
// No manual editorial approval is required.
//
// Public contributions remain separate from original
// curated Edition items.
//
// Service-role access is used only AFTER verifying the
// Supabase user and all submission eligibility rules.
// ============================================================

export async function POST(
  request: Request,
  { params }: RouteContext,
) {
  const { editionId } = await params

  if (!UUID_PATTERN.test(editionId)) {
    return NextResponse.json(
      { error: 'Invalid Edition.' },
      { status: 400 },
    )
  }

  // ==========================================================
  // REQUEST ORIGIN
  // ==========================================================

  const origin = request.headers.get('origin')

  if (
    origin &&
    origin !== new URL(request.url).origin
  ) {
    return NextResponse.json(
      { error: 'Invalid request origin.' },
      { status: 403 },
    )
  }

  // ==========================================================
  // AUTHENTICATION
  // ==========================================================

  const supabase = await supabaseServerApi()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Sign in to share your answer.' },
      { status: 401 },
    )
  }

  // ==========================================================
  // EDITION PUBLICATION ELIGIBILITY
  //
  // Reuse existing Edition publication enforcement.
  // Draft, in-review, and unpublished Editions are excluded.
  // ==========================================================

  const edition = await getPublicEdition(editionId)

  if (!edition) {
    return NextResponse.json(
      { error: 'Edition unavailable.' },
      { status: 404 },
    )
  }

  // ==========================================================
  // COMMUNITY CONFIGURATION
  //
  // The community section must be explicitly enabled,
  // and submissions must be open.
  // ==========================================================

  const {
    data: config,
    error: configError,
  } = await communityDb
    .from('roam_editorial_edition_community_config')
    .select('edition_id')
    .eq('edition_id', edition.id)
    .eq('is_enabled', true)
    .eq('submissions_open', true)
    .maybeSingle()

  if (configError) {
    console.error(
      '[Edition contributions] Configuration lookup failed:',
      configError,
    )

    return NextResponse.json(
      { error: 'Unable to accept contributions.' },
      { status: 500 },
    )
  }

  if (!config) {
    return NextResponse.json(
      {
        error:
          'Community submissions are not open for this Edition.',
      },
      { status: 403 },
    )
  }

  // ==========================================================
  // INPUT VALIDATION
  // ==========================================================

  let body: unknown

  // ==========================================================
  // COMMUNITY'S EDITION — OPTIONAL PHOTOGRAPH INPUT
  //
  // Preserve the existing JSON request format for text-only
  // contributions.
  //
  // Contributions containing a personal photograph use
  // multipart/form-data with:
  //
  // - venueId
  // - observation
  // - photo
  //
  // The client cannot supply a contribution ID, storage
  // path, image URL, or publication status.
  // ==========================================================

  let photoFile: Blob | null = null

  const contentType =
    request.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase() ?? ''

  try {
    if (contentType === 'multipart/form-data') {
      const contentLength =
        request.headers.get('content-length')

      if (contentLength !== null) {
        const declaredLength =
          Number(contentLength)

        if (
          Number.isFinite(declaredLength) &&
          declaredLength >
            MAX_MULTIPART_REQUEST_BYTES
        ) {
          return NextResponse.json(
            {
              error:
                'Your photograph must be 4 MB or smaller.',
            },
            { status: 413 },
          )
        }
      }

      const formData =
        await request.formData()

      const venueEntries =
        formData.getAll('venueId')

      const observationEntries =
        formData.getAll('observation')

      const photoEntries =
        formData.getAll('photo')

      if (
        venueEntries.length !== 1 ||
        observationEntries.length !== 1 ||
        typeof venueEntries[0] !== 'string' ||
        typeof observationEntries[0] !== 'string'
      ) {
        return NextResponse.json(
          { error: 'Invalid contribution.' },
          { status: 400 },
        )
      }

      if (
        photoEntries.length >
          EDITION_COMMUNITY_MEDIA_LIMITS.maximumPhotos
      ) {
        return NextResponse.json(
          {
            error:
              'You can attach only one photograph to your answer.',
          },
          { status: 400 },
        )
      }

      // Reject file uploads outside the dedicated photo
      // field. Community answers support one image only.
      let unexpectedFile = false

      formData.forEach((value, key) => {
        if (
          typeof value !== 'string' &&
          key !== 'photo'
        ) {
          unexpectedFile = true
        }
      })

      if (unexpectedFile) {
        return NextResponse.json(
          { error: 'Invalid photograph attachment.' },
          { status: 400 },
        )
      }

      const uploadedPhoto =
        photoEntries[0]

      if (uploadedPhoto !== undefined) {
        if (
          typeof uploadedPhoto === 'string' ||
          !(uploadedPhoto instanceof Blob)
        ) {
          return NextResponse.json(
            { error: 'Invalid photograph attachment.' },
            { status: 400 },
          )
        }

        const photoValidationError =
          validateEditionCommunityPhotoFile(
            uploadedPhoto,
          )

        if (photoValidationError) {
          return NextResponse.json(
            { error: photoValidationError },
            { status: 400 },
          )
        }

        photoFile = uploadedPhoto
      }

      body = {
        venueId: venueEntries[0],
        observation: observationEntries[0],
      }
    } else {
      // Existing text-only JSON submission behavior.
      body = await request.json()
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 },
    )
  }

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    return NextResponse.json(
      { error: 'Invalid contribution.' },
      { status: 400 },
    )
  }

  const input = body as Record<string, unknown>

  const venueId =
    typeof input.venueId === 'string'
      ? input.venueId.trim()
      : ''

  const observation =
    typeof input.observation === 'string'
      ? input.observation.trim()
      : ''

  if (!UUID_PATTERN.test(venueId)) {
    return NextResponse.json(
      { error: 'Select a valid Roam venue.' },
      { status: 400 },
    )
  }

  if (
    observation.length < 1 ||
    observation.length > MAX_OBSERVATION_LENGTH
  ) {
    return NextResponse.json(
      {
        error:
          'Your observation must be between 1 and 400 characters.',
      },
      { status: 400 },
    )
  }

  // ==========================================================
  // CANONICAL VENUE VALIDATION
  //
  // Community members may recommend venues beyond the
  // original Edition selections.
  //
  // Only existing Roam venue records are accepted.
  // ==========================================================

  const {
    data: venue,
    error: venueError,
  } = await communityDb
    .from('venues')
    .select('id')
    .eq('id', venueId)
    .maybeSingle()

  if (venueError) {
    console.error(
      '[Edition contributions] Venue lookup failed:',
      venueError,
    )

    return NextResponse.json(
      { error: 'Unable to verify venue.' },
      { status: 500 },
    )
  }

  if (!venue) {
    return NextResponse.json(
      { error: 'Venue not found.' },
      { status: 404 },
    )
  }

  // ==========================================================
  // DUPLICATE ACTIVE CONTRIBUTION GUARD
  //
  // Preserve the original duplicate protection.
  //
  // A user cannot repeatedly publish the same venue
  // while an existing answer is pending or approved.
  //
  // Rejected contributions may be resubmitted, subject
  // to the new rolling submission limits below.
  // ==========================================================

  const {
    data: existingContributions,
    error: existingError,
  } = await communityDb
    .from('roam_editorial_edition_contributions')
    .select('id')
    .eq('edition_id', edition.id)
    .eq('user_id', user.id)
    .eq('venue_id', venueId)
    .in('status', ['pending', 'approved'])
    .limit(1)

  if (existingError) {
    console.error(
      '[Edition contributions] Duplicate lookup failed:',
      existingError,
    )

    return NextResponse.json(
      { error: 'Unable to verify contribution.' },
      { status: 500 },
    )
  }

  if ((existingContributions ?? []).length > 0) {
    return NextResponse.json(
      {
        error:
          'You have already submitted an answer for this venue.',
      },
      { status: 409 },
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — DELETION-SAFE ROLLING LIMIT
  //
  // Count successful submission events within the past
  // 24 hours using the private operational history ledger.
  //
  // Submission history is independent of the continued
  // existence or publication status of a contribution.
  //
  // Neither rejection nor permanent contribution deletion
  // can reset the contributor's rolling submission limit.
  //
  // This application-level check prevents unnecessary
  // photograph processing and uploads for requests that
  // have already exceeded their submission allowance.
  //
  // The database submission trigger remains authoritative.
  // ==========================================================

  const now = Date.now()

  const windowStart = new Date(
    now - SUBMISSION_WINDOW_MS,
  ).toISOString()

  const {
    count: recentSubmissionCount,
    error: recentSubmissionError,
  } = await communityDb
    .from('roam_editorial_edition_contribution_submission_events')
    .select('contribution_id', {
      count: 'exact',
      head: true,
    })
    .eq('edition_id', edition.id)
    .eq('user_id', user.id)
    .gte('created_at', windowStart)

  if (recentSubmissionError) {
    console.error(
      '[Edition contributions] Submission limit lookup failed:',
      recentSubmissionError,
    )

    return NextResponse.json(
      { error: 'Unable to verify submission limit.' },
      { status: 500 },
    )
  }

  if (
    (recentSubmissionCount ?? 0) >=
    MAX_DAILY_SUBMISSIONS
  ) {
    return NextResponse.json(
      {
        error:
          'You can share up to three answers per Edition within 24 hours. Please return later.',
      },
      { status: 429 },
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — DELETION-SAFE SUBMISSION INTERVAL
  //
  // Prevent rapid sequential submissions from one account
  // within the same Edition.
  //
  // Read the latest successful submission event from the
  // durable history ledger, not the deletable contribution.
  //
  // Deleting an answer cannot reset the 60-second interval.
  //
  // The rolling 24-hour limit remains in effect, and the
  // database submission trigger independently enforces
  // both submission safeguards.
  // ==========================================================

  const {
    data: latestSubmission,
    error: latestSubmissionError,
  } = await communityDb
    .from('roam_editorial_edition_contribution_submission_events')
    .select('created_at')
    .eq('edition_id', edition.id)
    .eq('user_id', user.id)
    .order('created_at', {
      ascending: false,
    })
    .limit(1)
    .maybeSingle()

  if (latestSubmissionError) {
    console.error(
      '[Edition contributions] Submission interval lookup failed:',
      latestSubmissionError,
    )

    return NextResponse.json(
      { error: 'Unable to verify submission timing.' },
      { status: 500 },
    )
  }

  if (latestSubmission?.created_at) {
    const latestCreatedAt = new Date(
      latestSubmission.created_at,
    ).getTime()

    if (
      Number.isFinite(latestCreatedAt) &&
      now - latestCreatedAt <
        MIN_SUBMISSION_INTERVAL_MS
    ) {
      return NextResponse.json(
        {
          error:
            'Please wait at least one minute between answers.',
        },
        { status: 429 },
      )
    }
  }

  // ==========================================================
  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
  //
  // All existing authentication, Edition eligibility,
  // community availability, venue validation, duplicate
  // protection and submission limits have passed.
  //
  // Only now may a personal photograph be decoded,
  // normalized and uploaded.
  //
  // Generate a trusted contribution identity only when
  // photography requires a canonical storage destination.
  //
  // Text-only answers retain their existing database-
  // generated contribution identity.
  // ==========================================================

  let photoIdentity: {
    userId: string
    editionId: string
    contributionId: string
  } | null = null

  let photoStoragePath: string | null = null

  // ==========================================================
  // COMMUNITY'S EDITION — SAFE PHOTOGRAPH CLEANUP
  //
  // Storage and PostgreSQL writes are separate operations.
  //
  // Before removing an uploaded photograph after an
  // unsuccessful publication response, verify that no
  // contribution actually references the photograph.
  //
  // An ambiguous database/network failure must never
  // cause deletion of media belonging to a persisted answer.
  //
  // If database state cannot be verified, retain the
  // object for subsequent orphan reconciliation.
  // ==========================================================

  async function cleanupUnpublishedPhoto(): Promise<void> {
    if (!photoIdentity || !photoStoragePath) {
      return
    }

    try {
      const {
        data: persistedContribution,
        error: verificationError,
      } = await communityDb
        .from('roam_editorial_edition_contributions')
        .select('id')
        .eq('photo_storage_path', photoStoragePath)
        .limit(1)
        .maybeSingle()

      if (verificationError) {
        console.error(
          '[Edition contributions] Photograph cleanup verification failed:',
          {
            contributionId:
              photoIdentity.contributionId,

            error:
              verificationError,
          },
        )

        return
      }

      if (persistedContribution) {
        return
      }

      await removeEditionCommunityPhoto({
        identity: photoIdentity,
        storagePath: photoStoragePath,
      })
    } catch (cleanupError) {
      console.error(
        '[Edition contributions] Unexpected photograph cleanup failure:',
        cleanupError,
      )
    }
  }

  if (photoFile) {
    try {
      const processedPhoto =
        await processEditionCommunityPhoto(
          photoFile,
        )

      photoIdentity = {
        userId: user.id,
        editionId: edition.id,
        contributionId: randomUUID(),
      }

      photoStoragePath =
        buildEditionCommunityPhotoStoragePath(
          photoIdentity,
        )

      // The upload helper independently derives the same
      // canonical storage destination and disables upsert.
      await uploadEditionCommunityPhoto({
        identity: photoIdentity,
        photo: processedPhoto,
      })
    } catch (photoError) {
      if (
        photoError instanceof
        EditionCommunityPhotoValidationError
      ) {
        return NextResponse.json(
          { error: photoError.message },
          { status: 400 },
        )
      }

      console.error(
        '[Edition contributions] Photograph preparation failed:',
        photoError,
      )

      // An upload failure may be ambiguous. Retain the
      // attempted object for orphan reconciliation rather
      // than deleting an object whose ownership or write
      // outcome has not been conclusively established.

      return NextResponse.json(
        {
          error:
            'Unable to prepare your photograph. Please try again.',
        },
        { status: 500 },
      )
    }
  }

  // ==========================================================
  // COMMUNITY'S EDITION — IMMEDIATE PUBLICATION
  //
  // user_id is taken from verified authentication.
  // status is controlled exclusively by the server.
  //
  // A valid answer becomes publicly visible immediately
  // through the existing approved-only public read model.
  //
  // Roamers cannot supply:
  // - reviewed_by
  // - reviewed_at
  // - featured_at
  // - publication status
  //
  // This does NOT modify roam_editorial_edition_items
  // or any part of the original curated Edition.
  // ==========================================================

  // ==========================================================
  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPH ASSOCIATION
  //
  // Only a photograph processed and uploaded by this
  // authenticated request may be associated with the answer.
  //
  // The contribution UUID and storage path are generated
  // exclusively on the server.
  //
  // Existing text-only inserts retain their original
  // payload and database-generated defaults.
  // ==========================================================

  const contributionPayload = {
    edition_id: edition.id,
    user_id: user.id,
    venue_id: venueId,
    observation,
    status: 'approved',

    ...(photoIdentity && photoStoragePath
      ? {
          id: photoIdentity.contributionId,
          photo_storage_path: photoStoragePath,
        }
      : {}),
  }

  const publishContribution = () =>
    communityDb
      .from('roam_editorial_edition_contributions')
      .insert(contributionPayload)
      .select('id, status')
      .single()

  const {
    data: contribution,
    error: insertError,
  } = await (async () => {
    try {
      return await publishContribution()
    } catch (unexpectedInsertError) {
      // An unexpected transport failure does not establish
      // whether PostgreSQL committed the contribution.
      //
      // Preserve potentially referenced photography until
      // the publication outcome can be reconciled.

      console.error(
        '[Edition contributions] Unexpected publication failure:',
        unexpectedInsertError,
      )

      if (!photoIdentity) {
        // Preserve the original text-only exception behavior.
        throw unexpectedInsertError
      }

      return {
        data: null,
        error: {
          code: '',
          message: 'Unexpected publication failure.',
        },
      }
    }
  })()

  if (insertError) {
    console.error(
      '[Edition contributions] Insert failed:',
      insertError,
    )

    // ========================================================
    // COMMUNITY'S EDITION — FAILED PHOTOGRAPH PUBLICATION
    //
    // A PostgreSQL integrity constraint violation establishes
    // that the attempted insert was rejected.
    //
    // Before deleting the associated uploaded photograph,
    // independently verify it is not referenced by a
    // contribution.
    //
    // Ambiguous transport failures retain the object for
    // subsequent reconciliation.
    // ========================================================

    if (insertError.code.startsWith('23')) {
      await cleanupUnpublishedPhoto()
    }

    // ========================================================
    // COMMUNITY'S EDITION — ATOMIC SUBMISSION RATE LIMITS
    //
    // The database submission trigger independently checks
    // durable submission history within the contribution
    // insertion transaction.
    //
    // A concurrent publication may pass the application's
    // early checks but subsequently exceed the database's
    // authoritative submission limits.
    //
    // Translate only the two explicitly named PostgreSQL
    // rate-limit violations into the existing HTTP 429
    // responses.
    //
    // Photograph cleanup has already been attempted above
    // because both trigger violations use SQLSTATE 23514.
    //
    // No successful contribution or submission event remains
    // when the database rejects the insertion transaction.
    // ========================================================

    if (
      insertError.code === '23514' &&
      insertError.message ===
        'edition_community_daily_submission_limit'
    ) {
      return NextResponse.json(
        {
          error:
            'You can share up to three answers per Edition within 24 hours. Please return later.',
        },
        { status: 429 },
      )
    }

    if (
      insertError.code === '23514' &&
      insertError.message ===
        'edition_community_submission_interval_limit'
    ) {
      return NextResponse.json(
        {
          error:
            'Please wait at least one minute between answers.',
        },
        { status: 429 },
      )
    }

    // ========================================================
    // COMMUNITY'S EDITION — DATABASE DUPLICATE PROTECTION
    //
    // The new partial unique index independently enforces
    // the existing same-user, same-Edition, same-venue rule.
    //
    // A concurrent duplicate submission must return the
    // existing duplicate-answer response rather than an
    // unexpected HTTP 500 error.
    // ========================================================

    if (
      insertError.code === '23505' &&
      insertError.message.includes(
        'edition_contributions_active_author_venue_uidx',
      )
    ) {
      return NextResponse.json(
        {
          error:
            'You have already submitted an answer for this venue.',
        },
        { status: 409 },
      )
    }

    return NextResponse.json(
      { error: 'Unable to publish your answer.' },
      { status: 500 },
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — PUBLICATION RESULT SAFEGUARD
  //
  // Do not report successful publication when the database
  // has not returned the newly created contribution.
  //
  // Retain any associated photograph if the publication
  // outcome is ambiguous.
  // ==========================================================

  if (!contribution) {
    console.error(
      '[Edition contributions] Publication returned no contribution.',
    )

    return NextResponse.json(
      { error: 'Unable to publish your answer.' },
      { status: 500 },
    )
  }

  // ==========================================================
  // COMMUNITY'S EDITION — PUBLICATION CONFIRMATION
  //
  // The client can refresh the Edition's server-rendered
  // approved-answer list after receiving this response.
  // ==========================================================

  return NextResponse.json(
    {
      id: contribution.id,
      status: contribution.status,
      message: 'Your answer is live in Other Answers.',
    },
    { status: 201 },
  )
}
