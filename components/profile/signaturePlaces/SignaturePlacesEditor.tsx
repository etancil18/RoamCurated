'use client'

import {
  useState,
} from 'react'

import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Pencil,
  Plus,
  X,
} from 'lucide-react'

import SignaturePlacePicker from './SignaturePlacePicker'

import SignaturePlaceVenueImage from './SignaturePlaceVenueImage'

import {
  saveSignaturePlacesAction,
} from '@/app/profile/creator/signaturePlacesActions'

import {
  SIGNATURE_PLACES_MAX_COUNT,
  SIGNATURE_PLACES_TITLE,
  SIGNATURE_PLACE_PROMPTS,
  getSignaturePlacePromptLabel,
  isSignaturePlacePromptKey,
  type SignaturePlacePromptKey,
} from '@/lib/profile/signaturePlaces/constants'

import {
  formatSignaturePlaceCity,
} from '@/lib/profile/signaturePlaces/presentation'

import type {
  SignaturePlaceEditorItem,
  SignaturePlaceSelectionInput,
  SignaturePlaceVenue,
} from '@/lib/profile/signaturePlaces/types'

/* =========================================================
 * Component contract
 * ======================================================= */

type Props = {
  initialItems: SignaturePlaceEditorItem[]

  canDisplayPublicly: boolean
}

type DraftSelection = {
  index: number | null

  promptKey:
    SignaturePlacePromptKey | ''

  venue:
    SignaturePlaceVenue | null

  pickingVenue: boolean
}

type SaveFeedback =
  | {
      type: 'success'

      message: string
    }
  | {
      type: 'error'

      message: string
    }

/* =========================================================
 * Shared presentation
 * ======================================================= */

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#e1bd99] px-5 py-3 text-sm font-semibold text-[#171512] transition hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm font-medium text-white/65 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-35'

const ICON_BUTTON_CLASS =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white/45 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-25'

/* =========================================================
 * Main editor
 * ======================================================= */

export default function SignaturePlacesEditor({
  initialItems,
  canDisplayPublicly,
}: Props) {
  const [
    items,
    setItems,
  ] = useState<
    SignaturePlaceEditorItem[]
  >(
    () => [...initialItems]
  )

  const [
    savedItems,
    setSavedItems,
  ] = useState<
    SignaturePlaceEditorItem[]
  >(
    () => [...initialItems]
  )

  const [
    draft,
    setDraft,
  ] = useState<
    DraftSelection | null
  >(null)

  const [
    isSaving,
    setIsSaving,
  ] = useState(false)

  const [
    feedback,
    setFeedback,
  ] = useState<
    SaveFeedback | null
  >(null)

  const hasUnsavedChanges =
    !areSelectionsEqual(
      items,
      savedItems
    )

  const hasUnavailableVenue =
    items.some(
      (item) =>
        item.venue === null
    )

  const canAdd =
    items.length <
      SIGNATURE_PLACES_MAX_COUNT &&
    !draft &&
    !isSaving

  const canSave =
    hasUnsavedChanges &&
    !hasUnavailableVenue &&
    !draft &&
    !isSaving

  const otherItems =
    draft
      ? items.filter(
          (_, index) =>
            index !== draft.index
        )
      : []

  const excludedVenueIds =
    otherItems.map(
      (item) =>
        item.venueId
    )

  const unavailablePromptKeys =
    new Set(
      otherItems.map(
        (item) =>
          item.promptKey
      )
    )

  /* =====================================================
   * Begin adding a place
   * =================================================== */

  function startAdding() {
    if (!canAdd) {
      return
    }

    setFeedback(null)

    setDraft({
      index:
        null,

      promptKey:
        '',

      venue:
        null,

      pickingVenue:
        true,
    })
  }

  /* =====================================================
   * Begin editing an existing place
   * =================================================== */

  function startEditing(
    index: number
  ) {
    if (
      isSaving ||
      draft
    ) {
      return
    }

    const item =
      items[index]

    if (!item) {
      return
    }

    setFeedback(null)

    setDraft({
      index,

      promptKey:
        item.promptKey,

      venue:
        item.venue,

      pickingVenue:
        item.venue === null,
    })
  }

  /* =====================================================
   * Prompt selection
   * =================================================== */

  function updatePrompt(
    value: string
  ) {
    if (!draft) {
      return
    }

    if (
      value !== '' &&
      (
        !isSignaturePlacePromptKey(
          value
        ) ||
        unavailablePromptKeys.has(
          value
        )
      )
    ) {
      return
    }

    setDraft({
      ...draft,

      promptKey:
        value,
    })
  }

  /* =====================================================
   * Venue selection
   * =================================================== */

  function selectVenue(
    venue: SignaturePlaceVenue
  ) {
    if (
      !draft ||
      excludedVenueIds.includes(
        venue.id
      )
    ) {
      return
    }

    setDraft({
      ...draft,

      venue,

      pickingVenue:
        false,
    })
  }

  /* =====================================================
   * Commit a local draft
   *
   * This does not write to the database.
   * =================================================== */

  function commitDraft() {
    if (
      !draft ||
      !draft.venue ||
      !draft.promptKey ||
      draft.pickingVenue ||
      isSaving
    ) {
      return
    }

    const nextItem:
      SignaturePlaceEditorItem = {
        venueId:
          draft.venue.id,

        promptKey:
          draft.promptKey,

        venue:
          draft.venue,
      }

    const duplicateVenue =
      otherItems.some(
        (item) =>
          item.venueId ===
          nextItem.venueId
      )

    const duplicatePrompt =
      otherItems.some(
        (item) =>
          item.promptKey ===
          nextItem.promptKey
      )

    if (
      duplicateVenue ||
      duplicatePrompt
    ) {
      return
    }

    if (
      draft.index === null
    ) {
      if (
        items.length >=
        SIGNATURE_PLACES_MAX_COUNT
      ) {
        return
      }

      setItems(
        (current) => [
          ...current,
          nextItem,
        ]
      )

    } else {
      const targetIndex =
        draft.index

      setItems(
        (current) =>
          current.map(
            (item, index) =>
              index === targetIndex
                ? nextItem
                : item
          )
      )
    }

    setDraft(null)

    setFeedback(null)
  }

  /* =====================================================
   * Remove a local selection
   * =================================================== */

  function removeSelection(
    index: number
  ) {
    if (
      isSaving ||
      draft
    ) {
      return
    }

    setItems(
      (current) =>
        current.filter(
          (_, currentIndex) =>
            currentIndex !== index
        )
    )

    setFeedback(null)
  }

  /* =====================================================
   * Reorder local selections
   * =================================================== */

  function moveSelection(
    index: number,
    direction: -1 | 1
  ) {
    if (
      isSaving ||
      draft
    ) {
      return
    }

    setItems(
      (current) => {
        const targetIndex =
          index + direction

        if (
          index < 0 ||
          index >= current.length ||
          targetIndex < 0 ||
          targetIndex >= current.length
        ) {
          return current
        }

        const next =
          [...current]

        const moved =
          next[index]

        const target =
          next[targetIndex]

        if (!moved || !target) {
          return current
        }

        next[index] =
          target

        next[targetIndex] =
          moved

        return next
      }
    )

    setFeedback(null)
  }

  /* =====================================================
   * Discard unsaved changes
   * =================================================== */

  function discardChanges() {
    if (
      isSaving ||
      draft
    ) {
      return
    }

    setItems(
      [...savedItems]
    )

    setFeedback(null)
  }

  /* =====================================================
   * Atomic persistence
   *
   * The full ordered selection list is submitted once.
   * =================================================== */

  async function savePlaces() {
    if (!canSave) {
      return
    }

    const snapshot =
      [...items]

    const payload:
      SignaturePlaceSelectionInput[] =
      snapshot.map(
        (item) => ({
          venue_id:
            item.venueId,

          prompt_key:
            item.promptKey,
        })
      )

    setIsSaving(true)

    setFeedback(null)

    try {
      const result =
        await saveSignaturePlacesAction(
          payload
        )

      if (!result.success) {
        setFeedback({
          type:
            'error',

          message:
            result.error,
        })

        return
      }

      setSavedItems(
        snapshot
      )

      setFeedback({
        type:
          'success',

        message:
          snapshot.length === 0
            ? 'Your places have been cleared.'
            : 'Your places are saved.',
      })

    } catch {
      setFeedback({
        type:
          'error',

        message:
          'Your save could not be confirmed. Please refresh the page before trying again.',
      })

    } finally {
      setIsSaving(false)
    }
  }

  /* =====================================================
   * Render
   * =================================================== */

  return (
    <section
      aria-labelledby="signature-places-editor-title"
      className="w-full min-w-0 rounded-[1.75rem] border border-[#e1bd99]/15 bg-gradient-to-br from-[#e1bd99]/[0.045] via-white/[0.018] to-transparent p-4 sm:rounded-[2rem] sm:p-6"
    >
      {/* Header */}

      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="signature-places-editor-title"
            className="max-w-xl font-serif text-[1.65rem] leading-[1.12] tracking-tight text-[#f5f3ef] sm:text-3xl"
          >
            {SIGNATURE_PLACES_TITLE}
          </h2>

          <p className="mt-2 text-sm leading-6 text-white/50">
            Choose up to four places that say something
            about you.
          </p>
        </div>

        <span className="shrink-0 rounded-full border border-[#e1bd99]/15 bg-[#e1bd99]/[0.06] px-3 py-1.5 text-xs font-medium tabular-nums text-[#e1bd99]">
          {items.length}/
          {SIGNATURE_PLACES_MAX_COUNT}
        </span>
      </div>

      {/* Existing selections */}

      {items.length > 0 ? (
        <ol className="mt-5 space-y-2.5">
          {items.map(
            (item, index) => (
              <li
                key={item.venueId}
                className="min-w-0 rounded-2xl border border-white/[0.08] bg-black/15 p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <SignaturePlaceVenueImage
                    cover={
                      item.venue?.cover
                    }
                    className="h-[76px] w-[68px] shrink-0 rounded-xl"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-xs font-medium leading-5 text-[#e1bd99]">
                      {getSignaturePlacePromptLabel(
                        item.promptKey
                      )}
                    </p>

                    {item.venue ? (
                      <>
                        <p className="mt-1 break-words text-sm font-semibold text-white">
                          {item.venue.name}
                        </p>

                        <p className="mt-1 truncate text-xs text-white/40">
                          {formatSignaturePlaceCity({
                            city:
                              item.venue.city,

                            canonicalCity:
                              item.venue.canonicalCity,
                          })}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-amber-200/80">
                        Place unavailable
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={`Edit place ${index + 1}`}
                    disabled={
                      isSaving ||
                      draft !== null
                    }
                    onClick={() =>
                      startEditing(index)
                    }
                    className={
                      ICON_BUTTON_CLASS
                    }
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.055] pt-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move place ${index + 1} up`}
                      disabled={
                        isSaving ||
                        draft !== null ||
                        index === 0
                      }
                      onClick={() =>
                        moveSelection(
                          index,
                          -1
                        )
                      }
                      className={
                        ICON_BUTTON_CLASS
                      }
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      aria-label={`Move place ${index + 1} down`}
                      disabled={
                        isSaving ||
                        draft !== null ||
                        index ===
                          items.length - 1
                      }
                      onClick={() =>
                        moveSelection(
                          index,
                          1
                        )
                      }
                      className={
                        ICON_BUTTON_CLASS
                      }
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={
                      isSaving ||
                      draft !== null
                    }
                    onClick={() =>
                      removeSelection(
                        index
                      )
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs text-white/40 transition hover:text-red-300 disabled:opacity-30"
                  >
                    <X className="h-3.5 w-3.5" />

                    Remove
                  </button>
                </div>
              </li>
            )
          )}
        </ol>
      ) : null}

      {/* Add or edit draft */}

      {draft ? (
        <div className="mt-4 rounded-2xl border border-[#e1bd99]/20 bg-black/20 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-white">
              {draft.index === null
                ? 'Add a place'
                : 'Edit place'}
            </h3>

            <button
              type="button"
              aria-label="Cancel editing place"
              onClick={() =>
                setDraft(null)
              }
              className={
                ICON_BUTTON_CLASS
              }
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Prompt selection */}

          <label className="mt-4 block text-sm font-medium text-[#e0dcd5]">
            Choose a prompt

            <select
              value={draft.promptKey}
              onChange={(event) =>
                updatePrompt(
                  event.target.value
                )
              }
              className="mt-2 min-h-12 w-full min-w-0 rounded-xl border border-white/10 bg-[#18191c] px-3 py-3 text-base text-white outline-none transition focus:border-[#e1bd99]/60 sm:text-sm"
            >
              <option value="">
                What does this place mean to you?
              </option>

              {SIGNATURE_PLACE_PROMPTS.map(
                (prompt) => (
                  <option
                    key={prompt.key}
                    value={prompt.key}
                    disabled={
                      unavailablePromptKeys.has(
                        prompt.key
                      )
                    }
                  >
                    {prompt.label}
                  </option>
                )
              )}
            </select>
          </label>

          {/* Progressively reveal venue search */}

          {draft.promptKey ? (
            <div className="mt-5">
              {draft.venue ? (
                <div className="mb-3 flex min-w-0 items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                  <SignaturePlaceVenueImage
                    cover={
                      draft.venue.cover
                    }
                    className="h-14 w-14 shrink-0 rounded-lg"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-white">
                      {draft.venue.name}
                    </p>

                    <p className="mt-1 truncate text-xs text-white/45">
                      {formatSignaturePlaceCity({
                        city:
                          draft.venue.city,

                        canonicalCity:
                          draft.venue.canonicalCity,
                      })}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,

                          pickingVenue:
                            !draft.pickingVenue,
                        })
                      }
                      className="mt-1 min-h-8 text-xs font-medium text-[#e1bd99]"
                    >
                      {draft.pickingVenue
                        ? 'Keep this place'
                        : 'Change place'}
                    </button>
                  </div>
                </div>
              ) : null}

              {draft.pickingVenue ||
              !draft.venue ? (
                <SignaturePlacePicker
                  excludedVenueIds={
                    excludedVenueIds
                  }
                  disabled={isSaving}
                  onSelect={
                    selectVenue
                  }
                />
              ) : null}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={
                !draft.promptKey ||
                !draft.venue ||
                draft.pickingVenue
              }
              onClick={
                commitDraft
              }
              className={
                PRIMARY_BUTTON_CLASS
              }
            >
              <Check className="h-4 w-4" />

              {draft.index === null
                ? 'Add place'
                : 'Update place'}
            </button>

            <button
              type="button"
              onClick={() =>
                setDraft(null)
              }
              className={
                SECONDARY_BUTTON_CLASS
              }
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Add another place */}

      {items.length <
        SIGNATURE_PLACES_MAX_COUNT &&
      !draft ? (
        <button
          type="button"
          disabled={!canAdd}
          onClick={
            startAdding
          }
          className="mt-4 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#e1bd99]/30 bg-[#e1bd99]/[0.025] px-4 text-sm font-medium text-[#e1bd99] transition hover:border-[#e1bd99]/60 hover:bg-[#e1bd99]/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e1bd99] disabled:opacity-35"
        >
          <Plus className="h-4 w-4" />

          {items.length === 0
            ? 'Add your first place'
            : 'Add another place'}
        </button>
      ) : null}

      {/* Visibility information */}

      {!canDisplayPublicly ? (
        <p className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-xs leading-5 text-white/55">
          You can save your places now. They will appear
          publicly once your profile is public and has a
          username.
        </p>
      ) : null}

      {/* Unavailable selections */}

      {hasUnavailableVenue ? (
        <p className="mt-4 rounded-xl border border-amber-300/15 bg-amber-300/[0.045] px-3.5 py-3 text-xs leading-5 text-amber-200/75">
          Replace or remove unavailable places before
          saving your changes.
        </p>
      ) : null}

      {/* Save feedback */}

      {feedback ? (
        <div
          role={
            feedback.type === 'error'
              ? 'alert'
              : 'status'
          }
          className={[
            'mt-4 flex items-center gap-2 rounded-xl px-3.5 py-3 text-sm leading-5',

            feedback.type === 'success'
              ? 'bg-emerald-400/[0.06] text-emerald-200'
              : 'bg-red-400/[0.06] text-red-200',
          ].join(' ')}
        >
          {feedback.type ===
          'success' ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : null}

          {feedback.message}
        </div>
      ) : null}

      {/* Explicit save controls */}

      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p
              aria-live="polite"
              className={[
                'text-xs font-medium',

                hasUnsavedChanges
                  ? 'text-[#e1bd99]'
                  : 'text-white/45',
              ].join(' ')}
            >
              {isSaving
                ? 'Saving your places…'
                : hasUnsavedChanges
                  ? 'Unsaved changes'
                  : 'All changes saved'}
            </p>

            {hasUnsavedChanges &&
            !draft ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={
                  discardChanges
                }
                className="mt-1 min-h-9 text-xs text-white/45 underline-offset-4 hover:text-white hover:underline disabled:opacity-30"
              >
                Discard changes
              </button>
            ) : null}
          </div>

          <button
            type="button"
            disabled={!canSave}
            onClick={() => {
              void savePlaces()
            }}
            className={
              PRIMARY_BUTTON_CLASS
            }
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />

                Saving…
              </>
            ) : (
              'Save my places'
            )}
          </button>
        </div>
      </div>
    </section>
  )
}

/* =========================================================
 * Selection comparison
 *
 * Compare canonical venue identifiers, prompt keys
 * and array order.
 *
 * Venue metadata changes do not constitute unsaved
 * profile personalization changes.
 * ======================================================= */

function areSelectionsEqual(
  first: SignaturePlaceEditorItem[],
  second: SignaturePlaceEditorItem[]
): boolean {
  if (
    first.length !== second.length
  ) {
    return false
  }

  return first.every(
    (item, index) =>
      item.venueId ===
        second[index]?.venueId &&
      item.promptKey ===
        second[index]?.promptKey
  )
}