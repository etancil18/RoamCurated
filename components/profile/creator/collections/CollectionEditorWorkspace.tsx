// components/profile/creator/collections/CollectionEditorWorkspace.tsx

'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  Eye,
  Globe2,
  ImageIcon,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Settings2,
  Star,
  Trash2,
  X,
} from 'lucide-react'

import {
  getCityLabel,
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  addCreatorCollectionItemsAction,
  deleteCreatorCollectionAction,
  removeCreatorCollectionItemAction,
  reorderCreatorCollectionItemsAction,
  searchCreatorCollectionVenuesAction,
  setCreatorCollectionFeaturedAction,
  setCreatorCollectionVisibilityAction,
  type CreatorCollectionActionRecord,
  type UpdateCreatorCollectionResult,
} from '@/app/profile/creator/collections/actions'

import type {
  CreatorCollectionMediaRecord,
} from '@/lib/creator/collectionMedia'

import CollectionItemList, {
  type CollectionItemListItem,
} from './CollectionItemList'

import CollectionItemPicker from './CollectionItemPicker'

import CollectionMediaManager from './CollectionMediaManager'

/* =========================================================
 * Public contracts
 * ======================================================= */

export type CollectionEditorCollection =
  CreatorCollectionActionRecord & {
    cover_media_id: string | null
  }

export type CollectionEditorDetails = {
  title: string
  description: string | null
  city: string | null
  category: string | null
  cover_image_url: string | null
}

/**
 * Details-only mutation contract.
 *
 * The corresponding server action must:
 *
 * - Authenticate the current user.
 * - Verify Collection ownership.
 * - Validate the submitted details.
 * - Detect conflicting detail changes.
 * - Preserve visibility, featured status and sort order.
 * - Preserve cover_media_id.
 * - Return the authoritative saved Collection.
 */
export type SaveCollectionEditorDetailsInput = {
  collectionId: string

  expected: CollectionEditorDetails

  values: CollectionEditorDetails
}

export type SaveCollectionEditorDetailsAction = (
  input: SaveCollectionEditorDetailsInput
) => Promise<UpdateCreatorCollectionResult>

type SuggestPlaceAction = NonNullable<
  ComponentProps<
    typeof CollectionItemPicker
  >['suggestPlaceAction']
>

export type CollectionEditorWorkspaceProps = {
  initialCollection: CollectionEditorCollection

  initialItems: CollectionItemListItem[]

  initialMedia: CreatorCollectionMediaRecord[]

  username: string | null

  creatorModeEnabled: boolean

  saveDetailsAction: SaveCollectionEditorDetailsAction

  suggestPlaceAction?: SuggestPlaceAction

  /**
   * Optional cover URL resolved by the existing
   * authorized server-side Collection loader.
   *
   * This component does not generate a new public
   * Storage URL for private Collection media.
   */
  coverPreviewUrl?: string | null

  initialFeedback?: {
    status: 'success' | 'error'
    message: string
  } | null

  className?: string
}

/* =========================================================
 * Internal contracts
 * ======================================================= */

type CollectionVisibility =
  | 'private'
  | 'public'

type WorkspaceOperation =
  | 'save-details'
  | 'add-places'
  | 'remove-place'
  | 'reorder-places'
  | 'suggest-place'
  | 'visibility'
  | 'featured'
  | 'delete'

type WorkspaceFeedback = {
  status: 'success' | 'error'
  message: string
}

type DetailsDraft = {
  baseline: CollectionEditorDetails
  values: CollectionEditorDetails
}

/* =========================================================
 * Presentation
 * ======================================================= */

const INPUT_CLASS =
  'min-h-12 w-full min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-base text-white outline-none transition placeholder:text-neutral-500 focus:border-neutral-400 focus:ring-2 focus:ring-white/10 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm'

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:opacity-40'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-700 px-4 py-2.5 text-sm font-medium text-neutral-200 transition hover:border-neutral-500 hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40'

const ICON_BUTTON_CLASS =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40'

const TEXT_BUTTON_CLASS =
  'inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40'

const SECTION_CLASS =
  'min-w-0 border-t border-neutral-800 pt-6 sm:pt-8'

const DETAILS_SUMMARY_CLASS =
  'group flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 text-sm font-medium text-neutral-200 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 [&::-webkit-details-marker]:hidden'

const MAXIMUM_TITLE_LENGTH = 160

const MAXIMUM_DESCRIPTION_LENGTH = 1_000

const MAXIMUM_CATEGORY_LENGTH = 120

const MAXIMUM_COVER_URL_LENGTH = 2_048

/* =========================================================
 * Main workspace
 * ======================================================= */

export default function CollectionEditorWorkspace({
  initialCollection,
  initialItems,
  initialMedia,
  username,
  creatorModeEnabled,
  saveDetailsAction,
  suggestPlaceAction,
  coverPreviewUrl = null,
  initialFeedback = null,
  className,
}: CollectionEditorWorkspaceProps) {
  /**
   * Collection identity changes must establish an
   * independent workspace.
   *
   * Local drafts, pending presentation state and child
   * component state must not carry between Collections.
   */
  return (
    <CollectionEditorWorkspaceSession
      key={initialCollection.id}
      initialCollection={initialCollection}
      initialItems={initialItems}
      initialMedia={initialMedia}
      username={username}
      creatorModeEnabled={creatorModeEnabled}
      saveDetailsAction={saveDetailsAction}
      suggestPlaceAction={suggestPlaceAction}
      coverPreviewUrl={coverPreviewUrl}
      initialFeedback={initialFeedback}
      className={className}
    />
  )
}

/* =========================================================
 * Collection-specific workspace session
 * ======================================================= */

function CollectionEditorWorkspaceSession({
  initialCollection,
  initialItems,
  initialMedia,
  username,
  creatorModeEnabled,
  saveDetailsAction,
  suggestPlaceAction,
  coverPreviewUrl = null,
  initialFeedback = null,
  className,
}: CollectionEditorWorkspaceProps) {
  const router = useRouter()

  const id = useId()

  const titleInputRef =
    useRef<HTMLInputElement | null>(null)

  const citySelectRef =
    useRef<HTMLSelectElement | null>(null)

  const mediaDetailsRef =
    useRef<HTMLDetailsElement | null>(null)

  const pickerSectionRef =
    useRef<HTMLDivElement | null>(null)

  const pickerHeadingRef =
    useRef<HTMLHeadingElement | null>(null)

  const addPlacesButtonRef =
    useRef<HTMLButtonElement | null>(null)

  const settingsDetailsRef =
    useRef<HTMLDetailsElement | null>(null)

  const previewDialogRef =
    useRef<HTMLDialogElement | null>(null)

  const mutationLockRef = useRef(false)

  const mediaMutationLockRef = useRef(false)

  const [collection, setCollection] =
    useState(initialCollection)

  const [media, setMedia] =
    useState(initialMedia)

  const [mediaBusy, setMediaBusy] =
    useState(false)

  const [draft, setDraft] =
    useState<DetailsDraft | null>(null)

  const [pendingOperation, setPendingOperation] =
    useState<WorkspaceOperation | null>(null)

  const [feedback, setFeedback] =
    useState<WorkspaceFeedback | null>(
      initialFeedback
    )

  const [pickerOpen, setPickerOpen] =
    useState(false)

  const [deleteConfirmed, setDeleteConfirmed] =
    useState(false)

  const [isRefreshing, startRefreshTransition] =
    useTransition()

  /*
   * Reconcile server-authoritative Collection state.
   *
   * An unsaved details draft remains independent from
   * refreshed server props. A conflicting server-side
   * edit is surfaced rather than silently overwriting
   * the creator's current work.
   */
  useEffect(() => {
    setCollection(initialCollection)
  }, [initialCollection])

  useEffect(() => {
    setMedia(initialMedia)
  }, [initialMedia])

  const savedDetails =
    getCollectionDetails(collection)

  const isDirty =
    draft !== null &&
    !haveSameDetails(
      draft.baseline,
      draft.values
    )

  const details =
    draft && isDirty
      ? draft.values
      : savedDetails

  const hasDetailsConflict =
    isDirty &&
    draft !== null &&
    !haveSameDetails(
      draft.baseline,
      savedDetails
    )

  const busy =
    pendingOperation !== null ||
    mediaBusy ||
    isRefreshing

  // The media manager owns its own operation lock.
  // Only independent workspace work disables it.
  const mediaManagerDisabled =
    pendingOperation !== null ||
    isRefreshing

  const savedCity =
    normalizeCityKey(collection.city)

  const currentCity =
    normalizeCityKey(details.city)

  const cityHasUnsavedChanges =
    !sameNullableText(
      savedDetails.city,
      details.city
    )

  const hasSavedSupportedCity =
    Boolean(
      savedCity &&
      SUPPORTED_CITIES.some(
        (city) =>
          city.value === savedCity
      )
    )

  const existingVenueIds =
    Array.from(
      new Set(
        initialItems
          .filter(
            (item) =>
              item.item_type === 'venue' &&
              typeof item.item_id === 'string' &&
              item.item_id.trim().length > 0
          )
          .map(
            (item) => item.item_id as string
          )
      )
    )

  const orderedItems =
    [...initialItems].sort(
      (left, right) =>
        left.sort_order - right.sort_order ||
        left.id.localeCompare(right.id)
    )

  const collectionIsPublic =
    collection.visibility === 'public'

  const publicCollectionHref =
    username?.trim() &&
    creatorModeEnabled &&
    collectionIsPublic
      ? `/u/${encodeURIComponent(
          username.trim()
        )}/collections/${encodeURIComponent(
          collection.slug
        )}`
      : null

  const effectiveCoverUrl =
    getSafeImageUrl(
      collection.cover_media_id
        ? collection.cover_media_id ===
          initialCollection.cover_media_id
          ? coverPreviewUrl
          : null
        : collection.cover_image_url
    )

  const shouldAddPlaces =
    collectionIsPublic ||
    initialItems.length === 0

  const canSave =
    isDirty &&
    !busy &&
    !hasDetailsConflict &&
    details.title.trim().length > 0

  /*
   * Protect unsaved Collection details and mutations
   * coordinated by this workspace against accidental
   * browser reloads or tab closure.
   *
   * Check both mutation locks so a media upload or
   * update is protected even before React re-renders.
   */
  useEffect(() => {
    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      if (
        !isDirty &&
        !busy &&
        !mutationLockRef.current &&
        !mediaMutationLockRef.current
      ) {
        return
      }

      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener(
      'beforeunload',
      handleBeforeUnload
    )

    return () => {
      window.removeEventListener(
        'beforeunload',
        handleBeforeUnload
      )
    }
  }, [
    isDirty,
    busy,
  ])

  useEffect(() => {
    if (pickerOpen) {
      pickerHeadingRef.current?.focus()
    }
  }, [pickerOpen])

  /* =======================================================
   * Workspace state
   * ===================================================== */

  function updateDetail<
    Key extends keyof CollectionEditorDetails,
  >(
    key: Key,
    value: CollectionEditorDetails[Key]
  ) {
    if (busy) {
      return
    }

    setDraft((current) => {
      const existingDraft =
        current &&
        !haveSameDetails(
          current.baseline,
          current.values
        )
          ? current
          : {
              baseline: savedDetails,
              values: savedDetails,
            }

      return {
        baseline: existingDraft.baseline,

        values: {
          ...existingDraft.values,
          [key]: value,
        },
      }
    })

    setFeedback(null)
  }

  function refreshWorkspace() {
    startRefreshTransition(() => {
      router.refresh()
    })
  }

  /**
   * Media operations are persisted by CollectionMediaManager.
   * Reconcile committed records without touching the details draft.
   * Cover URLs continue to come from the authorized server loader.
   */
  function handleMediaChange(
    nextMedia: readonly CreatorCollectionMediaRecord[],
    nextCoverMediaId: string | null
  ) {
    setMedia([...nextMedia])

    setCollection((current) =>
      current.cover_media_id === nextCoverMediaId
        ? current
        : {
            ...current,
            cover_media_id: nextCoverMediaId,
          }
    )
  }

  function handleMediaBusyChange(
    nextBusy: boolean
  ) {
    const wasBusy =
      mediaMutationLockRef.current

    mediaMutationLockRef.current =
      nextBusy

    setMediaBusy(nextBusy)

    if (wasBusy && !nextBusy) {
      // Also refresh after failed or partially completed media work.
      refreshWorkspace()
    }
  }

  function beginMutation(
    operation: WorkspaceOperation
  ): boolean {
    if (
      mutationLockRef.current ||
      mediaMutationLockRef.current ||
      isRefreshing
    ) {
      return false
    }

    mutationLockRef.current = true

    setPendingOperation(operation)

    setFeedback(null)

    return true
  }

  function finishMutation() {
    mutationLockRef.current = false

    setPendingOperation(null)
  }

  /**
   * Preserve child component action contracts instead
   * of duplicating place search, insertion, removal
   * or ordering logic in the workspace.
   */
  async function runChildMutation<Result>(
    operation: WorkspaceOperation,

    mutation: () => Promise<Result>
  ): Promise<Result> {
    if (!beginMutation(operation)) {
      throw new Error(
        'Another Collection update is in progress.'
      )
    }

    try {
      return await mutation()
    } finally {
      /*
       * Re-fetch authoritative Collection items.
       *
       * Never construct presentation-item IDs from
       * canonical venue IDs or suggestion UUIDs.
       */
      finishMutation()

      refreshWorkspace()
    }
  }

  function discardChanges() {
    if (!isDirty || busy) {
      return
    }

    const confirmed =
      window.confirm(
        'Discard your unsaved Collection changes?'
      )

    if (!confirmed) {
      return
    }

    setDraft(null)

    setFeedback(null)
  }

  function handleLeaveWorkspace(
    event: MouseEvent<HTMLAnchorElement>
  ) {
    if (
      busy ||
      mutationLockRef.current ||
      mediaMutationLockRef.current
    ) {
      event.preventDefault()

      setFeedback({
        status: 'error',
        message:
          'Wait for the current Collection update to finish.',
      })

      return
    }

    if (!isDirty) {
      return
    }

    const confirmed =
      window.confirm(
        'Leave without saving your Collection changes?'
      )

    if (!confirmed) {
      event.preventDefault()
    }
  }

  /* =======================================================
   * Save Collection details
   * ===================================================== */

  async function handleSaveDetails(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (
      !canSave ||
      !draft ||
      !beginMutation('save-details')
    ) {
      return
    }

    const normalizedDetails =
      normalizeDetails(draft.values)

    try {
      const result =
        await saveDetailsAction({
          collectionId: collection.id,
          expected: draft.baseline,
          values: normalizedDetails,
        })

      if (result.success === false) {
        setFeedback({
          status: 'error',

          message:
            getFirstFieldError(
              result.fieldErrors
            ) ??
            result.error,
        })

        return
      }

      const updatedCollection =
        result.data.collection

      if (
        updatedCollection.id !==
        collection.id
      ) {
        throw new Error(
          'The saved Collection could not be verified.'
        )
      }

      /*
       * Reconcile the saved details only.
       *
       * Visibility, featured placement and cover media
       * maintain independent mutation contracts.
       */
      setCollection((current) => ({
        ...current,

        title:
          updatedCollection.title,

        description:
          updatedCollection.description,

        city:
          updatedCollection.city,

        category:
          updatedCollection.category,

        cover_image_url:
          updatedCollection.cover_image_url,

        slug:
          updatedCollection.slug,

        updated_at:
          updatedCollection.updated_at,
      }))

      setDraft(null)

      setFeedback({
        status: 'success',
        message: 'Collection saved.',
      })

      refreshWorkspace()
    } catch (error) {
      console.error(
        '[CollectionEditorWorkspace] Details update failed:',
        error
      )

      setFeedback({
        status: 'error',

        message:
          'We could not verify that your changes were saved. Your edits have been retained. Refresh the Collection before retrying if its state has changed.',
      })

      refreshWorkspace()
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Place selection
   * ===================================================== */

  function openPlacePicker() {
    if (busy) {
      return
    }

    if (
      !hasSavedSupportedCity ||
      cityHasUnsavedChanges
    ) {
      setFeedback({
        status: 'error',

        message:
          'Choose and save a Collection city before adding places.',
      })

      citySelectRef.current?.focus()

      citySelectRef.current?.scrollIntoView({
        block: 'center',
      })

      return
    }

    if (pickerOpen) {
      pickerHeadingRef.current?.focus()

      pickerSectionRef.current?.scrollIntoView({
        block: 'start',
      })

      return
    }

    setPickerOpen(true)
  }

  function closePlacePicker() {
    if (busy) {
      return
    }

    setPickerOpen(false)

    addPlacesButtonRef.current?.focus()
  }

  function handleOpenMedia() {
    const mediaSection =
      mediaDetailsRef.current

    if (!mediaSection) {
      return
    }

    mediaSection.open = true

    mediaSection.scrollIntoView({
      block: 'start',
    })

    mediaSection
      .querySelector('summary')
      ?.focus({
        preventScroll: true,
      })
  }

  function handleOpenSettings() {
    const settingsSection =
      settingsDetailsRef.current

    if (!settingsSection) {
      return
    }

    settingsSection.open = true

    settingsSection.scrollIntoView({
      block: 'start',
    })

    settingsSection
      .querySelector('summary')
      ?.focus({
        preventScroll: true,
      })
  }

  /* =======================================================
   * Visibility
   * ===================================================== */

  async function handleVisibilityChange(
    nextVisibility: CollectionVisibility
  ) {
    if (
      busy ||
      isDirty ||
      nextVisibility === collection.visibility
    ) {
      return
    }

    const confirmation =
      nextVisibility === 'public'
        ? getPublishConfirmation({
            creatorModeEnabled,
            username,
          })
        : 'Make this Collection private? Previously shared public links may no longer be available.'

    if (
      !window.confirm(confirmation) ||
      !beginMutation('visibility')
    ) {
      return
    }

    try {
      const result =
        await setCreatorCollectionVisibilityAction({
          collectionId: collection.id,
          visibility: nextVisibility,
        })

      if (result.success === false) {
        setFeedback({
          status: 'error',
          message: result.error,
        })

        return
      }

      if (
        result.data.collectionId !==
        collection.id
      ) {
        throw new Error(
          'The updated Collection could not be verified.'
        )
      }

      setCollection((current) => ({
        ...current,

        visibility:
          result.data.visibility,

        updated_at:
          result.data.updatedAt,
      }))

      setFeedback({
        status: 'success',

        message:
          result.data.visibility === 'public'
            ? 'Collection visibility set to public.'
            : 'Collection is now private.',
      })

      refreshWorkspace()
    } catch (error) {
      console.error(
        '[CollectionEditorWorkspace] Visibility update failed:',
        error
      )

      setFeedback({
        status: 'error',

        message:
          'We could not verify the updated Collection visibility. Refresh before trying again.',
      })

      refreshWorkspace()
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Featured placement
   * ===================================================== */

  async function handleFeaturedChange() {
    if (
      busy ||
      !beginMutation('featured')
    ) {
      return
    }

    try {
      const result =
        await setCreatorCollectionFeaturedAction({
          collectionId: collection.id,
          featured: !collection.featured,
        })

      if (result.success === false) {
        setFeedback({
          status: 'error',
          message: result.error,
        })

        return
      }

      if (
        result.data.collectionId !==
        collection.id
      ) {
        throw new Error(
          'The updated Collection could not be verified.'
        )
      }

      setCollection((current) => ({
        ...current,

        featured:
          result.data.featured,

        updated_at:
          result.data.updatedAt,
      }))

      setFeedback({
        status: 'success',

        message:
          result.data.featured
            ? 'Featured placement enabled.'
            : 'Featured placement removed.',
      })

      refreshWorkspace()
    } catch (error) {
      console.error(
        '[CollectionEditorWorkspace] Featured update failed:',
        error
      )

      setFeedback({
        status: 'error',

        message:
          'We could not verify the updated featured placement.',
      })

      refreshWorkspace()
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Delete Collection
   * ===================================================== */

  async function handleDeleteCollection(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (
      busy ||
      isDirty ||
      !deleteConfirmed
    ) {
      return
    }

    if (
      !window.confirm(
        `Permanently delete "${collection.title}"? This cannot be undone.`
      )
    ) {
      return
    }

    if (!beginMutation('delete')) {
      return
    }

    try {
      const result =
        await deleteCreatorCollectionAction({
          collectionId: collection.id,
        })

      if (result.success === false) {
        setFeedback({
          status: 'error',
          message: result.error,
        })

        finishMutation()

        return
      }

      if (
        result.data.collectionId !==
        collection.id
      ) {
        throw new Error(
          'The deleted Collection could not be verified.'
        )
      }

      setDraft(null)

      setDeleteConfirmed(false)

      /*
       * Keep the workspace locked during successful
       * navigation away from the deleted Collection.
       */
      router.replace(
        '/profile/creator/collections'
      )
    } catch (error) {
      console.error(
        '[CollectionEditorWorkspace] Collection deletion failed:',
        error
      )

      setFeedback({
        status: 'error',

        message:
          'We could not verify Collection deletion. Refresh before trying again.',
      })

      finishMutation()

      refreshWorkspace()
    }
  }

  /* =======================================================
   * Saved Collection preview
   * ===================================================== */

  function openPreview() {
    if (busy) {
      return
    }

    const dialog =
      previewDialogRef.current

    if (!dialog || dialog.open) {
      return
    }

    dialog.showModal()
  }

  function closePreview() {
    previewDialogRef.current?.close()
  }

  /* =======================================================
   * Presentation
   * ===================================================== */

  return (
    <div
      className={[
        'mx-auto w-full min-w-0 max-w-2xl text-white',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-busy={busy}
    >
      {/* ================================================
          Workspace navigation
          ================================================ */}

      <header className="flex min-w-0 items-center justify-between gap-3 border-b border-neutral-800 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/profile/creator/collections"
            aria-label="Back to Collections"
            onClick={handleLeaveWorkspace}
            className={ICON_BUTTON_CLASS}
          >
            <ArrowLeft
              aria-hidden="true"
              className="h-5 w-5"
            />
          </Link>

          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-white sm:text-lg">
              Edit Collection
            </h1>

            <WorkspaceStatus
              busy={busy}
              isDirty={isDirty}
              visibility={
                collection.visibility
              }
              hasConflict={
                hasDetailsConflict
              }
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={openPreview}
            disabled={busy}
            aria-label="Preview saved Collection"
            className={ICON_BUTTON_CLASS}
          >
            <Eye
              aria-hidden="true"
              className="h-5 w-5"
            />
          </button>

          <button
            type="button"
            onClick={handleOpenSettings}
            disabled={busy}
            aria-label="Collection settings"
            className={ICON_BUTTON_CLASS}
          >
            <Settings2
              aria-hidden="true"
              className="h-5 w-5"
            />
          </button>
        </div>
      </header>

      <div className="space-y-7 pb-8 pt-5 sm:space-y-9 sm:pt-7">
        {feedback && (
          <WorkspaceNotice
            feedback={feedback}
          />
        )}

        {hasDetailsConflict && (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4"
          >
            <p className="text-sm leading-6 text-amber-200">
              This Collection changed while you
              were editing it. Your unsaved
              changes have been retained.
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={discardChanges}
              className={SECONDARY_BUTTON_CLASS}
            >
              Use latest saved details
            </button>
          </div>
        )}

        {/* ================================================
            Cover
            ================================================ */}

        <CollectionCover
          title={collection.title}
          coverUrl={effectiveCoverUrl}
          hasCover={
            Boolean(
              collection.cover_media_id ||
              collection.cover_image_url
            )
          }
          onEdit={handleOpenMedia}
          disabled={busy}
        />

        {/* ================================================
            Essential Collection details
            ================================================ */}

        <form
          id={`${id}-details-form`}
          onSubmit={handleSaveDetails}
          className="space-y-5"
        >
          <div className="space-y-2">
            <label
              htmlFor={`${id}-title`}
              className="text-xs font-medium text-neutral-400"
            >
              Collection name
            </label>

            <input
              ref={titleInputRef}
              id={`${id}-title`}
              type="text"
              autoComplete="off"
              required
              maxLength={
                MAXIMUM_TITLE_LENGTH
              }
              value={details.title}
              disabled={busy}
              onChange={(event) =>
                updateDetail(
                  'title',
                  event.target.value
                )
              }
              placeholder="Give your Collection a name"
              className="min-h-14 w-full min-w-0 border-b border-neutral-800 bg-transparent pb-3 text-2xl font-semibold leading-tight tracking-tight text-white outline-none transition placeholder:text-neutral-600 focus:border-neutral-400 focus-visible:ring-1 focus-visible:ring-white/30 disabled:opacity-50 sm:text-3xl"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor={`${id}-description`}
              className="text-xs font-medium text-neutral-400"
            >
              Description
              <span className="ml-2 font-normal text-neutral-500">
                Optional
              </span>
            </label>

            <textarea
              id={`${id}-description`}
              rows={3}
              maxLength={
                MAXIMUM_DESCRIPTION_LENGTH
              }
              value={
                details.description ?? ''
              }
              disabled={busy}
              onChange={(event) =>
                updateDetail(
                  'description',
                  event.target.value
                )
              }
              placeholder="What makes these places worth sharing?"
              className="w-full min-w-0 resize-y rounded-xl border border-neutral-800 bg-transparent px-4 py-3 text-base leading-7 text-neutral-200 outline-none transition placeholder:text-neutral-500 focus:border-neutral-400 focus:ring-2 focus:ring-white/10 disabled:opacity-50 sm:text-sm"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor={`${id}-city`}
              className="text-xs font-medium text-neutral-400"
            >
              City
            </label>

            <div className="relative">
              <MapPin
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              />

              <select
                ref={citySelectRef}
                id={`${id}-city`}
                value={
                  currentCity ??
                  details.city ??
                  ''
                }
                disabled={busy}
                onChange={(event) =>
                  updateDetail(
                    'city',
                    event.target.value ||
                      null
                  )
                }
                className={`${INPUT_CLASS} appearance-none pl-11 pr-11`}
              >
                <option value="">
                  Choose a city
                </option>

                {details.city &&
                  !SUPPORTED_CITIES.some(
                    (city) =>
                      city.value ===
                      (
                        currentCity ??
                        details.city
                      )
                  ) && (
                    <option
                      value={
                        currentCity ??
                        details.city
                      }
                    >
                      {details.city}
                    </option>
                  )}

                {SUPPORTED_CITIES.map(
                  (city) => (
                    <option
                      key={city.value}
                      value={city.value}
                    >
                      {city.label}
                    </option>
                  )
                )}
              </select>

              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
              />
            </div>

            {cityHasUnsavedChanges && (
              <p className="text-xs leading-5 text-neutral-400">
                Save your city before adding
                places.
              </p>
            )}
          </div>
        </form>

        {/* ================================================
            Places
            ================================================ */}

        <section
          aria-labelledby={`${id}-places-heading`}
          className={SECTION_CLASS}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id={`${id}-places-heading`}
                className="text-lg font-semibold tracking-tight text-white"
              >
                Places
              </h2>

              <p className="mt-1 text-xs text-neutral-400">
                {formatItemCount(
                  initialItems.length,
                  'place'
                )}
              </p>
            </div>

            {initialItems.length > 0 && (
              <button
                ref={addPlacesButtonRef}
                type="button"
                disabled={busy}
                onClick={openPlacePicker}
                className={
                  SECONDARY_BUTTON_CLASS
                }
              >
                <Plus
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                Add places
              </button>
            )}
          </div>

          {initialItems.length > 0 ? (
            <div className="mt-4">
              <CollectionItemList
                collectionId={
                  collection.id
                }
                initialItems={
                  initialItems
                }
                showHeading={false}
                editable={!busy}
                removeItemAction={(
                  input
                ) =>
                  runChildMutation(
                    'remove-place',

                    () =>
                      removeCreatorCollectionItemAction(
                        input
                      )
                  )
                }
                reorderItemsAction={(
                  input
                ) =>
                  runChildMutation(
                    'reorder-places',

                    () =>
                      reorderCreatorCollectionItemsAction(
                        input
                      )
                  )
                }
              />
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-neutral-700 px-5 py-9 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-900">
                <MapPin
                  aria-hidden="true"
                  className="h-5 w-5 text-neutral-400"
                />
              </div>

              <p className="mt-4 text-sm font-semibold text-white">
                Start with a place you love.
              </p>

              <button
                ref={addPlacesButtonRef}
                type="button"
                disabled={busy}
                onClick={openPlacePicker}
                className={`${PRIMARY_BUTTON_CLASS} mt-4`}
              >
                <Plus
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                Add places
              </button>
            </div>
          )}

          {/* ==============================================
              Contextual place picker
              ============================================== */}

          {pickerOpen && (
            <div
              ref={pickerSectionRef}
              className="mt-5 min-w-0 rounded-2xl border border-neutral-700 bg-neutral-950 p-3 sm:p-4"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3
                    ref={pickerHeadingRef}
                    tabIndex={-1}
                    className="text-base font-semibold text-white outline-none"
                  >
                    Add places
                  </h3>

                  {savedCity && (
                    <p className="mt-1 text-xs text-neutral-400">
                      {
                        getCityLabel(
                          savedCity
                        ) ??
                        savedCity
                      }
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={closePlacePicker}
                  aria-label="Close place picker"
                  className={
                    ICON_BUTTON_CLASS
                  }
                >
                  <X
                    aria-hidden="true"
                    className="h-5 w-5"
                  />
                </button>
              </div>

              {!hasSavedSupportedCity ||
              cityHasUnsavedChanges ? (
                <p
                  role="status"
                  className="rounded-xl bg-neutral-900 p-4 text-sm leading-6 text-neutral-300"
                >
                  Save your Collection city
                  before continuing.
                </p>
              ) : (
                <CollectionItemPicker
                  collectionId={
                    collection.id
                  }
                  existingItemIds={
                    existingVenueIds
                  }
                  initialType="venue"
                  selectionLimit={25}
                  title="Find places"
                  description="Search Roam for the places you want to include."
                  suggestionCity={
                    savedCity
                  }
                  disabled={
                    busy
                  }
                  submitLabel="Add selected places"
                  searchItemsAction={
                    searchCreatorCollectionVenuesAction
                  }
                  addItemsAction={(
                    input
                  ) =>
                    runChildMutation(
                      'add-places',

                      () =>
                        addCreatorCollectionItemsAction(
                          input
                        )
                    )
                  }
                  suggestPlaceAction={
                    suggestPlaceAction
                      ? (input) =>
                          runChildMutation(
                            'suggest-place',

                            () =>
                              suggestPlaceAction(
                                input
                              )
                          )
                      : undefined
                  }
                  onCancel={
                    closePlacePicker
                  }
                />
              )}
            </div>
          )}
        </section>

        {/* ================================================
            Photos and videos
            ================================================ */}

        <section
          aria-labelledby={`${id}-media-heading`}
          className={SECTION_CLASS}
        >
          <details
            ref={mediaDetailsRef}
            className="min-w-0 scroll-mt-24"
          >
            <summary
              className={
                DETAILS_SUMMARY_CLASS
              }
            >
              <div className="min-w-0">
                <h2
                  id={`${id}-media-heading`}
                  className="text-lg font-semibold tracking-tight text-white"
                >
                  Photos & videos
                </h2>

                <p className="mt-1 text-xs font-normal text-neutral-400">
                  {
                    formatItemCount(
                      media.length,
                      'media item'
                    )
                  }
                  {' · '}
                  Optional
                </p>
              </div>

              <ChevronDown
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
              />
            </summary>

            <div className="mt-4 min-w-0">
              <CollectionMediaManager
                key={collection.id}
                collectionId={
                  collection.id
                }
                initialMedia={
                  initialMedia
                }
                initialCoverMediaId={
                  initialCollection.cover_media_id
                }
                disabled={
                  mediaManagerDisabled
                }
                showHeading={false}
                onMediaChange={
                  handleMediaChange
                }
                onBusyChange={
                  handleMediaBusyChange
                }
              />
            </div>
          </details>
        </section>

        {/* ================================================
            Secondary settings
            ================================================ */}

        <section
          aria-labelledby={`${id}-settings-heading`}
          className={SECTION_CLASS}
        >
          <details
            ref={settingsDetailsRef}
            className="min-w-0 scroll-mt-24"
          >
            <summary
              className={
                DETAILS_SUMMARY_CLASS
              }
            >
              <div className="flex items-center gap-3">
                <Settings2
                  aria-hidden="true"
                  className="h-5 w-5 text-neutral-400"
                />

                <h2
                  id={`${id}-settings-heading`}
                  className="text-base font-semibold text-white"
                >
                  Collection settings
                </h2>
              </div>

              <ChevronDown
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
              />
            </summary>

            <div className="mt-5 space-y-6 rounded-2xl border border-neutral-800 bg-neutral-950 p-4 sm:p-5">
              {/* Category */}

              <div className="space-y-2">
                <label
                  htmlFor={`${id}-category`}
                  className="text-sm font-medium text-neutral-200"
                >
                  Category
                </label>

                <input
                  id={`${id}-category`}
                  form={`${id}-details-form`}
                  type="text"
                  autoComplete="off"
                  maxLength={
                    MAXIMUM_CATEGORY_LENGTH
                  }
                  value={
                    details.category ?? ''
                  }
                  disabled={busy}
                  onChange={(event) =>
                    updateDetail(
                      'category',

                      event.target.value
                    )
                  }
                  placeholder="Wine bars, design, neighborhood favorites..."
                  className={INPUT_CLASS}
                />
              </div>

              {/* Preserve legacy external cover functionality
                  without requiring URL entry in the primary
                  creation experience. */}

              <div className="space-y-2">
                <label
                  htmlFor={`${id}-cover-url`}
                  className="text-sm font-medium text-neutral-200"
                >
                  External cover image URL
                </label>

                <input
                  id={`${id}-cover-url`}
                  form={`${id}-details-form`}
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  maxLength={
                    MAXIMUM_COVER_URL_LENGTH
                  }
                  value={
                    details.cover_image_url ??
                    ''
                  }
                  disabled={busy}
                  onChange={(event) =>
                    updateDetail(
                      'cover_image_url',

                      event.target.value
                    )
                  }
                  placeholder="https://..."
                  className={INPUT_CLASS}
                />

                <p className="text-xs leading-5 text-neutral-400">
                  Optional. An uploaded
                  Collection cover can be
                  managed under Photos & videos.
                </p>
              </div>

              {/* Featured placement */}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-800 pt-5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Star
                      aria-hidden="true"
                      className="h-4 w-4 text-neutral-400"
                    />

                    <h3 className="text-sm font-medium text-white">
                      Featured Collection
                    </h3>
                  </div>

                  <p className="mt-2 text-xs leading-5 text-neutral-400">
                    Give this Collection
                    priority on your public
                    creator profile when it
                    is eligible to appear.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label="Feature this Collection"
                  aria-checked={
                    collection.featured
                  }
                  disabled={busy}
                  onClick={() =>
                    void handleFeaturedChange()
                  }
                  className={[
                    'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                    'focus-visible:ring-offset-4 focus-visible:ring-offset-neutral-950',
                    'disabled:cursor-not-allowed disabled:opacity-40',
                    collection.featured
                      ? 'bg-white'
                      : 'bg-neutral-700',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className={[
                      'inline-block h-5 w-5 rounded-full transition-transform',
                      collection.featured
                        ? 'translate-x-6 bg-black'
                        : 'translate-x-1 bg-white',
                    ].join(' ')}
                  />
                </button>
              </div>

              {/* Public profile availability */}

              {!creatorModeEnabled && (
                <div className="border-t border-neutral-800 pt-5">
                  <p className="text-sm font-medium text-neutral-200">
                    Creator Mode
                  </p>

                  <p className="mt-2 text-xs leading-5 text-neutral-400">
                    You can continue building
                    this Collection without
                    activating Creator Mode.
                    Activate it when you
                    are ready to establish
                    your public creator
                    presence.
                  </p>

                  <Link
                    href="/profile/creator"
                    onClick={
                      handleLeaveWorkspace
                    }
                    className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-white underline decoration-neutral-500 underline-offset-4 hover:decoration-white"
                  >
                    Creator settings

                    <ArrowUpRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                    />
                  </Link>
                </div>
              )}

              {!username?.trim() && (
                <div className="border-t border-neutral-800 pt-5">
                  <p className="text-sm font-medium text-neutral-200">
                    Public profile URL
                  </p>

                  <p className="mt-2 text-xs leading-5 text-neutral-400">
                    Add a username when you
                    are ready to share your
                    public Collection link.
                  </p>

                  <Link
                    href="/profile"
                    onClick={
                      handleLeaveWorkspace
                    }
                    className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-white underline decoration-neutral-500 underline-offset-4 hover:decoration-white"
                  >
                    Profile settings

                    <ArrowUpRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                    />
                  </Link>
                </div>
              )}

              {/* Destructive actions */}

              <details className="border-t border-neutral-800 pt-4">
                <summary className="group flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md text-sm font-medium text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Trash2
                      aria-hidden="true"
                      className="h-4 w-4"
                    />

                    Delete Collection
                  </span>

                  <ChevronDown
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform group-open:rotate-180"
                  />
                </summary>

                <form
                  onSubmit={
                    handleDeleteCollection
                  }
                  className="mt-3 space-y-4 rounded-xl border border-red-950 bg-red-950/15 p-4"
                >
                  <p className="text-xs leading-6 text-neutral-300">
                    Permanently delete this
                    Collection and its
                    associated contents.
                    This action cannot be
                    undone.
                  </p>

                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      required
                      checked={
                        deleteConfirmed
                      }
                      disabled={
                        busy || isDirty
                      }
                      onChange={(event) =>
                        setDeleteConfirmed(
                          event.target.checked
                        )
                      }
                      className="mt-1 h-4 w-4 shrink-0 accent-red-500"
                    />

                    <span className="text-sm leading-6 text-red-300">
                      I understand that deleting
                      this Collection is
                      permanent.
                    </span>
                  </label>

                  {isDirty && (
                    <p className="text-xs leading-5 text-neutral-400">
                      Save or discard your
                      changes before deleting.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={
                      busy ||
                      isDirty ||
                      !deleteConfirmed
                    }
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {pendingOperation ===
                    'delete'
                      ? 'Deleting...'
                      : 'Permanently delete'}
                  </button>
                </form>
              </details>
            </div>
          </details>
        </section>

        {/* ================================================
            Publication
            ================================================ */}

        <section
          aria-labelledby={`${id}-publishing-heading`}
          className={SECTION_CLASS}
        >
          <h2
            id={`${id}-publishing-heading`}
            className="sr-only"
          >
            Collection visibility
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-neutral-800 bg-neutral-950">
                {collectionIsPublic ? (
                  <Globe2
                    aria-hidden="true"
                    className="h-5 w-5 text-neutral-300"
                  />
                ) : (
                  <Lock
                    aria-hidden="true"
                    className="h-5 w-5 text-neutral-300"
                  />
                )}
              </div>

              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                  {
                    collectionIsPublic
                      ? 'Public Collection'
                      : 'Private Collection'
                  }
                </p>

                <p className="mt-1 text-xs leading-5 text-neutral-400">
                  {
                    collectionIsPublic
                      ? 'Eligible to appear on your public profile.'
                      : 'Share your Collection when you are ready.'
                  }
                </p>
              </div>
            </div>

            {!isDirty && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleVisibilityChange(
                    collectionIsPublic
                      ? 'private'
                      : 'public'
                  )
                }
                className={
                  collectionIsPublic
                    ? SECONDARY_BUTTON_CLASS
                    : PRIMARY_BUTTON_CLASS
                }
              >
                {
                  pendingOperation ===
                  'visibility'
                    ? 'Updating...'
                    : collectionIsPublic
                      ? 'Make private'
                      : 'Publish'
                }
              </button>
            )}
          </div>

          {publicCollectionHref && (
            <Link
              href={publicCollectionHref}
              onClick={
                handleLeaveWorkspace
              }
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-sm text-sm font-medium text-neutral-300 underline decoration-neutral-600 underline-offset-4 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              View public Collection

              <ArrowUpRight
                aria-hidden="true"
                className="h-4 w-4"
              />
            </Link>
          )}

          {collectionIsPublic &&
            (
              !creatorModeEnabled ||
              !username?.trim()
            ) && (
              <p className="mt-4 text-xs leading-6 text-neutral-400">
                Public profile availability
                also depends on Creator Mode
                and your username. Manage
                these in Collection settings.
              </p>
            )}

          {isDirty && (
            <p className="mt-4 text-xs leading-5 text-neutral-400">
              Save your Collection details
              before changing its visibility.
            </p>
          )}
        </section>
      </div>

      {/* ================================================
          Persistent workspace actions
          ================================================ */}

      <div className="sticky bottom-0 z-20 border-t border-neutral-800 bg-black/95 px-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          {isDirty ? (
            <button
              type="button"
              onClick={discardChanges}
              disabled={busy}
              className={TEXT_BUTTON_CLASS}
            >
              Discard
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={openPreview}
              className={
                SECONDARY_BUTTON_CLASS
              }
            >
              <Eye
                aria-hidden="true"
                className="h-4 w-4"
              />

              Preview
            </button>
          )}

          {isDirty ? (
            <button
              type="submit"
              form={`${id}-details-form`}
              disabled={!canSave}
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              {pendingOperation ===
                'save-details' && (
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin"
                />
              )}

              {
                pendingOperation ===
                'save-details'
                  ? 'Saving...'
                  : 'Save changes'
              }
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={
                shouldAddPlaces
                  ? openPlacePicker
                  : () =>
                      void handleVisibilityChange(
                        'public'
                      )
              }
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              {shouldAddPlaces && (
                <Plus
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              )}

              {
                pendingOperation ===
                'visibility'
                  ? 'Updating...'
                  : shouldAddPlaces
                    ? 'Add places'
                    : 'Publish'
              }
            </button>
          )}
        </div>
      </div>

      {/* ================================================
          Saved Collection preview dialog
          ================================================ */}

      <dialog
        ref={previewDialogRef}
        aria-labelledby={`${id}-preview-heading`}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-neutral-800 bg-[#111214] p-0 text-white shadow-2xl backdrop:bg-black/75"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-neutral-800 bg-[#111214]/95 px-4 py-3 backdrop-blur-xl sm:px-5">
          <div>
            <h2
              id={`${id}-preview-heading`}
              className="text-base font-semibold"
            >
              Collection preview
            </h2>

            <p className="mt-1 text-xs text-neutral-400">
              Saved Collection
            </p>
          </div>

          <button
            autoFocus
            type="button"
            aria-label="Close Collection preview"
            onClick={closePreview}
            className={ICON_BUTTON_CLASS}
          >
            <X
              aria-hidden="true"
              className="h-5 w-5"
            />
          </button>
        </header>

        <div className="space-y-6 p-4 sm:p-6">
          {isDirty && (
            <p
              role="status"
              className="rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-xs leading-5 text-neutral-300"
            >
              This preview shows your saved
              Collection. Unsaved changes
              are not included.
            </p>
          )}

          <div className="overflow-hidden rounded-2xl bg-neutral-900">
            <CoverImage
              src={effectiveCoverUrl}
              alt={`Cover for ${collection.title}`}
              fallback={
                <div className="flex aspect-[16/9] items-center justify-center">
                  <ImageIcon
                    aria-hidden="true"
                    className="h-9 w-9 text-neutral-600"
                  />
                </div>
              }
              className="aspect-[16/9] w-full object-cover"
            />
          </div>

          <div>
            {collection.city && (
              <p className="flex items-center gap-2 text-xs text-neutral-400">
                <MapPin
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                />

                {
                  getCityLabel(
                    collection.city
                  ) ??
                  collection.city
                }
              </p>
            )}

            <h3 className="mt-3 break-words text-3xl font-semibold leading-tight tracking-tight text-white">
              {collection.title}
            </h3>

            {collection.category && (
              <p className="mt-2 break-words text-xs text-neutral-400">
                {collection.category}
              </p>
            )}

            {collection.description && (
              <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-neutral-300">
                {collection.description}
              </p>
            )}
          </div>

          <section
            aria-label="Collection places"
            className="border-t border-neutral-800 pt-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-base font-semibold">
                Places
              </h4>

              <p className="text-xs text-neutral-400">
                {
                  formatItemCount(
                    orderedItems.length,
                    'place'
                  )
                }
              </p>
            </div>

            {orderedItems.length === 0 ? (
              <p className="py-6 text-sm text-neutral-400">
                No places added yet.
              </p>
            ) : (
              <ol className="mt-4 divide-y divide-neutral-800">
                {orderedItems.map(
                  (item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-center gap-3 py-3"
                    >
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-neutral-900">
                        <CoverImage
                          src={
                            getSafeImageUrl(
                              item.image_url
                            )
                          }
                          alt=""
                          fallback={
                            <div className="flex h-full w-full items-center justify-center">
                              <MapPin
                                aria-hidden="true"
                                className="h-5 w-5 text-neutral-600"
                              />
                            </div>
                          }
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-white">
                          {item.title}
                        </p>

                        {item.subtitle && (
                          <p className="mt-1 break-words text-xs leading-5 text-neutral-400">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </li>
                  )
                )}
              </ol>
            )}
          </section>

          <div className="flex items-center gap-2 border-t border-neutral-800 pt-4 text-xs text-neutral-400">
            {collectionIsPublic ? (
              <Globe2
                aria-hidden="true"
                className="h-4 w-4"
              />
            ) : (
              <Lock
                aria-hidden="true"
                className="h-4 w-4"
              />
            )}

            {
              collectionIsPublic
                ? 'Public Collection'
                : 'Private Collection'
            }
          </div>

          <button
            type="button"
            onClick={closePreview}
            className={`${PRIMARY_BUTTON_CLASS} w-full`}
          >
            Continue editing
          </button>
        </div>
      </dialog>
    </div>
  )
}

/* =========================================================
 * Collection cover
 * ======================================================= */

function CollectionCover({
  title,
  coverUrl,
  hasCover,
  onEdit,
  disabled,
}: {
  title: string
  coverUrl: string | null
  hasCover: boolean
  onEdit: () => void
  disabled: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onEdit}
      aria-label={
        hasCover
          ? 'Change Collection cover'
          : 'Add Collection cover'
      }
      className="group relative block w-full overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950 text-left transition hover:border-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <CoverImage
        src={coverUrl}
        alt={
          hasCover
            ? `Cover for ${title}`
            : ''
        }
        fallback={
          <div className="flex aspect-[16/9] flex-col items-center justify-center gap-3 bg-neutral-950 sm:aspect-[2/1]">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-neutral-800 bg-neutral-900 transition group-hover:border-neutral-600">
              <Camera
                aria-hidden="true"
                className="h-6 w-6 text-neutral-400"
              />
            </span>

            <span className="text-sm font-medium text-neutral-300">
              {
                hasCover
                  ? 'Manage cover'
                  : 'Add a cover'
              }
            </span>

            {!hasCover && (
              <span className="text-xs text-neutral-500">
                Optional
              </span>
            )}
          </div>
        }
        className="aspect-[16/9] w-full object-cover sm:aspect-[2/1]"
      />

      {coverUrl && (
        <span className="absolute bottom-3 right-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-4 py-2.5 text-xs font-medium text-white backdrop-blur-md transition group-hover:bg-black/90">
          <Camera
            aria-hidden="true"
            className="h-4 w-4"
          />

          Change cover
        </span>
      )}
    </button>
  )
}

/* =========================================================
 * Image with graceful fallback
 * ======================================================= */

function CoverImage({
  src,
  alt,
  fallback,
  className,
}: {
  src: string | null
  alt: string
  fallback: ReactNode
  className: string
}) {
  if (!src) {
    return <>{fallback}</>
  }

  return (
    <CoverImageSource
      key={src}
      src={src}
      alt={alt}
      fallback={fallback}
      className={className}
    />
  )
}

function CoverImageSource({
  src,
  alt,
  fallback,
  className,
}: {
  src: string
  alt: string
  fallback: ReactNode
  className: string
}) {
  const [failed, setFailed] =
    useState(false)

  if (failed) {
    return <>{fallback}</>
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  )
}

/* =========================================================
 * Workspace status
 * ======================================================= */

function WorkspaceStatus({
  busy,
  isDirty,
  visibility,
  hasConflict,
}: {
  busy: boolean
  isDirty: boolean
  visibility: CollectionVisibility
  hasConflict: boolean
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-1 flex min-w-0 items-center gap-1.5 text-xs"
    >
      {busy ? (
        <>
          <Loader2
            aria-hidden="true"
            className="h-3 w-3 shrink-0 animate-spin text-neutral-400"
          />

          <span className="text-neutral-400">
            Updating
          </span>
        </>
      ) : hasConflict ? (
        <span className="text-amber-300">
          Changes need review
        </span>
      ) : isDirty ? (
        <span className="text-amber-300">
          Unsaved changes
        </span>
      ) : (
        <>
          <Check
            aria-hidden="true"
            className="h-3 w-3 shrink-0 text-emerald-400"
          />

          <span className="text-neutral-400">
            Saved
          </span>
        </>
      )}

      <span
        aria-hidden="true"
        className="text-neutral-600"
      >
        ·
      </span>

      <span className="text-neutral-400">
        {
          visibility === 'public'
            ? 'Public'
            : 'Private'
        }
      </span>
    </div>
  )
}

/* =========================================================
 * Feedback
 * ======================================================= */

function WorkspaceNotice({
  feedback,
}: {
  feedback: WorkspaceFeedback
}) {
  const isError =
    feedback.status === 'error'

  return (
    <div
      role={
        isError
          ? 'alert'
          : 'status'
      }
      aria-live={
        isError
          ? 'assertive'
          : 'polite'
      }
      className={[
        'flex items-start gap-3 rounded-xl border px-4 py-3',
        'text-sm leading-6',

        isError
          ? 'border-red-500/25 bg-red-500/[0.06] text-red-300'
          : 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-200',
      ].join(' ')}
    >
      {!isError && (
        <Check
          aria-hidden="true"
          className="mt-1 h-4 w-4 shrink-0"
        />
      )}

      <p className="min-w-0 break-words">
        {feedback.message}
      </p>
    </div>
  )
}

/* =========================================================
 * Details normalization
 * ======================================================= */

function getCollectionDetails(
  collection: CollectionEditorCollection
): CollectionEditorDetails {
  return {
    title: collection.title,

    description:
      collection.description,

    city:
      collection.city,

    category:
      collection.category,

    cover_image_url:
      collection.cover_image_url,
  }
}

function normalizeDetails(
  details: CollectionEditorDetails
): CollectionEditorDetails {
  const city =
    normalizeOptionalText(
      details.city
    )

  return {
    title:
      details.title.trim(),

    description:
      normalizeOptionalText(
        details.description
      ),

    city:
      city
        ? normalizeCityKey(city) ??
          city
        : null,

    category:
      normalizeOptionalText(
        details.category
      ),

    cover_image_url:
      normalizeOptionalText(
        details.cover_image_url
      ),
  }
}

function normalizeOptionalText(
  value: string | null
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  return value.trim() || null
}

function sameNullableText(
  left: string | null,
  right: string | null
): boolean {
  return (
    normalizeOptionalText(left) ===
    normalizeOptionalText(right)
  )
}

function haveSameDetails(
  left: CollectionEditorDetails,
  right: CollectionEditorDetails
): boolean {
  return (
    left.title === right.title &&

    sameNullableText(
      left.description,
      right.description
    ) &&

    sameNullableText(
      left.city,
      right.city
    ) &&

    sameNullableText(
      left.category,
      right.category
    ) &&

    sameNullableText(
      left.cover_image_url,
      right.cover_image_url
    )
  )
}

/* =========================================================
 * Image URL validation
 * ======================================================= */

/**
 * Presentation validation only.
 *
 * This does not establish Storage authorization or
 * replace server-side URL validation.
 */
function getSafeImageUrl(
  value: string | null | undefined
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (
    !normalized ||
    normalized.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(
      normalized
    )
  ) {
    return null
  }

  if (
    normalized.startsWith('/') &&
    !normalized.startsWith('//')
  ) {
    return normalized
  }

  try {
    const parsed =
      new URL(normalized)

    if (
      (
        parsed.protocol !== 'https:' &&
        parsed.protocol !== 'http:'
      ) ||
      parsed.username ||
      parsed.password
    ) {
      return null
    }

    return parsed.toString()
  } catch {
    return null
  }
}

/* =========================================================
 * General helpers
 * ======================================================= */

function getFirstFieldError(
  fieldErrors:
    | Partial<
        Record<
          string,
          string[]
        >
      >
    | undefined
): string | null {
  if (!fieldErrors) {
    return null
  }

  const preferredOrder = [
    'title',
    'description',
    'city',
    'category',
    'cover_image_url',
  ]

  for (const field of preferredOrder) {
    const message =
      fieldErrors[field]?.[0]

    if (message) {
      return message
    }
  }

  for (const messages of Object.values(
    fieldErrors
  )) {
    const message =
      messages?.[0]

    if (message) {
      return message
    }
  }

  return null
}

function formatItemCount(
  count: number,
  singularLabel: string
): string {
  return `${count.toLocaleString()} ${
    count === 1
      ? singularLabel
      : `${singularLabel}s`
  }`
}

function getPublishConfirmation({
  creatorModeEnabled,
  username,
}: {
  creatorModeEnabled: boolean
  username: string | null
}): string {
  const baseMessage =
    'Make this Collection public? Its contents may become visible to other Roam users.'

  if (
    !creatorModeEnabled ||
    !username?.trim()
  ) {
    return `${baseMessage} Public profile availability also depends on your Creator Mode and username settings.`
  }

  return baseMessage
}