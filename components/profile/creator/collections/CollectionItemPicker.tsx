'use client'

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'

import type {
  ReactNode,
} from 'react'

import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-react'

/* =========================================================
 * Missing-place suggestion integration
 * ======================================================= */

import SuggestMissingPlaceForm from './SuggestMissingPlaceForm'

import type {
  SuggestCreatorVenueResult,
} from '@/app/profile/creator/collections/suggestVenueAction'

/* =========================================================
 * Public contracts
 * ======================================================= */

export type CollectionItemPickerType =
  | 'venue'
  | 'property'
  | 'flow'
  | 'snapshot'
  | 'custom'

export type CollectionItemPickerCandidate = {
  /**
   * Stable identifier for the underlying source record.
   */
  id: string

  /**
   * Source type persisted with the collection item.
   */
  item_type: CollectionItemPickerType

  /**
   * Primary display title.
   */
  title: string

  /**
   * Optional supporting label.
   */
  subtitle?: string | null

  /**
   * Optional description.
   */
  description?: string | null

  /**
   * Optional public image URL.
   */
  image_url?: string | null

  /**
   * Optional city or location label.
   */
  city?: string | null

  /**
   * Optional internal or public destination.
   */
  href?: string | null

  /**
   * Optional search aliases not displayed in the UI.
   */
  search_terms?: readonly string[] | null

  /**
   * Optional source timestamp used for deterministic sorting.
   */
  created_at?: string | null
}

export type AddCollectionItemsInput = {
  collectionId: string

  items: Array<{
    itemType: CollectionItemPickerType
    itemId: string
  }>
}

export type AddCollectionItemsSuccess = {
  success: true

  /**
   * IDs of source items successfully added.
   */
  addedItemIds?: string[]
}

export type AddCollectionItemsFailure = {
  success: false
  error: string

  /**
   * Optional source IDs rejected by the server.
   */
  rejectedItemIds?: string[]
}

export type AddCollectionItemsResult =
  | AddCollectionItemsSuccess
  | AddCollectionItemsFailure

export type SearchCollectionItemsInput = {
  collectionId: string
  query: string
}

export type SearchCollectionItemsSuccess = {
  success: true

  data: {
    candidates:
      readonly CollectionItemPickerCandidate[]
  }
}

export type SearchCollectionItemsFailure = {
  success: false
  error: string

  fieldErrors?: Record<
    string,
    string[] | undefined
  >
}

export type SearchCollectionItemsResult =
  | SearchCollectionItemsSuccess
  | SearchCollectionItemsFailure

export type CollectionItemPickerProps = {
  /**
   * Parent collection receiving the selected items.
   */
  collectionId: string

  /**
   * Source IDs already present in the collection.
   *
   * These candidates remain unavailable for selection if the
   * server includes them in search results.
   */
  existingItemIds?: readonly string[]

  /**
   * Owner-scoped server action that performs final validation
   * and persistence.
   */
  addItemsAction: (
    input: AddCollectionItemsInput
  ) => Promise<AddCollectionItemsResult>

  /**
   * Owner-scoped server action that searches eligible items.
   */
  searchItemsAction: (
    input: SearchCollectionItemsInput
  ) => Promise<SearchCollectionItemsResult>

  /**
   * Optional picker heading.
   */
  title?: string

  /**
   * Optional supporting copy.
   */
  description?: string

  /**
   * Optional initial type filter.
   */
  initialType?:
    | CollectionItemPickerType
    | 'all'

  /**
   * Maximum number of items selectable in one submission.
   */
  selectionLimit?: number

  /**
   * Called after a successful addition.
   */
  onItemsAdded?: (
    addedItemIds: string[]
  ) => void

  /**
   * Optional cancel callback.
   */
  onCancel?: () => void

  /**
   * Optional submit-label override.
   */
  submitLabel?: string

  /**
   * Disables all picker interactions.
   */
  disabled?: boolean

  /**
   * City used for an in-collection missing-place
   * suggestion. The city is verified by the server.
   */
  suggestionCity?: string | null

  /**
   * Trusted server action for creating an editorial
   * suggested-place entry.
   *
   * This is independent of canonical venue search
   * and selection.
   */
  suggestPlaceAction?: (
    input: {
      collectionId: string | null
      venueName: string
      city: string
      address: string | null
      category: string | null
      websiteUrl: string | null
      instagramUrl: string | null
      creatorNote: string | null
    }
  ) => Promise<SuggestCreatorVenueResult>

  /**
   * Optional wrapper classes.
   */
  className?: string
}

/* =========================================================
 * Internal contracts
 * ======================================================= */

type Feedback =
  | {
      type:
        | 'success'
        | 'error'
        | 'info'

      message: string
    }
  | null

type SearchState =
  | {
      query: string
      status: 'loading'
    }
  | {
      query: string
      status: 'success'
      candidates:
        CollectionItemPickerCandidate[]
    }
  | {
      query: string
      status: 'error'
      message: string
    }
  | null

type PendingOperation =
  | 'add-items'
  | 'suggest-place'
  | null

type SuggestPlaceAction = NonNullable<
  CollectionItemPickerProps['suggestPlaceAction']
>

type SuggestPlaceInput =
  Parameters<SuggestPlaceAction>[0]

const DEFAULT_SELECTION_LIMIT = 25

/*
 * Match the existing owner-scoped Collection venue
 * addition action's maximum submission size.
 */
const MAXIMUM_SELECTION_LIMIT = 25

const MINIMUM_SEARCH_LENGTH = 2

const SEARCH_DEBOUNCE_MS = 300

const EMPTY_EXISTING_ITEM_IDS:
  readonly string[] = []

const EMPTY_CANDIDATES:
  CollectionItemPickerCandidate[] = []

const TYPE_OPTIONS: Array<{
  value:
    | CollectionItemPickerType
    | 'all'
  label: string
}> = [
  {
    value: 'venue',
    label: 'Venues',
  },
]

/* =========================================================
 * Collection editor presentation
 * ======================================================= */

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-black disabled:cursor-not-allowed disabled:opacity-40'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-neutral-700 px-4 py-2.5 text-sm font-medium text-neutral-300 transition hover:border-neutral-500 hover:bg-neutral-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40'

const TEXT_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-neutral-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40'

/* =========================================================
 * Main component
 * ======================================================= */

export default function CollectionItemPicker(
  props: CollectionItemPickerProps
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
   * Establish an independent picker session whenever
   * the parent Collection changes.
   *
   * Search results, selected source IDs and mutation
   * state must not carry into another Collection.
   */
  return (
    <CollectionItemPickerSession
      key={normalizedCollectionId}
      {...props}
      collectionId={
        normalizedCollectionId
      }
    />
  )
}

/* =========================================================
 * Collection-specific picker session
 * ======================================================= */

function CollectionItemPickerSession({
  collectionId,
  existingItemIds =
    EMPTY_EXISTING_ITEM_IDS,
  addItemsAction,
  searchItemsAction,
  title = 'Add collection items',
  description,
  initialType = 'all',
  selectionLimit =
    DEFAULT_SELECTION_LIMIT,
  onItemsAdded,
  onCancel,
  submitLabel = 'Add Selected Items',
  disabled = false,
  suggestionCity = null,
  suggestPlaceAction,
  className = '',
}: CollectionItemPickerProps) {
  const headingId = useId()

  const searchInputRef =
    useRef<HTMLInputElement | null>(
      null
    )

  const latestSearchIdRef =
    useRef(0)

  const mutationLockRef =
    useRef<PendingOperation>(null)

  const normalizedCollectionId =
    normalizeIdentifier(
      collectionId
    )

  const normalizedSelectionLimit =
    normalizeSelectionLimit(
      selectionLimit
    )

  const existingIds =
    useMemo(
      () =>
        new Set(
          existingItemIds
            .map(normalizeIdentifier)
            .filter(
              (
                value
              ): value is string =>
                value !== null
            )
        ),

      [existingItemIds]
    )

  const [
    query,
    setQuery,
  ] = useState('')

  const normalizedQuery =
    normalizeSearchText(
      query
    )

  const [
    searchState,
    setSearchState,
  ] = useState<SearchState>(
    null
  )

  const [
    searchRetryVersion,
    setSearchRetryVersion,
  ] = useState(0)

  const [
    activeType,
    setActiveType,
  ] = useState<
    | CollectionItemPickerType
    | 'all'
  >(
    isPickerFilterType(
      initialType
    )
      ? initialType
      : 'all'
  )

  /*
   * A single ordered source of truth for selections.
   *
   * Candidates remain selected across independent
   * search queries.
   *
   * Do not sort this array alphabetically. Selection
   * order reflects the creator's intended starting order.
   */
  const [
    selectedItems,
    setSelectedItems,
  ] = useState<
    CollectionItemPickerCandidate[]
  >([])

  /*
   * Retain successful source IDs locally until the
   * parent Collection's authoritative existingItemIds
   * acknowledge them.
   *
   * This prevents repeated addition attempts while a
   * parent router refresh is completing.
   */
  const [
    confirmedAddedIds,
    setConfirmedAddedIds,
  ] = useState<Set<string>>(
    () => new Set()
  )

  const [
    feedback,
    setFeedback,
  ] = useState<Feedback>(
    null
  )

  const [
    pendingOperation,
    setPendingOperation,
  ] = useState<PendingOperation>(
    null
  )

  const isPending =
    pendingOperation ===
    'add-items'

  const isSuggesting =
    pendingOperation ===
    'suggest-place'

  const isBusy =
    disabled ||
    pendingOperation !== null

  /* =======================================================
   * Existing-item reconciliation
   * ===================================================== */

  useEffect(() => {
    let requiresReconciliation =
      false

    for (
      const itemId of
      confirmedAddedIds
    ) {
      if (
        existingIds.has(
          itemId
        )
      ) {
        requiresReconciliation =
          true

        break
      }
    }

    if (
      !requiresReconciliation
    ) {
      return
    }

    setConfirmedAddedIds(
      (current) => {
        const next =
          new Set(current)

        for (
          const itemId of
          existingIds
        ) {
          next.delete(
            itemId
          )
        }

        return next
      }
    )
  }, [
    confirmedAddedIds,
    existingIds,
  ])

  const unavailableIds =
    useMemo(
      () =>
        new Set([
          ...existingIds,
          ...confirmedAddedIds,
        ]),

      [
        existingIds,
        confirmedAddedIds,
      ]
    )

  /*
   * Remove selections that have subsequently become
   * part of the authoritative Collection.
   *
   * Never remove unrelated selections during a search
   * or an ordinary parent re-render.
   */
  useEffect(() => {
    setSelectedItems(
      (current) => {
        const next =
          current.filter(
            (candidate) =>
              !unavailableIds.has(
                candidate.id
              )
          )

        return next.length ===
          current.length
          ? current
          : next
      }
    )
  }, [unavailableIds])

  const selectedCandidates =
    useMemo(
      () =>
        selectedItems.filter(
          (candidate) =>
            !unavailableIds.has(
              candidate.id
            )
        ),

      [
        selectedItems,
        unavailableIds,
      ]
    )

  const selectedIds =
    useMemo(
      () =>
        new Set(
          selectedCandidates.map(
            (candidate) =>
              candidate.id
          )
        ),

      [selectedCandidates]
    )

  const selectionCount =
    selectedCandidates.length

  const selectionLimitReached =
    selectionCount >=
    normalizedSelectionLimit

  const selectionExceedsLimit =
    selectionCount >
    normalizedSelectionLimit

  /* =======================================================
   * Debounced Collection-item search
   * ===================================================== */

  useEffect(() => {
    if (
      !normalizedCollectionId ||
      normalizedQuery.length <
        MINIMUM_SEARCH_LENGTH
    ) {
      latestSearchIdRef.current += 1

      setSearchState(
        null
      )

      return
    }

    const searchId =
      latestSearchIdRef.current +
      1

    latestSearchIdRef.current =
      searchId

    let cancelled = false

    /*
     * Establish the loading state before the debounce
     * interval begins so the previous query's results
     * never appear as matches for a new query.
     */
    setSearchState({
      query:
        normalizedQuery,

      status:
        'loading',
    })

    const timeoutId =
      window.setTimeout(
        async () => {
          if (
            cancelled ||
            latestSearchIdRef.current !==
              searchId
          ) {
            return
          }

          try {
            const result =
              await searchItemsAction({
                collectionId:
                  normalizedCollectionId,

                query:
                  normalizedQuery,
              })

            if (
              cancelled ||
              latestSearchIdRef.current !==
                searchId
            ) {
              return
            }

            if (
              result.success === false
            ) {
              setSearchState({
                query:
                  normalizedQuery,

                status:
                  'error',

                message:
                  normalizeFeedbackMessage(
                    result.error
                  ) ??
                  'Available items could not be searched.',
              })

              return
            }

            const nextCandidates =
              normalizeCandidates(
                result.data
                  .candidates
              )

            setSearchState({
              query:
                normalizedQuery,

              status:
                'success',

              candidates:
                nextCandidates,
            })
          } catch (error) {
            if (
              cancelled ||
              latestSearchIdRef.current !==
                searchId
            ) {
              return
            }

            console.error(
              '[CollectionItemPicker] Search action failed:',
              error
            )

            setSearchState({
              query:
                normalizedQuery,

              status:
                'error',

              message:
                'Available items could not be searched. Try again.',
            })
          }
        },

        SEARCH_DEBOUNCE_MS
      )

    return () => {
      cancelled = true

      window.clearTimeout(
        timeoutId
      )
    }
  }, [
    normalizedCollectionId,
    normalizedQuery,
    searchItemsAction,
    searchRetryVersion,
  ])

  const currentSearchState =
    searchState?.query ===
      normalizedQuery
      ? searchState
      : null

  const normalizedCandidates =
    currentSearchState?.status ===
      'success'
      ? currentSearchState.candidates
      : EMPTY_CANDIDATES

  const filteredCandidates =
    useMemo(
      () =>
        filterCandidates({
          candidates:
            normalizedCandidates,

          activeType,
        }),

      [
        normalizedCandidates,
        activeType,
      ]
    )

  const searchError =
    currentSearchState?.status ===
      'error'
      ? currentSearchState.message
      : null

  const isSearching =
    normalizedQuery.length >=
      MINIMUM_SEARCH_LENGTH &&
    (
      currentSearchState === null ||
      currentSearchState.status ===
        'loading'
    )

  /*
   * The focused Collection venue picker currently has
   * one ordinary type option.
   *
   * Avoid rendering a redundant filter when the
   * results already consist exclusively of venues.
   *
   * Preserve the existing type-filter capability for
   * callers supplying other supported item types.
   */
  const showTypeFilters =
    TYPE_OPTIONS.length > 1 ||
    (
      activeType !== 'all' &&
      activeType !== 'venue'
    ) ||
    normalizedCandidates.some(
      (candidate) =>
        candidate.item_type !==
        'venue'
    )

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
      disabled ||
      mutationLockRef.current !==
        null
    ) {
      return false
    }

    mutationLockRef.current =
      operation

    setPendingOperation(
      operation
    )

    setFeedback(null)

    return true
  }

  function finishMutation(
    operation: Exclude<
      PendingOperation,
      null
    >
  ) {
    if (
      mutationLockRef.current !==
      operation
    ) {
      return
    }

    mutationLockRef.current =
      null

    setPendingOperation(
      null
    )
  }

  /* =======================================================
   * Search interactions
   * ===================================================== */

  function updateQuery(
    value: string
  ) {
    const nextNormalizedQuery =
      normalizeSearchText(
        value
      )

    /*
     * Invalidate an earlier request immediately when
     * the effective query changes.
     *
     * Do not invalidate a request merely because the
     * creator changes capitalization or whitespace.
     */
    if (
      nextNormalizedQuery !==
      normalizedQuery
    ) {
      latestSearchIdRef.current += 1

      setSearchState(
        null
      )
    }

    setQuery(value)
  }

  function handleQueryChange(
    value: string
  ) {
    if (
      isBusy ||
      mutationLockRef.current !==
        null
    ) {
      return
    }

    updateQuery(value)

    if (
      feedback?.type ===
      'error'
    ) {
      setFeedback(null)
    }
  }

  function clearQuery() {
    if (
      isBusy ||
      mutationLockRef.current !==
        null
    ) {
      return
    }

    handleQueryChange('')

    searchInputRef.current?.focus()
  }

  function retrySearch() {
    if (
      isBusy ||
      mutationLockRef.current !==
        null ||
      normalizedQuery.length <
        MINIMUM_SEARCH_LENGTH
    ) {
      return
    }

    latestSearchIdRef.current += 1

    setSearchState(null)

    setSearchRetryVersion(
      (current) =>
        current + 1
    )
  }

  function handleTypeChange(
    value:
      | CollectionItemPickerType
      | 'all'
  ) {
    if (
      isBusy ||
      mutationLockRef.current !==
        null
    ) {
      return
    }

    if (
      !isPickerFilterType(
        value
      )
    ) {
      return
    }

    setActiveType(
      value
    )
  }

  /* =======================================================
   * Candidate selection
   * ===================================================== */

  function toggleCandidate(
    candidateId: string
  ) {
    if (
      isBusy ||
      mutationLockRef.current !==
        null ||
      isSearching ||
      unavailableIds.has(
        candidateId
      )
    ) {
      return
    }

    setFeedback(null)

    const candidate =
      normalizedCandidates.find(
        (item) =>
          item.id ===
          candidateId
      )

    if (!candidate) {
      return
    }

    if (
      selectedIds.has(
        candidateId
      )
    ) {
      setSelectedItems(
        (current) =>
          current.filter(
            (item) =>
              item.id !==
              candidateId
          )
      )

      return
    }

    if (
      selectionCount >=
      normalizedSelectionLimit
    ) {
      setFeedback({
        type: 'error',

        message:
          `You can add at most ${normalizedSelectionLimit} items at once.`,
      })

      return
    }

    setSelectedItems(
      (current) => {
        const eligibleCurrent =
          current.filter(
            (item) =>
              !unavailableIds.has(
                item.id
              )
          )

        if (
          eligibleCurrent.some(
            (item) =>
              item.id ===
              candidateId
          ) ||
          eligibleCurrent.length >=
            normalizedSelectionLimit
        ) {
          return eligibleCurrent
        }

        /*
         * Preserve selection order rather than applying
         * candidate search-result sorting here.
         */
        return [
          ...eligibleCurrent,
          candidate,
        ]
      }
    )
  }

  function removeSelectedCandidate(
    candidateId: string
  ) {
    if (
      isBusy ||
      mutationLockRef.current !==
        null
    ) {
      return
    }

    setSelectedItems(
      (current) =>
        current.filter(
          (candidate) =>
            candidate.id !==
            candidateId
        )
    )

    setFeedback(null)
  }

  function clearSelection() {
    if (
      isBusy ||
      mutationLockRef.current !==
        null
    ) {
      return
    }

    setSelectedItems(
      []
    )

    setFeedback(null)
  }

  /* =======================================================
   * Persist selected Collection items
   * ===================================================== */

  async function handleSubmit() {
    if (
      isBusy ||
      mutationLockRef.current !==
        null ||
      !normalizedCollectionId
    ) {
      return
    }

    if (
      selectedCandidates.length ===
      0
    ) {
      setFeedback({
        type: 'error',

        message:
          'Select at least one item before submitting.',
      })

      return
    }

    if (
      selectedCandidates.length >
      normalizedSelectionLimit
    ) {
      setFeedback({
        type: 'error',

        message:
          `You can add at most ${normalizedSelectionLimit} items at once.`,
      })

      return
    }

    /*
     * Capture the submitted selection independently
     * of subsequent prop reconciliation.
     */
    const submittedCandidates =
      [...selectedCandidates]

    const submittedIds =
      submittedCandidates.map(
        (candidate) =>
          candidate.id
      )

    const submittedIdSet =
      new Set(
        submittedIds
      )

    if (
      !beginMutation(
        'add-items'
      )
    ) {
      return
    }

    try {
      const result =
        await addItemsAction({
          collectionId:
            normalizedCollectionId,

          items:
            submittedCandidates.map(
              (candidate) => ({
                itemType:
                  candidate.item_type,

                itemId:
                  candidate.id,
              })
            ),
        })

      if (
        result.success === false
      ) {
        /*
         * An unsuccessful response does not establish
         * that any unlisted selection was added.
         *
         * Retain unconfirmed selected items rather than
         * silently discarding them. Authoritative
         * existingItemIds reconciliation removes items
         * that are subsequently confirmed as present.
         */
        setFeedback({
          type: 'error',

          message:
            normalizeFeedbackMessage(
              result.error
            ) ??
            'The selected items could not be added.',
        })

        return
      }

      /*
       * Preserve compatibility with the existing optional
       * addedItemIds response contract.
       *
       * An omitted field retains the legacy successful
       * batch assumption.
       *
       * An explicitly returned empty array, however,
       * must not become a falsely successful addition
       * of every submitted item.
       *
       * Only accept returned source IDs belonging to
       * this submission.
       */
      const resolvedAddedIds =
        result.addedItemIds === undefined
          ? submittedIds
          : normalizeIdentifierList(
              result.addedItemIds
            ).filter(
              (itemId) =>
                submittedIdSet.has(
                  itemId
                )
            )

      const resolvedAddedIdSet =
        new Set(
          resolvedAddedIds
        )

      const addedCount =
        resolvedAddedIds.length

      const unconfirmedCount =
        submittedIds.filter(
          (itemId) =>
            !resolvedAddedIdSet.has(
              itemId
            )
        ).length

      if (
        addedCount === 0
      ) {
        setFeedback({
          type: 'info',

          message:
            'No new items were confirmed as added. Refresh the Collection to review its current places.',
        })

        return
      }

      /*
       * Retain successfully added source IDs while the
       * parent Collection refreshes its authoritative
       * item projection.
       */
      setConfirmedAddedIds(
        (current) => {
          const next =
            new Set(current)

          for (
            const itemId of
            resolvedAddedIds
          ) {
            next.add(
              itemId
            )
          }

          return next
        }
      )

      /*
       * Remove only successfully confirmed additions.
       *
       * Keep any unconfirmed selections available for
       * review or a subsequent submission.
       */
      setSelectedItems(
        (current) =>
          current.filter(
            (candidate) =>
              !resolvedAddedIdSet.has(
                candidate.id
              )
          )
      )

      if (
        unconfirmedCount === 0
      ) {
        updateQuery('')
      }

      const successMessage =
        addedCount === 1
          ? 'Place added to the Collection.'
          : `${addedCount.toLocaleString()} places added to the Collection.`

      setFeedback({
        type: 'success',

        message:
          unconfirmedCount > 0
            ? `${successMessage} ${unconfirmedCount.toLocaleString()} ${
                unconfirmedCount === 1
                  ? 'selection remains'
                  : 'selections remain'
              } unconfirmed.`
            : successMessage,
      })

      /*
       * Consumer callbacks are independent of the
       * authoritative addition result.
       *
       * A presentation callback failure must not turn
       * a successful persisted mutation into an
       * apparent addition failure.
       */
      try {
        onItemsAdded?.(
          resolvedAddedIds
        )
      } catch (callbackError) {
        console.error(
          '[CollectionItemPicker] Addition callback failed:',
          callbackError
        )
      }
    } catch (error) {
      console.error(
        '[CollectionItemPicker] Add-items action failed:',
        error
      )

      setFeedback({
        type: 'error',

        message:
          'The selected additions could not be verified. Your selections have been retained. Refresh the Collection before trying again.',
      })
    } finally {
      finishMutation(
        'add-items'
      )
    }
  }

  /* =======================================================
   * Missing-place suggestion coordination
   *
   * The existing suggestion server action and
   * SuggestMissingPlaceForm retain their own domain
   * validation and result contracts.
   *
   * This wrapper only prevents overlapping picker
   * mutations.
   * ===================================================== */

  async function handleSuggestPlace(
    input: SuggestPlaceInput
  ): Promise<SuggestCreatorVenueResult> {
    if (
      !suggestPlaceAction
    ) {
      throw new Error(
        'Place suggestions are unavailable.'
      )
    }

    if (
      !beginMutation(
        'suggest-place'
      )
    ) {
      throw new Error(
        'Another Collection update is in progress.'
      )
    }

    try {
      return await suggestPlaceAction(
        input
      )
    } finally {
      finishMutation(
        'suggest-place'
      )
    }
  }

  /* =======================================================
   * Presentation
   * ===================================================== */

  if (!normalizedCollectionId) {
    return (
      <InvalidCollectionState
        className={
          className
        }
      />
    )
  }

  return (
    <section
      aria-labelledby={
        headingId
      }
      aria-busy={
        pendingOperation !==
        null
      }
      className={[
        'w-full min-w-0 rounded-2xl border border-neutral-800 bg-neutral-950 text-white',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <PickerHeader
        headingId={
          headingId
        }
        title={
          title
        }
        description={
          description
        }
        selectionCount={
          selectionCount
        }
        selectionLimit={
          normalizedSelectionLimit
        }
      />

      {/* ================================================
          Search
          ================================================ */}

      <div className="px-3 pb-4 sm:px-4">
        <SearchAndFilters
          inputRef={
            searchInputRef
          }
          query={
            query
          }
          activeType={
            activeType
          }
          showTypeFilters={
            showTypeFilters
          }
          disabled={
            isBusy
          }
          onQueryChange={
            handleQueryChange
          }
          onClearQuery={
            clearQuery
          }
          onTypeChange={
            handleTypeChange
          }
        />
      </div>

      {/* ================================================
          Selected places
          ================================================ */}

      {selectedCandidates.length >
      0 ? (
        <SelectedItemsTray
          candidates={
            selectedCandidates
          }
          disabled={
            isBusy
          }
          onRemove={
            removeSelectedCandidate
          }
          onClear={
            clearSelection
          }
        />
      ) : null}

      {/* ================================================
          Search results and feedback
          ================================================ */}

      <div className="min-w-0 px-3 pb-4 sm:px-4">
        {feedback ? (
          <PickerFeedback
            feedback={
              feedback
            }
          />
        ) : null}

        {selectionExceedsLimit ? (
          <PickerFeedback
            feedback={{
              type: 'error',

              message:
                `Remove selections until ${normalizedSelectionLimit} or fewer items remain.`,
            }}
          />
        ) : null}

        {searchError ? (
          <SearchErrorState
            message={
              searchError
            }
            disabled={
              isBusy
            }
            onRetry={
              retrySearch
            }
            className={
              feedback ||
              selectionExceedsLimit
                ? 'mt-4'
                : ''
            }
          />
        ) : isSearching ? (
          <SearchLoadingState
            className={
              feedback ||
              selectionExceedsLimit
                ? 'mt-4'
                : ''
            }
          />
        ) : normalizedQuery.length <
          MINIMUM_SEARCH_LENGTH ? (
          <PickerEmptyState
            mode="prompt"
            activeType={
              activeType
            }
            className={
              feedback ||
              selectionExceedsLimit
                ? 'mt-4'
                : ''
            }
          />
        ) : filteredCandidates.length ===
          0 ? (
          <PickerEmptyState
            mode="no-results"
            activeType={
              activeType
            }
            className={
              feedback ||
              selectionExceedsLimit
                ? 'mt-4'
                : ''
            }
          />
        ) : (
          <div
            className={
              feedback ||
              selectionExceedsLimit
                ? 'mt-4'
                : ''
            }
          >
            <div className="mb-1 flex items-center justify-between gap-3">
              <p
                role="status"
                aria-live="polite"
                className="text-xs text-neutral-400"
              >
                {filteredCandidates.length.toLocaleString()}
                {' '}
                {
                  filteredCandidates.length === 1
                    ? 'result'
                    : 'results'
                }
              </p>

              {selectionLimitReached ? (
                <p className="text-xs text-neutral-400">
                  Selection limit reached
                </p>
              ) : null}
            </div>

            <ul
              aria-label="Available collection items"
              aria-busy={
                isPending ||
                isSearching
              }
              className="min-w-0 divide-y divide-neutral-800/80"
            >
              {filteredCandidates.map(
                (candidate) => {
                  const alreadyAdded =
                    unavailableIds.has(
                      candidate.id
                    )

                  const selected =
                    selectedIds.has(
                      candidate.id
                    )

                  const selectionDisabled =
                    isBusy ||
                    alreadyAdded ||
                    (
                      selectionLimitReached &&
                      !selected
                    )

                  return (
                    <li
                      key={`${candidate.item_type}:${candidate.id}`}
                      className="min-w-0"
                    >
                      <CandidateCard
                        candidate={
                          candidate
                        }
                        selected={
                          selected
                        }
                        alreadyAdded={
                          alreadyAdded
                        }
                        disabled={
                          selectionDisabled
                        }
                        onToggle={() =>
                          toggleCandidate(
                            candidate.id
                          )
                        }
                      />
                    </li>
                  )
                }
              )}
            </ul>
          </div>
        )}
      </div>

      {/* ================================================
          Missing-place suggestions

          Preserve the existing suggestion functionality,
          but remove it from the ordinary search flow until
          the creator intentionally opens it.
          ================================================ */}

      {suggestPlaceAction &&
      suggestionCity?.trim() ? (
        <div className="border-t border-neutral-800/80 px-3 py-2 sm:px-4">
          <details className="group min-w-0">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm font-medium text-neutral-300 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-2">
                <Plus
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-neutral-400"
                />

                <span className="break-words">
                  Can't find a place?
                </span>
              </span>

              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
              />
            </summary>

            <div className="min-w-0 pb-3 pt-2">
              <SuggestMissingPlaceForm
                collectionId={
                  normalizedCollectionId
                }
                city={
                  suggestionCity
                }
                searchQuery={
                  query
                }
                disabled={
                  disabled ||
                  isPending
                }
                suggestPlaceAction={
                  handleSuggestPlace
                }
              />
            </div>
          </details>
        </div>
      ) : null}

      {/* ================================================
          Addition controls
          ================================================ */}

      <PickerFooter
        selectionCount={
          selectionCount
        }
        selectionLimit={
          normalizedSelectionLimit
        }
        isPending={
          isPending
        }
        isSuggesting={
          isSuggesting
        }
        disabled={
          disabled
        }
        submitLabel={
          submitLabel
        }
        showCancel={
          typeof onCancel ===
          'function'
        }
        onCancel={
          onCancel
        }
        onSubmit={() =>
          void handleSubmit()
        }
      />
    </section>
  )
}

/* =========================================================
 * Header
 * ======================================================= */

function PickerHeader({
  headingId,
  title,
  description,
  selectionCount,
  selectionLimit,
}: {
  headingId: string
  title: string
  description?: string
  selectionCount: number
  selectionLimit: number
}) {
  return (
    <header className="flex min-w-0 items-start justify-between gap-3 px-3 pb-4 pt-4 sm:px-4">
      <div className="min-w-0">
        <h2
          id={
            headingId
          }
          className="break-words text-base font-semibold tracking-tight text-white sm:text-lg"
        >
          {title}
        </h2>

        {description?.trim() ? (
          <p className="mt-1 break-words text-xs leading-5 text-neutral-400">
            {description}
          </p>
        ) : null}
      </div>

      {selectionCount > 0 ? (
        <span
          role="status"
          className="shrink-0 rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium tabular-nums text-neutral-300"
        >
          {selectionCount}
          /
          {selectionLimit}
        </span>
      ) : null}
    </header>
  )
}

/* =========================================================
 * Search and filters
 * ======================================================= */

function SearchAndFilters({
  inputRef,
  query,
  activeType,
  showTypeFilters,
  disabled,
  onQueryChange,
  onClearQuery,
  onTypeChange,
}: {
  inputRef: React.Ref<HTMLInputElement>

  query: string

  activeType:
    | CollectionItemPickerType
    | 'all'

  showTypeFilters: boolean

  disabled: boolean

  onQueryChange: (
    value: string
  ) => void

  onClearQuery: () => void

  onTypeChange: (
    value:
      | CollectionItemPickerType
      | 'all'
  ) => void
}) {
  return (
    <div className="space-y-3">
      <div className="relative min-w-0">
        <label className="sr-only">
          Search available Collection items

          <input
            type="text"
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
            readOnly
          />
        </label>

        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
        />

        <input
          ref={
            inputRef
          }
          type="search"
          aria-label="Search available Collection items"
          value={
            query
          }
          disabled={
            disabled
          }
          onChange={(
            event
          ) =>
            onQueryChange(
              event.target.value
            )
          }
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Search places by name"
          className="min-h-12 w-full min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/65 py-3 pl-11 pr-12 text-base text-white outline-none transition placeholder:text-neutral-500 focus:border-neutral-500 focus:ring-2 focus:ring-white/10 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />

        {query ? (
          <button
            type="button"
            disabled={
              disabled
            }
            onClick={
              onClearQuery
            }
            aria-label="Clear search"
            className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:opacity-40"
          >
            <X
              aria-hidden="true"
              className="h-4 w-4"
            />
          </button>
        ) : null}
      </div>

      {showTypeFilters ? (
        <div
          role="group"
          aria-label="Filter collection items by type"
          className="flex min-w-0 flex-wrap gap-2"
        >
          {TYPE_OPTIONS.map(
            (option) => {
              const active =
                option.value ===
                activeType

              return (
                <button
                  key={
                    option.value
                  }
                  type="button"
                  disabled={
                    disabled
                  }
                  aria-pressed={
                    active
                  }
                  onClick={() =>
                    onTypeChange(
                      option.value
                    )
                  }
                  className={[
                    'min-h-10 rounded-full border px-3.5 py-2 text-xs font-medium transition',

                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',

                    active
                      ? 'border-white bg-white text-black'
                      : 'border-neutral-700 bg-neutral-950 text-neutral-400 hover:border-neutral-500 hover:text-white',

                    'disabled:cursor-not-allowed disabled:opacity-40',
                  ].join(' ')}
                >
                  {
                    option.label
                  }
                </button>
              )
            }
          )}

          {activeType !== 'all' ? (
            <button
              type="button"
              disabled={
                disabled
              }
              onClick={() =>
                onTypeChange(
                  'all'
                )
              }
              className={
                TEXT_BUTTON_CLASS
              }
            >
              All items
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/* =========================================================
 * Selected items
 * ======================================================= */

function SelectedItemsTray({
  candidates,
  disabled,
  onRemove,
  onClear,
}: {
  candidates:
    CollectionItemPickerCandidate[]

  disabled: boolean

  onRemove: (
    candidateId: string
  ) => void

  onClear: () => void
}) {
  return (
    <div className="mb-4 border-y border-neutral-800/80 bg-neutral-900/40 px-3 py-3 sm:px-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="text-xs font-semibold text-neutral-200">
          {candidates.length.toLocaleString()}
          {' '}
          selected
        </p>

        <button
          type="button"
          disabled={
            disabled
          }
          onClick={
            onClear
          }
          className="inline-flex min-h-9 items-center rounded-md px-2 text-xs font-medium text-neutral-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear all
        </button>
      </div>

      <ul
        aria-label="Selected Collection items"
        className="mt-2 flex min-w-0 flex-wrap gap-2"
      >
        {candidates.map(
          (candidate) => (
            <li
              key={`${candidate.item_type}:${candidate.id}`}
              className="max-w-full min-w-0"
            >
              <button
                type="button"
                disabled={
                  disabled
                }
                onClick={() =>
                  onRemove(
                    candidate.id
                  )
                }
                aria-label={`Remove ${candidate.title} from selection`}
                className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-neutral-700 bg-neutral-950 py-1.5 pl-3 pr-2 text-xs font-medium text-neutral-200 transition hover:border-neutral-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="min-w-0 truncate">
                  {
                    candidate.title
                  }
                </span>

                <X
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                />
              </button>
            </li>
          )
        )}
      </ul>

      <p className="mt-3 text-xs leading-5 text-neutral-500">
        Keep searching to add more places.
      </p>
    </div>
  )
}

/* =========================================================
 * Compact candidate row
 * ======================================================= */

function CandidateCard({
  candidate,
  selected,
  alreadyAdded,
  disabled,
  onToggle,
}: {
  candidate:
    CollectionItemPickerCandidate

  selected: boolean

  alreadyAdded: boolean

  disabled: boolean

  onToggle: () => void
}) {
  const metadata =
    Array.from(
      new Set(
        [
          candidate.item_type !==
          'venue'
            ? getTypeLabel(
                candidate.item_type
              )
            : null,

          candidate.subtitle,

          candidate.city,
        ].filter(
          (
            value
          ): value is string =>
            typeof value ===
              'string' &&
            value.trim().length > 0
        )
      )
    ).join(' · ')

  return (
    <button
      type="button"
      disabled={
        disabled
      }
      aria-pressed={
        selected
      }
      aria-label={
        alreadyAdded
          ? `${candidate.title}, already added`
          : selected
            ? `Deselect ${candidate.title}`
            : `Select ${candidate.title}`
      }
      onClick={
        onToggle
      }
      className={[
        'group relative flex w-full min-w-0 items-center gap-3 rounded-xl px-1 py-3 text-left transition-colors sm:gap-4',

        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60',

        selected
          ? 'bg-white/[0.05]'
          : 'hover:bg-white/[0.035]',

        alreadyAdded
          ? 'cursor-default opacity-60'
          : '',

        disabled &&
        !alreadyAdded
          ? 'cursor-not-allowed opacity-50'
          : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <CandidateImage
        candidate={
          candidate
        }
      />

      <div className="min-w-0 flex-1">
        <span className="block break-words text-sm font-semibold leading-5 tracking-tight text-white">
          {
            candidate.title
          }
        </span>

        {metadata ? (
          <span className="mt-1 block break-words text-xs leading-5 text-neutral-400">
            {metadata}
          </span>
        ) : null}

        {candidate.description ? (
          <span className="mt-1 block line-clamp-2 break-words text-xs leading-5 text-neutral-500">
            {
              candidate.description
            }
          </span>
        ) : null}
      </div>

      <SelectionIndicator
        selected={
          selected
        }
        alreadyAdded={
          alreadyAdded
        }
      />
    </button>
  )
}

/* =========================================================
 * Candidate image
 * ======================================================= */

function CandidateImage({
  candidate,
}: {
  candidate:
    CollectionItemPickerCandidate
}) {
  return (
    <CandidateImageSource
      key={
        candidate.image_url ??
        'no-image'
      }
      imageUrl={
        candidate.image_url ??
        null
      }
      itemType={
        candidate.item_type
      }
    />
  )
}

function CandidateImageSource({
  imageUrl,
  itemType,
}: {
  imageUrl: string | null

  itemType:
    CollectionItemPickerType
}) {
  const [
    failed,
    setFailed,
  ] = useState(false)

  return (
    <span className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-neutral-800/80 bg-neutral-900 sm:h-[72px] sm:w-[72px]">
      {imageUrl &&
      !failed ? (
        <img
          src={
            imageUrl
          }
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
        <span className="flex h-full w-full items-center justify-center bg-neutral-900">
          <PickerTypeIcon
            itemType={
              itemType
            }
            className="h-5 w-5 text-neutral-600"
          />
        </span>
      )}
    </span>
  )
}

/* =========================================================
 * Selection indicator
 * ======================================================= */

function SelectionIndicator({
  selected,
  alreadyAdded,
}: {
  selected: boolean
  alreadyAdded: boolean
}) {
  if (alreadyAdded) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-neutral-400">
        <Check
          aria-hidden="true"
          className="h-3.5 w-3.5"
        />

        Added
      </span>
    )
  }

  return (
    <span
      aria-hidden="true"
      className={[
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition',

        selected
          ? 'border-white bg-white text-black'
          : 'border-neutral-600 bg-transparent text-transparent group-hover:border-neutral-400',
      ].join(' ')}
    >
      <Check
        className="h-4 w-4"
      />
    </span>
  )
}

/* =========================================================
 * Type presentation
 * ======================================================= */

function PickerTypeIcon({
  itemType,
  className,
}: {
  itemType:
    CollectionItemPickerType

  className: string
}) {
  switch (itemType) {
    case 'venue':
      return (
        <Building2
          aria-hidden="true"
          className={
            className
          }
        />
      )

    case 'property':
      return (
        <MapPin
          aria-hidden="true"
          className={
            className
          }
        />
      )

    case 'flow':
      return (
        <Route
          aria-hidden="true"
          className={
            className
          }
        />
      )

    case 'snapshot':
      return (
        <ImageIcon
          aria-hidden="true"
          className={
            className
          }
        />
      )

    case 'custom':
      return (
        <Sparkles
          aria-hidden="true"
          className={
            className
          }
        />
      )
  }
}

function getTypeLabel(
  itemType:
    CollectionItemPickerType
): string {
  switch (itemType) {
    case 'venue':
      return 'Venue'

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
 * Feedback and search states
 * ======================================================= */

function PickerFeedback({
  feedback,
}: {
  feedback: Exclude<
    Feedback,
    null
  >
}) {
  const isError =
    feedback.type === 'error'

  const isSuccess =
    feedback.type === 'success'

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
        'flex min-w-0 items-start gap-2.5 rounded-xl border px-3.5 py-3',

        isError
          ? 'border-red-500/25 bg-red-500/[0.06] text-red-300'
          : isSuccess
            ? 'border-emerald-500/20 bg-emerald-500/[0.05] text-emerald-200'
            : 'border-neutral-800 bg-neutral-900 text-neutral-300',
      ].join(' ')}
    >
      {isError ? (
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0"
        />
      ) : isSuccess ? (
        <CheckCircle2
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0"
        />
      ) : (
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
        />
      )}

      <p className="min-w-0 break-words text-xs leading-6">
        {
          feedback.message
        }
      </p>
    </div>
  )
}

function SearchLoadingState({
  className = '',
}: {
  className?: string
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        'flex min-w-0 items-center justify-center gap-2.5 px-4 py-10 text-center',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Loader2
        aria-hidden="true"
        className="h-4 w-4 animate-spin text-neutral-400"
      />

      <p className="text-sm text-neutral-400">
        Searching places…
      </p>
    </div>
  )
}

function SearchErrorState({
  message,
  disabled,
  onRetry,
  className = '',
}: {
  message: string

  disabled: boolean

  onRetry: () => void

  className?: string
}) {
  return (
    <div
      role="alert"
      className={[
        'flex min-w-0 items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] px-3.5 py-3',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <AlertCircle
        aria-hidden="true"
        className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
      />

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-red-200">
          Search failed
        </p>

        <p className="mt-1 break-words text-xs leading-5 text-red-300/90">
          {message}
        </p>

        <button
          type="button"
          disabled={
            disabled
          }
          onClick={
            onRetry
          }
          className={`${SECONDARY_BUTTON_CLASS} mt-3`}
        >
          Try again
        </button>
      </div>
    </div>
  )
}

function PickerEmptyState({
  mode,
  activeType,
  className = '',
}: {
  mode:
    | 'prompt'
    | 'no-results'

  activeType:
    | CollectionItemPickerType
    | 'all'

  className?: string
}) {
  const filteredToType =
    activeType !== 'all'

  return (
    <div
      className={[
        'px-4 py-8 text-center',

        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-neutral-500">
        <Search
          aria-hidden="true"
          className="h-5 w-5"
        />
      </span>

      <h3 className="mt-3 text-sm font-medium text-neutral-200">
        {
          mode === 'prompt'
            ? 'Find a place you love'
            : 'No matching places'
        }
      </h3>

      <p className="mx-auto mt-2 max-w-sm text-xs leading-6 text-neutral-400">
        {
          mode === 'prompt'
            ? `Enter at least ${MINIMUM_SEARCH_LENGTH} characters to search Roam.`
            : filteredToType
              ? 'Try another search or change the selected type.'
              : 'Try a different name or spelling.'
        }
      </p>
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
        Items cannot be added without a
        valid parent collection identifier.
      </p>
    </section>
  )
}

/* =========================================================
 * Footer
 * ======================================================= */

function PickerFooter({
  selectionCount,
  selectionLimit,
  isPending,
  isSuggesting,
  disabled,
  submitLabel,
  showCancel,
  onCancel,
  onSubmit,
}: {
  selectionCount: number

  selectionLimit: number

  isPending: boolean

  isSuggesting: boolean

  disabled: boolean

  submitLabel: string

  showCancel: boolean

  onCancel?: () => void

  onSubmit: () => void
}) {
  const isDisabled =
    disabled ||
    isPending ||
    isSuggesting

  const exceedsLimit =
    selectionCount >
    selectionLimit

  /*
   * Preserve caller-defined submit labels.
   *
   * The two ordinary workspace labels are resolved into
   * a concise, count-aware creator-facing action.
   */
  const ordinarySubmitLabel =
    submitLabel ===
      'Add Selected Items' ||
    submitLabel ===
      'Add selected places'

  const resolvedSubmitLabel =
    ordinarySubmitLabel
      ? selectionCount > 0
        ? `Add ${selectionCount.toLocaleString()} ${
            selectionCount === 1
              ? 'place'
              : 'places'
          }`
        : 'Add places'
      : submitLabel

  return (
    <footer className="space-y-3 rounded-b-2xl border-t border-neutral-800/80 bg-neutral-950 px-3 py-4 sm:px-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          className="text-xs text-neutral-400"
        >
          {
            selectionCount === 0
              ? 'Select places to add'
              : `${selectionCount.toLocaleString()} ${
                  selectionCount === 1
                    ? 'place'
                    : 'places'
                } selected`
          }
        </p>

        <p className="shrink-0 text-xs tabular-nums text-neutral-500">
          {selectionCount}
          /
          {selectionLimit}
        </p>
      </div>

      <div className="flex min-w-0 items-center gap-3">
        {showCancel ? (
          <button
            type="button"
            disabled={
              isDisabled
            }
            onClick={
              onCancel
            }
            className={
              SECONDARY_BUTTON_CLASS
            }
          >
            Close
          </button>
        ) : null}

        <button
          type="button"
          disabled={
            isDisabled ||
            selectionCount === 0 ||
            exceedsLimit
          }
          onClick={
            onSubmit
          }
          className={`${PRIMARY_BUTTON_CLASS} min-w-0 flex-1`}
        >
          {isPending ? (
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin"
            />
          ) : (
            <Plus
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
            />
          )}

          {
            isPending
              ? 'Adding…'
              : resolvedSubmitLabel
          }
        </button>
      </div>

      {isSuggesting ? (
        <p
          role="status"
          className="flex items-center gap-2 text-xs leading-5 text-neutral-400"
        >
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin"
          />

          Saving your suggested place…
        </p>
      ) : null}
    </footer>
  )
}

/* =========================================================
 * Filtering
 * ======================================================= */

function filterCandidates({
  candidates,
  activeType,
}: {
  candidates:
    CollectionItemPickerCandidate[]

  activeType:
    | CollectionItemPickerType
    | 'all'
}): CollectionItemPickerCandidate[] {
  if (activeType === 'all') {
    return candidates
  }

  return candidates.filter(
    (candidate) =>
      candidate.item_type ===
      activeType
  )
}

function normalizeSearchText(
  value: string
): string {
  return value
    .normalize('NFKD')
    .replace(
      /[\u0300-\u036f]/g,
      ''
    )
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/* =========================================================
 * Candidate normalization
 * ======================================================= */

function normalizeCandidates(
  values:
    readonly CollectionItemPickerCandidate[]
): CollectionItemPickerCandidate[] {
  const byCompositeKey =
    new Map<
      string,
      CollectionItemPickerCandidate
    >()

  for (const value of values) {
    const candidate =
      normalizeCandidate(value)

    if (!candidate) {
      continue
    }

    const key =
      `${candidate.item_type}:${candidate.id}`

    const existing =
      byCompositeKey.get(key)

    if (
      !existing ||
      compareCandidates(
        candidate,
        existing
      ) < 0
    ) {
      byCompositeKey.set(
        key,
        candidate
      )
    }
  }

  return [
    ...byCompositeKey.values(),
  ].sort(compareCandidates)
}

function normalizeCandidate(
  value:
    CollectionItemPickerCandidate
): CollectionItemPickerCandidate | null {
  if (
    !value ||
    typeof value !== 'object'
  ) {
    return null
  }

  const id =
    normalizeIdentifier(
      value.id
    )

  const title =
    normalizeRequiredText(
      value.title,
      240
    )

  if (
    !id ||
    !title ||
    !isPickerItemType(
      value.item_type
    )
  ) {
    return null
  }

  return {
    id,

    item_type:
      value.item_type,

    title,

    subtitle:
      normalizeOptionalText(
        value.subtitle,
        240
      ),

    description:
      normalizeOptionalText(
        value.description,
        1_000
      ),

    image_url:
      normalizePublicImageUrl(
        value.image_url
      ),

    city:
      normalizeOptionalText(
        value.city,
        160
      ),

    href:
      normalizeSafeHref(
        value.href
      ),

    search_terms:
      normalizeSearchTerms(
        value.search_terms
      ),

    created_at:
      normalizeIsoDate(
        value.created_at
      ),
  }
}

function compareCandidates(
  first:
    CollectionItemPickerCandidate,

  second:
    CollectionItemPickerCandidate
): number {
  const titleComparison =
    first.title.localeCompare(
      second.title,
      undefined,
      {
        sensitivity: 'base',
      }
    )

  if (titleComparison !== 0) {
    return titleComparison
  }

  const firstTimestamp =
    first.created_at
      ? Date.parse(
          first.created_at
        )
      : 0

  const secondTimestamp =
    second.created_at
      ? Date.parse(
          second.created_at
        )
      : 0

  if (
    firstTimestamp !==
    secondTimestamp
  ) {
    return (
      secondTimestamp -
      firstTimestamp
    )
  }

  return first.id.localeCompare(
    second.id
  )
}

/* =========================================================
 * Primitive helpers
 * ======================================================= */

function isPickerItemType(
  value: unknown
): value is CollectionItemPickerType {
  return (
    value === 'venue' ||
    value === 'property' ||
    value === 'flow' ||
    value === 'snapshot' ||
    value === 'custom'
  )
}

function isPickerFilterType(
  value: unknown
): value is
  | CollectionItemPickerType
  | 'all' {
  return (
    value === 'all' ||
    isPickerItemType(value)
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
    normalized.length > 200 ||
    /[\r\n]/.test(normalized)
  ) {
    return null
  }

  return normalized
}

function normalizeIdentifierList(
  value: unknown
): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return [
    ...new Set(
      value
        .map(normalizeIdentifier)
        .filter(
          (
            item
          ): item is string =>
            item !== null
        )
    ),
  ]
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

  return normalized
    ? normalized.slice(
        0,
        maximumLength
      )
    : null
}

function normalizeSearchTerms(
  value: unknown
): string[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const terms = [
    ...new Set(
      value
        .filter(
          (
            item
          ): item is string =>
            typeof item ===
            'string'
        )
        .map((item) =>
          item
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, 160)
        )
        .filter(Boolean)
    ),
  ].slice(0, 30)

  return terms.length > 0
    ? terms
    : null
}

function normalizeSelectionLimit(
  value: unknown
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return DEFAULT_SELECTION_LIMIT
  }

  return Math.min(
    MAXIMUM_SELECTION_LIMIT,

    Math.max(
      1,

      Math.trunc(value)
    )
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

function normalizeSafeHref(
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

  if (
    normalized.startsWith('/') &&
    !normalized.startsWith('//') &&
    !normalized.includes('\\') &&
    !/[\r\n]/.test(normalized)
  ) {
    return normalized
  }

  try {
    const parsed =
      new URL(normalized)

    if (
      (
        parsed.protocol !==
          'https:' &&
        parsed.protocol !==
          'http:'
      ) ||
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

/* =========================================================
 * Optional utility shell
 * ======================================================= */

export function CollectionItemPickerPanel({
  children,
}: {
  children: ReactNode
}) {
  return (
    <div className="w-full min-w-0">
      {children}
    </div>
  )
}