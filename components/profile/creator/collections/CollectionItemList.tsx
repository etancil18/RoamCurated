'use client'

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import Link from 'next/link'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Ellipsis,
  ExternalLink,
  FolderOpen,
  GripVertical,
  ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Route,
  Trash2,
} from 'lucide-react'

/* =========================================================
 * Public contracts
 * ======================================================= */

export type CollectionItemType =
  | 'venue'
  | 'venue_submission'
  | 'property'
  | 'flow'
  | 'snapshot'
  | 'custom'

export type CollectionItemListItem = {
  id: string
  collection_id: string
  item_type: CollectionItemType
  item_id: string | null
  title: string
  subtitle: string | null
  description: string | null
  image_url: string | null
  href: string | null
  city: string | null
  sort_order: number
  created_at: string
  updated_at: string | null
}

export type CollectionItemMutationFailure = {
  success: false
  error: string
}

export type CollectionItemMutationSuccess = {
  success: true
}

export type CollectionItemMutationResult =
  | CollectionItemMutationSuccess
  | CollectionItemMutationFailure

export type CollectionItemRemoveInput = {
  collectionId: string
  collectionItemId: string
}

export type CollectionItemsReorderInput = {
  collectionId: string
  collectionItemIds: string[]
}

export type CollectionItemListProps = {
  /**
   * Collection that owns every supplied item.
   */
  collectionId: string

  /**
   * Owner-scoped collection-item projection loaded by the
   * server page.
   */
  initialItems:
    readonly CollectionItemListItem[]

  /**
   * Optional section title.
   */
  title?: string

  /**
   * Optional supporting description.
   */
  description?: string

  /**
   * Controls whether the section heading is rendered.
   */
  showHeading?: boolean

  /**
   * Controls whether management actions are displayed.
   *
   * Reorder and remove buttons are rendered only when their
   * respective action functions are also supplied.
   */
  editable?: boolean

  /**
   * Optional destination for adding collection items.
   *
   * Example:
   * `/profile/creator/collections/[collectionId]/items/new`
   */
  addItemHref?: string | null

  /**
   * Owner-scoped server action used to remove one item.
   */
  removeItemAction?: (
    input: CollectionItemRemoveInput
  ) => Promise<CollectionItemMutationResult>

  /**
   * Owner-scoped server action used to persist the complete
   * ordered list of collection-item IDs.
   */
  reorderItemsAction?: (
    input: CollectionItemsReorderInput
  ) => Promise<CollectionItemMutationResult>

  /**
   * Optional callback after a successful removal.
   */
  onItemRemoved?: (
    collectionItemId: string
  ) => void

  /**
   * Optional callback after a successful reorder.
   */
  onItemsReordered?: (
    collectionItemIds: string[]
  ) => void

  /**
   * Optional wrapper classes.
   */
  className?: string
}

/* =========================================================
 * Internal state
 * ======================================================= */

type PendingOperationType =
  | 'remove'
  | 'reorder'

type PendingOperation =
  | {
      type: PendingOperationType
      itemId: string
    }
  | null

type Feedback =
  | {
      type: 'success' | 'error'
      message: string
    }
  | null

type ActiveDrag = {
  pointerId: number
  itemId: string
}

type DragPresentation = {
  itemId: string
  targetItemId: string | null
} | null

/* =========================================================
 * Collection editor presentation
 * ======================================================= */

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-300 transition hover:border-neutral-500 hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40'

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-black'

const POSITION_SELECT_CLASS =
  'min-h-10 min-w-0 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-sm text-neutral-200 outline-none transition focus:border-neutral-400 focus:ring-2 focus:ring-white/10 disabled:cursor-not-allowed disabled:opacity-40'

/* =========================================================
 * Main component
 * ======================================================= */

export default function CollectionItemList(
  props: CollectionItemListProps
) {
  const normalizedCollectionId =
    normalizeIdentifier(
      props.collectionId
    )

  if (!normalizedCollectionId) {
    return (
      <InvalidCollectionState
        className={
          props.className ?? ''
        }
      />
    )
  }

  /*
   * Establish an independent list session whenever the
   * parent Collection changes.
   *
   * Optimistic item state and pending drag state must not
   * carry into another Collection.
   */
  return (
    <CollectionItemListSession
      key={normalizedCollectionId}
      {...props}
      collectionId={
        normalizedCollectionId
      }
    />
  )
}

/* =========================================================
 * Collection-specific list session
 * ======================================================= */

function CollectionItemListSession({
  collectionId,
  initialItems,
  title = 'Collection items',
  description,
  showHeading = true,
  editable = true,
  addItemHref,
  removeItemAction,
  reorderItemsAction,
  onItemRemoved,
  onItemsReordered,
  className = '',
}: CollectionItemListProps) {
  const headingId = useId()

  const listRef =
    useRef<HTMLOListElement | null>(
      null
    )

  const mutationLockRef =
    useRef(false)

  const activeDragRef =
    useRef<ActiveDrag | null>(
      null
    )

  const normalizedCollectionId =
    normalizeIdentifier(collectionId)

  const normalizedInitialItems =
    useMemo(
      () =>
        normalizeCollectionItems({
          items: initialItems,

          collectionId:
            normalizedCollectionId,
        }),

      [
        initialItems,
        normalizedCollectionId,
      ]
    )

  /*
   * Compare normalized server snapshots by content.
   *
   * A parent component may re-render without changing
   * its authoritative Collection-item data.
   */
  const normalizedSnapshotKey =
    useMemo(
      () =>
        JSON.stringify(
          normalizedInitialItems
        ),

      [normalizedInitialItems]
    )

  const authoritativeSnapshotRef =
    useRef({
      key: normalizedSnapshotKey,

      items:
        normalizedInitialItems,
    })

  const [
    items,
    setItems,
  ] = useState<
    CollectionItemListItem[]
  >(normalizedInitialItems)

  const [
    pendingOperation,
    setPendingOperation,
  ] = useState<PendingOperation>(
    null
  )

  const [
    feedback,
    setFeedback,
  ] = useState<Feedback>(
    null
  )

  const [
    reorderMode,
    setReorderMode,
  ] = useState(false)

  const [
    dragPresentation,
    setDragPresentation,
  ] = useState<DragPresentation>(
    null
  )

  /*
   * Reconcile authoritative server data.
   *
   * This preserves the existing prop synchronization
   * behavior while avoiding unnecessary replacement of
   * optimistic state on unrelated parent re-renders.
   */
  useEffect(() => {
    if (
      authoritativeSnapshotRef
        .current.key ===
      normalizedSnapshotKey
    ) {
      return
    }

    authoritativeSnapshotRef.current =
      {
        key: normalizedSnapshotKey,

        items:
          normalizedInitialItems,
      }

    activeDragRef.current =
      null

    setDragPresentation(null)

    setItems(
      normalizedInitialItems
    )
  }, [
    normalizedInitialItems,
    normalizedSnapshotKey,
  ])

  const normalizedAddItemHref =
    normalizeInternalHref(
      addItemHref
    )

  const canRemove =
    editable &&
    typeof removeItemAction ===
      'function'

  /*
   * Reordering submits the complete presentation-item
   * ID set.
   *
   * If normalization excluded an invalid or duplicate
   * supplied record, do not submit a potentially
   * incomplete ordering request.
   */
  const hasCompleteItemProjection =
    normalizedInitialItems.length ===
    initialItems.length

  const supportsReordering =
    typeof reorderItemsAction ===
      'function'

  const canReorder =
    editable &&
    supportsReordering &&
    hasCompleteItemProjection &&
    items.length > 1

  const isBusy =
    pendingOperation !== null

  const showReorderControls =
    reorderMode &&
    canReorder

  /*
   * An active pointer interaction must not survive a
   * change that makes ordering unavailable.
   *
   * Keep reorder-mode preference intact during temporary
   * workspace-level mutation locks.
   */
  useEffect(() => {
    if (
      !canReorder ||
      isBusy ||
      !reorderMode
    ) {
      activeDragRef.current =
        null

      setDragPresentation(null)
    }
  }, [
    canReorder,
    isBusy,
    reorderMode,
  ])

  useEffect(() => {
    if (items.length < 2) {
      setReorderMode(false)

      activeDragRef.current =
        null

      setDragPresentation(null)
    }
  }, [items.length])

  /* =======================================================
   * Mutation coordination
   * ===================================================== */

  function beginMutation(
    operation: Exclude<
      PendingOperation,
      null
    >
  ): boolean {
    if (
      mutationLockRef.current ||
      isBusy
    ) {
      return false
    }

    mutationLockRef.current =
      true

    activeDragRef.current =
      null

    setDragPresentation(null)

    setFeedback(null)

    setPendingOperation(
      operation
    )

    return true
  }

  function finishMutation() {
    mutationLockRef.current =
      false

    setPendingOperation(
      null
    )
  }

  /**
   * Restore optimistic state only when no newer
   * authoritative Collection-item snapshot has arrived.
   */
  function restoreItemsAfterFailure(
    previousItems: CollectionItemListItem[],

    startingSnapshotKey: string
  ) {
    const latestSnapshot =
      authoritativeSnapshotRef.current

    setItems(
      latestSnapshot.key ===
        startingSnapshotKey
        ? previousItems
        : latestSnapshot.items
    )
  }

  /* =======================================================
   * Reorder mode
   * ===================================================== */

  function toggleReorderMode() {
    if (!canReorder || isBusy) {
      return
    }

    activeDragRef.current =
      null

    setDragPresentation(null)

    setFeedback(null)

    setReorderMode(
      (current) => !current
    )
  }

  /* =======================================================
   * Persist Collection-item order
   * ===================================================== */

  async function moveItemToIndex({
    itemId,
    targetIndex,
  }: {
    itemId: string
    targetIndex: number
  }) {
    if (
      !canReorder ||
      !normalizedCollectionId ||
      !reorderItemsAction ||
      isBusy ||
      mutationLockRef.current ||
      !Number.isInteger(
        targetIndex
      )
    ) {
      return
    }

    const currentIndex =
      items.findIndex(
        (item) =>
          item.id === itemId
      )

    if (
      currentIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= items.length ||
      currentIndex === targetIndex
    ) {
      return
    }

    const previousItems = [
      ...items,
    ]

    const nextItems = [
      ...items,
    ]

    const [movedItem] =
      nextItems.splice(
        currentIndex,
        1
      )

    if (!movedItem) {
      return
    }

    nextItems.splice(
      targetIndex,
      0,
      movedItem
    )

    const normalizedNextItems =
      nextItems.map(
        (item, index) => ({
          ...item,

          sort_order:
            index,
        })
      )

    /*
     * These IDs remain creator_collection_items.id values.
     *
     * Source venue IDs and suggestion IDs are never used
     * as substitutes for presentation-item IDs.
     */
    const collectionItemIds =
      normalizedNextItems.map(
        (item) => item.id
      )

    const startingSnapshotKey =
      authoritativeSnapshotRef
        .current.key

    if (
      !beginMutation({
        type: 'reorder',
        itemId,
      })
    ) {
      return
    }

    setItems(
      normalizedNextItems
    )

    try {
      const result =
        await reorderItemsAction({
          collectionId:
            normalizedCollectionId,

          collectionItemIds,
        })

      if (
        result.success === false
      ) {
        restoreItemsAfterFailure(
          previousItems,
          startingSnapshotKey
        )

        setFeedback({
          type: 'error',

          message:
            normalizeFeedbackMessage(
              result.error
            ) ??
            'The collection-item order could not be saved.',
        })

        return
      }

      setFeedback({
        type: 'success',

        message:
          `${movedItem.title} moved to position ${targetIndex + 1}.`,
      })

      /*
       * A presentation callback is not part of the
       * persisted server mutation.
       *
       * A callback failure must not roll back a
       * successfully saved Collection-item order.
       */
      try {
        onItemsReordered?.(
          collectionItemIds
        )
      } catch (callbackError) {
        console.error(
          '[CollectionItemList] Reorder callback failed:',
          callbackError
        )
      }
    } catch (error) {
      console.error(
        '[CollectionItemList] Reorder failed:',
        error
      )

      restoreItemsAfterFailure(
        previousItems,
        startingSnapshotKey
      )

      setFeedback({
        type: 'error',

        message:
          'The collection-item order could not be verified. Refresh the page before trying again.',
      })
    } finally {
      finishMutation()
    }
  }

  /**
   * Accessible incremental ordering.
   *
   * Retain the original move-up and move-down
   * interaction independently of pointer dragging.
   */
  function handleMove({
    itemId,
    direction,
  }: {
    itemId: string
    direction: 'up' | 'down'
  }) {
    const currentIndex =
      items.findIndex(
        (item) =>
          item.id === itemId
      )

    if (currentIndex < 0) {
      return
    }

    const targetIndex =
      direction === 'up'
        ? currentIndex - 1
        : currentIndex + 1

    void moveItemToIndex({
      itemId,
      targetIndex,
    })
  }

  /* =======================================================
   * Pointer-based direct reordering
   *
   * Pointer events support mouse, touch and pen input
   * without requiring an additional drag-and-drop library.
   *
   * Dragging only updates transient presentation state.
   * The complete order is persisted once on release.
   * ===================================================== */

  function resolvePointerTarget(
    clientX: number,
    clientY: number
  ): string | null {
    const list =
      listRef.current

    if (!list) {
      return null
    }

    const target =
      document.elementFromPoint(
        clientX,
        clientY
      )

    const targetItem =
      target?.closest<HTMLElement>(
        '[data-collection-item-id]'
      )

    if (
      !targetItem ||
      !list.contains(
        targetItem
      )
    ) {
      return null
    }

    const targetItemId =
      targetItem.dataset
        .collectionItemId

    if (
      !targetItemId ||
      !items.some(
        (item) =>
          item.id ===
          targetItemId
      )
    ) {
      return null
    }

    return targetItemId
  }

  function handleDragStart(
    event: PointerEvent<HTMLSpanElement>,

    itemId: string
  ) {
    if (
      !showReorderControls ||
      isBusy ||
      mutationLockRef.current ||
      activeDragRef.current ||
      !event.isPrimary
    ) {
      return
    }

    if (
      event.pointerType === 'mouse' &&
      event.button !== 0
    ) {
      return
    }

    if (
      !items.some(
        (item) =>
          item.id === itemId
      )
    ) {
      return
    }

    event.preventDefault()

    try {
      event.currentTarget.setPointerCapture(
        event.pointerId
      )
    } catch {
      return
    }

    activeDragRef.current = {
      pointerId:
        event.pointerId,

      itemId,
    }

    setDragPresentation({
      itemId,

      targetItemId:
        itemId,
    })

    setFeedback(null)
  }

  function handleDragMove(
    event: PointerEvent<HTMLSpanElement>
  ) {
    const activeDrag =
      activeDragRef.current

    if (
      !activeDrag ||
      activeDrag.pointerId !==
        event.pointerId
    ) {
      return
    }

    if (
      !showReorderControls ||
      isBusy
    ) {
      activeDragRef.current =
        null

      setDragPresentation(null)

      return
    }

    const targetItemId =
      resolvePointerTarget(
        event.clientX,
        event.clientY
      )

    setDragPresentation(
      (current) => {
        if (
          current &&
          current.itemId ===
            activeDrag.itemId &&
          current.targetItemId ===
            targetItemId
        ) {
          return current
        }

        return {
          itemId:
            activeDrag.itemId,

          targetItemId,
        }
      }
    )
  }

  function handleDragEnd(
    event: PointerEvent<HTMLSpanElement>
  ) {
    const activeDrag =
      activeDragRef.current

    if (
      !activeDrag ||
      activeDrag.pointerId !==
        event.pointerId
    ) {
      return
    }

    activeDragRef.current =
      null

    setDragPresentation(
      null
    )

    if (
      event.currentTarget.hasPointerCapture(
        event.pointerId
      )
    ) {
      event.currentTarget.releasePointerCapture(
        event.pointerId
      )
    }

    if (
      !showReorderControls ||
      isBusy
    ) {
      return
    }

    const targetItemId =
      resolvePointerTarget(
        event.clientX,
        event.clientY
      )

    if (
      !targetItemId ||
      targetItemId ===
        activeDrag.itemId
    ) {
      return
    }

    const targetIndex =
      items.findIndex(
        (item) =>
          item.id ===
          targetItemId
      )

    if (targetIndex < 0) {
      return
    }

    void moveItemToIndex({
      itemId:
        activeDrag.itemId,

      targetIndex,
    })
  }

  function handleDragCancel(
    event: PointerEvent<HTMLSpanElement>
  ) {
    const activeDrag =
      activeDragRef.current

    if (
      !activeDrag ||
      activeDrag.pointerId !==
        event.pointerId
    ) {
      return
    }

    activeDragRef.current =
      null

    setDragPresentation(
      null
    )
  }

  /* =======================================================
   * Remove Collection item
   * ===================================================== */

  async function handleRemove(
    item: CollectionItemListItem
  ) {
    if (
      !canRemove ||
      !removeItemAction ||
      !normalizedCollectionId ||
      isBusy ||
      mutationLockRef.current ||
      item.item_type === 'venue_submission'
    ) {
      return
    }

    if (
      !items.some(
        (candidate) =>
          candidate.id === item.id
      )
    ) {
      return
    }

    const confirmed =
      window.confirm(
        `Remove "${item.title}" from this collection? The underlying ${getItemTypeLabel(
          item.item_type
        ).toLowerCase()} will not be deleted.`
      )

    if (!confirmed) {
      return
    }

    const previousItems = [
      ...items,
    ]

    const nextItems =
      items
        .filter(
          (candidate) =>
            candidate.id !==
            item.id
        )
        .map(
          (
            candidate,
            index
          ) => ({
            ...candidate,

            sort_order:
              index,
          })
        )

    const startingSnapshotKey =
      authoritativeSnapshotRef
        .current.key

    if (
      !beginMutation({
        type: 'remove',

        itemId:
          item.id,
      })
    ) {
      return
    }

    setItems(nextItems)

    try {
      const result =
        await removeItemAction({
          collectionId:
            normalizedCollectionId,

          collectionItemId:
            item.id,
        })

      if (
        result.success === false
      ) {
        restoreItemsAfterFailure(
          previousItems,
          startingSnapshotKey
        )

        setFeedback({
          type: 'error',

          message:
            normalizeFeedbackMessage(
              result.error
            ) ??
            'The item could not be removed from the collection.',
        })

        return
      }

      setFeedback({
        type: 'success',

        message:
          `${item.title} removed from the Collection.`,
      })

      try {
        onItemRemoved?.(
          item.id
        )
      } catch (callbackError) {
        console.error(
          '[CollectionItemList] Removal callback failed:',
          callbackError
        )
      }
    } catch (error) {
      console.error(
        '[CollectionItemList] Removal failed:',
        error
      )

      restoreItemsAfterFailure(
        previousItems,
        startingSnapshotKey
      )

      setFeedback({
        type: 'error',

        message:
          'The item removal could not be verified. Refresh the page before trying again.',
      })
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Presentation
   * ===================================================== */

  if (!normalizedCollectionId) {
    return (
      <InvalidCollectionState
        className={className}
      />
    )
  }

  return (
    <section
      aria-labelledby={
        showHeading
          ? headingId
          : undefined
      }
      aria-label={
        showHeading
          ? undefined
          : 'Collection items'
      }
      className={[
        'w-full min-w-0',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showHeading ? (
        <CollectionItemsHeading
          headingId={headingId}
          title={title}
          description={
            description
          }
          itemCount={
            items.length
          }
          addItemHref={
            editable
              ? normalizedAddItemHref
              : null
          }
        />
      ) : null}

      {supportsReordering &&
      editable &&
      items.length > 1 ? (
        <div
          className={[
            'flex flex-wrap items-center justify-between gap-3',

            showHeading
              ? 'mt-4'
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {showReorderControls ? (
            <p className="max-w-[280px] text-xs leading-5 text-neutral-400">
              Drag an item or choose
              its position.
            </p>
          ) : (
            <span />
          )}

          <button
            type="button"
            aria-pressed={
              reorderMode
            }
            disabled={
              isBusy ||
              !canReorder
            }
            onClick={
              toggleReorderMode
            }
            className={
              SECONDARY_BUTTON_CLASS
            }
          >
            {reorderMode ? (
              <>
                <Check
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                Done
              </>
            ) : (
              <>
                <GripVertical
                  aria-hidden="true"
                  className="h-4 w-4"
                />

                Reorder
              </>
            )}
          </button>
        </div>
      ) : null}

      {editable &&
      supportsReordering &&
      !hasCompleteItemProjection ? (
        <div
          role="status"
          className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] px-3 py-3 text-xs leading-5 text-amber-200"
        >
          Some Collection items could
          not be verified. Refresh the
          Collection before changing
          their order.
        </div>
      ) : null}

      {pendingOperation ? (
        <div
          role="status"
          className="mt-3 flex items-center gap-2 text-xs leading-5 text-neutral-400"
        >
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin"
          />

          {
            pendingOperation.type ===
            'remove'
              ? 'Removing item...'
              : 'Saving order...'
          }
        </div>
      ) : null}

      {feedback ? (
        <CollectionItemFeedback
          feedback={feedback}
          className={
            'mt-3'
          }
        />
      ) : null}

      {items.length === 0 ? (
        <CollectionItemsEmptyState
          addItemHref={
            editable
              ? normalizedAddItemHref
              : null
          }
          className={
            showHeading ||
            feedback
              ? 'mt-4'
              : ''
          }
        />
      ) : (
        <ol
          ref={listRef}
          aria-label="Items in this creator collection"
          aria-busy={isBusy}
          className={[
            'divide-y divide-neutral-800/80',

            showHeading ||
            feedback ||
            supportsReordering
              ? 'mt-3'
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {items.map(
            (
              item,
              index
            ) => {
              const itemPending =
                pendingOperation
                  ?.itemId ===
                item.id

              const isDraggedItem =
                dragPresentation
                  ?.itemId ===
                item.id

              const isDropTarget =
                Boolean(
                  dragPresentation &&
                  dragPresentation
                    .itemId !==
                    item.id &&
                  dragPresentation
                    .targetItemId ===
                    item.id
                )

              return (
                <li
                  key={item.id}
                  data-collection-item-id={
                    item.id
                  }
                  className={[
                    'relative min-w-0 rounded-lg transition-colors',

                    isDraggedItem
                      ? 'opacity-50'
                      : '',

                    isDropTarget
                      ? 'bg-white/[0.06] ring-1 ring-inset ring-white/40'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <CollectionItemCard
                    item={item}
                    position={
                      index + 1
                    }
                    itemCount={
                      items.length
                    }
                    reorderMode={
                      showReorderControls
                    }
                    canMoveUp={
                      canReorder &&
                      index > 0
                    }
                    canMoveDown={
                      canReorder &&
                      index <
                        items.length - 1
                    }
                    canRemove={
                      canRemove
                    }
                    disabled={
                      isBusy ||
                      dragPresentation !== null
                    }
                    pending={
                      itemPending
                    }
                    onMoveUp={() =>
                      handleMove({
                        itemId:
                          item.id,

                        direction:
                          'up',
                      })
                    }
                    onMoveDown={() =>
                      handleMove({
                        itemId:
                          item.id,

                        direction:
                          'down',
                      })
                    }
                    onMoveToPosition={(
                      position
                    ) =>
                      void moveItemToIndex({
                        itemId:
                          item.id,

                        targetIndex:
                          position - 1,
                      })
                    }
                    onRemove={() =>
                      void handleRemove(
                        item
                      )
                    }
                    onDragStart={(
                      event
                    ) =>
                      handleDragStart(
                        event,
                        item.id
                      )
                    }
                    onDragMove={
                      handleDragMove
                    }
                    onDragEnd={
                      handleDragEnd
                    }
                    onDragCancel={
                      handleDragCancel
                    }
                  />
                </li>
              )
            }
          )}
        </ol>
      )}

      {!showHeading &&
      editable &&
      normalizedAddItemHref &&
      items.length > 0 ? (
        <div className="mt-4">
          <AddCollectionItemLink
            href={
              normalizedAddItemHref
            }
          />
        </div>
      ) : null}
    </section>
  )
}

/* =========================================================
 * Heading
 * ======================================================= */

function CollectionItemsHeading({
  headingId,
  title,
  description,
  itemCount,
  addItemHref,
}: {
  headingId: string
  title: string
  description?: string
  itemCount: number
  addItemHref: string | null
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h2
          id={headingId}
          className="break-words text-lg font-semibold tracking-tight text-white"
        >
          {title}
        </h2>

        <p className="mt-1 text-xs text-neutral-400">
          {itemCount.toLocaleString()}
          {' '}
          {
            itemCount === 1
              ? 'item'
              : 'items'
          }
        </p>

        {description?.trim() ? (
          <p className="mt-2 max-w-lg break-words text-sm leading-6 text-neutral-400">
            {description}
          </p>
        ) : null}
      </div>

      {addItemHref ? (
        <AddCollectionItemLink
          href={addItemHref}
        />
      ) : null}
    </div>
  )
}

function AddCollectionItemLink({
  href,
}: {
  href: string
}) {
  return (
    <Link
      href={href}
      className={
        PRIMARY_BUTTON_CLASS
      }
    >
      <Plus
        aria-hidden="true"
        className="h-4 w-4"
      />

      Add items
    </Link>
  )
}

/* =========================================================
 * Compact Collection item
 * ======================================================= */

function CollectionItemCard({
  item,
  position,
  itemCount,
  reorderMode,
  canMoveUp,
  canMoveDown,
  canRemove,
  disabled,
  pending,
  onMoveUp,
  onMoveDown,
  onMoveToPosition,
  onRemove,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
}: {
  item: CollectionItemListItem
  position: number
  itemCount: number
  reorderMode: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  canRemove: boolean
  disabled: boolean
  pending: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onMoveToPosition: (
    position: number
  ) => void
  onRemove: () => void
  onDragStart: (
    event: PointerEvent<HTMLSpanElement>
  ) => void
  onDragMove: (
    event: PointerEvent<HTMLSpanElement>
  ) => void
  onDragEnd: (
    event: PointerEvent<HTMLSpanElement>
  ) => void
  onDragCancel: (
    event: PointerEvent<HTMLSpanElement>
  ) => void
}) {
  const internalHref =
    item.item_type === 'venue_submission'
      ? null
      : normalizeInternalHref(
          item.href
        )

  const externalHref =
    item.item_type === 'venue_submission'
      ? null
      : internalHref
        ? null
        : normalizeExternalHref(
            item.href
          )

  const removable =
    canRemove &&
    item.item_type !==
      'venue_submission'

  const hasContextualContent =
    Boolean(
      item.description ||
      internalHref ||
      externalHref ||
      removable
    )

  const metadata =
    Array.from(
      new Set(
        [
          item.item_type !== 'venue'
            ? getItemTypeLabel(
                item.item_type
              )
            : null,

          item.subtitle,

          item.city,
        ].filter(
          (
            value
          ): value is string =>
            typeof value === 'string' &&
            value.trim().length > 0
        )
      )
    ).join(' · ')

  return (
    <article
      className={[
        'relative w-full min-w-0 py-3 sm:py-4',

        pending
          ? 'opacity-75'
          : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        {reorderMode ? (
          <span
            aria-hidden="true"
            title="Drag to reorder"
            onPointerDown={
              onDragStart
            }
            onPointerMove={
              onDragMove
            }
            onPointerUp={
              onDragEnd
            }
            onPointerCancel={
              onDragCancel
            }
            onLostPointerCapture={
              onDragCancel
            }
            className="flex h-12 w-10 shrink-0 touch-none select-none items-center justify-center rounded-lg text-neutral-500 transition hover:bg-white/[0.05] hover:text-white active:cursor-grabbing sm:w-11 sm:cursor-grab"
          >
            <GripVertical
              aria-hidden="true"
              className="h-5 w-5"
            />
          </span>
        ) : null}

        <CollectionItemImage
          item={item}
        />

        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold leading-5 tracking-tight text-white sm:text-base">
            {item.title}
          </h3>

          {metadata ? (
            <p className="mt-1 break-words text-xs leading-5 text-neutral-400">
              {metadata}
            </p>
          ) : null}

          {reorderMode ? (
            <p className="mt-1 text-xs tabular-nums text-neutral-500">
              Position {position}
            </p>
          ) : null}

          {pending ? (
            <p
              role="status"
              className="mt-1 flex items-center gap-1.5 text-xs text-neutral-400"
            >
              <Loader2
                aria-hidden="true"
                className="h-3 w-3 animate-spin"
              />

              Updating
            </p>
          ) : null}
        </div>

        {reorderMode ? (
          <div className="flex shrink-0 items-center gap-1">
            <ItemIconButton
              label={
                `Move ${item.title} up`
              }
              disabled={
                disabled ||
                !canMoveUp
              }
              onClick={
                onMoveUp
              }
            >
              <ArrowUp
                aria-hidden="true"
                className="h-4 w-4"
              />
            </ItemIconButton>

            <ItemIconButton
              label={
                `Move ${item.title} down`
              }
              disabled={
                disabled ||
                !canMoveDown
              }
              onClick={
                onMoveDown
              }
            >
              <ArrowDown
                aria-hidden="true"
                className="h-4 w-4"
              />
            </ItemIconButton>
          </div>
        ) : null}
      </div>

      {/* ================================================
          Accessible direct positioning
          ================================================ */}

      {reorderMode ? (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <label
            className="flex items-center gap-2"
          >
            <span className="text-xs font-medium text-neutral-400">
              Move to
            </span>

            <select
              aria-label={
                `Move ${item.title} to position`
              }
              value={
                position
              }
              disabled={
                disabled ||
                pending
              }
              onChange={(
                event
              ) => {
                const nextPosition =
                  Number(
                    event.target.value
                  )

                if (
                  Number.isInteger(
                    nextPosition
                  ) &&
                  nextPosition >= 1 &&
                  nextPosition <= itemCount &&
                  nextPosition !== position
                ) {
                  onMoveToPosition(
                    nextPosition
                  )
                }
              }}
              className={
                POSITION_SELECT_CLASS
              }
            >
              {Array.from(
                {
                  length:
                    itemCount,
                },

                (_, index) => (
                  <option
                    key={
                      index + 1
                    }
                    value={
                      index + 1
                    }
                  >
                    {
                      index + 1
                    }
                  </option>
                )
              )}
            </select>
          </label>
        </div>
      ) : null}

      {/* ================================================
          Contextual item actions
          ================================================ */}

      {!reorderMode &&
      hasContextualContent ? (
        <details className="group mt-1 min-w-0">
          <summary
            aria-label={
              `Details and actions for ${item.title}`
            }
            className="ml-auto flex min-h-10 w-fit cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-xs font-medium text-neutral-400 transition hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-webkit-details-marker]:hidden"
          >
            <Ellipsis
              aria-hidden="true"
              className="h-5 w-5"
            />

            <span>
              More
            </span>

            <ChevronDown
              aria-hidden="true"
              className="h-3 w-3 transition-transform group-open:rotate-180"
            />
          </summary>

          <div className="mt-2 space-y-4 rounded-xl border border-neutral-800 bg-neutral-950 p-3 sm:p-4">
            {item.description ? (
              <p className="whitespace-pre-wrap break-words text-sm leading-6 text-neutral-300">
                {item.description}
              </p>
            ) : null}

            {(internalHref ||
              externalHref ||
              removable) ? (
                <div className="flex flex-wrap items-center gap-2">
                  {internalHref ? (
                    <Link
                      href={
                        internalHref
                      }
                      aria-label={
                        `Open ${item.title}`
                      }
                      className={
                        SECONDARY_BUTTON_CLASS
                      }
                    >
                      View item

                      <ArrowRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />
                    </Link>
                  ) : externalHref ? (
                    <a
                      href={
                        externalHref
                      }
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      aria-label={
                        `Open ${item.title} in a new tab`
                      }
                      className={
                        SECONDARY_BUTTON_CLASS
                      }
                    >
                      View item

                      <ExternalLink
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />
                    </a>
                  ) : null}

                  {removable ? (
                    <button
                      type="button"
                      disabled={
                        disabled ||
                        pending
                      }
                      onClick={
                        onRemove
                      }
                      aria-label={
                        `Remove ${item.title} from Collection`
                      }
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2
                        aria-hidden="true"
                        className="h-3.5 w-3.5"
                      />

                      Remove
                    </button>
                  ) : null}
                </div>
              ) : null}
          </div>
        </details>
      ) : null}
    </article>
  )
}

/* =========================================================
 * Item image
 * ======================================================= */

function CollectionItemImage({
  item,
}: {
  item: CollectionItemListItem
}) {
  /*
   * Reset image-failure state whenever an authoritative
   * refresh supplies a different image.
   */
  return (
    <CollectionItemImageSource
      key={
        item.image_url ??
        'no-image'
      }
      imageUrl={
        item.image_url
      }
      itemType={
        item.item_type
      }
    />
  )
}

function CollectionItemImageSource({
  imageUrl,
  itemType,
}: {
  imageUrl: string | null
  itemType: CollectionItemType
}) {
  const [
    failed,
    setFailed,
  ] = useState(false)

  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-neutral-800/80 bg-neutral-900 sm:h-20 sm:w-20">
      {imageUrl &&
      !failed ? (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() =>
            setFailed(true)
          }
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-neutral-900">
          <ItemTypeIcon
            itemType={
              itemType
            }
            className="h-5 w-5 text-neutral-600 sm:h-6 sm:w-6"
          />
        </div>
      )}
    </div>
  )
}

/* =========================================================
 * Item types
 * ======================================================= */

function ItemTypeIcon({
  itemType,
  className,
}: {
  itemType: CollectionItemType
  className: string
}) {
  switch (itemType) {
    case 'venue':
      return (
        <Building2
          aria-hidden="true"
          className={className}
        />
      )

    case 'venue_submission':
      return (
        <MapPin
          aria-hidden="true"
          className={className}
        />
      )

    case 'property':
      return (
        <MapPin
          aria-hidden="true"
          className={className}
        />
      )

    case 'flow':
      return (
        <Route
          aria-hidden="true"
          className={className}
        />
      )

    case 'snapshot':
      return (
        <ImageIcon
          aria-hidden="true"
          className={className}
        />
      )

    case 'custom':
      return (
        <CalendarDays
          aria-hidden="true"
          className={className}
        />
      )
  }
}

function getItemTypeLabel(
  itemType: CollectionItemType
): string {
  switch (itemType) {
    case 'venue':
      return 'Venue'

    case 'venue_submission':
      return 'Suggested place'

    case 'property':
      return 'Property'

    case 'flow':
      return 'Flow'

    case 'snapshot':
      return 'Snapshot'

    case 'custom':
      return 'Custom'
  }
}

/* =========================================================
 * Buttons
 * ======================================================= */

function ItemIconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={[
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition',

        'hover:bg-neutral-900 hover:text-white',

        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',

        'disabled:cursor-not-allowed disabled:opacity-25',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

/* =========================================================
 * Feedback and empty states
 * ======================================================= */

function CollectionItemFeedback({
  feedback,
  className = '',
}: {
  feedback: Exclude<
    Feedback,
    null
  >
  className?: string
}) {
  const isError =
    feedback.type === 'error'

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
        'flex items-start gap-2 rounded-xl border px-3.5 py-3 text-xs leading-5',

        isError
          ? 'border-red-500/25 bg-red-500/[0.06] text-red-300'

          : 'border-emerald-500/20 bg-emerald-500/[0.05] text-emerald-200',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {!isError ? (
        <Check
          aria-hidden="true"
          className="mt-0.5 h-3.5 w-3.5 shrink-0"
        />
      ) : null}

      <p className="min-w-0 break-words">
        {feedback.message}
      </p>
    </div>
  )
}

function CollectionItemsEmptyState({
  addItemHref,
  className = '',
}: {
  addItemHref: string | null
  className?: string
}) {
  return (
    <div
      className={[
        'rounded-2xl border border-dashed border-neutral-800 bg-neutral-950/50 px-5 py-8 text-center',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-neutral-900 text-neutral-400">
        <FolderOpen
          aria-hidden="true"
          className="h-5 w-5"
        />
      </span>

      <h3 className="mt-4 text-sm font-semibold text-white">
        Nothing here yet
      </h3>

      <p className="mx-auto mt-2 max-w-sm text-xs leading-6 text-neutral-400">
        Add the places and experiences
        that make this Collection yours.
      </p>

      {addItemHref ? (
        <div className="mt-4">
          <AddCollectionItemLink
            href={
              addItemHref
            }
          />
        </div>
      ) : null}
    </div>
  )
}

function InvalidCollectionState({
  className,
}: {
  className: string
}) {
  return (
    <section
      role="alert"
      className={[
        'w-full min-w-0 rounded-[1.75rem] border border-red-500/30 bg-red-500/10 p-5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <h2 className="text-base font-semibold text-red-100">
        Collection identifier missing
      </h2>

      <p className="mt-2 text-sm leading-6 text-red-200/75">
        Collection items cannot be managed
        without a valid parent collection
        identifier.
      </p>
    </section>
  )
}

/* =========================================================
 * Normalization
 * ======================================================= */

function normalizeCollectionItems({
  items,
  collectionId,
}: {
  items:
    readonly CollectionItemListItem[]
  collectionId: string | null
}): CollectionItemListItem[] {
  if (!collectionId) {
    return []
  }

  const byId =
    new Map<
      string,
      CollectionItemListItem
    >()

  for (const item of items) {
    const normalizedItem =
      normalizeCollectionItem({
        item,
        collectionId,
      })

    if (!normalizedItem) {
      continue
    }

    const existing =
      byId.get(
        normalizedItem.id
      )

    if (
      existing &&
      compareCollectionItems(
        existing,
        normalizedItem
      ) <= 0
    ) {
      continue
    }

    byId.set(
      normalizedItem.id,
      normalizedItem
    )
  }

  return [...byId.values()]
    .sort(compareCollectionItems)
    .map((item, index) => ({
      ...item,
      sort_order: index,
    }))
}

function normalizeCollectionItem({
  item,
  collectionId,
}: {
  item: CollectionItemListItem
  collectionId: string
}): CollectionItemListItem | null {
  if (
    !item ||
    typeof item !== 'object'
  ) {
    return null
  }

  const id =
    normalizeIdentifier(
      item.id
    )

  const normalizedCollectionId =
    normalizeIdentifier(
      item.collection_id
    )

  const title =
    normalizeRequiredText(
      item.title,
      240
    )

  const createdAt =
    normalizeIsoDate(
      item.created_at
    )

  if (
    !id ||
    normalizedCollectionId !==
      collectionId ||
    !title ||
    !createdAt ||
    !isCollectionItemType(
      item.item_type
    )
  ) {
    return null
  }

  return {
    id,

    collection_id:
      normalizedCollectionId,

    item_type:
      item.item_type,

    item_id:
      normalizeIdentifier(
        item.item_id
      ),

    title,

    subtitle:
      normalizeOptionalText(
        item.subtitle,
        240
      ),

    description:
      normalizeOptionalText(
        item.description,
        1_000
      ),

    image_url:
      normalizePublicImageUrl(
        item.image_url
      ),

    href:
      item.item_type === 'venue_submission'
        ? null
        : normalizeItemHref(
            item.href
          ),

    city:
      normalizeOptionalText(
        item.city,
        160
      ),

    sort_order:
      normalizeSortOrder(
        item.sort_order
      ),

    created_at:
      createdAt,

    updated_at:
      normalizeIsoDate(
        item.updated_at
      ),
  }
}

function compareCollectionItems(
  first: CollectionItemListItem,
  second: CollectionItemListItem
): number {
  if (
    first.sort_order !==
    second.sort_order
  ) {
    return (
      first.sort_order -
      second.sort_order
    )
  }

  const createdComparison =
    Date.parse(
      first.created_at
    ) -
    Date.parse(
      second.created_at
    )

  if (
    createdComparison !== 0
  ) {
    return createdComparison
  }

  return first.id.localeCompare(
    second.id
  )
}

/* =========================================================
 * Primitive helpers
 * ======================================================= */

function isCollectionItemType(
  value: unknown
): value is CollectionItemType {
  return (
    value === 'venue' ||
    value === 'venue_submission' ||
    value === 'property' ||
    value === 'flow' ||
    value === 'snapshot' ||
    value === 'custom'
  )
}

function normalizeIdentifier(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (
    !normalized ||
    normalized.length > 200
  ) {
    return null
  }

  return normalized
}

function normalizeRequiredText(
  value: unknown,
  maximumLength: number
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')

  if (
    !normalized ||
    normalized.length >
      maximumLength
  ) {
    return null
  }

  return normalized
}

function normalizeOptionalText(
  value: unknown,
  maximumLength: number
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')

  if (!normalized) {
    return null
  }

  return normalized.slice(
    0,
    maximumLength
  )
}

function normalizeSortOrder(
  value: unknown
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return Number.MAX_SAFE_INTEGER
  }

  return Math.max(
    0,
    Math.trunc(value)
  )
}

function normalizeIsoDate(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const timestamp =
    Date.parse(value)

  if (Number.isNaN(timestamp)) {
    return null
  }

  return new Date(
    timestamp
  ).toISOString()
}

function normalizePublicImageUrl(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (!normalized) {
    return null
  }

  // Support Roam's existing venue cover assets.
  if (
    /^\/?img\/venues\/[a-z0-9_-]+\.(?:jpg|jpeg|png|webp|avif|gif)$/i.test(
      normalized
    )
  ) {
    return normalized.startsWith('/')
      ? normalized
      : `/${normalized}`
  }

  try {
    const parsed =
      new URL(normalized)

    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:'
    ) {
      return null
    }

    if (
      parsed.username ||
      parsed.password ||
      !parsed.hostname ||
      isPrivateOrLocalHostname(
        parsed.hostname
      )
    ) {
      return null
    }

    parsed.hash = ''

    return parsed.toString()
  } catch {
    return null
  }
}

function normalizeItemHref(
  value: unknown
): string | null {
  return (
    normalizeInternalHref(
      value
    ) ??
    normalizeExternalHref(
      value
    )
  )
}

function normalizeInternalHref(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (
    !normalized ||
    !normalized.startsWith('/') ||
    normalized.startsWith('//') ||
    normalized.includes('\\') ||
    /[\r\n]/.test(normalized)
  ) {
    return null
  }

  return normalized
}

function normalizeExternalHref(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized =
    value.trim()

  if (!normalized) {
    return null
  }

  try {
    const parsed =
      new URL(normalized)

    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:'
    ) {
      return null
    }

    if (
      parsed.username ||
      parsed.password ||
      !parsed.hostname ||
      isPrivateOrLocalHostname(
        parsed.hostname
      )
    ) {
      return null
    }

    return parsed.toString()
  } catch {
    return null
  }
}

function isPrivateOrLocalHostname(
  hostname: string
): boolean {
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')

  if (
    !normalized ||
    normalized === 'localhost' ||
    normalized.endsWith(
      '.localhost'
    ) ||
    normalized.endsWith('.local')
  ) {
    return true
  }

  if (
    /^10\./.test(normalized) ||
    /^127\./.test(normalized) ||
    /^169\.254\./.test(
      normalized
    ) ||
    /^192\.168\./.test(
      normalized
    ) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(
      normalized
    )
  ) {
    return true
  }

  if (
    normalized === '::1' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80')
  ) {
    return true
  }

  return false
}

function normalizeFeedbackMessage(
  value: unknown
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 300)

  return normalized.length > 0
    ? normalized
    : null
}