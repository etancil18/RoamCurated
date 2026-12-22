// components/profile/creator/collections/CollectionMediaManager.tsx

'use client'

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ImageIcon,
  Loader2,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react'

import {
  createBrowserClient,
} from '@supabase/ssr'

import {
  deleteCreatorCollectionMediaAction,
  registerCreatorCollectionMediaAction,
  reorderCreatorCollectionMediaAction,
  setCreatorCollectionCoverMediaAction,
  updateCreatorCollectionMediaAction,
} from '@/app/profile/creator/collections/media-actions'

import {
  buildCreatorCollectionMediaStoragePath,
  CREATOR_COLLECTION_MEDIA_ACCEPT,
  CREATOR_COLLECTION_MEDIA_BUCKET,
  CREATOR_COLLECTION_MEDIA_LIMITS,
  getCreatorCollectionMediaDefinition,
  isCreatorCollectionMediaMimeType,
  type CreatorCollectionMediaMimeType,
  type CreatorCollectionMediaRecord,
} from '@/lib/creator/collectionMedia'

import type {
  Database,
} from '@/types/supabase'

/* =========================================================
 * Public contracts
 * ======================================================= */

export type CollectionMediaManagerProps = {
  collectionId: string

  initialMedia:
    CreatorCollectionMediaRecord[]

  initialCoverMediaId:
    | string
    | null

  /**
   * Allows the parent Collection workspace to disable
   * media interactions during another Collection mutation.
   */
  disabled?: boolean

  /**
   * Allows embedding within a workspace that already
   * provides its own section heading.
   */
  showHeading?: boolean

  /**
   * Reports committed media and cover changes to the
   * parent Collection workspace.
   *
   * Optimistic, uncommitted reordering is not reported.
   */
  onMediaChange?: (
    media: CreatorCollectionMediaRecord[],
    coverMediaId: string | null
  ) => void

  /**
   * Reports active media mutations so the parent workspace
   * can prevent conflicting Collection operations.
   */
  onBusyChange?: (
    busy: boolean
  ) => void

  className?: string
}

/* =========================================================
 * Supabase
 * ======================================================= */

function createSupabaseBrowserClient() {
  const supabaseUrl =
    process.env
      .NEXT_PUBLIC_SUPABASE_URL

  const supabaseKey =
    process.env
      .NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env
      .NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (
    !supabaseUrl ||
    !supabaseKey
  ) {
    throw new Error(
      'Supabase browser environment variables are not configured.'
    )
  }

  return createBrowserClient<Database>(
    supabaseUrl,
    supabaseKey
  )
}

/* =========================================================
 * Presentation
 * ======================================================= */

const MEDIA_ACTION_CLASS = [
  'inline-flex min-h-11 items-center justify-center gap-2',
  'rounded-full px-4 text-sm font-medium transition',
  'text-neutral-300 hover:bg-white/[0.07] hover:text-white',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
  'disabled:cursor-not-allowed disabled:opacity-30',
].join(' ')

const MEDIA_ICON_ACTION_CLASS = [
  'inline-flex h-11 w-11 shrink-0 items-center justify-center',
  'rounded-full text-neutral-400 transition',
  'hover:bg-white/[0.07] hover:text-white',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
  'disabled:cursor-not-allowed disabled:opacity-25',
].join(' ')

const MEDIA_PRIMARY_ACTION_CLASS = [
  'inline-flex min-h-11 items-center justify-center gap-2',
  'rounded-full bg-white px-5 text-sm font-semibold text-black',
  'transition hover:bg-neutral-200',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
  'focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950',
  'disabled:cursor-not-allowed disabled:opacity-40',
].join(' ')

const mediaInputClassName = [
  'mt-2 w-full min-w-0 rounded-xl border border-neutral-800',
  'bg-neutral-900 px-3 py-3 text-base text-white',
  'outline-none transition sm:text-sm',
  'placeholder:text-neutral-500',
  'focus:border-neutral-500 focus-visible:ring-2 focus-visible:ring-white/20',
  'disabled:cursor-not-allowed disabled:opacity-50',
].join(' ')

/* =========================================================
 * Component
 * ======================================================= */

export default function CollectionMediaManager({
  collectionId,
  initialMedia,
  initialCoverMediaId,
  disabled = false,
  showHeading = true,
  onMediaChange,
  onBusyChange,
  className,
}: CollectionMediaManagerProps) {
  const inputRef =
    useRef<HTMLInputElement | null>(
      null
    )

  /*
   * A synchronous operation lock prevents overlapping
   * mutations before React has committed a busy-state render.
   */
  const operationLockRef =
    useRef(false)

  const supabase =
    useMemo(
      () =>
        createSupabaseBrowserClient(),
      []
    )

  const [
    media,
    setMedia,
  ] =
    useState<
      CreatorCollectionMediaRecord[]
    >(
      () =>
        sortMedia(
          initialMedia
        )
    )

  const [
    selectedCoverMediaId,
    setSelectedCoverMediaId,
  ] =
    useState<
      string | null
    >(
      initialCoverMediaId
    )

  const [
    activeMediaId,
    setActiveMediaId,
  ] =
    useState<
      string | null
    >(null)

  const [
    uploading,
    setUploading,
  ] =
    useState(false)

  const [
    uploadProgress,
    setUploadProgress,
  ] =
    useState<{
      completed: number
      total: number
    } | null>(null)

  const [
    busyMediaId,
    setBusyMediaId,
  ] =
    useState<
      string | null
    >(null)

  const [
    error,
    setError,
  ] =
    useState<
      string | null
    >(null)

  const [
    successMessage,
    setSuccessMessage,
  ] =
    useState<
      string | null
    >(null)

  /*
   * Parent synchronization is limited to committed media
   * state. In-progress optimistic changes remain local.
   */
  const lastReportedMediaRef =
    useRef({
      media,
      coverMediaId:
        selectedCoverMediaId,
    })

  const isMutating =
    uploading ||
    busyMediaId !== null

  const isBusy =
    disabled ||
    isMutating

  const remainingSlots =
    Math.max(
      0,
      CREATOR_COLLECTION_MEDIA_LIMITS
        .maximumItems -
        media.length
    )

  const activeMediaExists =
    activeMediaId !== null &&
    media.some(
      (item) =>
        item.id === activeMediaId
    )

  useEffect(() => {
    if (isMutating) {
      return
    }

    const previous =
      lastReportedMediaRef.current

    if (
      previous.media === media &&
      previous.coverMediaId ===
        selectedCoverMediaId
    ) {
      return
    }

    lastReportedMediaRef.current = {
      media,
      coverMediaId:
        selectedCoverMediaId,
    }

    try {
      onMediaChange?.(
        [...media],
        selectedCoverMediaId
      )
    } catch (callbackError) {
      console.error(
        '[CollectionMediaManager] Parent media synchronization failed:',
        callbackError
      )
    }
  }, [
    media,
    selectedCoverMediaId,
    isMutating,
    onMediaChange,
  ])

  function notifyBusyChange(
    busy: boolean
  ) {
    try {
      onBusyChange?.(
        busy
      )
    } catch (callbackError) {
      console.error(
        '[CollectionMediaManager] Parent busy-state synchronization failed:',
        callbackError
      )
    }
  }

  function beginOperation(
    mediaId:
      | string
      | null
  ): boolean {
    if (
      disabled ||
      operationLockRef.current
    ) {
      return false
    }

    operationLockRef.current =
      true

    if (mediaId === null) {
      setUploading(true)
    } else {
      setBusyMediaId(
        mediaId
      )
    }

    setError(null)
    setSuccessMessage(null)

    notifyBusyChange(true)

    return true
  }

  function finishOperation() {
    operationLockRef.current =
      false

    setUploading(false)
    setBusyMediaId(null)
    setUploadProgress(null)

    notifyBusyChange(false)
  }

  function resetFileInput() {
    if (
      inputRef.current
    ) {
      inputRef.current.value =
        ''
    }
  }

  function openFilePicker() {
    if (
      isBusy ||
      operationLockRef.current ||
      remainingSlots === 0
    ) {
      return
    }

    inputRef.current?.click()
  }

  function toggleMediaEditor(
    mediaId: string
  ) {
    if (
      isBusy ||
      operationLockRef.current
    ) {
      return
    }

    setActiveMediaId(
      (current) =>
        current === mediaId
          ? null
          : mediaId
    )
  }

  /* =======================================================
   * Media uploading
   * ===================================================== */

  async function handleFilesSelected(
    event:
      React.ChangeEvent<HTMLInputElement>
  ) {
    const files =
      Array.from(
        event.target.files ??
        []
      )

    if (
      files.length === 0
    ) {
      return
    }

    if (
      isBusy ||
      operationLockRef.current
    ) {
      resetFileInput()

      return
    }

    setError(null)
    setSuccessMessage(null)

    if (
      files.length >
      remainingSlots
    ) {
      setError(
        remainingSlots === 0
          ? `This collection already has the maximum of ${CREATOR_COLLECTION_MEDIA_LIMITS.maximumItems} media items.`
          : `You can add ${remainingSlots.toLocaleString()} more ${
              remainingSlots === 1
                ? 'item'
                : 'items'
            } to this collection.`
      )

      resetFileInput()

      return
    }

    /*
     * Acquire the operation lock before asynchronous file
     * validation so another mutation cannot overlap it.
     */
    if (
      !beginOperation(null)
    ) {
      resetFileInput()

      return
    }

    try {
      for (
        const file of files
      ) {
        const validationError =
          await validateCollectionMediaFile(
            file
          )

        if (
          validationError
        ) {
          setError(
            `${file.name}: ${validationError}`
          )

          return
        }
      }

      const {
        data: {
          user,
        },
        error:
          userError,
      } =
        await supabase.auth.getUser()

      if (
        userError ||
        !user
      ) {
        throw new Error(
          'You must be signed in to upload collection media.'
        )
      }

      const uploadedMedia:
        CreatorCollectionMediaRecord[] =
        []

      setUploadProgress({
        completed: 0,
        total: files.length,
      })

      /*
       * Upload sequentially.
       *
       * Registration calculates collection count and next
       * sort order, so serial execution avoids unnecessary
       * application-level races.
       */
      for (
        const file of files
      ) {
        const mediaRecord =
          await uploadAndRegisterFile({
            supabase,
            userId:
              user.id,
            collectionId,
            file,
          })

        uploadedMedia.push(
          mediaRecord
        )

        /*
         * Successfully completed uploads remain visible
         * even if a later file fails.
         */
        setMedia(
          (current) =>
            sortMedia([
              ...current,
              mediaRecord,
            ])
        )

        setUploadProgress({
          completed:
            uploadedMedia.length,
          total:
            files.length,
        })
      }

      setSuccessMessage(
        uploadedMedia.length === 1
          ? 'Photo or video added.'
          : `${uploadedMedia.length.toLocaleString()} media items added.`
      )
    } catch (uploadError) {
      console.error(
        '[CollectionMediaManager] Media upload failed:',
        uploadError
      )

      setError(
        getErrorMessage(
          uploadError
        )
      )
    } finally {
      resetFileInput()

      finishOperation()
    }
  }

  async function uploadAndRegisterFile({
    supabase,
    userId,
    collectionId,
    file,
  }: {
    supabase:
      ReturnType<
        typeof createSupabaseBrowserClient
      >
    userId: string
    collectionId: string
    file: File
  }): Promise<CreatorCollectionMediaRecord> {
    if (
      !isCreatorCollectionMediaMimeType(
        file.type
      )
    ) {
      throw new Error(
        'That file type is not supported.'
      )
    }

    const mimeType =
      file.type

    const definition =
      getCreatorCollectionMediaDefinition(
        mimeType
      )

    const mediaId =
      crypto.randomUUID()

    const storagePath =
      buildCreatorCollectionMediaStoragePath({
        userId,
        collectionId,
        mediaId,
        mimeType,
      })

    const metadata =
      await loadMediaMetadata({
        file,
        mimeType,
      })

    let uploaded =
      false

    try {
      const {
        error:
          uploadError,
      } =
        await supabase.storage
          .from(
            CREATOR_COLLECTION_MEDIA_BUCKET
          )
          .upload(
            storagePath,
            file,
            {
              cacheControl:
                '31536000',

              contentType:
                mimeType,

              upsert:
                false,
            }
          )

      if (
        uploadError
      ) {
        throw uploadError
      }

      uploaded =
        true

      const result =
        await registerCreatorCollectionMediaAction({
          collectionId,
          mediaId,

          mediaType:
            definition.mediaType,

          mimeType,

          caption:
            null,

          altText:
            null,

          width:
            metadata.width,

          height:
            metadata.height,

          durationSeconds:
            metadata.durationSeconds,
        })

      if (
        !result.success
      ) {
        throw new Error(
          result.error
        )
      }

      return result.media
    } catch (uploadError) {
      /*
       * Registration failed after Storage succeeded.
       * Roll back only the object created during this operation.
       *
       * Existing storage rollback behavior is preserved.
       */
      if (uploaded) {
        const {
          error:
            cleanupError,
        } =
          await supabase.storage
            .from(
              CREATOR_COLLECTION_MEDIA_BUCKET
            )
            .remove([
              storagePath,
            ])

        if (
          cleanupError
        ) {
          console.warn(
            '[CollectionMediaManager] Failed to roll back uploaded media:',
            {
              storagePath,
              error:
                cleanupError,
            }
          )
        }
      }

      throw uploadError
    }
  }

  /* =======================================================
   * Media ordering
   * ===================================================== */

  async function handleMove(
    mediaId: string,
    direction:
      | 'previous'
      | 'next'
  ) {
    if (
      isBusy ||
      operationLockRef.current
    ) {
      return
    }

    const currentIndex =
      media.findIndex(
        (item) =>
          item.id ===
          mediaId
      )

    if (
      currentIndex === -1
    ) {
      return
    }

    const targetIndex =
      direction === 'previous'
        ? currentIndex - 1
        : currentIndex + 1

    if (
      targetIndex < 0 ||
      targetIndex >=
        media.length
    ) {
      return
    }

    const previousMedia =
      media

    const nextMedia = [
      ...media,
    ]

    const [
      movedItem,
    ] =
      nextMedia.splice(
        currentIndex,
        1
      )

    if (!movedItem) {
      return
    }

    nextMedia.splice(
      targetIndex,
      0,
      movedItem
    )

    const normalizedNextMedia =
      nextMedia.map(
        (
          item,
          index
        ) => ({
          ...item,
          sort_order:
            index,
        })
      )

    if (
      !beginOperation(
        mediaId
      )
    ) {
      return
    }

    setMedia(
      normalizedNextMedia
    )

    try {
      const result =
        await reorderCreatorCollectionMediaAction({
          collectionId,

          mediaIds:
            normalizedNextMedia.map(
              (item) =>
                item.id
            ),
        })

      if (
        !result.success
      ) {
        throw new Error(
          result.error
        )
      }

      setSuccessMessage(
        'Media order updated.'
      )
    } catch (reorderError) {
      console.error(
        '[CollectionMediaManager] Media reorder failed:',
        reorderError
      )

      setMedia(
        previousMedia
      )

      setError(
        getErrorMessage(
          reorderError
        )
      )
    } finally {
      finishOperation()
    }
  }

  /* =======================================================
   * Cover selection
   * ===================================================== */

  async function handleSetCover(
    mediaId: string
  ) {
    if (
      isBusy ||
      operationLockRef.current ||
      selectedCoverMediaId ===
        mediaId
    ) {
      return
    }

    const item =
      media.find(
        (mediaItem) =>
          mediaItem.id ===
          mediaId
      )

    if (
      !item ||
      item.media_type !==
        'image'
    ) {
      return
    }

    if (
      !beginOperation(
        mediaId
      )
    ) {
      return
    }

    try {
      const result =
        await setCreatorCollectionCoverMediaAction({
          collectionId,
          mediaId,
        })

      if (
        !result.success
      ) {
        throw new Error(
          result.error
        )
      }

      setSelectedCoverMediaId(
        result.mediaId
      )

      setSuccessMessage(
        'Collection cover updated.'
      )
    } catch (coverError) {
      console.error(
        '[CollectionMediaManager] Collection cover update failed:',
        coverError
      )

      setError(
        getErrorMessage(
          coverError
        )
      )
    } finally {
      finishOperation()
    }
  }

  /* =======================================================
   * Media metadata
   * ===================================================== */

  async function handleMetadataSave(
    mediaId: string,
    formData: FormData
  ) {
    if (
      isBusy ||
      operationLockRef.current
    ) {
      return
    }

    if (
      !beginOperation(
        mediaId
      )
    ) {
      return
    }

    try {
      const result =
        await updateCreatorCollectionMediaAction({
          collectionId,
          mediaId,

          caption:
            formData.get(
              'caption'
            ),

          altText:
            formData.get(
              'altText'
            ),

          /*
           * The picker submits a canonical venues.id UUID.
           * An empty selection explicitly clears the tag.
           */
          venueId:
            formData.get(
              'venueId'
            ) === ''
              ? null
              : formData.get(
                  'venueId'
                ),
        })

      if (
        !result.success
      ) {
        throw new Error(
          result.error
        )
      }

      setMedia(
        (current) =>
          current.map(
            (item) =>
              item.id === mediaId
                ? result.media
                : item
          )
      )

      setSuccessMessage(
        'Media details saved.'
      )
    } catch (updateError) {
      console.error(
        '[CollectionMediaManager] Media metadata update failed:',
        updateError
      )

      setError(
        getErrorMessage(
          updateError
        )
      )
    } finally {
      finishOperation()
    }
  }

  /* =======================================================
   * Media removal
   * ===================================================== */

  async function handleDelete(
    mediaId: string
  ) {
    if (
      isBusy ||
      operationLockRef.current
    ) {
      return
    }

    const item =
      media.find(
        (mediaItem) =>
          mediaItem.id ===
          mediaId
      )

    if (!item) {
      return
    }

    const isSelectedCover =
      selectedCoverMediaId ===
      mediaId

    const confirmed =
      window.confirm(
        isSelectedCover
          ? 'Remove this media item? It is currently the collection cover, so the explicit cover selection will be cleared.'
          : 'Remove this media item from the collection?'
      )

    if (!confirmed) {
      return
    }

    if (
      !beginOperation(
        mediaId
      )
    ) {
      return
    }

    try {
      const result =
        await deleteCreatorCollectionMediaAction({
          collectionId,
          mediaId,
        })

      if (
        !result.success
      ) {
        throw new Error(
          result.error
        )
      }

      setMedia(
        (current) =>
          current
            .filter(
              (mediaItem) =>
                mediaItem.id !==
                mediaId
            )
            .map(
              (
                mediaItem,
                index
              ) => ({
                ...mediaItem,
                sort_order:
                  index,
              })
            )
      )

      if (
        isSelectedCover
      ) {
        setSelectedCoverMediaId(
          null
        )
      }

      setActiveMediaId(
        (current) =>
          current === mediaId
            ? null
            : current
      )

      setSuccessMessage(
        'Media removed.'
      )
    } catch (deleteError) {
      console.error(
        '[CollectionMediaManager] Media deletion failed:',
        deleteError
      )

      setError(
        getErrorMessage(
          deleteError
        )
      )
    } finally {
      finishOperation()
    }
  }

  /* =======================================================
   * Gallery
   * ===================================================== */

  return (
    <section
      aria-labelledby={
        showHeading
          ? `collection-media-title-${collectionId}`
          : undefined
      }
      aria-label={
        showHeading
          ? undefined
          : 'Collection photos and videos'
      }
      aria-busy={
        isMutating
      }
      className={[
        'w-full min-w-0 text-white',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showHeading ? (
        <header className="mb-4 flex min-w-0 items-center justify-between gap-4">
          <h2
            id={`collection-media-title-${collectionId}`}
            className="text-lg font-semibold tracking-tight text-white"
          >
            Photos &amp; videos
          </h2>

          <span className="shrink-0 text-xs tabular-nums text-neutral-500">
            {media.length}
            {' / '}
            {
              CREATOR_COLLECTION_MEDIA_LIMITS
                .maximumItems
            }
          </span>
        </header>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={
          CREATOR_COLLECTION_MEDIA_ACCEPT
        }
        disabled={
          isBusy ||
          remainingSlots === 0
        }
        onChange={
          handleFilesSelected
        }
        className="hidden"
      />

      {media.length === 0 ? (
        <button
          type="button"
          disabled={
            isBusy ||
            remainingSlots === 0
          }
          onClick={
            openFilePicker
          }
          className={[
            'group flex min-h-[180px] w-full flex-col items-center justify-center gap-3',
            'rounded-2xl border border-dashed border-neutral-700 bg-neutral-900/40 px-5 py-7',
            'transition hover:border-neutral-500 hover:bg-neutral-900',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
            'disabled:cursor-not-allowed disabled:opacity-50',
          ].join(' ')}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.07] text-neutral-200">
            {uploading ? (
              <Loader2
                aria-hidden="true"
                className="h-6 w-6 animate-spin"
              />
            ) : (
              <ImageIcon
                aria-hidden="true"
                className="h-6 w-6"
              />
            )}
          </span>

          <span className="text-sm font-semibold text-white">
            {uploading
              ? 'Adding media…'
              : 'Add photos or videos'}
          </span>

          <span className="max-w-xs text-center text-xs leading-5 text-neutral-500">
            Bring your Collection to life.
          </span>
        </button>
      ) : (
        <div
          role="group"
          aria-label="Collection media gallery"
          className="grid min-w-0 grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3"
        >
          {media.map(
            (
              item,
              index
            ) => {
              const publicUrl =
                supabase.storage
                  .from(
                    CREATOR_COLLECTION_MEDIA_BUCKET
                  )
                  .getPublicUrl(
                    item.storage_path
                  ).data.publicUrl

              const posterUrl =
                item.poster_path
                  ? supabase.storage
                      .from(
                        CREATOR_COLLECTION_MEDIA_BUCKET
                      )
                      .getPublicUrl(
                        item.poster_path
                      ).data.publicUrl
                  : undefined

              return (
                <CollectionMediaTile
                  key={item.id}
                  item={item}
                  index={index}
                  publicUrl={
                    publicUrl
                  }
                  posterUrl={
                    posterUrl
                  }
                  selected={
                    activeMediaId ===
                    item.id
                  }
                  isCover={
                    selectedCoverMediaId ===
                    item.id
                  }
                  busy={
                    busyMediaId ===
                    item.id
                  }
                  disabled={
                    isBusy
                  }
                  onSelect={() =>
                    toggleMediaEditor(
                      item.id
                    )
                  }
                />
              )
            }
          )}

          {remainingSlots > 0 ? (
            <button
              type="button"
              disabled={
                isBusy
              }
              onClick={
                openFilePicker
              }
              aria-label="Add photos or videos"
              className={[
                'flex aspect-square min-w-0 flex-col items-center justify-center gap-2',
                'rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40',
                'text-neutral-400 transition hover:border-neutral-500 hover:text-white',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                'disabled:cursor-not-allowed disabled:opacity-40',
              ].join(' ')}
            >
              {uploading ? (
                <Loader2
                  aria-hidden="true"
                  className="h-6 w-6 animate-spin"
                />
              ) : (
                <Plus
                  aria-hidden="true"
                  className="h-6 w-6"
                />
              )}

              <span className="text-xs font-medium">
                {uploading
                  ? 'Adding…'
                  : 'Add media'}
              </span>
            </button>
          ) : null}
        </div>
      )}

      {uploading ? (
        <div
          role="status"
          className="mt-3 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Loader2
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 animate-spin"
            />

            {uploadProgress
              ? `Adding photos and videos: ${uploadProgress.completed} of ${uploadProgress.total}`
              : 'Preparing your media…'}
          </div>

          {uploadProgress ? (
            <progress
              aria-label="Media upload progress"
              value={
                uploadProgress.completed
              }
              max={
                uploadProgress.total
              }
              className="h-1.5 w-full overflow-hidden rounded-full accent-white"
            />
          ) : null}
        </div>
      ) : null}

      {!activeMediaExists ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="text-xs leading-5 text-neutral-500">
            {remainingSlots === 0
              ? 'Media limit reached.'
              : media.length > 0
                ? 'Tap a photo or video to edit.'
                : `Up to ${CREATOR_COLLECTION_MEDIA_LIMITS.maximumItems} photos or videos.`}
          </p>

          <details className="group text-xs text-neutral-500">
            <summary className="flex cursor-pointer list-none items-center gap-1 rounded transition hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 [&::-webkit-details-marker]:hidden">
              File limits

              <ChevronDown
                aria-hidden="true"
                className="h-3 w-3 transition-transform group-open:rotate-180"
              />
            </summary>

            <p className="mt-2 max-w-xs leading-5">
              JPG, PNG, WEBP or AVIF
              up to 15 MB. MP4 or
              WEBM up to 50 MB and
              60 seconds.
            </p>
          </details>
        </div>
      ) : null}

      {/*
       * Keep each item's metadata form mounted while its
       * editor is closed.
       *
       * Switching between media items therefore does not
       * discard unsaved captions, descriptions or venue tags.
       *
       * Only one editor is visible at a time.
       */}
      {media.map(
        (
          item,
          index
        ) => {
          const publicUrl =
            supabase.storage
              .from(
                CREATOR_COLLECTION_MEDIA_BUCKET
              )
              .getPublicUrl(
                item.storage_path
              ).data.publicUrl

          const posterUrl =
            item.poster_path
              ? supabase.storage
                  .from(
                    CREATOR_COLLECTION_MEDIA_BUCKET
                  )
                  .getPublicUrl(
                    item.poster_path
                  ).data.publicUrl
              : undefined

          const isActive =
            activeMediaId ===
            item.id

          return (
            <div
              key={item.id}
              hidden={!isActive}
            >
              <CollectionMediaEditor
                item={item}
                index={index}
                total={
                  media.length
                }
                publicUrl={
                  publicUrl
                }
                posterUrl={
                  posterUrl
                }
                supabase={
                  supabase
                }
                active={
                  isActive
                }
                isCover={
                  selectedCoverMediaId ===
                  item.id
                }
                busy={
                  busyMediaId ===
                  item.id
                }
                disabled={
                  isBusy
                }
                onClose={() =>
                  setActiveMediaId(
                    null
                  )
                }
                onMovePrevious={() =>
                  handleMove(
                    item.id,
                    'previous'
                  )
                }
                onMoveNext={() =>
                  handleMove(
                    item.id,
                    'next'
                  )
                }
                onSetCover={() =>
                  handleSetCover(
                    item.id
                  )
                }
                onSave={(
                  formData
                ) =>
                  handleMetadataSave(
                    item.id,
                    formData
                  )
                }
                onDelete={() =>
                  handleDelete(
                    item.id
                  )
                }
              />
            </div>
          )
        }
      )}

      <div
        aria-live="polite"
        aria-atomic="true"
      >
        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3"
          >
            <p className="text-sm leading-6 text-red-200">
              {error}
            </p>
          </div>
        ) : null}

        {!error &&
        successMessage ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 text-xs font-medium text-emerald-300"
          >
            <Check
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
            />

            {successMessage}
          </div>
        ) : null}
      </div>
    </section>
  )
}

/* =========================================================
 * Media gallery tile
 * ======================================================= */

function CollectionMediaTile({
  item,
  index,
  publicUrl,
  posterUrl,
  selected,
  isCover,
  busy,
  disabled,
  onSelect,
}: {
  item:
    CreatorCollectionMediaRecord
  index: number
  publicUrl: string
  posterUrl?: string
  selected: boolean
  isCover: boolean
  busy: boolean
  disabled: boolean
  onSelect: () => void
}) {
  const mediaLabel =
    item.media_type === 'image'
      ? 'Photo'
      : 'Video'

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`${mediaLabel} ${index + 1}${isCover ? ', Collection cover' : ''}`}
      aria-expanded={selected}
      aria-controls={`collection-media-editor-${item.id}`}
      onClick={onSelect}
      className={[
        'group relative aspect-square min-w-0 overflow-hidden rounded-xl bg-neutral-900',
        'transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70',
        selected
          ? 'ring-2 ring-white ring-offset-2 ring-offset-neutral-950'
          : 'ring-1 ring-inset ring-white/10 hover:ring-white/40',
        disabled
          ? 'cursor-not-allowed'
          : 'cursor-pointer',
      ].join(' ')}
    >
      {item.media_type ===
      'image' ? (
        <img
          src={
            publicUrl
          }
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <>
          <video
            src={
              publicUrl
            }
            poster={
              posterUrl
            }
            muted
            preload="metadata"
            playsInline
            aria-hidden="true"
            className="pointer-events-none h-full w-full object-cover"
          />

          <div className="pointer-events-none absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm">
            <Play
              aria-hidden="true"
              className="h-3.5 w-3.5 fill-current"
            />
          </div>

          {item.duration_seconds !==
          null ? (
            <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {formatDuration(
                item.duration_seconds
              )}
            </span>
          ) : null}
        </>
      )}

      {isCover ? (
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-black">
          <Check
            aria-hidden="true"
            className="h-3 w-3"
          />

          Cover
        </span>
      ) : null}

      {selected ? (
        <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white text-black">
          <Check
            aria-hidden="true"
            className="h-3.5 w-3.5"
          />
        </span>
      ) : null}

      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
          <Loader2
            aria-hidden="true"
            className="h-5 w-5 animate-spin text-white"
          />
        </span>
      ) : null}
    </button>
  )
}

/* =========================================================
 * Selected media editor
 *
 * The gallery remains the primary interaction surface.
 * Detailed media management is progressively disclosed
 * when the creator selects an individual photo or video.
 * ======================================================= */

function CollectionMediaEditor({
  item,
  index,
  total,
  publicUrl,
  posterUrl,
  supabase,
  active,
  isCover,
  busy,
  disabled,
  onClose,
  onMovePrevious,
  onMoveNext,
  onSetCover,
  onSave,
  onDelete,
}: {
  item:
    CreatorCollectionMediaRecord
  index: number
  total: number
  publicUrl: string
  posterUrl?: string
  supabase:
    ReturnType<
      typeof createSupabaseBrowserClient
    >
  active: boolean
  isCover: boolean
  busy: boolean
  disabled: boolean
  onClose: () => void
  onMovePrevious: () => void
  onMoveNext: () => void
  onSetCover: () => void
  onSave: (
    formData: FormData
  ) => Promise<void>
  onDelete: () => void
}) {
  const [
    caption,
    setCaption,
  ] = useState(
    item.caption ?? ''
  )

  const [
    altText,
    setAltText,
  ] = useState(
    item.alt_text ?? ''
  )

  /*
   * Synchronize editable fields after a committed
   * metadata update without resetting unrelated drafts.
   */
  useEffect(() => {
    setCaption(
      item.caption ?? ''
    )
  }, [
    item.caption,
  ])

  useEffect(() => {
    setAltText(
      item.alt_text ?? ''
    )
  }, [
    item.alt_text,
  ])

  return (
    <article
      id={`collection-media-editor-${item.id}`}
      aria-label={`Edit ${item.media_type === 'image' ? 'photo' : 'video'} ${index + 1}`}
      className="mt-4 min-w-0 overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950"
    >
      <header className="flex min-w-0 items-center justify-between gap-3 border-b border-neutral-800 px-4 py-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">
            {item.media_type === 'image'
              ? 'Edit photo'
              : 'Edit video'}
          </h3>

          <p className="mt-0.5 text-xs tabular-nums text-neutral-500">
            {index + 1}
            {' of '}
            {total}
          </p>
        </div>

        <button
          type="button"
          disabled={
            disabled
          }
          aria-label="Close media editor"
          onClick={
            onClose
          }
          className={
            MEDIA_ICON_ACTION_CLASS
          }
        >
          <X
            aria-hidden="true"
            className="h-5 w-5"
          />
        </button>
      </header>

      <div className="grid min-w-0 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
        {/*
         * Render the large preview only while active.
         * This prevents hidden videos from continuing
         * playback after an editor is closed.
         */}
        {active ? (
          <div className="relative flex min-w-0 items-center justify-center overflow-hidden bg-black">
            {item.media_type ===
            'image' ? (
              <img
                src={
                  publicUrl
                }
                alt={
                  item.alt_text ??
                  ''
                }
                className="max-h-[380px] w-full object-contain"
              />
            ) : (
              <video
                src={
                  publicUrl
                }
                poster={
                  posterUrl
                }
                controls
                preload="metadata"
                playsInline
                aria-label={
                  item.alt_text ??
                  undefined
                }
                className="max-h-[380px] w-full object-contain"
              />
            )}
          </div>
        ) : null}

        <div className="min-w-0 space-y-4 p-4">
          {/* Cover selection and ordering */}

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            {item.media_type ===
            'image' ? (
              <button
                type="button"
                disabled={
                  disabled ||
                  isCover
                }
                onClick={
                  onSetCover
                }
                className={[
                  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',
                  isCover
                    ? 'bg-white/[0.08] text-white'
                    : 'border border-neutral-700 text-neutral-200 hover:border-neutral-500 hover:bg-white/[0.05]',
                  !isCover
                    ? 'disabled:cursor-not-allowed disabled:opacity-30'
                    : '',
                ].join(' ')}
              >
                {isCover ? (
                  <>
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4"
                    />

                    Collection cover
                  </>
                ) : (
                  'Make cover'
                )}
              </button>
            ) : (
              <span className="text-xs text-neutral-500">
                {item.duration_seconds !==
                null
                  ? formatDuration(
                      item.duration_seconds
                    )
                  : 'Video'}
              </span>
            )}

            <div
              role="group"
              aria-label="Change media order"
              className="flex shrink-0 items-center gap-1"
            >
              <button
                type="button"
                disabled={
                  disabled ||
                  index === 0
                }
                onClick={
                  onMovePrevious
                }
                aria-label="Move media earlier"
                title="Move earlier"
                className={
                  MEDIA_ICON_ACTION_CLASS
                }
              >
                <ArrowLeft
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>

              <button
                type="button"
                disabled={
                  disabled ||
                  index ===
                    total - 1
                }
                onClick={
                  onMoveNext
                }
                aria-label="Move media later"
                title="Move later"
                className={
                  MEDIA_ICON_ACTION_CLASS
                }
              >
                <ArrowRight
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </button>
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault()

              if (disabled) {
                return
              }

              /*
               * Explicit submission preserves entered values
               * if the server rejects a metadata update.
               */
              void onSave(
                new FormData(
                  event.currentTarget
                )
              )
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor={`collection-media-caption-${item.id}`}
                className="text-sm font-medium text-neutral-300"
              >
                Caption

                <span className="ml-2 text-xs font-normal text-neutral-500">
                  Optional
                </span>
              </label>

              <textarea
                id={`collection-media-caption-${item.id}`}
                name="caption"
                rows={3}
                maxLength={
                  CREATOR_COLLECTION_MEDIA_LIMITS
                    .maximumCaptionLength
                }
                value={
                  caption
                }
                onChange={(event) =>
                  setCaption(
                    event.target.value
                  )
                }
                disabled={
                  disabled
                }
                placeholder="Write a caption…"
                className={[
                  mediaInputClassName,
                  'resize-y',
                ].join(' ')}
              />
            </div>

            {/* Optional association with a canonical Roam venue. */}

            <details
              className="group border-t border-neutral-800 pt-3"
              open={
                undefined
              }
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded py-2 text-sm font-medium text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 [&::-webkit-details-marker]:hidden">
                <span>
                  Tag a place

                  {item.venue_id ? (
                    <span className="ml-2 text-xs font-normal text-neutral-500">
                      Tagged
                    </span>
                  ) : null}
                </span>

                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
                />
              </summary>

              <div className="pb-2 pt-1">
                <VenueTagPicker
                  supabase={
                    supabase
                  }
                  mediaId={
                    item.id
                  }
                  initialVenueId={
                    item.venue_id
                  }
                  disabled={
                    disabled
                  }
                />
              </div>
            </details>

            {/* Accessibility metadata remains optional. */}

            <details className="group border-t border-neutral-800 pt-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded py-2 text-sm font-medium text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 [&::-webkit-details-marker]:hidden">
                Accessibility

                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
                />
              </summary>

              <div className="pb-2 pt-2">
                <label
                  htmlFor={`collection-media-alt-${item.id}`}
                  className="text-xs font-medium text-neutral-300"
                >
                  Alt text
                </label>

                <input
                  id={`collection-media-alt-${item.id}`}
                  name="altText"
                  type="text"
                  maxLength={
                    CREATOR_COLLECTION_MEDIA_LIMITS
                      .maximumAltTextLength
                  }
                  value={
                    altText
                  }
                  onChange={(event) =>
                    setAltText(
                      event.target.value
                    )
                  }
                  disabled={
                    disabled
                  }
                  placeholder="Describe this photo or video."
                  className={
                    mediaInputClassName
                  }
                />

                <p className="mt-2 text-xs leading-5 text-neutral-500">
                  Help people using
                  assistive technology
                  understand this media.
                </p>
              </div>
            </details>

            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-neutral-800 pt-4">
              <button
                type="button"
                disabled={
                  disabled
                }
                onClick={
                  onDelete
                }
                className={[
                  MEDIA_ACTION_CLASS,
                  'text-red-400 hover:bg-red-500/[0.08] hover:text-red-300',
                ].join(' ')}
              >
                <Trash2
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                Remove
              </button>

              <button
                type="submit"
                disabled={
                  disabled
                }
                className={
                  MEDIA_PRIMARY_ACTION_CLASS
                }
              >
                {busy ? (
                  <>
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />

                    Updating…
                  </>
                ) : (
                  'Save details'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </article>
  )
}

/* =========================================================
 * Canonical Roam venue tagging
 *
 * A media item may reference one canonical venues.id.
 *
 * Search text never becomes a tag by itself.
 * The creator must select an actual venue result.
 *
 * The hidden input submits the selected UUID through
 * the existing Save details form.
 * ======================================================= */

type VenueTagOption = {
  id: string
  name: string
  city: string | null
}

function VenueTagPicker({
  supabase,
  mediaId,
  initialVenueId,
  disabled,
}: {
  supabase:
    ReturnType<
      typeof createSupabaseBrowserClient
    >
  mediaId: string
  initialVenueId:
    | string
    | null
  disabled: boolean
}) {
  const [
    selectedVenueId,
    setSelectedVenueId,
  ] =
    useState<
      string | null
    >(
      initialVenueId
    )

  const [
    selectedVenue,
    setSelectedVenue,
  ] =
    useState<
      VenueTagOption | null
    >(null)

  const [
    searchText,
    setSearchText,
  ] =
    useState('')

  const [
    searchResults,
    setSearchResults,
  ] =
    useState<
      VenueTagOption[]
    >([])

  const [
    searching,
    setSearching,
  ] =
    useState(false)

  const [
    searchError,
    setSearchError,
  ] =
    useState<
      string | null
    >(null)

  const searchRequestRef =
    useRef(0)

  const venueSelectionRevisionRef =
    useRef(0)

  /*
   * Resolve the name of an existing saved tag.
   *
   * The media record stores a canonical venue UUID,
   * not duplicated venue-name text.
   */
  useEffect(() => {
    let active =
      true

    const selectionRevision =
      ++venueSelectionRevisionRef.current

    setSelectedVenueId(
      initialVenueId
    )

    setSelectedVenue(
      null
    )

    if (
      !initialVenueId
    ) {
      return () => {
        active =
          false
      }
    }

    async function loadSelectedVenue() {
      const result =
        await supabase
          .from('venues')
          .select(
            'id, name, city'
          )
          .eq(
            'id',
            initialVenueId!
          )
          .maybeSingle()

      if (
        !active ||
        selectionRevision !==
          venueSelectionRevisionRef.current
      ) {
        return
      }

      /*
       * Venue names are nullable in the generated
       * Supabase types. Only named canonical venues
       * can populate a VenueTagOption.
       */
      if (
        result.error ||
        !result.data ||
        !result.data.name
      ) {
        return
      }

      setSelectedVenue({
        id:
          result.data.id,

        name:
          result.data.name,

        city:
          result.data.city ??
          null,
      })
    }

    void loadSelectedVenue().catch(
      (loadError: unknown) => {
        console.error(
          '[CollectionMediaManager] Existing venue tag could not be resolved:',
          loadError
        )
      }
    )

    return () => {
      active =
        false
    }
  }, [
    initialVenueId,
    supabase,
  ])

  useEffect(() => {
    return () => {
      ++searchRequestRef.current
    }
  }, [])

  async function handleSearchChange(
    value: string
  ) {
    if (disabled) {
      return
    }

    setSearchText(
      value
    )

    setSearchError(
      null
    )

    setSearchResults(
      []
    )

    const requestId =
      ++searchRequestRef.current

    const query =
      value.trim()

    if (
      query.length < 2
    ) {
      setSearching(
        false
      )

      return
    }

    setSearching(
      true
    )

    try {
      const result =
        await supabase
          .from('venues')
          .select(
            'id, name, city'
          )
          .ilike(
            'name',
            `%${query}%`
          )
          .order(
            'name',
            {
              ascending:
                true,
            }
          )
          .limit(12)

      /*
       * Ignore results from older requests if the
       * creator has continued typing.
       */
      if (
        requestId !==
        searchRequestRef.current
      ) {
        return
      }

      if (
        result.error
      ) {
        console.error(
          '[CollectionMediaManager] Venue tag search failed:',
          result.error
        )

        setSearchResults(
          []
        )

        setSearchError(
          'Could not search Roam venues. Please try again.'
        )

        return
      }

      /*
       * Exclude venues without a usable name.
       * Preserve the non-null VenueTagOption contract
       * without changing database types.
       */
      setSearchResults(
        (result.data ?? [])
          .filter(
            (
              venue
            ): venue is typeof venue & {
              name: string
            } =>
              typeof venue.name ===
                'string' &&
              venue.name.trim().length >
                0
          )
          .map(
            (venue) => ({
              id:
                venue.id,

              name:
                venue.name,

              city:
                venue.city ??
                null,
            })
          )
      )
    } catch (venueSearchError) {
      if (
        requestId !==
        searchRequestRef.current
      ) {
        return
      }

      console.error(
        '[CollectionMediaManager] Venue tag search failed:',
        venueSearchError
      )

      setSearchResults(
        []
      )

      setSearchError(
        'Could not search Roam venues. Please try again.'
      )
    } finally {
      if (
        requestId ===
        searchRequestRef.current
      ) {
        setSearching(
          false
        )
      }
    }
  }

  function handleSelectVenue(
    venue: VenueTagOption
  ) {
    if (disabled) {
      return
    }

    ++searchRequestRef.current
    ++venueSelectionRevisionRef.current

    setSelectedVenueId(
      venue.id
    )

    setSelectedVenue(
      venue
    )

    setSearchText(
      ''
    )

    setSearchResults(
      []
    )

    setSearching(
      false
    )

    setSearchError(
      null
    )
  }

  function handleClearVenue() {
    if (disabled) {
      return
    }

    ++searchRequestRef.current
    ++venueSelectionRevisionRef.current

    setSelectedVenueId(
      null
    )

    setSelectedVenue(
      null
    )

    setSearchText(
      ''
    )

    setSearchResults(
      []
    )

    setSearching(
      false
    )

    setSearchError(
      null
    )
  }

  return (
    <div className="min-w-0">
      <label
        htmlFor={`collection-media-venue-${mediaId}`}
        className="sr-only"
      >
        Search Roam venues
      </label>

      {/*
       * Empty string means clear the venue tag.
       * Only a selected canonical UUID is submitted.
       */}
      <input
        type="hidden"
        name="venueId"
        value={
          selectedVenueId ??
          ''
        }
      />

      {selectedVenueId ? (
        <div className="mb-2 flex min-w-0 items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-white">
              {selectedVenue?.name ??
                'Tagged Roam venue'}
            </p>

            {selectedVenue?.city ? (
              <p className="mt-0.5 text-xs text-neutral-500">
                {
                  selectedVenue.city
                }
              </p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={
              disabled
            }
            onClick={
              handleClearVenue
            }
            aria-label="Remove place tag"
            title="Remove place tag"
            className={
              MEDIA_ICON_ACTION_CLASS
            }
          >
            <X
              aria-hidden="true"
              className="h-4 w-4"
            />
          </button>
        </div>
      ) : null}

      <input
        id={`collection-media-venue-${mediaId}`}
        type="search"
        autoComplete="off"
        value={
          searchText
        }
        onChange={(event) => {
          void handleSearchChange(
            event.target.value
          )
        }}
        disabled={
          disabled
        }
        placeholder={
          selectedVenueId
            ? 'Search to change place…'
            : 'Search for a place…'
        }
        className={
          mediaInputClassName
        }
      />

      {searching ? (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 text-xs text-neutral-500"
        >
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin"
          />

          Searching places…
        </p>
      ) : null}

      {searchError ? (
        <p
          role="alert"
          className="mt-2 text-xs text-red-300"
        >
          {searchError}
        </p>
      ) : null}

      {!searching &&
      !searchError &&
      searchText.trim().length >= 2 &&
      searchResults.length === 0 ? (
        <p className="mt-2 text-xs text-neutral-500">
          No matching places found.
        </p>
      ) : null}

      {searchResults.length >
      0 ? (
        <div
          aria-label="Matching Roam venues"
          className="mt-2 max-h-56 divide-y divide-neutral-800 overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-950"
        >
          {searchResults.map(
            (venue) => (
              <button
                key={
                  venue.id
                }
                type="button"
                disabled={
                  disabled
                }
                onClick={() =>
                  handleSelectVenue(
                    venue
                  )
                }
                className="flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-neutral-200">
                    {
                      venue.name
                    }
                  </span>

                  {venue.city ? (
                    <span className="mt-0.5 block text-xs text-neutral-500">
                      {
                        venue.city
                      }
                    </span>
                  ) : null}
                </span>

                {selectedVenueId ===
                venue.id ? (
                  <Check
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-white"
                  />
                ) : (
                  <Plus
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-neutral-500"
                  />
                )}
              </button>
            )
          )}
        </div>
      ) : null}

      <p className="mt-2 text-xs leading-5 text-neutral-500">
        Select a place, then save your
        media details.
      </p>
    </div>
  )
}

/* =========================================================
 * Validation
 * ======================================================= */

async function validateCollectionMediaFile(
  file: File
): Promise<string | null> {
  if (
    !isCreatorCollectionMediaMimeType(
      file.type
    )
  ) {
    return 'Choose a JPG, PNG, WEBP, AVIF, MP4, or WEBM file.'
  }

  if (
    file.size <= 0
  ) {
    return 'That file appears to be empty.'
  }

  const definition =
    getCreatorCollectionMediaDefinition(
      file.type
    )

  if (
    definition.mediaType ===
      'image' &&
    file.size >
      CREATOR_COLLECTION_MEDIA_LIMITS
        .maximumImageBytes
  ) {
    return 'Images must be 15 MB or smaller.'
  }

  if (
    definition.mediaType ===
      'video' &&
    file.size >
      CREATOR_COLLECTION_MEDIA_LIMITS
        .maximumVideoBytes
  ) {
    return 'Videos must be 50 MB or smaller.'
  }

  if (
    definition.mediaType ===
    'video'
  ) {
    try {
      const metadata =
        await loadVideoMetadata(
          file
        )

      if (
        metadata.durationSeconds >
        CREATOR_COLLECTION_MEDIA_LIMITS
          .maximumVideoDurationSeconds
      ) {
        return `Videos must be ${CREATOR_COLLECTION_MEDIA_LIMITS.maximumVideoDurationSeconds} seconds or shorter.`
      }
    } catch {
      return 'That video could not be read. Choose another MP4 or WEBM file.'
    }
  }

  return null
}

/* =========================================================
 * Media metadata
 * ======================================================= */

type MediaMetadata = {
  width:
    | number
    | null
  height:
    | number
    | null
  durationSeconds:
    | number
    | null
}

async function loadMediaMetadata({
  file,
  mimeType,
}: {
  file: File
  mimeType:
    CreatorCollectionMediaMimeType
}): Promise<MediaMetadata> {
  const definition =
    getCreatorCollectionMediaDefinition(
      mimeType
    )

  if (
    definition.mediaType ===
    'image'
  ) {
    const metadata =
      await loadImageMetadata(
        file
      )

    return {
      width:
        metadata.width,

      height:
        metadata.height,

      durationSeconds:
        null,
    }
  }

  const metadata =
    await loadVideoMetadata(
      file
    )

  if (
    metadata.durationSeconds >
    CREATOR_COLLECTION_MEDIA_LIMITS
      .maximumVideoDurationSeconds
  ) {
    throw new Error(
      `Videos must be ${CREATOR_COLLECTION_MEDIA_LIMITS.maximumVideoDurationSeconds} seconds or shorter.`
    )
  }

  return {
    width:
      metadata.width,

    height:
      metadata.height,

    durationSeconds:
      metadata.durationSeconds,
  }
}

function loadImageMetadata(
  file: File
): Promise<{
  width: number
  height: number
}> {
  return new Promise(
    (
      resolve,
      reject
    ) => {
      const objectUrl =
        URL.createObjectURL(
          file
        )

      const image =
        new Image()

      image.onload =
        () => {
          const width =
            image.naturalWidth

          const height =
            image.naturalHeight

          URL.revokeObjectURL(
            objectUrl
          )

          if (
            width <= 0 ||
            height <= 0
          ) {
            reject(
              new Error(
                'The image dimensions could not be read.'
              )
            )

            return
          }

          resolve({
            width,
            height,
          })
        }

      image.onerror =
        () => {
          URL.revokeObjectURL(
            objectUrl
          )

          reject(
            new Error(
              'The image could not be read.'
            )
          )
        }

      image.src =
        objectUrl
    }
  )
}

function loadVideoMetadata(
  file: File
): Promise<{
  width: number
  height: number
  durationSeconds: number
}> {
  return new Promise(
    (
      resolve,
      reject
    ) => {
      const objectUrl =
        URL.createObjectURL(
          file
        )

      const video =
        document.createElement(
          'video'
        )

      video.preload =
        'metadata'

      video.onloadedmetadata =
        () => {
          const width =
            video.videoWidth

          const height =
            video.videoHeight

          const durationSeconds =
            video.duration

          URL.revokeObjectURL(
            objectUrl
          )

          video.removeAttribute(
            'src'
          )

          video.load()

          if (
            width <= 0 ||
            height <= 0 ||
            !Number.isFinite(
              durationSeconds
            ) ||
            durationSeconds < 0
          ) {
            reject(
              new Error(
                'The video metadata could not be read.'
              )
            )

            return
          }

          resolve({
            width,
            height,
            durationSeconds,
          })
        }

      video.onerror =
        () => {
          URL.revokeObjectURL(
            objectUrl
          )

          video.removeAttribute(
            'src'
          )

          video.load()

          reject(
            new Error(
              'The video could not be read.'
            )
          )
        }

      video.src =
        objectUrl
    }
  )
}

/* =========================================================
 * Ordering
 * ======================================================= */

function sortMedia(
  media:
    CreatorCollectionMediaRecord[]
): CreatorCollectionMediaRecord[] {
  return [
    ...media,
  ].sort(
    (
      first,
      second
    ) => {
      if (
        first.sort_order !==
        second.sort_order
      ) {
        return (
          first.sort_order -
          second.sort_order
        )
      }

      const createdDifference =
        Date.parse(
          first.created_at
        ) -
        Date.parse(
          second.created_at
        )

      if (
        createdDifference !== 0 &&
        !Number.isNaN(
          createdDifference
        )
      ) {
        return createdDifference
      }

      return first.id.localeCompare(
        second.id
      )
    }
  )
}

/* =========================================================
 * Display helpers
 * ======================================================= */

function formatDuration(
  durationSeconds: number
): string {
  const totalSeconds =
    Math.max(
      0,
      Math.round(
        durationSeconds
      )
    )

  const minutes =
    Math.floor(
      totalSeconds / 60
    )

  const seconds =
    totalSeconds % 60

  return `${minutes}:${seconds
    .toString()
    .padStart(
      2,
      '0'
    )}`
}

/* =========================================================
 * Errors
 * ======================================================= */

function getErrorMessage(
  error: unknown
): string {
  if (
    error instanceof Error &&
    error.message
      .trim()
      .length > 0
  ) {
    return error.message
  }

  if (
    typeof error ===
      'object' &&
    error !== null &&
    'message' in error &&
    typeof (
      error as {
        message?: unknown
      }
    ).message === 'string'
  ) {
    const message =
      (
        error as {
          message: string
        }
      ).message.trim()

    if (message) {
      return message
    }
  }

  return 'The collection media could not be updated. Please try again.'
}