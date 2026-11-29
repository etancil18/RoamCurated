
'use client'

import {
  useEffect,
  useId,
  useState,
  useRef,
  type FormEvent,
  type ChangeEvent,
} from 'react'

import { useRouter } from 'next/navigation'

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Camera and X are used by the optional photograph interface.
// ArrowUpRight is used by the compact editorial invitation.
// ============================================================

import {
  Camera,
  X,
  ArrowUpRight,
} from 'lucide-react'

import RoamAuthSheet from '@/components/auth/RoamAuthSheet'
import { useUser } from '@/hooks/useUser'

// ============================================================
// COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
//
// Reuse the shared browser-safe community media contract.
//
// Server-side photograph processing and storage authorization
// remain exclusively within the authenticated API endpoint.
// ============================================================

import {
  EDITION_COMMUNITY_MEDIA_ACCEPT,
  validateEditionCommunityPhotoFile,
} from '@/lib/editorial/editionCommunityMedia'

// ============================================================
// COMMUNITY'S EDITION — SHARE YOUR ANSWER
//
// Venue-based contributions only.
// Existing authentication and contribution endpoint.
//
// Guests must authenticate before writing an answer.
//
// Valid submissions publish immediately through the
// authenticated server endpoint.
//
// Community answers remain separate from the original
// curated Edition and its venue slides.
// ============================================================

type CommunityVenue = {
  id: string
  name: string
  city: string | null
}

type EditionCommunitySubmissionProps = {
  editionId: string
  submissionsOpen: boolean
}

const MAX_OBSERVATION_LENGTH = 400

export default function EditionCommunitySubmission({
  editionId,
  submissionsOpen,
}: EditionCommunitySubmissionProps) {
  // ==========================================================
  // COMMUNITY'S EDITION — REFRESH PUBLISHED ANSWERS
  //
  // Refresh the server-rendered Edition after publication
  // without replacing or changing its existing route.
  // ==========================================================

  const router = useRouter()

  const { user, loading: authLoading } = useUser()

  const searchId = useId()
  const observationId = useId()

  // ==========================================================
  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
  //
  // A contribution may contain one optional personal photo.
  //
  // The photograph remains local until the contributor
  // explicitly publishes their answer.
  // ==========================================================

  const photoId = useId()

  const photoInputRef =
    useRef<HTMLInputElement | null>(null)

  const [selectedPhoto, setSelectedPhoto] =
    useState<File | null>(null)

  const [photoPreviewUrl, setPhotoPreviewUrl] =
    useState<string | null>(null)

  const [photoError, setPhotoError] =
    useState<string | null>(null)

  const [authSheetOpen, setAuthSheetOpen] =
    useState(false)

  const [formOpen, setFormOpen] =
    useState(false)

  const [query, setQuery] =
    useState('')

  const [venues, setVenues] =
    useState<CommunityVenue[]>([])

  const [selectedVenue, setSelectedVenue] =
    useState<CommunityVenue | null>(null)

  const [observation, setObservation] =
    useState('')

  const [searching, setSearching] =
    useState(false)

  const [submitting, setSubmitting] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<string | null>(null)

  // ==========================================================
  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPH PREVIEW
  //
  // Generate a temporary browser-local preview.
  //
  // Revoke the object URL when the selected photograph
  // changes, is removed, or the component unmounts.
  //
  // No photograph is uploaded during selection or preview.
  // ==========================================================

  useEffect(() => {
    if (!selectedPhoto) {
      setPhotoPreviewUrl(null)
      return
    }

    const objectUrl =
      URL.createObjectURL(selectedPhoto)

    setPhotoPreviewUrl(objectUrl)

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [selectedPhoto])

  // ==========================================================
  // CANONICAL VENUE SEARCH
  //
  // Search is debounced and aborts when the query changes.
  // Selecting a venue stores its canonical UUID.
  // ==========================================================

  useEffect(() => {
    const normalizedQuery = query.trim()

    if (
      !formOpen ||
      !submissionsOpen ||
      !user ||
      selectedVenue ||
      normalizedQuery.length < 2
    ) {
      setVenues([])
      setSearching(false)
      return
    }

    const controller = new AbortController()

    setSearching(true)

    const timeout = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: normalizedQuery,
        })

        const response = await fetch(
          `/api/editions/community-venues?${params.toString()}`,
          {
            signal: controller.signal,
            cache: 'no-store',
          },
        )

        if (!response.ok) {
          throw new Error('Venue search unavailable.')
        }

        const result: unknown = await response.json()

        if (
          !result ||
          typeof result !== 'object' ||
          !('venues' in result) ||
          !Array.isArray(result.venues)
        ) {
          throw new Error('Unexpected venue search response.')
        }

        const matches = result.venues.filter(
          (value): value is CommunityVenue =>
            Boolean(
              value &&
              typeof value === 'object' &&
              typeof value.id === 'string' &&
              typeof value.name === 'string' &&
              (
                value.city === null ||
                typeof value.city === 'string'
              ),
            ),
        )

        if (!controller.signal.aborted) {
          setVenues(matches)
        }
      } catch (searchError) {
        if (controller.signal.aborted) return

        console.warn(
          '[EditionCommunitySubmission] Venue search failed:',
          searchError,
        )

        setVenues([])
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false)
        }
      }
    }, 300)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [
    query,
    selectedVenue,
    formOpen,
    submissionsOpen,
    user,
  ])

  // ==========================================================
  // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPH SELECTION
  //
  // Clear only photograph-specific state.
  //
  // Existing venue selection, observation, authentication,
  // and form behavior remain unaffected.
  // ==========================================================

  function clearSelectedPhoto() {
    setSelectedPhoto(null)
    setPhotoPreviewUrl(null)
    setPhotoError(null)

    if (photoInputRef.current) {
      photoInputRef.current.value = ''
    }
  }

  function handlePhotoChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file =
      event.target.files?.[0] ?? null

    if (!file) {
      return
    }

    if (
      submitting ||
      !selectedVenue
    ) {
      event.target.value = ''
      return
    }

    setPhotoError(null)

    const validationError =
      validateEditionCommunityPhotoFile(file)

    if (validationError) {
      setSelectedPhoto(null)
      setPhotoPreviewUrl(null)
      setPhotoError(validationError)

      event.target.value = ''

      return
    }

    setPhotoPreviewUrl(null)
    setSelectedPhoto(file)
    setError(null)

    // Allow the same file to be selected again after
    // removal or when replacing the photograph.
    event.target.value = ''
  }

  if (!submissionsOpen) {
    return null
  }

  const trimmedObservation = observation.trim()

  const canSubmit =
    Boolean(user) &&
    Boolean(selectedVenue) &&
    trimmedObservation.length > 0 &&
    trimmedObservation.length <= MAX_OBSERVATION_LENGTH &&
    !submitting

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      !user ||
      !selectedVenue ||
      !canSubmit
    ) {
      return
    }

    setError(null)
    setSuccess(null)

    // ========================================================
    // COMMUNITY'S EDITION — PHOTOGRAPH PREPUBLICATION CHECK
    //
    // Photography remains optional.
    //
    // If an attempted photograph selection was invalid,
    // require the contributor to replace or explicitly
    // remove it before publishing.
    //
    // Do not silently discard a photograph the contributor
    // intended to include with their answer.
    // ========================================================

    if (photoError) {
      return
    }

    if (selectedPhoto) {
      const validationError =
        validateEditionCommunityPhotoFile(
          selectedPhoto,
        )

      if (validationError) {
        setPhotoError(validationError)
        return
      }
    }

    setSubmitting(true)

    try {
      // ======================================================
      // COMMUNITY'S EDITION — OPTIONAL PHOTOGRAPH PUBLICATION
      //
      // Preserve the original JSON request for text-only
      // answers.
      //
      // When a personal photograph is attached, use the
      // existing contribution endpoint's multipart contract.
      //
      // Do not manually set the multipart Content-Type.
      // The browser supplies the required boundary.
      //
      // No storage path, contribution ID, user ID, or
      // publication status is supplied by the client.
      // ======================================================

      let requestOptions: RequestInit

      if (selectedPhoto) {
        const formData = new FormData()

        formData.append(
          'venueId',
          selectedVenue.id,
        )

        formData.append(
          'observation',
          trimmedObservation,
        )

        formData.append(
          'photo',
          selectedPhoto,
        )

        requestOptions = {
          method: 'POST',
          credentials: 'same-origin',
          body: formData,
        }
      } else {
        requestOptions = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'same-origin',
          body: JSON.stringify({
            venueId: selectedVenue.id,
            observation: trimmedObservation,
          }),
        }
      }

      const response = await fetch(
        `/api/editions/${encodeURIComponent(
          editionId,
        )}/contributions`,
        requestOptions,
      )

      // ======================================================
      // COMMUNITY'S EDITION — PHOTOGRAPH REQUEST SIZE
      //
      // Hosting infrastructure may reject an oversized
      // multipart request before the contribution endpoint
      // can return its normal JSON response.
      // ======================================================

      if (
        selectedPhoto &&
        response.status === 413
      ) {
        throw new Error(
          'Your photograph is too large to upload. Choose an image that is 4 MB or smaller.',
        )
      }

      const result: unknown = await response.json()

      if (!response.ok) {
        const message =
          result &&
          typeof result === 'object' &&
          'error' in result &&
          typeof result.error === 'string'
            ? result.error
            : 'Unable to submit your answer.'

        throw new Error(message)
      }

      // ======================================================
      // COMMUNITY'S EDITION — IMMEDIATE PUBLICATION
      //
      // The authenticated server endpoint has accepted and
      // published the answer.
      //
      // No editorial approval step is required.
      // ======================================================

      setSuccess(
        'Your answer is live in Other Answers.',
      )

      setQuery('')
      setVenues([])
      setSelectedVenue(null)
      setObservation('')

      // ======================================================
      // COMMUNITY'S EDITION — PHOTOGRAPH PUBLICATION RESET
      //
      // Clear the local photograph and release its preview
      // following successful publication only.
      //
      // Failed publication retains the selected photograph
      // and existing form contents for retry.
      // ======================================================

      clearSelectedPhoto()

      setFormOpen(false)

      // ======================================================
      // COMMUNITY'S EDITION — REFRESH APPROVED ANSWERS
      //
      // Re-run the Edition's server-rendered data so the
      // newly published answer can appear immediately.
      //
      // Preserve the existing page and reader structure.
      // ======================================================

      router.refresh()
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to submit your answer.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  // ==========================================================
  // COMMUNITY'S EDITION — EDITORIAL INVITATION REFINEMENT
  //
  // Complement the simplified community introduction,
  // Inspired Outings indicator, and Other Answers section.
  //
  // The parent page already establishes the editorial
  // question and community participation context.
  //
  // Remove the redundant eyebrow, repeated question,
  // introductory paragraph, and oversized outer card.
  //
  // Present a quiet editorial invitation with a minimal
  // Share Your Answer action.
  //
  // Retain the public publication notice when the
  // contributor opens the form.
  //
  // Existing authentication, form state, venue search,
  // photograph handling, validation, publication,
  // feedback, and cancellation logic remain unchanged.
  // ==========================================================

  return (
    <div
      className="mt-10 border-t border-white/[0.06] pt-6 sm:mt-12 sm:pt-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="font-serif text-2xl font-normal tracking-[-0.035em] text-[#f5f3ef] sm:text-[1.75rem]">
            Add your perspective.
          </h3>

          {formOpen && user && (
            <p className="mt-2 max-w-xl text-xs leading-6 text-neutral-400">
              Your answer will appear publicly after
              you publish it.
            </p>
          )}
        </div>

        {!formOpen && (
          <button
            type="button"
            disabled={authLoading}
            onClick={() => {
              setError(null)
              setSuccess(null)

              if (!user) {
                setAuthSheetOpen(true)
                return
              }

              setFormOpen(true)
            }}
            className="group inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-[#d2ab86] transition-colors hover:text-[#f1d0af] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-wait disabled:opacity-60"
          >
            Share Your Answer

            <ArrowUpRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </button>
        )}
      </div>

      {success && (
        <p
          role="status"
          className="mt-6 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.08] p-4 text-sm leading-6 text-emerald-200"
        >
          {success}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-xl border border-red-400/20 bg-red-400/[0.08] p-4 text-sm leading-6 text-red-200"
        >
          {error}
        </p>
      )}

      {formOpen && user && (
        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-6 border-t border-white/[0.09] pt-8"
        >
          <div>
            <label
              htmlFor={searchId}
              className="block text-xs font-bold uppercase tracking-[0.13em] text-[#e7c5a5]"
            >
              Find a Roam place
            </label>

            <input
              id={searchId}
              type="search"
              value={query}
              maxLength={80}
              autoComplete="off"
              placeholder="Search for a venue by name"
              disabled={submitting}
              onChange={(event) => {
                setQuery(event.target.value)
                setSelectedVenue(null)
                setError(null)

                // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
                //
                // A photograph belongs to the currently
                // selected venue. Changing the venue search
                // clears the attachment to prevent accidental
                // attribution to a different place.

                clearSelectedPhoto()
              }}
              className="mt-3 min-h-12 w-full rounded-xl border border-white/15 bg-[#111315] px-4 text-[16px] leading-6 text-[#f5f3ef] caret-[#d2ab86] outline-none placeholder:text-neutral-400 focus:border-[#d2ab86]/60 focus:ring-1 focus:ring-[#d2ab86]/20 [color-scheme:dark] [-webkit-text-fill-color:#f5f3ef] placeholder:[-webkit-text-fill-color:#a3a3a3]"
            />

            {selectedVenue ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] p-4">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {selectedVenue.name}
                  </p>

                  {selectedVenue.city && (
                    <p className="mt-1 text-xs text-neutral-400">
                      {selectedVenue.city}
                    </p>
                  )}
                </div>

                <span className="text-xs font-semibold text-emerald-300">
                  Selected
                </span>
              </div>
            ) : (
              <>
                {searching && (
                  <p
                    role="status"
                    className="mt-3 text-xs text-neutral-400"
                  >
                    Searching Roam places…
                  </p>
                )}

                {!searching && venues.length > 0 && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#111315]">
                    {venues.map((venue) => (
                      <button
                        key={venue.id}
                        type="button"
                        onClick={() => {
                          setSelectedVenue(venue)
                          setQuery(venue.name)
                          setVenues([])
                          setError(null)
                        }}
                        className="flex min-h-12 w-full flex-col items-start justify-center border-b border-white/[0.07] px-4 py-3 text-left transition last:border-b-0 hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86]"
                      >
                        <span className="text-sm font-semibold text-white">
                          {venue.name}
                        </span>

                        {venue.city && (
                          <span className="mt-1 text-xs text-neutral-400">
                            {venue.city}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {!searching &&
                  query.trim().length >= 2 &&
                  venues.length === 0 && (
                    <p className="mt-3 text-xs leading-5 text-neutral-500">
                      No matching places shown. Try another
                      name if your place is not listed.
                    </p>
                  )}
              </>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor={observationId}
                className="text-xs font-bold uppercase tracking-[0.13em] text-[#e7c5a5]"
              >
                Your observation
              </label>

              <span className="text-xs tabular-nums text-neutral-500">
                {observation.length}/{MAX_OBSERVATION_LENGTH}
              </span>
            </div>

            <textarea
              id={observationId}
              value={observation}
              maxLength={MAX_OBSERVATION_LENGTH}
              rows={5}
              required
              disabled={submitting}
              placeholder="What makes this place worth adding?"
              onChange={(event) => {
                setObservation(event.target.value)
                setError(null)
              }}
              className="mt-3 w-full resize-y rounded-xl border border-white/15 bg-[#111315] p-4 text-[16px] leading-7 text-[#f5f3ef] caret-[#d2ab86] outline-none placeholder:text-neutral-400 focus:border-[#d2ab86]/60 focus:ring-1 focus:ring-[#d2ab86]/20 [color-scheme:dark] [-webkit-text-fill-color:#f5f3ef] placeholder:[-webkit-text-fill-color:#a3a3a3]"
            />

            <p className="mt-2 text-xs leading-5 text-neutral-500">
              Keep it specific and personal. Avoid private
              information about other people.
            </p>
          </div>

          {/* ==================================================

              COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY

              One optional photograph per contribution.

              The photograph is previewed locally and uploaded
              only when Publish Your Answer is submitted.

              Existing venue cover photography is not modified.

              Canonical venue cover fallback is handled by the
              public community read model and presentation.

              ================================================== */}

          <div>
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor={photoId}
                className="text-xs font-bold uppercase tracking-[0.13em] text-[#e7c5a5]"
              >
                Your photograph
              </label>

              <span className="text-xs text-neutral-500">
                Optional
              </span>
            </div>

            <input
              ref={photoInputRef}
              id={photoId}
              type="file"
              accept={EDITION_COMMUNITY_MEDIA_ACCEPT}
              disabled={
                submitting ||
                !selectedVenue
              }
              onChange={handlePhotoChange}
              aria-describedby={`${photoId}-description`}
              className="sr-only"
            />

            {selectedPhoto ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-[#d2ab86]/20 bg-black/30">
                {photoPreviewUrl && (
                  <div className="relative flex max-h-[320px] min-h-32 items-center justify-center overflow-hidden bg-black/40">
                    {/* Local object URLs are temporary browser
                        previews, not remote optimized images. */}

                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoPreviewUrl}
                      alt={
                        selectedVenue
                          ? `Your photograph of ${selectedVenue.name}`
                          : 'Your selected photograph'
                      }
                      className="max-h-[320px] w-full object-contain"
                    />
                  </div>
                )}

                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#e7c5a5]">
                      Personal photograph
                    </p>

                    <p className="mt-1 truncate text-xs text-neutral-500">
                      {selectedPhoto.name}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        submitting ||
                        !selectedVenue
                      }
                      onClick={() => {
                        photoInputRef.current?.click()
                      }}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/10 px-3 text-xs font-semibold text-neutral-300 transition hover:border-[#d2ab86]/30 hover:text-[#e7c5a5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Replace
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={clearSelectedPhoto}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-semibold text-neutral-400 transition hover:border-red-400/25 hover:text-red-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <X
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />

                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={
                  submitting ||
                  !selectedVenue
                }
                onClick={() => {
                  photoInputRef.current?.click()
                }}
                className="mt-3 flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#d2ab86]/25 bg-[#d2ab86]/[0.035] px-5 py-6 text-center transition hover:border-[#d2ab86]/50 hover:bg-[#d2ab86]/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Camera
                  aria-hidden="true"
                  className="h-6 w-6 text-[#d2ab86]"
                />

                <span className="text-sm font-semibold text-[#e7c5a5]">
                  Add a photograph
                </span>

                <span className="text-xs leading-5 text-neutral-500">
                  {selectedVenue
                    ? 'Share a photo from your own experience.'
                    : 'Select a Roam place first.'}
                </span>

                <span className="text-[10px] text-neutral-500">
                  JPG, PNG, WebP or AVIF · 4 MB max
                </span>
              </button>
            )}

            <p
              id={`${photoId}-description`}
              className="mt-3 text-xs leading-5 text-neutral-500"
            >
              Show this place through your eyes. Only share
              photographs you own or have permission to publish.
              Your photograph will appear publicly alongside
              your answer.
            </p>

            {photoError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-red-400/20 bg-red-400/[0.08] p-3"
              >
                <p className="text-xs leading-5 text-red-200">
                  {photoError}
                </p>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={clearSelectedPhoto}
                  className="mt-2 inline-flex min-h-10 items-center text-xs font-semibold text-neutral-300 underline underline-offset-4 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:opacity-40"
                >
                  Continue without a photograph
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={
                !canSubmit ||
                Boolean(photoError)
              }
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#d2ab86] px-6 text-sm font-bold text-[#17120e] transition hover:bg-[#e7c5a5] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? 'Publishing…'
                : 'Publish Your Answer'}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setFormOpen(false)
                setError(null)

                // COMMUNITY'S EDITION — PERSONAL PHOTOGRAPHY
                //
                // Release the optional local photograph when
                // the contributor cancels the form.
                //
                // Preserve the existing text draft and
                // venue-selection behavior.

                clearSelectedPhoto()
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 px-5 text-sm font-semibold text-neutral-300 transition hover:bg-white/[0.06]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <RoamAuthSheet
        open={authSheetOpen}
        onClose={() => {
          setAuthSheetOpen(false)
        }}
        onAuthenticated={async () => {
          setAuthSheetOpen(false)
          setFormOpen(true)
        }}
        title="Your perspective belongs here"
        description="Sign in or create your Roam account to recommend a place for this Edition."
        submitLabel="Continue to Your Answer"
        postAuthPath={`/editions/${encodeURIComponent(
          editionId,
        )}#edition-community-heading`}
      />
    </div>
  )
}
