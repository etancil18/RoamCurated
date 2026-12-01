
'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'

import { useRouter } from 'next/navigation'

import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react'

import RoamAuthSheet from '@/components/auth/RoamAuthSheet'
import { useUser } from '@/hooks/useUser'

import {
  FIELDWORK_LIMITS,
  getFieldworkMarketLabel,
  getFieldworkTextLength,
  isFieldworkUuid,
  isFieldworkVenueCityKey,
  validateFieldworkRecommendation,
  validateFieldworkVenueSearch,
  type FieldworkVenueCityKey,
} from '@/lib/editorial/editionFieldworkValidation'

// ============================================================
// ROAM EDITIONS — FIELDWORK RECOMMENDATIONS
//
// Authenticated participation in explicitly announced,
// pre-publication editorial initiatives.
//
// Fieldwork recommendations remain private editorial
// research.
//
// This component does not:
//
// - Publish community perspectives
// - Publish canonical Editions
// - Modify editorial slides
// - Automatically include recommended venues
// - Establish public contributor attribution
// - Generate signed Edition referrals
// - Record Inspired Outings
// - Modify Community's Edition functionality
//
// All persisted recommendation mutations are delegated to
// the dedicated authenticated Fieldwork submission endpoint.
//
// Database functions remain authoritative for:
//
// - Edition eligibility
// - Recommendation availability
// - Canonical venue geography
// - Contributor authentication
// - Duplicate recommendation protection
// - Submission limits
// ============================================================

// ============================================================
// FIELDWORK — COMPONENT CONTRACT
// ============================================================

type EditionFieldworkSubmissionProps = {
  editionId: string
  submissionsOpen: boolean
}

// ============================================================
// FIELDWORK — CANONICAL VENUE CONTRACT
//
// The selected place must originate from the dedicated
// Edition-scoped canonical venue search endpoint.
//
// Never accept arbitrary venue names or URLs as persisted
// venue identity.
// ============================================================

type FieldworkVenue = {
  id: string
  name: string
  city: FieldworkVenueCityKey
}

type FieldworkSubmissionSuccess = {
  submissionId: string
  status: 'submitted'
  message: string
}

type FieldworkSearchState = {
  query: string
  venues: FieldworkVenue[]
  searching: boolean
  error: string | null
}

const EMPTY_SEARCH_STATE: FieldworkSearchState = {
  query: '',
  venues: [],
  searching: false,
  error: null,
}

// ============================================================
// FIELDWORK — SEARCH CONFIGURATION
// ============================================================

const SEARCH_DEBOUNCE_MS = 300

// ============================================================
// FIELDWORK — VISUAL SYSTEM
//
// Match the existing Roam editorial canvas and restrained
// champagne accent treatment.
//
// Keep form inputs at 16px on mobile to avoid unnecessary
// browser zoom during text entry.
// ============================================================

const INPUT_CLASS =
  'w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-base leading-relaxed text-[#f5f3ef] outline-none transition placeholder:text-neutral-500 focus:border-[#d2ab86]/60 focus:ring-2 focus:ring-[#d2ab86]/10 disabled:cursor-not-allowed disabled:opacity-50'

const LABEL_CLASS =
  'text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d2ab86]'

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d2ab86] px-5 py-3 text-sm font-semibold text-[#17120e] transition hover:bg-[#e7c5a5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm font-medium text-neutral-300 transition hover:border-white/25 hover:bg-white/[0.04] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40'

// ============================================================
// FIELDWORK — RESPONSE VALIDATION
//
// Validate server responses before applying them to the
// contributor interface.
//
// Public venue search results contain only canonical venue
// identity, name, and geographic market.
//
// Successful recommendation responses must contain a valid
// newly created submission UUID and the initial submitted
// review state.
// ============================================================

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function isFieldworkVenue(
  value: unknown,
): value is FieldworkVenue {
  if (!isRecord(value)) {
    return false
  }

  return (
    isFieldworkUuid(value.id) &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    isFieldworkVenueCityKey(value.city)
  )
}

function isFieldworkSubmissionSuccess(
  value: unknown,
): value is FieldworkSubmissionSuccess {
  if (!isRecord(value)) {
    return false
  }

  return (
    isFieldworkUuid(value.submissionId) &&
    value.status === 'submitted' &&
    typeof value.message === 'string' &&
    value.message.trim().length > 0
  )
}

function normalizeVenueResults(
  value: unknown,
): FieldworkVenue[] | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.venues)
  ) {
    return null
  }

  const venues: FieldworkVenue[] = []
  const seenVenueIds = new Set<string>()

  for (const item of value.venues) {
    if (!isFieldworkVenue(item)) {
      continue
    }

    const id = item.id.toLowerCase()

    if (seenVenueIds.has(id)) {
      continue
    }

    seenVenueIds.add(id)

    venues.push({
      id,
      name: item.name.trim(),
      city: item.city,
    })

    if (
      venues.length >=
      FIELDWORK_LIMITS.maximumSearchResults
    ) {
      break
    }
  }

  return venues
}

function getResponseError(
  value: unknown,
  fallback: string,
): string {
  if (
    isRecord(value) &&
    typeof value.error === 'string' &&
    value.error.trim()
  ) {
    return value.error.trim()
  }

  return fallback
}

async function readJson(
  response: Response,
): Promise<unknown> {
  return response.json().catch(() => null)
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'AbortError'
  )
}

// ============================================================
// FIELDWORK — REQUEST DESTINATIONS
//
// Keep Fieldwork recommendation operations independent of
// existing Community's Edition contribution endpoints.
// ============================================================

function getFieldworkApiPath(
  editionId: string,
): string {
  return `/api/editions/fieldwork/${encodeURIComponent(
    editionId,
  )}`
}

function getFieldworkAuthReturnPath(
  editionId: string,
): string {
  return `/editions/fieldwork/${encodeURIComponent(
    editionId,
  )}#fieldwork-participation`
}

// ============================================================
// FIELDWORK — AUTHENTICATED RECOMMENDATION EDITOR
//
// Scope all local draft state to the current authenticated
// contributor.
//
// Changing authenticated accounts remounts this editor,
// preventing one contributor's unsaved observation from
// being carried into another contributor's account.
//
// The server independently verifies contributor identity
// before accepting any persisted recommendation.
// ============================================================

function FieldworkRecommendationEditor({
  editionId,
  submissionsOpen,
}: {
  editionId: string
  submissionsOpen: boolean
}) {
  const router = useRouter()

  const searchId = useId()
  const observationId = useId()
  const searchHelpId = useId()
  const observationHelpId = useId()
  const observationCountId = useId()

  const apiPath = getFieldworkApiPath(editionId)

  const searchInputRef =
    useRef<HTMLInputElement | null>(null)

  const observationRef =
    useRef<HTMLTextAreaElement | null>(null)

  const successRef =
    useRef<HTMLDivElement | null>(null)

  const submissionControllerRef =
    useRef<AbortController | null>(null)

  const submittingRef = useRef(false)

  const [formOpen, setFormOpen] = useState(false)

  const [query, setQuery] = useState('')

  const [selectedVenue, setSelectedVenue] =
    useState<FieldworkVenue | null>(null)

  const [observation, setObservation] = useState('')

  const [searchState, setSearchState] =
    useState<FieldworkSearchState>(EMPTY_SEARCH_STATE)

  const [searchRetryVersion, setSearchRetryVersion] =
    useState(0)

  const [submitting, setSubmitting] = useState(false)

  const [submissionError, setSubmissionError] =
    useState<string | null>(null)

  const [success, setSuccess] =
    useState<FieldworkSubmissionSuccess | null>(null)

  const [availabilityChanged, setAvailabilityChanged] =
    useState(false)

  // ==========================================================
  // FIELDWORK — DERIVED FORM VALIDATION
  //
  // Count Unicode code points to remain aligned with the
  // shared validation contract and PostgreSQL char_length().
  //
  // Client-side validation improves usability.
  // The protected endpoint remains authoritative.
  // ==========================================================

  const observationLength =
    getFieldworkTextLength(observation)

  const normalizedQuery = query.trim()

  const queryLength =
    getFieldworkTextLength(normalizedQuery)

  const searchValidation =
    validateFieldworkVenueSearch(normalizedQuery)

  const searchEligible =
    formOpen &&
    submissionsOpen &&
    !availabilityChanged &&
    !selectedVenue &&
    !submitting &&
    searchValidation.ok

  const canSubmit =
    formOpen &&
    submissionsOpen &&
    !availabilityChanged &&
    !submitting &&
    selectedVenue !== null &&
    observation.trim().length > 0 &&
    observationLength <= FIELDWORK_LIMITS.observation

  // ==========================================================
  // FIELDWORK — SEARCH RESPONSE SCOPING
  //
  // Never display results associated with an older query
  // while a new search is being prepared.
  // ==========================================================

  const searchMatchesCurrentQuery =
    searchState.query === normalizedQuery

  const visibleVenues = searchMatchesCurrentQuery
    ? searchState.venues
    : []

  const searching =
    searchEligible &&
    (
      !searchMatchesCurrentQuery ||
      searchState.searching
    )

  const searchError = searchMatchesCurrentQuery
    ? searchState.error
    : null

  // ==========================================================
  // FIELDWORK — REQUEST CLEANUP
  //
  // Abort outstanding client requests when the component
  // unmounts or the authenticated contributor changes.
  //
  // Aborting a browser request does not guarantee that an
  // already committed server mutation is cancelled.
  // ==========================================================

  useEffect(() => {
    return () => {
      submissionControllerRef.current?.abort()
    }
  }, [])

  // ==========================================================
  // FIELDWORK — CANONICAL VENUE DISCOVERY
  //
  // Search exclusively within the requested Fieldwork
  // Edition's authorized geographic market.
  //
  // The browser does not supply a city filter.
  //
  // Debounce venue-name queries and cancel stale requests
  // when the query changes, the form closes, a place is
  // selected, or recommendation availability changes.
  // ==========================================================

  useEffect(() => {
    if (!searchEligible) {
      return
    }

    const controller = new AbortController()

    const timeout = window.setTimeout(async () => {
      setSearchState({
        query: normalizedQuery,
        venues: [],
        searching: true,
        error: null,
      })

      try {
        const params = new URLSearchParams({
          q: normalizedQuery,
        })

        const response = await fetch(
          `${apiPath}/venues?${params.toString()}`,
          {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
            headers: {
              Accept: 'application/json',
            },
          },
        )

        const body = await readJson(response)

        if (controller.signal.aborted) {
          return
        }

        if (
          response.status === 403 ||
          response.status === 404
        ) {
          setAvailabilityChanged(true)

          setSubmissionError(
            getResponseError(
              body,
              'This Fieldwork Edition is no longer accepting recommendations.',
            ),
          )

          router.refresh()

          return
        }

        if (!response.ok) {
          throw new Error(
            getResponseError(
              body,
              'Unable to search places. Please try again.',
            ),
          )
        }

        const venues = normalizeVenueResults(body)

        if (!venues) {
          throw new Error(
            'The venue search returned an unexpected response.',
          )
        }

        setSearchState({
          query: normalizedQuery,
          venues,
          searching: false,
          error: null,
        })
      } catch (error) {
        if (
          controller.signal.aborted ||
          isAbortError(error)
        ) {
          return
        }

        setSearchState({
          query: normalizedQuery,
          venues: [],
          searching: false,
          error:
            error instanceof Error
              ? error.message
              : 'Unable to search places. Please try again.',
        })
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [
    apiPath,
    normalizedQuery,
    router,
    searchEligible,
    searchRetryVersion,
  ])

  // ==========================================================
  // FIELDWORK — ACCESSIBLE FORM FOCUS
  // ==========================================================

  useEffect(() => {
    if (
      formOpen &&
      submissionsOpen &&
      !availabilityChanged
    ) {
      searchInputRef.current?.focus({
        preventScroll: true,
      })
    }
  }, [
    formOpen,
    submissionsOpen,
    availabilityChanged,
  ])

  useEffect(() => {
    if (success) {
      successRef.current?.focus({
        preventScroll: true,
      })
    }
  }, [success])

  // ==========================================================
  // FIELDWORK — UNSAVED RECOMMENDATION PROTECTION
  //
  // Warn before browser navigation or tab closure while
  // an observation is unsaved or a submission is in progress.
  //
  // No private recommendation drafts are written to local
  // storage or session storage.
  // ==========================================================

  const hasUnsavedDraft =
    formOpen &&
    (
      selectedVenue !== null ||
      observation.trim().length > 0 ||
      query.trim().length > 0
    )

  useEffect(() => {
    if (!hasUnsavedDraft && !submitting) {
      return
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent,
    ) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener(
      'beforeunload',
      handleBeforeUnload,
    )

    return () => {
      window.removeEventListener(
        'beforeunload',
        handleBeforeUnload,
      )
    }
  }, [hasUnsavedDraft, submitting])

  // ==========================================================
  // FIELDWORK — OPEN RECOMMENDATION FORM
  // ==========================================================

  function openForm() {
    if (
      !submissionsOpen ||
      availabilityChanged ||
      submittingRef.current
    ) {
      return
    }

    setSuccess(null)
    setSubmissionError(null)
    setSearchState(EMPTY_SEARCH_STATE)
    setFormOpen(true)
  }

  // ==========================================================
  // FIELDWORK — SEARCH QUERY UPDATES
  //
  // Searching again invalidates the previous canonical
  // venue selection.
  // ==========================================================

  function updateQuery(value: string) {
    if (submittingRef.current) {
      return
    }

    setQuery(value)
    setSelectedVenue(null)
    setSearchState(EMPTY_SEARCH_STATE)
    setSubmissionError(null)
  }

  // ==========================================================
  // FIELDWORK — CANONICAL VENUE SELECTION
  //
  // Only select venue records returned by the current
  // Edition-scoped venue search.
  //
  // Move focus to the observation field after selection.
  // ==========================================================

  function selectVenue(venue: FieldworkVenue) {
    if (
      submittingRef.current ||
      !submissionsOpen ||
      availabilityChanged
    ) {
      return
    }

    setSelectedVenue(venue)
    setQuery(venue.name)
    setSearchState(EMPTY_SEARCH_STATE)
    setSubmissionError(null)

    observationRef.current?.focus({
      preventScroll: true,
    })
  }

  function clearSelectedVenue() {
    if (submittingRef.current) {
      return
    }

    setSelectedVenue(null)
    setQuery('')
    setSearchState(EMPTY_SEARCH_STATE)
    setSubmissionError(null)

    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({
        preventScroll: true,
      })
    })
  }

  // ==========================================================
  // FIELDWORK — RETRY VENUE DISCOVERY
  // ==========================================================

  function retryVenueSearch() {
    if (!searchEligible) {
      return
    }

    setSearchState({
      query: normalizedQuery,
      venues: [],
      searching: true,
      error: null,
    })

    setSearchRetryVersion(
      (version) => version + 1,
    )
  }

  // ==========================================================
  // FIELDWORK — LOCAL DRAFT RESET
  //
  // Clear local recommendation state only after a confirmed
  // successful submission or explicit contributor action.
  //
  // Never clear a contributor's observation merely because
  // a network request failed.
  // ==========================================================

  function resetDraft() {
    setQuery('')
    setSelectedVenue(null)
    setObservation('')
    setSearchState(EMPTY_SEARCH_STATE)
    setSubmissionError(null)
  }

  function cancelForm() {
    if (submittingRef.current) {
      return
    }

    if (hasUnsavedDraft) {
      const confirmed = window.confirm(
        'Discard your unsent Fieldwork recommendation?',
      )

      if (!confirmed) {
        return
      }
    }

    resetDraft()
    setFormOpen(false)
  }

  // ==========================================================
  // FIELDWORK — AUTHENTICATED RECOMMENDATION SUBMISSION
  //
  // Send only:
  //
  // - Canonical venue UUID
  // - Personal observation
  //
  // The authenticated contributor identity is established
  // by the server.
  //
  // Prevent simultaneous local submission requests.
  //
  // The protected database function remains authoritative
  // for cross-tab, concurrent, duplicate, and rate-limit
  // enforcement.
  // ==========================================================

  async function submitRecommendation(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      !canSubmit ||
      !selectedVenue ||
      submittingRef.current
    ) {
      return
    }

    setSubmissionError(null)

    const validation = validateFieldworkRecommendation({
      venueId: selectedVenue.id,
      observation,
    })

    if (!validation.ok) {
      setSubmissionError(validation.error)
      return
    }

    submittingRef.current = true
    setSubmitting(true)

    const controller = new AbortController()

    submissionControllerRef.current = controller

    try {
      const response = await fetch(
        `${apiPath}/submissions`,
        {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(validation.data),
        },
      )

      const body = await readJson(response)

      if (controller.signal.aborted) {
        return
      }

      // ======================================================
      // FIELDWORK — SERVER RESPONSE HANDLING
      //
      // Preserve the current draft when a recommendation
      // cannot be confirmed.
      //
      // Never automatically retry a mutation.
      // ======================================================

      if (!response.ok) {
        const message = getResponseError(
          body,
          'Could not confirm your recommendation. Please try again later.',
        )

        setSubmissionError(message)

        if (response.status === 401) {
          router.refresh()
          return
        }

        if (
          response.status === 403 ||
          response.status === 404
        ) {
          setAvailabilityChanged(true)
          router.refresh()
          return
        }

        // Duplicate recommendations, validation failures,
        // submission limits, and unexpected server errors
        // remain visible without clearing the local draft.

        return
      }

      // ======================================================
      // FIELDWORK — CONFIRMED PRIVATE RECOMMENDATION
      //
      // Do not treat an unexpected successful HTTP response
      // as proof that a recommendation was created.
      //
      // Require the exact established success contract.
      // ======================================================

      if (
        response.status !== 201 ||
        !isFieldworkSubmissionSuccess(body)
      ) {
        setSubmissionError(
          'Could not confirm your recommendation. Refresh the Edition before trying again.',
        )

        return
      }

      const confirmedSubmission: FieldworkSubmissionSuccess = {
        submissionId: body.submissionId,
        status: body.status,
        message: body.message,
      }

      resetDraft()
      setFormOpen(false)
      setSuccess(confirmedSubmission)

      // Refresh current announcement availability.
      //
      // This does not publish a recommendation or expose
      // private editorial research.

      router.refresh()
    } catch (error) {
      if (
        controller.signal.aborted ||
        isAbortError(error)
      ) {
        return
      }

      setSubmissionError(
        'Could not confirm your recommendation. Your draft has been preserved. Refresh the Edition before trying again.',
      )
    } finally {
      if (
        submissionControllerRef.current === controller
      ) {
        submissionControllerRef.current = null
      }

      submittingRef.current = false

      if (!controller.signal.aborted) {
        setSubmitting(false)
      }
    }
  }

  // ==========================================================
  // FIELDWORK — CONFIRMED RECOMMENDATION PRESENTATION
  //
  // Confirmation represents private submission, not public
  // publication, editorial inclusion, or attribution.
  //
  // Preserve the confirmation even if recommendations close
  // immediately after a successful submission.
  // ==========================================================

  if (success) {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        role="status"
        className="mt-6 rounded-xl border border-[#d2ab86]/20 bg-[#d2ab86]/[0.035] p-5 outline-none sm:p-6"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-[#d2ab86]"
          />

          <div className="min-w-0">
            <h3 className="font-serif text-xl font-normal tracking-[-0.025em] text-[#f5f3ef]">
              Recommendation received.
            </h3>

            <p className="mt-3 text-sm leading-7 text-neutral-300">
              {success.message}
            </p>

            <p className="mt-3 text-xs leading-6 text-neutral-500">
              Your recommendation will remain private
              while it is considered as part of Roam&apos;s
              editorial research.
            </p>
          </div>
        </div>

        {submissionsOpen && !availabilityChanged && (
          <button
            type="button"
            onClick={openForm}
            className="mt-5 inline-flex min-h-11 items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#d2ab86] transition hover:text-[#f1d0af] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]"
          >
            Recommend another place

            <ArrowUpRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
            />
          </button>
        )}
      </div>
    )
  }

  // ==========================================================
  // FIELDWORK — CHANGED RECOMMENDATION AVAILABILITY
  //
  // An administrator may close or withdraw Fieldwork while
  // the contributor is viewing the announcement.
  //
  // Disable participation immediately when the server
  // reports that the initiative is unavailable.
  // ==========================================================

  if (!submissionsOpen || availabilityChanged) {
    return (
      <div
        role="status"
        className="mt-6 border-l border-white/15 pl-4"
      >
        <p className="text-sm font-medium text-neutral-300">
          {submissionError ||
            'Recommendations are currently closed.'}
        </p>

        <p className="mt-2 text-xs leading-6 text-neutral-500">
          This Fieldwork initiative is not currently
          accepting new recommendations.
        </p>

        {availabilityChanged && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
          >
            Refresh Fieldwork
          </button>
        )}
      </div>
    )
  }

  // ==========================================================
  // FIELDWORK — COMPACT PARTICIPATION INVITATION
  //
  // Keep the editorial reading experience uninterrupted
  // until the contributor explicitly chooses to participate.
  // ==========================================================

  if (!formOpen) {
    return (
      <div className="mt-6">
        <button
          type="button"
          onClick={openForm}
          className={PRIMARY_BUTTON_CLASS}
        >
          Share a recommendation

          <ArrowUpRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
          />
        </button>
      </div>
    )
  }

  // ==========================================================
  // FIELDWORK — RECOMMENDATION FORM
  // ==========================================================

  return (
    <form
      onSubmit={submitRecommendation}
      aria-busy={submitting}
      className="mt-6 space-y-6 rounded-xl border border-white/[0.09] bg-white/[0.018] p-5 sm:p-6"
    >
      <fieldset
        disabled={submitting}
        className="min-w-0 space-y-6"
      >
        {/* ==================================================
            FIELDWORK — CANONICAL PLACE SELECTION
            =================================================== */}

        <div className="min-w-0">
          <label
            htmlFor={
              selectedVenue
                ? undefined
                : searchId
            }
            className={LABEL_CLASS}
          >
            Recommend a place
          </label>

          {selectedVenue ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#d2ab86]/30 bg-[#d2ab86]/[0.045] p-4">
              <div className="flex min-w-0 items-start gap-3">
                <MapPin
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#d2ab86]"
                />

                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-[#f5f3ef]">
                    {selectedVenue.name}
                  </p>

                  <p className="mt-1 text-xs text-neutral-400">
                    {getFieldworkMarketLabel(
                      selectedVenue.city,
                    )}
                  </p>

                  <span className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d2ab86]">
                    <Check
                      aria-hidden="true"
                      className="h-3 w-3"
                    />

                    Place selected
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={clearSelectedVenue}
                disabled={submitting}
                aria-label={`Remove ${selectedVenue.name} and choose another place`}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86] disabled:opacity-40"
              >
                <X
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>
            </div>
          ) : (
            <>
              <div className="relative mt-3">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
                />

                <input
                  ref={searchInputRef}
                  id={searchId}
                  type="search"
                  value={query}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={submitting}
                  placeholder="Search for a place"
                  aria-describedby={searchHelpId}
                  aria-invalid={
                    queryLength >
                    FIELDWORK_LIMITS.maximumSearchLength
                  }
                  onChange={(event) =>
                    updateQuery(event.target.value)
                  }
                  className={`${INPUT_CLASS} pl-11 pr-12`}
                />

                {searching && (
                  <Loader2
                    aria-hidden="true"
                    className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#d2ab86] motion-reduce:animate-none"
                  />
                )}
              </div>

              <p
                id={searchHelpId}
                className="mt-2 text-xs leading-6 text-neutral-500"
              >
                Search for an existing Roam place in
                this Edition&apos;s geographic market.
              </p>

              {queryLength >
                FIELDWORK_LIMITS.maximumSearchLength && (
                <p
                  role="alert"
                  className="mt-2 text-xs leading-6 text-red-300"
                >
                  Search using 2 to 80 characters.
                </p>
              )}

              {queryLength >=
                FIELDWORK_LIMITS.minimumSearchLength &&
                queryLength <=
                  FIELDWORK_LIMITS.maximumSearchLength &&
                !searchValidation.ok && (
                  <p
                    role="alert"
                    className="mt-2 text-xs leading-6 text-red-300"
                  >
                    {searchValidation.error}
                  </p>
                )}

              {searchEligible && searching && (
                <p
                  role="status"
                  className="mt-3 text-xs text-neutral-400"
                >
                  Searching places…
                </p>
              )}

              {searchEligible &&
                !searching &&
                searchError && (
                  <div
                    role="alert"
                    className="mt-3 rounded-lg border border-red-400/20 bg-red-950/20 p-3"
                  >
                    <p className="text-xs leading-6 text-red-200">
                      {searchError}
                    </p>

                    <button
                      type="button"
                      onClick={retryVenueSearch}
                      className="mt-2 inline-flex min-h-10 items-center text-xs font-semibold text-[#d2ab86] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d2ab86]"
                    >
                      Try again
                    </button>
                  </div>
                )}

              {/* ==============================================
                  FIELDWORK — CANONICAL VENUE SEARCH RESULTS

                  Native buttons remain keyboard accessible.

                  No arbitrary free-text venue selection.
                  ============================================== */}

              {searchEligible &&
                !searching &&
                !searchError &&
                visibleVenues.length > 0 && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#0c0e10]">
                    <p
                      role="status"
                      className="border-b border-white/[0.07] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-neutral-500"
                    >
                      {visibleVenues.length}
                      {' '}
                      {visibleVenues.length === 1
                        ? 'Matching place'
                        : 'Matching places'}
                    </p>

                    <ul
                      aria-label="Matching Roam places"
                      className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto overscroll-contain"
                    >
                      {visibleVenues.map((venue) => (
                        <li key={venue.id}>
                          <button
                            type="button"
                            onClick={() =>
                              selectVenue(venue)
                            }
                            disabled={submitting}
                            className="group flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.045] focus-visible:bg-white/[0.045] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#d2ab86] disabled:opacity-40"
                          >
                            <div className="min-w-0">
                              <span className="block break-words text-sm font-medium text-[#f5f3ef]">
                                {venue.name}
                              </span>

                              <span className="mt-1 block text-xs text-neutral-500">
                                {getFieldworkMarketLabel(
                                  venue.city,
                                )}
                              </span>
                            </div>

                            <ArrowUpRight
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 text-neutral-500 transition group-hover:text-[#d2ab86]"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {searchEligible &&
                searchMatchesCurrentQuery &&
                !searching &&
                !searchError &&
                visibleVenues.length === 0 && (
                  <div
                    role="status"
                    className="mt-3 rounded-lg border border-white/[0.08] p-4"
                  >
                    <p className="text-sm text-neutral-300">
                      No matching places found.
                    </p>

                    <p className="mt-2 text-xs leading-6 text-neutral-500">
                      Try a different spelling or a shorter
                      venue name. Recommendations currently
                      require an existing Roam place.
                    </p>
                  </div>
                )}
            </>
          )}
        </div>

        {/* ==================================================
            FIELDWORK — CONTRIBUTOR OBSERVATION

            The personal observation is the editorial
            research contribution.

            Use the shared Unicode-aware character limit
            rather than the browser's UTF-16 maxLength
            behavior.
            =================================================== */}

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-4">
            <label
              htmlFor={observationId}
              className={LABEL_CLASS}
            >
              Your experience
            </label>

            <span
              id={observationCountId}
              className={[
                'text-xs tabular-nums',
                observationLength >
                FIELDWORK_LIMITS.observation
                  ? 'font-semibold text-red-300'
                  : 'text-neutral-500',
              ].join(' ')}
            >
              {observationLength}
              {' / '}
              {FIELDWORK_LIMITS.observation}
            </span>
          </div>

          <textarea
            ref={observationRef}
            id={observationId}
            value={observation}
            rows={5}
            required
            disabled={submitting}
            aria-describedby={`${observationHelpId} ${observationCountId}`}
            aria-invalid={
              observationLength >
              FIELDWORK_LIMITS.observation
            }
            placeholder="What makes this place relevant to the question? Share something you've personally experienced."
            onChange={(event) => {
              setObservation(event.target.value)
              setSubmissionError(null)
            }}
            className={`mt-3 min-h-[140px] resize-y ${INPUT_CLASS}`}
          />

          {observationLength >
            FIELDWORK_LIMITS.observation && (
            <p
              role="alert"
              className="mt-2 text-xs leading-6 text-red-300"
            >
              Your observation must not exceed
              {' '}
              {FIELDWORK_LIMITS.observation}
              {' '}
              characters.
            </p>
          )}
        </div>
      </fieldset>

      {/* ====================================================
          FIELDWORK — PRIVATE EDITORIAL RESEARCH DISCLOSURE

          Be explicit about how recommendations are handled.

          Do not promise public attribution, editorial
          inclusion, or immediate publication.
          ===================================================== */}

      <div className="border-l border-[#d2ab86]/25 pl-4">
        <p className="text-xs leading-6 text-neutral-400">
          Your recommendation is submitted privately to
          Roam&apos;s editorial team for consideration.
          It will not immediately appear on the public
          Edition.
        </p>
      </div>

      {/* ====================================================
          FIELDWORK — SUBMISSION FEEDBACK

          Preserve local input following validation,
          duplicate, rate-limit, or network failures.
          ===================================================== */}

      {submissionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/20 bg-red-950/20 p-4 text-sm leading-6 text-red-200"
        >
          {submissionError}
        </div>
      )}

      {/* ====================================================
          FIELDWORK — CONTRIBUTOR ACTIONS
          ===================================================== */}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!canSubmit}
          className={PRIMARY_BUTTON_CLASS}
        >
          {submitting && (
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
          )}

          {submitting
            ? 'Submitting…'
            : 'Submit recommendation'}
        </button>

        <button
          type="button"
          onClick={cancelForm}
          disabled={submitting}
          className={SECONDARY_BUTTON_CLASS}
        >
          Cancel
        </button>
      </div>

      <p className="text-xs leading-6 text-neutral-500">
        You can share up to
        {' '}
        {FIELDWORK_LIMITS.submissionsPer24Hours}
        {' '}
        recommendations per Fieldwork Edition within
        24 hours.
      </p>
    </form>
  )
}

// ============================================================
// FIELDWORK — AUTHENTICATION BOUNDARY
//
// Public Fieldwork announcements remain accessible to
// unauthenticated visitors.
//
// Authentication is required only when participating.
//
// Reuse Roam's established authentication sheet and user
// context. Do not implement independent authentication
// state or browser-side session verification.
//
// The protected submission endpoint independently verifies
// the authenticated user.
// ============================================================

function EditionFieldworkSubmissionContent({
  editionId,
  submissionsOpen,
}: EditionFieldworkSubmissionProps) {
  const { user, loading: authLoading } = useUser()

  const [authSheetOpen, setAuthSheetOpen] =
    useState(false)

  const validEditionId =
    isFieldworkUuid(editionId)

  function openAuthentication() {
    if (
      !validEditionId ||
      !submissionsOpen ||
      authLoading ||
      user
    ) {
      return
    }

    setAuthSheetOpen(true)
  }

  // ==========================================================
  // FIELDWORK — INVALID OR UNAVAILABLE EDITION
  // ==========================================================

  if (!validEditionId) {
    return null
  }

  // ==========================================================
  // FIELDWORK — AUTHENTICATED CONTRIBUTOR
  //
  // Key the recommendation editor by authenticated identity.
  //
  // Account changes cannot reuse another contributor's
  // unsaved observation or recommendation state.
  //
  // Continue rendering the authenticated editor if
  // availability closes so confirmed submission feedback
  // can remain visible.
  // ==========================================================

  if (user) {
    return (
      <FieldworkRecommendationEditor
        key={user.id}
        editionId={editionId}
        submissionsOpen={submissionsOpen}
      />
    )
  }

  // ==========================================================
  // FIELDWORK — CLOSED GUEST PARTICIPATION
  // ==========================================================

  if (!submissionsOpen) {
    return null
  }

  // ==========================================================
  // FIELDWORK — GUEST PARTICIPATION INVITATION
  //
  // Authentication uses the existing RoamAuthSheet.
  //
  // OAuth return destinations remain scoped to the same
  // public Fieldwork announcement.
  // ==========================================================

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={openAuthentication}
        disabled={authLoading}
        className={PRIMARY_BUTTON_CLASS}
      >
        {authLoading && (
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
        )}

        {authLoading
          ? 'Checking your session…'
          : 'Share a recommendation'}

        {!authLoading && (
          <ArrowUpRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
          />
        )}
      </button>

      <p className="mt-3 text-xs leading-6 text-neutral-500">
        Sign in or create your Roam account to share
        a perspective with the editorial team.
      </p>

      <RoamAuthSheet
        open={authSheetOpen}
        onClose={() => {
          setAuthSheetOpen(false)
        }}
        onAuthenticated={async () => {
          setAuthSheetOpen(false)
        }}
        title="Help shape the next Edition"
        description="Sign in or create your Roam account to recommend a place and share your perspective with Roam Fieldwork."
        submitLabel="Continue to Fieldwork"
        postAuthPath={getFieldworkAuthReturnPath(
          editionId,
        )}
      />
    </div>
  )
}

// ============================================================
// FIELDWORK — EXPORTED SUBMISSION COMPONENT
//
// Scope local form state, authentication presentation,
// search requests, and submission requests to the canonical
// Edition identity.
//
// Changing Editions remounts the entire participation
// experience.
//
// Existing Community's Edition submission components and
// authentication infrastructure remain unchanged.
// ============================================================

export default function EditionFieldworkSubmission({
  editionId,
  submissionsOpen,
}: EditionFieldworkSubmissionProps) {
  const normalizedEditionId =
    editionId.toLowerCase()

  return (
    <EditionFieldworkSubmissionContent
      key={normalizedEditionId}
      editionId={normalizedEditionId}
      submissionsOpen={submissionsOpen}
    />
  )
}
