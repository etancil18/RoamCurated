
'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'

import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  ImageIcon,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'

import {
  EDITION_COVER_IMAGE_ACCEPT,
  buildAdminEditionCoverImageUrl,
  buildEditionCoverStoragePath,
  isEditionCoverScope,
  isEditionCoverUuid,
  validateEditionCoverImageFile,
  type EditionCoverScope,
} from '@/lib/editorial/editionCoverMedia'

// ============================================================
// ROAM EDITIONS — ADMINISTRATIVE COVER PHOTOGRAPHY
//
// Reusable cover photograph management for:
//
// - Canonical editorial Editions
// - Independent Fieldwork announcements
//
// Supports:
// - Retrieve persisted cover configuration
// - Select and preview a local photograph
// - Upload or replace a cover photograph
// - Remove a custom photograph
// - Restore the existing gradient automatically
//
// Does not modify:
// - Existing Roam branding
// - Logo position, scale, rotation or opacity
// - Sticker settings
// - Editorial typography
// - Existing color palettes
// - Venue, context or closing slides
// - Publication status
// - Fieldwork announcement or submission availability
//
// All persisted mutations and authorization checks remain
// the responsibility of the protected server endpoints.
// ============================================================

export type EditionCoverAdminConfiguration = {
  editionId: string
  scope: EditionCoverScope
  editable: boolean
  assetId: string | null
  hasCustomCover: boolean
  imageUrl: string | null
}

type Props = {
  editionId: string
  scope: EditionCoverScope
  refreshKey?: string | number
  onCoverChanged?: (
    cover: EditionCoverAdminConfiguration,
  ) => void
}

type CoverMutationResponse = {
  cover: EditionCoverAdminConfiguration
  message: string
  cleanupPending: boolean
}

type MutationAction = 'upload' | 'remove'

type Feedback = {
  type: 'success' | 'error' | 'notice'
  message: string
}

// ============================================================
// EDITION COVER — RESPONSE VALIDATION
// ============================================================

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  )
}

function isCoverConfiguration(
  value: unknown,
  editionId: string,
  scope: EditionCoverScope,
): value is EditionCoverAdminConfiguration {
  if (
    !isRecord(value) ||
    value.editionId !== editionId ||
    value.scope !== scope ||
    typeof value.editable !== 'boolean' ||
    typeof value.hasCustomCover !== 'boolean'
  ) {
    return false
  }

  if (value.assetId === null) {
    return (
      value.hasCustomCover === false &&
      value.imageUrl === null
    )
  }

  if (
    !isEditionCoverUuid(value.assetId) ||
    value.assetId !== value.assetId.toLowerCase() ||
    value.hasCustomCover !== true ||
    typeof value.imageUrl !== 'string'
  ) {
    return false
  }

  const storagePath = buildEditionCoverStoragePath({
    editionId,
    scope,
    assetId: value.assetId,
  })

  const expectedImageUrl = buildAdminEditionCoverImageUrl(
    storagePath,
    {
      editionId,
      scope,
    },
  )

  return value.imageUrl === expectedImageUrl
}

function isCoverResponse(
  value: unknown,
  editionId: string,
  scope: EditionCoverScope,
): value is {
  cover: EditionCoverAdminConfiguration
} {
  return (
    isRecord(value) &&
    isCoverConfiguration(value.cover, editionId, scope)
  )
}

function isCoverMutationResponse(
  value: unknown,
  editionId: string,
  scope: EditionCoverScope,
  action: MutationAction,
): value is CoverMutationResponse {
  if (
    !isRecord(value) ||
    typeof value.message !== 'string' ||
    !value.message.trim() ||
    typeof value.cleanupPending !== 'boolean' ||
    !isCoverConfiguration(value.cover, editionId, scope)
  ) {
    return false
  }

  if (action === 'upload') {
    return (
      value.saved === true &&
      value.cover.hasCustomCover === true &&
      value.cover.assetId !== null
    )
  }

  return (
    value.removed === true &&
    value.cover.hasCustomCover === false &&
    value.cover.assetId === null &&
    value.cover.imageUrl === null
  )
}

function getResponseError(
  payload: unknown,
  fallback: string,
): string {
  if (
    isRecord(payload) &&
    typeof payload.error === 'string' &&
    payload.error.trim()
  ) {
    return payload.error.trim()
  }

  return fallback
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function getCoverEndpoint(
  editionId: string,
  scope: EditionCoverScope,
): string {
  return (
    `/api/venue-admin/editorial/` +
    `${encodeURIComponent(editionId)}/cover/${scope}`
  )
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB'
  }

  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// ============================================================
// EDITION COVER — FEEDBACK
// ============================================================

function CoverFeedback({
  feedback,
}: {
  feedback: Feedback
}) {
  const isError = feedback.type === 'error'
  const isSuccess = feedback.type === 'success'

  const Icon = isError
    ? AlertCircle
    : isSuccess
      ? CheckCircle2
      : AlertCircle

  const styles = isError
    ? 'border-red-500/20 bg-red-500/[0.06] text-red-300'
    : isSuccess
      ? 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300'
      : 'border-white/10 bg-white/[0.025] text-neutral-300'

  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${styles}`}
    >
      <Icon
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0"
      />

      <p className="min-w-0 break-words text-xs leading-6">
        {feedback.message}
      </p>
    </div>
  )
}

// ============================================================
// EDITION COVER — PHOTOGRAPH PREVIEW
//
// This is a photograph-only administrative preview.
//
// The actual editorial cover renderer retains responsibility
// for the existing Roam logo, typography and identifiers.
//
// Do not duplicate or approximate the editorial branding here.
// ============================================================

function CoverPhotoPreview({
  imageUrl,
  label,
}: {
  imageUrl: string
  label: string
}) {
  const [failed, setFailed] = useState(false)

  return (
    <div className="relative aspect-[4/5] w-full max-w-[180px] overflow-hidden rounded-lg border border-white/10 bg-white/[0.035]">
      {failed ? (
        <div
          role="status"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center"
        >
          <ImageIcon
            aria-hidden="true"
            className="h-6 w-6 text-neutral-500"
          />

          <p className="text-xs leading-5 text-neutral-400">
            Photograph preview unavailable.
          </p>
        </div>
      ) : (
        <img
          src={imageUrl}
          alt={label}
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full select-none object-cover"
        />
      )}
    </div>
  )
}

// ============================================================
// EDITION COVER — ADMINISTRATIVE CONTENT
//
// The outer component keys this content by Edition and
// scope, preventing state from crossing between Editions
// or between canonical and Fieldwork artwork.
// ============================================================

function RoamEditionCoverAdminContent({
  editionId,
  scope,
  refreshKey,
  onCoverChanged,
}: Props) {
  const inputId = useId()
  const headingId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const endpoint = getCoverEndpoint(editionId, scope)

  const [cover, setCover] =
    useState<EditionCoverAdminConfiguration | null>(null)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadVersion, setReloadVersion] = useState(0)

  const [selectedFile, setSelectedFile] =
    useState<File | null>(null)

  const [localPreview, setLocalPreview] =
    useState<string | null>(null)

  const [feedback, setFeedback] =
    useState<Feedback | null>(null)

  const [confirmAction, setConfirmAction] =
    useState<MutationAction | null>(null)

  const [mutationAction, setMutationAction] =
    useState<MutationAction | null>(null)

  const mutationLock = useRef(false)
  const mountedRef = useRef(false)

  const mutationController =
    useRef<AbortController | null>(null)

  const saving = mutationAction !== null

  const isFieldwork = scope === 'fieldwork'

  const editable = (
    cover?.editable === true &&
    !loading &&
    loadError === null &&
    !saving
  )

  // ==========================================================
  // EDITION COVER — COMPONENT LIFECYCLE
  // ==========================================================

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      mutationController.current?.abort()
    }
  }, [])

  // ==========================================================
  // EDITION COVER — LOAD PERSISTED CONFIGURATION
  //
  // Refresh independently of the parent administrative
  // component. Preserve a selected local photograph during
  // ordinary refreshes unless editing becomes unavailable.
  //
  // Never apply responses from obsolete requests.
  // ==========================================================

  useEffect(() => {
    if (saving) {
      return
    }

    const controller = new AbortController()

    setLoading(true)
    setLoadError(null)

    async function loadCover() {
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

        const payload: unknown = await response
          .json()
          .catch(() => null)

        if (controller.signal.aborted) {
          return
        }

        if (!response.ok) {
          setCover(null)
          setConfirmAction(null)

          if (response.status === 404 && isFieldwork) {
            setLoadError(
              'Save the Fieldwork configuration before uploading its cover photograph.',
            )
            return
          }

          setLoadError(
            getResponseError(
              payload,
              'Could not load cover photograph settings.',
            ),
          )
          return
        }

        if (!isCoverResponse(payload, editionId, scope)) {
          setCover(null)
          setConfirmAction(null)
          setLoadError(
            'The server returned invalid cover photograph settings.',
          )
          return
        }

        setCover(payload.cover)

        // Any previous confirmation must be renewed after
        // refreshing the persisted cover identity.

        setConfirmAction(null)

        if (!payload.cover.editable) {
          setSelectedFile(null)

          if (fileInputRef.current) {
            fileInputRef.current.value = ''
          }
        }
      } catch (error) {
        if (
          controller.signal.aborted ||
          isAbortError(error)
        ) {
          return
        }

        setCover(null)
        setConfirmAction(null)
        setLoadError(
          'Unable to load cover photograph settings. Refresh and try again.',
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadCover()

    return () => {
      controller.abort()
    }
  }, [
    editionId,
    scope,
    endpoint,
    isFieldwork,
    refreshKey,
    reloadVersion,
    saving,
  ])

  // ==========================================================
  // EDITION COVER — LOCAL OBJECT URL PREVIEW
  //
  // The original photograph remains local until the
  // administrator explicitly confirms the upload.
  //
  // Revoke temporary object URLs when replaced or unmounted.
  // ==========================================================

  useEffect(() => {
    if (!selectedFile) {
      setLocalPreview(null)
      return
    }

    const objectUrl = URL.createObjectURL(selectedFile)

    setLocalPreview(objectUrl)

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [selectedFile])

  // ==========================================================
  // EDITION COVER — UNSAVED FILE PROTECTION
  //
  // Warn before leaving the browser page while a local
  // photograph is selected or a mutation is in progress.
  // ==========================================================

  useEffect(() => {
    if (!selectedFile && !saving) {
      return
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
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
  }, [selectedFile, saving])

  // ==========================================================
  // EDITION COVER — LOCAL FILE SELECTION
  // ==========================================================

  function clearSelectedFile() {
    setSelectedFile(null)
    setConfirmAction(null)

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function handleFileSelection(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!editable || mutationLock.current) {
      event.currentTarget.value = ''
      return
    }

    const file = event.currentTarget.files?.[0]

    // Reset the native input so the same file can be
    // deliberately selected again.

    event.currentTarget.value = ''

    if (!file) {
      return
    }

    setFeedback(null)
    setConfirmAction(null)

    const validationError =
      validateEditionCoverImageFile(file)

    if (validationError) {
      clearSelectedFile()

      setFeedback({
        type: 'error',
        message: validationError,
      })

      return
    }

    setSelectedFile(file)
  }

  function handleRefresh() {
    if (mutationLock.current) {
      return
    }

    setConfirmAction(null)
    setFeedback(null)
    setReloadVersion((current) => current + 1)
  }

  // ==========================================================
  // EDITION COVER — REQUEST MUTATION CONFIRMATION
  //
  // Require explicit confirmation before uploading,
  // replacing or removing persisted cover photography.
  // ==========================================================

  function requestUpload() {
    if (
      !editable ||
      !selectedFile ||
      mutationLock.current
    ) {
      return
    }

    const validationError =
      validateEditionCoverImageFile(selectedFile)

    if (validationError) {
      setFeedback({
        type: 'error',
        message: validationError,
      })
      return
    }

    setFeedback(null)
    setConfirmAction('upload')
  }

  function requestRemoval() {
    if (
      !editable ||
      !cover?.hasCustomCover ||
      !cover.assetId ||
      mutationLock.current
    ) {
      return
    }

    setFeedback(null)
    setConfirmAction('remove')
  }

  // ==========================================================
  // EDITION COVER — PROTECTED MUTATION
  //
  // POST:
  // multipart/form-data containing:
  // - photo
  // - expectedAssetId
  //
  // DELETE:
  // JSON containing:
  // - expectedAssetId
  //
  // Never send raw Storage paths, administrator identities
  // or client-controlled publication state.
  //
  // The server independently revalidates authorization,
  // eligibility, image content and concurrent changes.
  // ==========================================================

  async function performMutation(
    action: MutationAction,
  ) {
    if (
      mutationLock.current ||
      !editable ||
      !cover ||
      confirmAction !== action
    ) {
      return
    }

    if (action === 'upload' && !selectedFile) {
      return
    }

    if (
      action === 'remove' &&
      (!cover.hasCustomCover || !cover.assetId)
    ) {
      return
    }

    if (action === 'upload' && selectedFile) {
      const validationError =
        validateEditionCoverImageFile(selectedFile)

      if (validationError) {
        setConfirmAction(null)

        setFeedback({
          type: 'error',
          message: validationError,
        })

        return
      }
    }

    const expectedAssetId = cover.assetId

    let requestBody: BodyInit

    const headers: Record<string, string> = {
      Accept: 'application/json',
    }

    if (action === 'upload') {
      const formData = new FormData()

      formData.append('photo', selectedFile!)
      formData.append(
        'expectedAssetId',
        expectedAssetId ?? '',
      )

      requestBody = formData
    } else {
      headers['Content-Type'] = 'application/json'

      requestBody = JSON.stringify({
        expectedAssetId,
      })
    }

    mutationLock.current = true

    const controller = new AbortController()
    mutationController.current = controller

    setMutationAction(action)
    setConfirmAction(null)
    setFeedback(null)

    try {
      const response = await fetch(endpoint, {
        method: action === 'upload' ? 'POST' : 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        body: requestBody,
        signal: controller.signal,
      })

      const payload: unknown = await response
        .json()
        .catch(() => null)

      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) {
        return
      }

      if (!response.ok) {
        let message = getResponseError(
          payload,
          action === 'upload'
            ? 'Could not upload the cover photograph.'
            : 'Could not remove the cover photograph.',
        )

        if (response.status === 413) {
          message = getResponseError(
            payload,
            'The photograph is too large. Choose an image that is 4 MB or smaller.',
          )
        }

        if (response.status === 401) {
          message =
            'Your administrator session has expired. Sign in again before changing this cover.'
        }

        if (response.status === 409) {
          message = getResponseError(
            payload,
            'The cover or Edition eligibility has changed. Review the refreshed cover settings before trying again.',
          )
        }

        setFeedback({
          type: 'error',
          message,
        })

        return
      }

      const expectedStatus =
        action === 'upload' ? 201 : 200

      if (
        response.status !== expectedStatus ||
        !isCoverMutationResponse(
          payload,
          editionId,
          scope,
          action,
        )
      ) {
        setFeedback({
          type: 'notice',
          message:
            'The server could not confirm the cover update. Review the refreshed cover settings before trying again.',
        })

        return
      }

      // A replacement must return a new asset identity.

      if (
        action === 'upload' &&
        payload.cover.assetId === expectedAssetId
      ) {
        setFeedback({
          type: 'notice',
          message:
            'The server returned an unexpected cover identity. Review the refreshed settings before uploading again.',
        })

        return
      }

      // ======================================================
      // CONFIRMED PERSISTED COVER UPDATE
      // ======================================================

      setCover(payload.cover)
      clearSelectedFile()

      setFeedback({
        type: payload.cleanupPending
          ? 'notice'
          : 'success',

        message: payload.cleanupPending
          ? `${payload.message} Previous photograph storage cleanup could not be confirmed.`
          : payload.message,
      })

      // Notify the parent only after the persisted mutation
      // has been confirmed. A parent refresh failure must
      // not incorrectly report the successful save as failed.

      try {
        onCoverChanged?.(payload.cover)
      } catch (callbackError) {
        console.error(
          '[RoamEditionCoverAdmin] Parent refresh failed:',
          callbackError,
        )
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        isAbortError(error) ||
        !mountedRef.current
      ) {
        return
      }

      // A network error does not prove that the database
      // mutation failed. Do not automatically retry.

      setFeedback({
        type: 'notice',
        message:
          'Could not confirm the cover update. Review the refreshed cover settings before trying again.',
      })
    } finally {
      if (mutationController.current === controller) {
        mutationController.current = null
      }

      mutationLock.current = false

      if (mountedRef.current) {
        // Disable further changes until a new GET confirms
        // the current persisted reference and eligibility.

        setLoading(true)
        setMutationAction(null)
        setReloadVersion((current) => current + 1)
      }
    }
  }

  // ==========================================================
  // EDITION COVER — ADMINISTRATIVE PRESENTATION
  // ==========================================================

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading || saving}
      className="min-w-0 rounded-xl border border-white/10 bg-white/[0.025] p-4 sm:p-5"
    >
      {/* Cover management heading */}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-neutral-500">
            {isFieldwork
              ? 'Fieldwork artwork'
              : 'Editorial artwork'}
          </p>

          <h3
            id={headingId}
            className="mt-2 text-sm font-semibold text-neutral-100"
          >
            Cover photograph
          </h3>

          <p className="mt-2 max-w-lg text-xs leading-6 text-neutral-400">
            Upload a custom photograph to replace the cover's
            gradient background. Existing Roam branding and
            editorial typography remain unchanged.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || saving}
          aria-label="Refresh cover photograph settings"
          title="Refresh cover settings"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-neutral-400 transition hover:border-white/20 hover:text-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-4 w-4 ${
              loading ? 'animate-spin' : ''
            }`}
          />
        </button>
      </div>

      {/* Loading state */}

      {loading && !cover && (
        <div
          role="status"
          className="mt-5 flex items-center gap-3 rounded-lg border border-white/[0.07] px-4 py-5"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin text-[#d2ab86]"
          />

          <p className="text-xs text-neutral-400">
            Loading cover photograph settings…
          </p>
        </div>
      )}

      {/* Configuration retrieval failure */}

      {!loading && loadError && (
        <div className="mt-5">
          <CoverFeedback
            feedback={{
              type: 'error',
              message: loadError,
            }}
          />

          <button
            type="button"
            onClick={handleRefresh}
            disabled={saving}
            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-medium text-neutral-300 transition hover:border-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:opacity-40"
          >
            <RefreshCw
              aria-hidden="true"
              className="h-3.5 w-3.5"
            />

            Refresh settings
          </button>
        </div>
      )}

      {/* Persisted cover configuration */}

      {cover && (
        <div className="mt-5 space-y-5">
          {/* Current photograph or default palette */}

          <div className="rounded-lg border border-white/[0.08] bg-black/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-neutral-500">
                Current background
              </p>

              <span
                className={[
                  'rounded-full border px-2.5 py-1',
                  'text-[10px] font-medium',
                  cover.hasCustomCover
                    ? 'border-[#d2ab86]/25 bg-[#d2ab86]/[0.06] text-[#d2ab86]'
                    : 'border-white/10 bg-white/[0.025] text-neutral-400',
                ].join(' ')}
              >
                {cover.hasCustomCover
                  ? 'Custom photograph'
                  : 'Color preset'}
              </span>
            </div>

            {cover.hasCustomCover && cover.imageUrl ? (
              <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
                <div className="w-full shrink-0 sm:w-[132px]">
                  <CoverPhotoPreview
                    key={`${cover.imageUrl}:${reloadVersion}`}
                    imageUrl={cover.imageUrl}
                    label="Current cover photograph"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-neutral-200">
                    Custom background configured
                  </p>

                  <p className="mt-2 text-xs leading-6 text-neutral-400">
                    This photograph replaces the gradient on
                    the cover. The original color preset remains
                    available as a fallback.
                  </p>

                  {cover.editable && (
                    <button
                      type="button"
                      onClick={requestRemoval}
                      disabled={!editable || confirmAction !== null}
                      className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg border border-red-500/20 px-3 text-xs font-medium text-red-300 transition hover:border-red-500/35 hover:bg-red-500/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />

                      Remove photograph
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.035]">
                  <ImageIcon
                    aria-hidden="true"
                    className="h-5 w-5 text-neutral-500"
                  />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-200">
                    Existing color preset
                  </p>

                  <p className="mt-1 text-xs leading-6 text-neutral-400">
                    No custom photograph is configured.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Read-only editorial state */}

          {!cover.editable && (
            <div className="flex items-start gap-3 rounded-lg border border-white/[0.08] px-4 py-3">
              <LockKeyhole
                aria-hidden="true"
                className="mt-1 h-4 w-4 shrink-0 text-neutral-500"
              />

              <div className="min-w-0">
                <p className="text-xs font-medium text-neutral-300">
                  Cover editing unavailable
                </p>

                <p className="mt-1 text-xs leading-6 text-neutral-500">
                  {isFieldwork
                    ? 'This Edition is no longer eligible for Fieldwork cover changes.'
                    : 'Only draft Editions can have their cover photograph changed.'}
                </p>
              </div>
            </div>
          )}

          {/* Local photograph selection */}

          {cover.editable && (
            <div>
              <input
                ref={fileInputRef}
                id={inputId}
                type="file"
                accept={EDITION_COVER_IMAGE_ACCEPT}
                multiple={false}
                disabled={
                  !editable ||
                  confirmAction !== null
                }
                onChange={handleFileSelection}
                className="sr-only"
                tabIndex={-1}
              />

              {!selectedFile && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={
                    !editable ||
                    confirmAction !== null
                  }
                  className="group flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.015] px-4 py-8 text-center transition hover:border-[#d2ab86]/40 hover:bg-[#d2ab86]/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ImagePlus
                    aria-hidden="true"
                    className="h-7 w-7 text-neutral-500 transition group-hover:text-[#d2ab86]"
                  />

                  <span className="mt-3 text-sm font-medium text-neutral-200">
                    {cover.hasCustomCover
                      ? 'Choose replacement photograph'
                      : 'Choose cover photograph'}
                  </span>

                  <span className="mt-2 text-xs leading-5 text-neutral-500">
                    JPG, PNG, WebP or AVIF · Maximum 4 MB
                  </span>

                  <span className="mt-1 text-[11px] leading-5 text-neutral-500">
                    Recommended portrait dimensions: 2000 × 2500 px
                  </span>
                </button>
              )}

              {/* Selected, unsaved local photograph */}

              {selectedFile && (
                <div className="rounded-xl border border-[#d2ab86]/20 bg-[#d2ab86]/[0.025] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#d2ab86]">
                      Selected photograph
                    </p>

                    <span className="text-[10px] font-medium text-neutral-500">
                      Not uploaded
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:gap-5">
                    {localPreview && (
                      <div className="w-full shrink-0 sm:w-[132px]">
                        <CoverPhotoPreview
                          key={localPreview}
                          imageUrl={localPreview}
                          label="Selected cover photograph preview"
                        />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="break-all text-sm font-medium text-neutral-200">
                        {selectedFile.name}
                      </p>

                      <p className="mt-1 text-xs text-neutral-500">
                        {formatFileSize(selectedFile.size)}
                      </p>

                      <p className="mt-3 text-xs leading-6 text-neutral-400">
                        The photograph will fill the portrait
                        cover using a centered crop. Your existing
                        Roam logo and editorial text will remain
                        above it.
                      </p>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={requestUpload}
                          disabled={
                            !editable ||
                            confirmAction !== null
                          }
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#d2ab86] px-4 text-xs font-semibold text-[#17120e] transition hover:bg-[#e1bd99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {mutationAction === 'upload' ? (
                            <Loader2
                              aria-hidden="true"
                              className="h-4 w-4 animate-spin"
                            />
                          ) : (
                            <Upload
                              aria-hidden="true"
                              className="h-4 w-4"
                            />
                          )}

                          {mutationAction === 'upload'
                            ? 'Uploading…'
                            : cover.hasCustomCover
                              ? 'Replace photograph'
                              : 'Upload photograph'}
                        </button>

                        <button
                          type="button"
                          onClick={clearSelectedFile}
                          disabled={
                            saving ||
                            confirmAction !== null
                          }
                          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-medium text-neutral-400 transition hover:border-white/20 hover:text-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <X
                            aria-hidden="true"
                            className="h-3.5 w-3.5"
                          />

                          Discard
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Explicit upload and removal confirmation */}

          {confirmAction && cover.editable && !saving && (
            <div
              role="group"
              aria-label="Confirm cover photograph change"
              className="rounded-lg border border-[#d2ab86]/20 bg-[#d2ab86]/[0.035] p-4"
            >
              <p className="text-sm font-semibold text-neutral-100">
                {confirmAction === 'remove'
                  ? 'Remove this cover photograph?'
                  : cover.hasCustomCover
                    ? 'Replace the current photograph?'
                    : 'Use this photograph as the cover?'}
              </p>

              <p className="mt-2 text-xs leading-6 text-neutral-400">
                {confirmAction === 'remove'
                  ? 'The custom photograph will be removed and the existing color preset restored.'
                  : cover.hasCustomCover
                    ? 'The selected photograph will replace the currently configured cover photograph.'
                    : 'The selected photograph will replace the existing gradient background.'}
              </p>

              <p className="mt-2 text-xs leading-6 text-neutral-400">
                The existing Roam logo and all other editorial
                design settings will remain unchanged.
              </p>

              {isFieldwork && (
                <p className="mt-2 text-xs leading-6 text-neutral-400">
                  If this Fieldwork announcement is public,
                  the cover change will be visible immediately.
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!editable}
                  onClick={() => {
                    void performMutation(confirmAction)
                  }}
                  className={[
                    'inline-flex min-h-10 items-center justify-center',
                    'rounded-lg px-4 text-xs font-semibold transition',
                    'focus-visible:outline focus-visible:outline-2',
                    'focus-visible:outline-offset-2',
                    'disabled:cursor-not-allowed disabled:opacity-40',
                    confirmAction === 'remove'
                      ? 'border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/15 focus-visible:outline-red-400'
                      : 'bg-[#d2ab86] text-[#17120e] hover:bg-[#e1bd99] focus-visible:outline-[#d2ab86]',
                  ].join(' ')}
                >
                  {confirmAction === 'remove'
                    ? 'Confirm removal'
                    : 'Confirm upload'}
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/10 px-4 text-xs font-medium text-neutral-400 transition hover:border-white/20 hover:text-neutral-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* In-progress removal feedback */}

          {mutationAction === 'remove' && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-lg border border-white/[0.08] px-4 py-3"
            >
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 shrink-0 animate-spin text-[#d2ab86]"
              />

              <p className="text-xs text-neutral-400">
                Removing cover photograph…
              </p>
            </div>
          )}

          {/* Background refresh feedback */}

          {loading && !saving && (
            <div
              role="status"
              className="flex items-center gap-2 text-xs text-neutral-500"
            >
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin"
              />

              Refreshing cover settings…
            </div>
          )}

          {/* Fixed editorial branding notice */}

          <div className="flex items-start gap-3 border-t border-white/[0.08] pt-4">
            <LockKeyhole
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d2ab86]/70"
            />

            <div className="min-w-0">
              <p className="text-xs font-medium text-neutral-300">
                Roam branding is preserved
              </p>

              <p className="mt-1 text-xs leading-6 text-neutral-500">
                Only the photographic background changes.
                Existing branding, typography, color presets
                and other editorial slides remain unaffected.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mutation success, error or uncertain outcome */}

      {feedback && (
        <div className="mt-5">
          <CoverFeedback feedback={feedback} />
        </div>
      )}
    </section>
  )
}

// ============================================================
// EDITION COVER — PUBLIC COMPONENT CONTRACT
//
// Isolate component state by Edition UUID and cover scope.
//
// Switching between Editions, or between canonical
// editorial and Fieldwork artwork, must never retain
// another cover's local file or persisted configuration.
// ============================================================

export default function RoamEditionCoverAdmin(props: Props) {
  if (
    !isEditionCoverUuid(props.editionId) ||
    !isEditionCoverScope(props.scope)
  ) {
    return null
  }

  const editionId = props.editionId.toLowerCase()

  return (
    <RoamEditionCoverAdminContent
      key={`${editionId}:${props.scope}`}
      {...props}
      editionId={editionId}
    />
  )
}
