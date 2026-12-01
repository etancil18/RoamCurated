
'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react'

import Link from 'next/link'
import RoamEditionCoverAdmin from './RoamEditionCoverAdmin'

import {
  FIELDWORK_MARKETS,
  FIELDWORK_LIMITS,
  getFieldworkTextLength,
  isFieldworkUuid,
  isFieldworkVenueCityKey,
  isEditionEligibleForFieldwork,
  validateFieldworkConfiguration,
  type FieldworkVenueCityKey,
  type FieldworkConfigurationInput,
} from '@/lib/editorial/editionFieldworkValidation'

// ============================================================
// ROAM EDITIONS — FIELDWORK ADMINISTRATION
//
// Independent administrative component for configuring and
// managing pre-publication editorial participation.
//
// Does not modify:
//
// - Canonical Edition status
// - Editorial approval
// - Editorial publication
// - Creator attribution
// - Creator permissions
// - Editorial slides
// - Published Community's Edition
// - Inspired Outings
//
// All persisted configuration changes are delegated to the
// protected Fieldwork administration endpoint.
// ============================================================

// ============================================================
// FIELDWORK — COMPONENT PROPS
// ============================================================

type Props = {
  editionId: string
  refreshKey?: string | number
}

// ============================================================
// FIELDWORK — ADMINISTRATIVE API CONTRACTS
// ============================================================

type FieldworkEdition = {
  id: string
  title: string
  city: string | null
  status: string
  is_public: boolean
  published_at: string | null
}

type FieldworkConfiguration = {
  edition_id: string
  title: string
  subtitle: string | null
  city: string
  venue_city_key: FieldworkVenueCityKey
  description: string
  question: string
  is_announced: boolean
  submissions_open: boolean
  announced_at: string | null
  created_at: string
  updated_at: string
}

type FieldworkAdminResponse = {
  edition: FieldworkEdition
  eligible: boolean
  fieldwork: FieldworkConfiguration | null
}

type FieldworkSaveResponse = FieldworkAdminResponse & {
  saved: true
  refreshRequired: false
  message: string
}

type FieldworkSaveRefreshResponse = {
  saved: true
  editionId: string
  refreshRequired: true
  message: string
}

// ============================================================
// FIELDWORK — LOCAL FORM CONTRACT
//
// Public announcement copy is maintained independently of
// canonical draft editorial content.
//
// Selecting an existing Edition does not automatically
// announce it or expose its private editorial description.
// ============================================================

type FieldworkForm = {
  title: string
  subtitle: string
  venue_city_key: FieldworkVenueCityKey | ''
  description: string
  question: string
  is_announced: boolean
  submissions_open: boolean
}

type FieldworkEditorState = {
  response: FieldworkAdminResponse
  form: FieldworkForm
  baseline: FieldworkForm
}

type Feedback = {
  type: 'success' | 'error'
  message: string
}

const EMPTY_FORM: FieldworkForm = {
  title: '',
  subtitle: '',
  venue_city_key: '',
  description: '',
  question: '',
  is_announced: false,
  submissions_open: false,
}

// ============================================================
// FIELDWORK — VISUAL SYSTEM
// ============================================================

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-base text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-[#b28d70] focus:ring-2 focus:ring-[#d2ab86]/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-600'

const LABEL_CLASS =
  'block text-sm font-medium text-neutral-800 dark:text-neutral-200'

const HELP_CLASS =
  'text-xs leading-relaxed text-neutral-500 dark:text-neutral-400'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b28d70] disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-[#d2ab86] px-4 py-2 text-sm font-semibold text-[#171411] transition hover:bg-[#e4c09d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b28d70] disabled:cursor-not-allowed disabled:opacity-50'

// ============================================================
// FIELDWORK — RESPONSE VALIDATION
//
// Validate server responses before applying them to the
// administrative interface.
//
// Never apply configuration returned for a different Edition.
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

function isNullableString(
  value: unknown,
): value is string | null {
  return value === null || typeof value === 'string'
}

function isDateString(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    !Number.isNaN(Date.parse(value))
  )
}

function isNullableDateString(
  value: unknown,
): value is string | null {
  return value === null || isDateString(value)
}

function isFieldworkEdition(
  value: unknown,
): value is FieldworkEdition {
  if (!isRecord(value)) {
    return false
  }

  return (
    isFieldworkUuid(value.id) &&
    typeof value.title === 'string' &&
    isNullableString(value.city) &&
    typeof value.status === 'string' &&
    typeof value.is_public === 'boolean' &&
    isNullableDateString(value.published_at)
  )
}

function isFieldworkConfiguration(
  value: unknown,
  editionId: string,
): value is FieldworkConfiguration {
  if (!isRecord(value)) {
    return false
  }

  return (
    isFieldworkUuid(value.edition_id) &&
    value.edition_id.toLowerCase() === editionId &&
    typeof value.title === 'string' &&
    isNullableString(value.subtitle) &&
    typeof value.city === 'string' &&
    isFieldworkVenueCityKey(value.venue_city_key) &&
    typeof value.description === 'string' &&
    typeof value.question === 'string' &&
    typeof value.is_announced === 'boolean' &&
    typeof value.submissions_open === 'boolean' &&
    isNullableDateString(value.announced_at) &&
    isDateString(value.created_at) &&
    isDateString(value.updated_at) &&
    (!value.is_announced || value.announced_at !== null) &&
    (!value.submissions_open || value.is_announced)
  )
}

function isFieldworkAdminResponse(
  value: unknown,
  editionId: string,
): value is FieldworkAdminResponse {
  if (
    !isRecord(value) ||
    !isFieldworkEdition(value.edition)
  ) {
    return false
  }

  return (
    value.edition.id.toLowerCase() === editionId &&
    typeof value.eligible === 'boolean' &&
    value.eligible ===
      isEditionEligibleForFieldwork(value.edition) &&
    (
      value.fieldwork === null ||
      isFieldworkConfiguration(
        value.fieldwork,
        editionId,
      )
    )
  )
}

function isFieldworkSaveResponse(
  value: unknown,
  editionId: string,
): value is FieldworkSaveResponse {
  return (
    isRecord(value) &&
    value.saved === true &&
    value.refreshRequired === false &&
    typeof value.message === 'string' &&
    isFieldworkAdminResponse(value, editionId) &&
    value.fieldwork !== null
  )
}

function isFieldworkSaveRefreshResponse(
  value: unknown,
  editionId: string,
): value is FieldworkSaveRefreshResponse {
  if (!isRecord(value)) {
    return false
  }

  return (
    value.saved === true &&
    value.refreshRequired === true &&
    isFieldworkUuid(value.editionId) &&
    value.editionId.toLowerCase() === editionId &&
    typeof value.message === 'string'
  )
}

// ============================================================
// FIELDWORK — CANONICAL MARKET RESOLUTION
//
// Existing canonical Editions may use display city names or
// database market keys.
//
// Resolve supported values without guessing unsupported
// geographic classifications.
// ============================================================

function resolveVenueCityKey(
  city: string | null,
): FieldworkVenueCityKey | '' {
  if (!city) {
    return ''
  }

  const normalized = city.trim().toLowerCase()

  if (isFieldworkVenueCityKey(normalized)) {
    return normalized
  }

  if (
    normalized === 'new york city' ||
    normalized === 'new york'
  ) {
    return 'nyc'
  }

  if (normalized === 'atlanta') {
    return 'atl'
  }

  if (normalized === 'la') {
    return 'los angeles'
  }

  return (
    FIELDWORK_MARKETS.find(
      (market) =>
        market.label.toLowerCase() === normalized,
    )?.key ?? ''
  )
}

// ============================================================
// FIELDWORK — FORM INITIALIZATION
//
// The canonical title and city may be used as administrative
// starting values.
//
// Public descriptions and editorial questions must be
// explicitly supplied.
//
// All new configurations remain unannounced and closed by
// default.
// ============================================================

function formFromResponse(
  response: FieldworkAdminResponse,
): FieldworkForm {
  const { edition, fieldwork } = response

  if (!fieldwork) {
    return {
      ...EMPTY_FORM,
      title: edition.title,
      venue_city_key: resolveVenueCityKey(edition.city),
    }
  }

  return {
    title: fieldwork.title,
    subtitle: fieldwork.subtitle ?? '',
    venue_city_key: fieldwork.venue_city_key,
    description: fieldwork.description,
    question: fieldwork.question,
    is_announced: fieldwork.is_announced,
    submissions_open: fieldwork.submissions_open,
  }
}

function createEditorState(
  response: FieldworkAdminResponse,
): FieldworkEditorState {
  const form = formFromResponse(response)

  return {
    response,
    form,
    baseline: { ...form },
  }
}

function formsEqual(
  first: FieldworkForm,
  second: FieldworkForm,
): boolean {
  return (
    first.title === second.title &&
    first.subtitle === second.subtitle &&
    first.venue_city_key === second.venue_city_key &&
    first.description === second.description &&
    first.question === second.question &&
    first.is_announced === second.is_announced &&
    first.submissions_open === second.submissions_open
  )
}

// ============================================================
// FIELDWORK — PRESENTATION HELPERS
// ============================================================

function formatDate(value: string | null): string {
  if (!value) {
    return 'Not yet announced'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Unavailable'
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date)
}

function getErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (
    error instanceof Error &&
    error.message.trim()
  ) {
    return error.message
  }

  return fallback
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
    return value.error
  }

  return fallback
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'AbortError'
  )
}

async function readJson(
  response: Response,
): Promise<unknown> {
  return response.json().catch(() => null)
}

// ============================================================
// FIELDWORK — AVAILABILITY STATUS
//
// Always derive persisted availability from the last verified
// administrative response, never from unsaved form values.
// ============================================================

type FieldworkAvailability = {
  label: string
  className: string
}

function getAvailability(
  response: FieldworkAdminResponse,
): FieldworkAvailability {
  const { eligible, fieldwork } = response

  if (!eligible) {
    return {
      label: 'Unavailable',
      className:
        'border-neutral-300 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
    }
  }

  if (!fieldwork) {
    return {
      label: 'Not configured',
      className:
        'border-neutral-300 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
    }
  }

  if (!fieldwork.is_announced) {
    return {
      label: 'Not announced',
      className:
        'border-neutral-300 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
    }
  }

  if (fieldwork.submissions_open) {
    return {
      label: 'Open for recommendations',
      className:
        'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
    }
  }

  return {
    label: 'Recommendations closed',
    className:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  }
}

function getIneligibilityMessage(
  edition: FieldworkEdition,
): string {
  if (edition.is_public) {
    return (
      'This Edition is already public. Fieldwork is available ' +
      'only before an Edition is first published.'
    )
  }

  if (edition.published_at) {
    return (
      'This Edition has previously been published. ' +
      'Unpublishing an Edition does not reactivate Fieldwork.'
    )
  }

  if (edition.status === 'archived') {
    return (
      'Archived Editions cannot accept Fieldwork recommendations.'
    )
  }

  return (
    'This Edition is not currently eligible for Fieldwork.'
  )
}

// ============================================================
// FIELDWORK — CHARACTER COUNTER
// ============================================================

function CharacterCounter({
  value,
  maximum,
}: {
  value: string
  maximum: number
}) {
  const length = getFieldworkTextLength(value)
  const exceedsMaximum = length > maximum

  return (
    <span
      className={[
        'text-xs tabular-nums',
        exceedsMaximum
          ? 'font-medium text-red-600 dark:text-red-400'
          : 'text-neutral-500 dark:text-neutral-400',
      ].join(' ')}
    >
      {length.toLocaleString('en-US')}
      {' / '}
      {maximum.toLocaleString('en-US')}
    </span>
  )
}

// ============================================================
// FIELDWORK — AVAILABILITY CONTROL
//
// Native checkbox semantics preserve keyboard accessibility.
//
// The visual switch is decorative; the underlying checkbox
// remains the authoritative interactive element.
// ============================================================

function AvailabilityControl({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const descriptionId = useId()

  return (
    <label
      className={[
        'flex items-start justify-between gap-4 py-4',
        disabled
          ? 'cursor-not-allowed opacity-60'
          : 'cursor-pointer',
      ].join(' ')}
    >
      <span className="min-w-0">
        <span className={LABEL_CLASS}>
          {title}
        </span>

        <span
          id={descriptionId}
          className={`mt-1 block ${HELP_CLASS}`}
        >
          {description}
        </span>
      </span>

      <span className="relative mt-0.5 inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={descriptionId}
          onChange={(event) =>
            onChange(event.target.checked)
          }
          className="peer sr-only"
        />

        <span
          aria-hidden="true"
          className="relative h-6 w-11 rounded-full bg-neutral-300 transition-colors peer-checked:bg-[#b28d70] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-[#b28d70] dark:bg-neutral-700"
        >
          <span
            className={[
              'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
              checked ? 'translate-x-5' : 'translate-x-0',
            ].join(' ')}
          />
        </span>
      </span>
    </label>
  )
}

// ============================================================
// FIELDWORK — MAIN ADMINISTRATIVE COMPONENT
// ============================================================

function RoamEditionFieldworkAdminContent({
  editionId,
  refreshKey,
}: Props) {
  const normalizedEditionId = editionId.toLowerCase()

  const endpoint =
    `/api/venue-admin/editorial/${encodeURIComponent(
      normalizedEditionId,
    )}/fieldwork`

  const formId = useId()

  const [editor, setEditor] =
    useState<FieldworkEditorState | null>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [loadError, setLoadError] =
    useState<string | null>(null)

  const [feedback, setFeedback] =
    useState<Feedback | null>(null)

  const [reloadVersion, setReloadVersion] = useState(0)

  const savingRef = useRef(false)

  const saveControllerRef =
    useRef<AbortController | null>(null)

  const dirty = Boolean(
    editor &&
    !formsEqual(editor.form, editor.baseline),
  )

  // ==========================================================
  // FIELDWORK — COMPONENT CLEANUP
  //
  // Abort outstanding client requests when changing Editions
  // or leaving the administrative workspace.
  //
  // Aborting a client request does not guarantee cancellation
  // of a database mutation that has already reached the server.
  // ==========================================================

  useEffect(() => {
    return () => {
      saveControllerRef.current?.abort()
    }
  }, [])

  // ==========================================================
  // FIELDWORK — LOAD ADMINISTRATIVE CONFIGURATION
  //
  // Reload when:
  //
  // - The selected Edition changes
  // - The parent publication/status refresh key changes
  // - The administrator explicitly refreshes
  // - A save operation completes
  //
  // Preserve unsaved edits during automatic refreshes while
  // the canonical Edition remains eligible.
  //
  // Never apply stale responses after a request is aborted.
  // ==========================================================

  useEffect(() => {
    if (saving) {
      return
    }

    if (!isFieldworkUuid(normalizedEditionId)) {
      setEditor(null)
      setLoadError('Invalid edition ID.')
      setLoading(false)
      return
    }

    const controller = new AbortController()

    setLoading(true)
    setLoadError(null)

    async function loadConfiguration() {
      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
          },
        })

        const body = await readJson(response)

        if (controller.signal.aborted) {
          return
        }

        if (!response.ok) {
          throw new Error(
            getResponseError(
              body,
              'Could not load Fieldwork settings.',
            ),
          )
        }

        if (
          !isFieldworkAdminResponse(
            body,
            normalizedEditionId,
          )
        ) {
          throw new Error(
            'The server returned invalid Fieldwork settings.',
          )
        }

        const nextResponse = body

        setEditor((current) => {
          const next = createEditorState(nextResponse)

          // Publication and archival take precedence over
          // unsaved configuration edits.

          if (!nextResponse.eligible) {
            return next
          }

          // Preserve unsaved local changes during an
          // automatic administrative refresh.

          if (
            current &&
            !formsEqual(
              current.form,
              current.baseline,
            )
          ) {
            return {
              ...next,
              form: current.form,
            }
          }

          return next
        })
      } catch (error) {
        if (
          controller.signal.aborted ||
          isAbortError(error)
        ) {
          return
        }

        setLoadError(
          getErrorMessage(
            error,
            'Could not load Fieldwork settings.',
          ),
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadConfiguration()

    return () => controller.abort()
  }, [
    endpoint,
    normalizedEditionId,
    refreshKey,
    reloadVersion,
    saving,
  ])

  // ==========================================================
  // FIELDWORK — UNSAVED CHANGE PROTECTION
  //
  // Warn before browser navigation, refresh, or tab closure
  // while unsaved edits or an active save exist.
  //
  // The parent component remains responsible for any
  // application-level Edition selection confirmation.
  // ==========================================================

  useEffect(() => {
    if (!dirty && !saving) {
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
  }, [dirty, saving])

  // ==========================================================
  // FIELDWORK — DERIVED EDITORIAL STATE
  // ==========================================================

  const response = editor?.response ?? null
  const form = editor?.form ?? EMPTY_FORM
  const configuration = response?.fieldwork ?? null

  const eligible = response?.eligible === true

  const editable =
    eligible &&
    !loading &&
    !saving &&
    !loadError

  const availability = response
    ? getAvailability(response)
    : null

  const publicPath =
    `/editions/fieldwork/${encodeURIComponent(
      normalizedEditionId,
    )}`

  const hasLengthViolation =
    getFieldworkTextLength(form.title) >
      FIELDWORK_LIMITS.title ||
    getFieldworkTextLength(form.subtitle) >
      FIELDWORK_LIMITS.subtitle ||
    getFieldworkTextLength(form.description) >
      FIELDWORK_LIMITS.description ||
    getFieldworkTextLength(form.question) >
      FIELDWORK_LIMITS.question

  const canSave =
    editable &&
    dirty &&
    !hasLengthViolation

  // ==========================================================
  // FIELDWORK — LOCAL FORM UPDATES
  // ==========================================================

  function updateField<K extends keyof FieldworkForm>(
    field: K,
    value: FieldworkForm[K],
  ) {
    if (!editable) {
      return
    }

    setFeedback(null)

    setEditor((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        form: {
          ...current.form,
          [field]: value,
        },
      }
    })
  }

  // ==========================================================
  // FIELDWORK — ANNOUNCEMENT AVAILABILITY
  //
  // Withdrawing an announcement always closes recommendations.
  //
  // Re-announcing does not automatically reopen submissions.
  // ==========================================================

  function updateAnnouncement(
    isAnnounced: boolean,
  ) {
    if (!editable) {
      return
    }

    setFeedback(null)

    setEditor((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        form: {
          ...current.form,
          is_announced: isAnnounced,
          submissions_open: isAnnounced
            ? current.form.submissions_open
            : false,
        },
      }
    })
  }

  function updateSubmissionAvailability(
    submissionsOpen: boolean,
  ) {
    if (!editable) {
      return
    }

    setFeedback(null)

    setEditor((current) => {
      if (
        !current ||
        (
          submissionsOpen &&
          !current.form.is_announced
        )
      ) {
        return current
      }

      return {
        ...current,
        form: {
          ...current.form,
          submissions_open: submissionsOpen,
        },
      }
    })
  }

  // ==========================================================
  // FIELDWORK — DISCARD LOCAL CHANGES
  // ==========================================================

  function discardChanges() {
    if (!editor || saving || !dirty) {
      return
    }

    const confirmed = window.confirm(
      'Discard your unsaved Fieldwork changes?',
    )

    if (!confirmed) {
      return
    }

    setEditor((current) => {
      if (!current) {
        return current
      }

      return {
        ...current,
        form: { ...current.baseline },
      }
    })

    setFeedback(null)
  }

  // ==========================================================
  // FIELDWORK — EXPLICIT REFRESH
  // ==========================================================

  function refreshConfiguration() {
    if (saving || loading) {
      return
    }

    if (dirty) {
      const confirmed = window.confirm(
        'Refresh Fieldwork settings and discard your unsaved changes?',
      )

      if (!confirmed) {
        return
      }

      setEditor((current) => {
        if (!current) {
          return current
        }

        return {
          ...current,
          form: { ...current.baseline },
        }
      })
    }

    setFeedback(null)
    setReloadVersion((current) => current + 1)
  }

  // ==========================================================
  // FIELDWORK — PROTECTED CONFIGURATION SAVE
  //
  // Submit a complete configuration to the existing
  // administrative PATCH endpoint.
  //
  // No direct database mutations.
  //
  // No administrator identity or publication metadata is
  // accepted from local form state.
  //
  // Handle successful saves independently of readback
  // availability.
  // ==========================================================

  async function saveConfiguration(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      !editor ||
      !canSave ||
      savingRef.current
    ) {
      return
    }

    setFeedback(null)

    const validation = validateFieldworkConfiguration({
      title: editor.form.title,
      subtitle: editor.form.subtitle || null,
      venue_city_key: editor.form.venue_city_key,
      description: editor.form.description,
      question: editor.form.question,
      is_announced: editor.form.is_announced,
      submissions_open: editor.form.submissions_open,
    })

    if (!validation.ok) {
      setFeedback({
        type: 'error',
        message: validation.error,
      })

      return
    }

    const validated = validation.data

    // The shared validator derives the display city.
    // The endpoint accepts only its original input contract.

    const payload: FieldworkConfigurationInput = {
      title: validated.title,
      subtitle: validated.subtitle,
      venue_city_key: validated.venue_city_key,
      description: validated.description,
      question: validated.question,
      is_announced: validated.is_announced,
      submissions_open: validated.submissions_open,
    }

    const existing = editor.response.fieldwork

    const wasAnnounced =
      existing?.is_announced === true

    const wasOpen =
      existing?.submissions_open === true

    // Require explicit confirmation for public visibility
    // changes and opening or closing recommendations.

    if (!wasAnnounced && payload.is_announced) {
      const confirmed = window.confirm(
        payload.submissions_open
          ? 'Announce this upcoming Edition publicly and open it for recommendations? Only its Fieldwork announcement will become public. The canonical editorial will remain unpublished.'
          : 'Announce this upcoming Edition publicly? Its Fieldwork announcement will be visible, but recommendations will remain closed.',
      )

      if (!confirmed) {
        return
      }
    } else if (
      wasAnnounced &&
      !payload.is_announced
    ) {
      const confirmed = window.confirm(
        'Withdraw this Fieldwork announcement? It will no longer be publicly visible and recommendations will close. Existing private recommendations will be preserved.',
      )

      if (!confirmed) {
        return
      }
    } else if (
      !wasOpen &&
      payload.submissions_open
    ) {
      const confirmed = window.confirm(
        'Open this Fieldwork Edition for authenticated recommendations?',
      )

      if (!confirmed) {
        return
      }
    } else if (
      wasOpen &&
      !payload.submissions_open
    ) {
      const confirmed = window.confirm(
        'Close recommendations for this Fieldwork Edition? Existing recommendations will be preserved.',
      )

      if (!confirmed) {
        return
      }
    }

    savingRef.current = true
    setSaving(true)
    setLoadError(null)

    const controller = new AbortController()

    saveControllerRef.current = controller

    try {
      const saveResponse = await fetch(endpoint, {
        method: 'PATCH',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      const body = await readJson(saveResponse)

      if (controller.signal.aborted) {
        return
      }

      if (!saveResponse.ok) {
        throw new Error(
          getResponseError(
            body,
            'Could not save Fieldwork settings. Refresh the Edition before trying again.',
          ),
        )
      }

      // ======================================================
      // FIELDWORK — SUCCESSFUL SAVE WITH READBACK
      // ======================================================

      if (
        isFieldworkSaveResponse(
          body,
          normalizedEditionId,
        )
      ) {
        setEditor(createEditorState(body))

        setFeedback({
          type: 'success',
          message: body.message,
        })

        return
      }

      // ======================================================
      // FIELDWORK — SAVE SUCCEEDED, REFRESH REQUIRED
      //
      // Do not report a failed mutation when the server has
      // already confirmed successful persistence.
      //
      // Mark submitted values as saved locally. The automatic
      // GET following this save will retrieve authoritative
      // persisted configuration.
      // ======================================================

      if (
        isFieldworkSaveRefreshResponse(
          body,
          normalizedEditionId,
        )
      ) {
        const savedForm: FieldworkForm = {
          title: payload.title,
          subtitle: payload.subtitle ?? '',
          venue_city_key: payload.venue_city_key,
          description: payload.description,
          question: payload.question,
          is_announced: payload.is_announced,
          submissions_open: payload.submissions_open,
        }

        setEditor((current) => {
          if (!current) {
            return current
          }

          return {
            ...current,
            form: savedForm,
            baseline: { ...savedForm },
          }
        })

        setFeedback({
          type: 'success',
          message: body.message,
        })

        return
      }

      throw new Error(
        'The server returned an unexpected save response. Refresh the Edition before trying again.',
      )
    } catch (error) {
      if (
        controller.signal.aborted ||
        isAbortError(error)
      ) {
        return
      }

      setFeedback({
        type: 'error',
        message: getErrorMessage(
          error,
          'Could not confirm the Fieldwork save. Refresh the Edition before trying again.',
        ),
      })
    } finally {
      if (
        saveControllerRef.current === controller
      ) {
        saveControllerRef.current = null
      }

      savingRef.current = false

      if (!controller.signal.aborted) {
        // Block further edits until the authoritative
        // post-save configuration refresh completes.

        setLoading(true)
        setSaving(false)
      }
    }
  }

  // ==========================================================
  // FIELDWORK — ADMINISTRATIVE PRESENTATION
  // ==========================================================

  return (
    <section
      aria-labelledby={`${formId}-heading`}
      aria-busy={loading || saving}
      className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 dark:border-neutral-800 dark:bg-neutral-900"
    >
      {/* ====================================================
          FIELDWORK — ADMINISTRATIVE HEADER
          ==================================================== */}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#b28d70]">
            Roam Editions
          </p>

          <h2
            id={`${formId}-heading`}
            className="mt-2 text-lg font-semibold tracking-tight text-neutral-900 dark:text-neutral-100"
          >
            Fieldwork
          </h2>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
            Invite Roamers to help shape an upcoming Edition
            without publishing its editorial content.
            Recommendations remain private editorial research.
          </p>
        </div>

        {availability && (
          <span
            className={[
              'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium',
              availability.className,
            ].join(' ')}
          >
            {availability.label}
          </span>
        )}
      </div>

      {/* ====================================================
          FIELDWORK — INITIAL LOADING
          ==================================================== */}

      {loading && !editor && (
        <div
          role="status"
          className="mt-6 rounded-lg border border-neutral-200 px-4 py-5 text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
        >
          Loading Fieldwork settings…
        </div>
      )}

      {/* ====================================================
          FIELDWORK — CONFIGURATION LOAD ERROR
          ==================================================== */}

      {loadError && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900/70 dark:bg-red-950/30"
        >
          <p className="text-sm font-medium text-red-800 dark:text-red-300">
            {loadError}
          </p>

          <button
            type="button"
            onClick={refreshConfiguration}
            disabled={loading || saving}
            className={`mt-3 ${SECONDARY_BUTTON_CLASS}`}
          >
            Try again
          </button>
        </div>
      )}

      {response && editor && (
        <>
          {/* ==================================================
              FIELDWORK — CANONICAL EDITION SUMMARY
              ================================================== */}

          <div className="mt-6 grid gap-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-3 dark:border-neutral-800 dark:bg-neutral-950/50">
            <div className="min-w-0">
              <p className={HELP_CLASS}>
                Canonical Edition
              </p>

              <p className="mt-1 break-words text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {response.edition.title}
              </p>
            </div>

            <div>
              <p className={HELP_CLASS}>
                Editorial status
              </p>

              <p className="mt-1 text-sm font-medium capitalize text-neutral-900 dark:text-neutral-100">
                {response.edition.status.replaceAll(
                  '_',
                  ' ',
                )}
              </p>
            </div>

            <div>
              <p className={HELP_CLASS}>
                Canonical publication
              </p>

              <p className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {response.edition.is_public
                  ? 'Published'
                  : response.edition.published_at
                    ? 'Previously published'
                    : 'Unpublished'}
              </p>
            </div>
          </div>

          {/* ==================================================
              FIELDWORK — INELIGIBLE EDITION NOTICE
              ================================================== */}

          {!eligible && (
            <div className="mt-5 rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950/50">
              <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Fieldwork is unavailable
              </p>

              <p className={`mt-1 ${HELP_CLASS}`}>
                {getIneligibilityMessage(
                  response.edition,
                )}
              </p>

              {configuration && (
                <p className={`mt-2 ${HELP_CLASS}`}>
                  The existing Fieldwork configuration is
                  preserved below for administrative reference.
                </p>
              )}
            </div>
          )}

          {/* ==================================================
              FIELDWORK — CONFIGURATION FORM
              ================================================== */}

          {(eligible || configuration) && (
            <form
              onSubmit={saveConfiguration}
              className="mt-6"
            >
              <fieldset
                disabled={!editable}
                className="min-w-0 space-y-6"
              >
                {/* ==============================================
                    FIELDWORK — PUBLIC ANNOUNCEMENT COPY
                    ============================================== */}

                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Announcement details
                  </h3>

                  <p className={`mt-1 ${HELP_CLASS}`}>
                    This copy represents the public-facing
                    Fieldwork announcement, independently of
                    the unpublished editorial.
                  </p>
                </div>

                {/* ==============================================
                    FIELDWORK — TITLE
                    ============================================== */}

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label
                      htmlFor={`${formId}-title`}
                      className={LABEL_CLASS}
                    >
                      Announcement title
                    </label>

                    <CharacterCounter
                      value={form.title}
                      maximum={FIELDWORK_LIMITS.title}
                    />
                  </div>

                  <input
                    id={`${formId}-title`}
                    type="text"
                    value={form.title}
                    onChange={(event) =>
                      updateField(
                        'title',
                        event.target.value,
                      )
                    }
                    placeholder="Worth the Transfer"
                    required
                    className={INPUT_CLASS}
                  />
                </div>

                {/* ==============================================
                    FIELDWORK — SUBTITLE
                    ============================================== */}

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label
                      htmlFor={`${formId}-subtitle`}
                      className={LABEL_CLASS}
                    >
                      Subtitle
                      <span className="ml-2 font-normal text-neutral-400">
                        Optional
                      </span>
                    </label>

                    <CharacterCounter
                      value={form.subtitle}
                      maximum={FIELDWORK_LIMITS.subtitle}
                    />
                  </div>

                  <input
                    id={`${formId}-subtitle`}
                    type="text"
                    value={form.subtitle}
                    onChange={(event) =>
                      updateField(
                        'subtitle',
                        event.target.value,
                      )
                    }
                    placeholder="Some things are worth three trains."
                    className={INPUT_CLASS}
                  />
                </div>

                {/* ==============================================
                    FIELDWORK — CANONICAL GEOGRAPHIC MARKET
                    ============================================== */}

                <div>
                  <label
                    htmlFor={`${formId}-market`}
                    className={LABEL_CLASS}
                  >
                    Geographic market
                  </label>

                  <select
                    id={`${formId}-market`}
                    value={form.venue_city_key}
                    onChange={(event) => {
                      const value = event.target.value

                      if (
                        value === '' ||
                        isFieldworkVenueCityKey(value)
                      ) {
                        updateField(
                          'venue_city_key',
                          value,
                        )
                      }
                    }}
                    required
                    aria-describedby={`${formId}-market-help`}
                    className={`mt-2 ${INPUT_CLASS}`}
                  >
                    <option value="">
                      Select a city
                    </option>

                    {FIELDWORK_MARKETS.map((market) => (
                      <option
                        key={market.key}
                        value={market.key}
                      >
                        {market.label}
                      </option>
                    ))}
                  </select>

                  <p
                    id={`${formId}-market-help`}
                    className={`mt-2 ${HELP_CLASS}`}
                  >
                    Recommendations are restricted to
                    canonical Roam venues in this market.
                    The market cannot be changed after
                    recommendations have been received.
                  </p>
                </div>

                {/* ==============================================
                    FIELDWORK — PUBLIC DESCRIPTION
                    ============================================== */}

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label
                      htmlFor={`${formId}-description`}
                      className={LABEL_CLASS}
                    >
                      Public announcement description
                    </label>

                    <CharacterCounter
                      value={form.description}
                      maximum={FIELDWORK_LIMITS.description}
                    />
                  </div>

                  <textarea
                    id={`${formId}-description`}
                    value={form.description}
                    onChange={(event) =>
                      updateField(
                        'description',
                        event.target.value,
                      )
                    }
                    rows={5}
                    required
                    placeholder="Describe the upcoming editorial investigation and why Roamers are being invited to contribute."
                    className={`${INPUT_CLASS} min-h-[120px] resize-y`}
                  />

                  <p className={`mt-2 ${HELP_CLASS}`}>
                    Only include information intended for
                    public announcement. Private draft
                    editorial content is not automatically
                    included.
                  </p>
                </div>

                {/* ==============================================
                    FIELDWORK — EDITORIAL QUESTION
                    ============================================== */}

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <label
                      htmlFor={`${formId}-question`}
                      className={LABEL_CLASS}
                    >
                      Editorial question
                    </label>

                    <CharacterCounter
                      value={form.question}
                      maximum={FIELDWORK_LIMITS.question}
                    />
                  </div>

                  <textarea
                    id={`${formId}-question`}
                    value={form.question}
                    onChange={(event) =>
                      updateField(
                        'question',
                        event.target.value,
                      )
                    }
                    rows={3}
                    required
                    placeholder="What place is worth going entirely out of your way for?"
                    className={`${INPUT_CLASS} min-h-[88px] resize-y`}
                  />

                  <p className={`mt-2 ${HELP_CLASS}`}>
                    The central question presented to
                    contributors when they share a
                    recommendation.
                  </p>
                </div>

                {/* ==============================================
                    FIELDWORK — ANNOUNCEMENT AVAILABILITY
                    ============================================== */}

                <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Fieldwork availability
                  </h3>

                  <p className={`mt-1 ${HELP_CLASS}`}>
                    Announcement visibility and recommendation
                    availability are independent of canonical
                    editorial publication.
                  </p>

                  <div className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
                    <AvailabilityControl
                      title="Public announcement"
                      description="Make this upcoming Edition's Fieldwork announcement publicly visible."
                      checked={form.is_announced}
                      disabled={!editable}
                      onChange={updateAnnouncement}
                    />

                    <AvailabilityControl
                      title="Accept recommendations"
                      description={
                        form.is_announced
                          ? 'Allow authenticated Roamers to submit private editorial recommendations.'
                          : 'Announce this Fieldwork Edition before opening recommendations.'
                      }
                      checked={form.submissions_open}
                      disabled={
                        !editable ||
                        !form.is_announced
                      }
                      onChange={
                        updateSubmissionAvailability
                      }
                    />
                  </div>

                  <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950/50">
                    <p className={HELP_CLASS}>
                      Announcing Fieldwork does not publish
                      the canonical Edition. Fieldwork closes
                      automatically when the Edition is
                      published or archived.
                    </p>
                  </div>
                </div>
              </fieldset>

              {/* ================================================
                  FIELDWORK — PERSISTED ANNOUNCEMENT METADATA
                  ================================================ */}

              {configuration && (
                <div className="mt-6 grid gap-4 border-t border-neutral-200 pt-5 sm:grid-cols-2 dark:border-neutral-800">
                  <div>
                    <p className={HELP_CLASS}>
                      First announced
                    </p>

                    <p className="mt-1 text-sm text-neutral-800 dark:text-neutral-200">
                      {formatDate(
                        configuration.announced_at,
                      )}
                    </p>
                  </div>

                  <div>
                    <p className={HELP_CLASS}>
                      Last updated
                    </p>

                    <p className="mt-1 text-sm text-neutral-800 dark:text-neutral-200">
                      {formatDate(
                        configuration.updated_at,
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* ================================================
                  FIELDWORK — SAVE FEEDBACK
                  ================================================ */}

              {feedback && (
                <div
                  role={
                    feedback.type === 'error'
                      ? 'alert'
                      : 'status'
                  }
                  className={[
                    'mt-6 rounded-lg border p-4 text-sm leading-relaxed',
                    feedback.type === 'error'
                      ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-300',
                  ].join(' ')}
                >
                  {feedback.message}
                </div>
              )}

              {hasLengthViolation && eligible && (
                <p
                  role="alert"
                  className="mt-4 text-sm text-red-600 dark:text-red-400"
                >
                  One or more fields exceed their permitted
                  character limits.
                </p>
              )}

              {/* ================================================
                  FIELDWORK — ADMINISTRATIVE ACTIONS
                  ================================================ */}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center gap-3">
                  {eligible && (
                    <button
                      type="submit"
                      disabled={!canSave}
                      className={PRIMARY_BUTTON_CLASS}
                    >
                      {saving
                        ? 'Saving…'
                        : configuration
                          ? 'Save Fieldwork settings'
                          : 'Create Fieldwork configuration'}
                    </button>
                  )}

                  {eligible && dirty && (
                    <button
                      type="button"
                      onClick={discardChanges}
                      disabled={saving || loading}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      Discard changes
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={refreshConfiguration}
                    disabled={saving || loading}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {loading
                      ? 'Refreshing…'
                      : 'Refresh'}
                  </button>
                </div>

                {dirty && eligible && !saving && (
                  <span
                    role="status"
                    className="text-xs font-medium text-amber-700 dark:text-amber-400"
                  >
                    Unsaved changes
                  </span>
                )}
              </div>
            </form>
          )}

          {/* ==================================================
              FIELDWORK — CUSTOM COVER PHOTOGRAPHY

              Independent photographic background for the
              persisted Fieldwork announcement.

              Canonical Edition artwork, existing palettes,
              Roam branding and editorial typography remain
              unchanged.

              Cover mutations are isolated from the existing
              announcement configuration form.

              Historical artwork remains administratively
              readable. Editing eligibility is enforced by
              the protected cover endpoint.
              ================================================== */}

          {configuration && (
            <div className="mt-6 rounded-xl bg-[#0a1628]">
              <RoamEditionCoverAdmin
                key={`${normalizedEditionId}:fieldwork`}
                editionId={normalizedEditionId}
                scope="fieldwork"
                refreshKey={[
                  refreshKey ?? '',
                  configuration.updated_at,
                  response.edition.status,
                  response.edition.is_public,
                  response.edition.published_at ?? '',
                ].join(':')}
                onCoverChanged={() => {
                  setReloadVersion((current) => current + 1)
                }}
              />
            </div>
          )}

          {/* ==================================================
              FIELDWORK — PUBLIC ANNOUNCEMENT DESTINATION
              ================================================== */}

          {eligible &&
            configuration?.is_announced &&
            !loading &&
            !loadError && (
              <div className="mt-5 rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950/50">
                <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Public Fieldwork announcement
                </p>

                <p className={`mt-1 ${HELP_CLASS}`}>
                  This is the public destination associated
                  with the saved Fieldwork configuration.
                </p>

                <Link
                  href={publicPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-[#986b48] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b28d70] dark:text-[#d2ab86]"
                >
                  View Fieldwork announcement

                  <span aria-hidden="true">
                    ↗
                  </span>
                </Link>
              </div>
            )}

          {/* ==================================================
              FIELDWORK — HISTORICAL CONFIGURATION NOTICE
              ================================================== */}

          {!eligible && !configuration && (
            <div className="mt-5">
              <button
                type="button"
                onClick={refreshConfiguration}
                disabled={loading || saving}
                className={SECONDARY_BUTTON_CLASS}
              >
                {loading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

// ============================================================
// FIELDWORK — EXPORTED ADMINISTRATIVE COMPONENT
//
// Scope all local configuration, unsaved form state, feedback,
// and outstanding requests to the selected canonical Edition.
//
// Switching Editions remounts the internal editor, preventing
// configuration or save state from leaking between Editions.
// ============================================================

export default function RoamEditionFieldworkAdmin({
  editionId,
  refreshKey,
}: Props) {
  return (
    <RoamEditionFieldworkAdminContent
      key={editionId.toLowerCase()}
      editionId={editionId}
      refreshKey={refreshKey}
    />
  )
}
