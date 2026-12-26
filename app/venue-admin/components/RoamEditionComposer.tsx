'use client'

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'

import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'

import {
  uploadEditorialMedia,
} from '@/lib/editorial/compositionUpload.client'

import {
  EDITORIAL_PAGE_TYPES,
  EDITORIAL_METADATA_LIMITS,
  EDITORIAL_MEDIA_ACCEPT,
  type EditorialBlockRecord,
  type EditorialEditionStatus,
  type EditorialMediaAssetRecord,
} from '@/lib/editorial/compositionContracts'

import type {
  EditorialCompositionReadResult,
} from '@/lib/editorial/compositionRead.server'

import {
  SUPPORTED_CITIES,
  normalizeCityKey,
} from '@/lib/cities/normalizeCity'

/* ============================================================
 * ROAM EDITORIAL COMPOSER
 *
 * Initial functional composition workspace.
 *
 * Separate from the existing legacy Edition builder.
 * ============================================================ */

export type ComposerLibraryEdition = {
  id: string
  title: string
  city: string | null
  status: EditorialEditionStatus
  is_public: boolean
  working_revision_id: string | null
  published_revision_id: string | null
  updated_at: string
}

type Props = {
  editions: ComposerLibraryEdition[]
}

const MUTATION_ENDPOINT =
  '/api/venue-admin/editorial/composition'

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-700 bg-[#0b1423] px-3 py-2.5 text-sm text-white outline-none focus:border-blue-400 disabled:opacity-50'

const BUTTON_CLASS =
  'rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 transition hover:border-slate-400 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40'

const PRIMARY_BUTTON_CLASS =
  'rounded-lg bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-40'

const PANEL_CLASS =
  'min-w-0 rounded-2xl border border-slate-700/60 bg-[#101e30] p-4'

const EDITORIAL_BLOCK_CHOICES = [
  'heading',
  'subheading',
  'paragraph',
  'image',
  'video',
  'caption',
  'quote',
  'author_profile',
  'venue_reference',
  'collection_reference',
  'divider',
] as const

const TEXT_BLOCK_TYPES = new Set([
  'heading',
  'subheading',
  'paragraph',
  'caption',
  'quote',
])

const EDITORIAL_VENUE_CITIES =
  SUPPORTED_CITIES.filter((city) =>
    [
      'atl',
      'nyc',
      'la',
      'london',
      'lisbon',
      'porto',
    ].includes(city.value),
  )

/* ============================================================
 * EDITORIAL VENUE SEARCH
 *
 * Reuse the existing authenticated canonical venue search API.
 * Only selected database UUIDs are submitted as references.
 * ============================================================ */

const VENUE_SEARCH_ENDPOINT =
  '/api/venue-admin/editorial/venues/search'

const VENUE_SEARCH_MIN_LENGTH = 2
const VENUE_SEARCH_MAX_LENGTH = 120
const VENUE_SEARCH_LIMIT = 20
const VENUE_SEARCH_DEBOUNCE_MS = 300

type EditorialVenueSearchResult = {
  id: string
  name: string
  city: string | null
  matched_on: string | null
}

/* ============================================================
 * REQUEST HELPERS
 * ============================================================ */

async function request<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...init,

    credentials: 'same-origin',

    cache: 'no-store',

    headers: {
      'Content-Type': 'application/json',
    },
  })

  const payload: unknown = await response
    .json()
    .catch(() => null)

  if (!response.ok) {
    if (
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof payload.error === 'string'
    ) {
      throw new Error(payload.error)
    }

    throw new Error(
      `Editorial request failed (${response.status}).`,
    )
  }

  return payload as T
}

async function mutate(
  body: Record<string, unknown>,
) {
  return request(
    MUTATION_ENDPOINT,
    {
      method: 'POST',

      body: JSON.stringify(body),
    },
  )
}

function readFormString(
  form: FormData,
  key: string,
): string {
  const value = form.get(key)

  return typeof value === 'string'
    ? value.trim()
    : ''
}

function nullableFormString(
  form: FormData,
  key: string,
): string | null {
  return readFormString(form, key) || null
}

function contentString(
  block: EditorialBlockRecord,
  key: string,
): string {
  const value = block.content[key]

  return typeof value === 'string'
    ? value
    : ''
}

function moveItem(
  ids: string[],
  id: string,
  direction: -1 | 1,
): string[] {
  const next = [...ids]

  const index = next.indexOf(id)

  const destination = index + direction

  if (
    index < 0 ||
    destination < 0 ||
    destination >= next.length
  ) {
    return next
  }

  ;[next[index], next[destination]] = [
    next[destination],
    next[index],
  ]

  return next
}

function formatLabel(
  value: string,
): string {
  return value.replaceAll('_', ' ')
}

/* ============================================================
 * FORM CONTROLS
 * ============================================================ */

function CitySelect({
  defaultValue,
}: {
  defaultValue?: string | null
}) {
  return (
    <select
      name="city"
      defaultValue={
        normalizeCityKey(defaultValue ?? '')
      }
      className={INPUT_CLASS}
    >
      <option value="">
        Select a city
      </option>

      {EDITORIAL_VENUE_CITIES.map((city) => (
        <option
          key={city.value}
          value={city.value}
        >
          {city.label}
        </option>
      ))}
    </select>
  )
}

/* ============================================================
 * EDITORIAL VENUE — SEARCHABLE REFERENCE SELECTOR
 *
 * Searches the canonical venue inventory through the existing
 * administrator-only search endpoint.
 *
 * Search text and selected venue identity remain independent.
 * Free-text venue names are never submitted as target IDs.
 *
 * Same-city results are prioritized, while references to
 * venues in other cities remain selectable.
 *
 * Debounced requests are cancelled when superseded or when
 * the selector is unmounted.
 * ============================================================ */

function VenueReferenceSelector({
  editionCity,
  attachedVenueId,
  disabled,
  onSave,
}: {
  editionCity: string | null
  attachedVenueId: string | null
  disabled: boolean
  onSave: (venue: EditorialVenueSearchResult) => void
}) {
  const requestVersionRef = useRef(0)

  const [query, setQuery] =
    useState('')

  const [results, setResults] =
    useState<EditorialVenueSearchResult[]>([])

  const [selectedVenue, setSelectedVenue] =
    useState<EditorialVenueSearchResult | null>(
      null,
    )

  const [searching, setSearching] =
    useState(false)

  const [searchError, setSearchError] =
    useState<string | null>(null)

  const [hasSearched, setHasSearched] =
    useState(false)

  const normalizedQuery =
    query.replace(/\s+/g, ' ').trim()

  const normalizedEditionCity =
    normalizeCityKey(editionCity ?? '')

  useEffect(() => {
    const searchQuery =
      query.replace(/\s+/g, ' ').trim()

    if (
      searchQuery.length < VENUE_SEARCH_MIN_LENGTH ||
      searchQuery.length > VENUE_SEARCH_MAX_LENGTH ||
      disabled
    ) {
      return
    }

    const controller =
      new AbortController()

    const requestVersion =
      requestVersionRef.current

    const timeout = window.setTimeout(() => {
      async function searchVenues() {
        try {
          const params = new URLSearchParams({
            q: searchQuery,

            limit: String(VENUE_SEARCH_LIMIT),
          })

          const result = await request<{
            venues: EditorialVenueSearchResult[]
          }>(
            `${VENUE_SEARCH_ENDPOINT}?${params.toString()}`,
            {
              signal: controller.signal,
            },
          )

          if (
            controller.signal.aborted ||
            requestVersion !== requestVersionRef.current
          ) {
            return
          }

          const venues =
            Array.isArray(result.venues)
              ? result.venues
              : []

          // Prefer the Edition's city without restricting
          // the search to that city.

          const orderedVenues =
            normalizedEditionCity
              ? [...venues].sort((a, b) => {
                  const aMatches =
                    normalizeCityKey(a.city ?? '') ===
                    normalizedEditionCity

                  const bMatches =
                    normalizeCityKey(b.city ?? '') ===
                    normalizedEditionCity

                  return Number(bMatches) -
                    Number(aMatches)
                })
              : venues

          setResults(orderedVenues)

          setHasSearched(true)

          setSearchError(null)
        } catch (error) {
          if (
            controller.signal.aborted ||
            requestVersion !== requestVersionRef.current
          ) {
            return
          }

          setResults([])

          setHasSearched(false)

          setSearchError(
            error instanceof Error
              ? error.message
              : 'Could not search venues.',
          )
        } finally {
          if (
            !controller.signal.aborted &&
            requestVersion === requestVersionRef.current
          ) {
            setSearching(false)
          }
        }
      }

      void searchVenues()
    }, VENUE_SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeout)

      controller.abort()
    }
  }, [
    query,
    normalizedEditionCity,
    disabled,
  ])

  function changeQuery(value: string) {
    requestVersionRef.current += 1

    const normalized =
      value.replace(/\s+/g, ' ').trim()

    setQuery(value)

    setSelectedVenue(null)

    setResults([])

    setSearchError(null)

    setHasSearched(false)

    setSearching(
      normalized.length >= VENUE_SEARCH_MIN_LENGTH &&
      normalized.length <= VENUE_SEARCH_MAX_LENGTH,
    )
  }

  function selectVenue(
    venue: EditorialVenueSearchResult,
  ) {
    requestVersionRef.current += 1

    setSelectedVenue(venue)

    setQuery('')

    setResults([])

    setSearching(false)

    setHasSearched(false)

    setSearchError(null)
  }

  function clearSelectedVenue() {
    requestVersionRef.current += 1

    setSelectedVenue(null)

    setQuery('')

    setResults([])

    setSearching(false)

    setHasSearched(false)

    setSearchError(null)
  }

  function saveVenue(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      disabled ||
      !selectedVenue ||
      selectedVenue.id === attachedVenueId
    ) {
      return
    }

    onSave(selectedVenue)
  }

  return (
    <form
      className="space-y-3"
      onSubmit={saveVenue}
    >
      {attachedVenueId && (
        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
          <p className="text-xs font-medium text-emerald-300">
            Venue reference attached
          </p>

          <p className="mt-1 text-xs leading-5 text-slate-400">
            Search for another venue to replace the
            existing reference.
          </p>
        </div>
      )}

      <label className="block space-y-2">
        <span className="text-xs text-slate-400">
          {attachedVenueId
            ? 'Replace venue'
            : 'Find a venue'}
        </span>

        <input
          type="search"
          value={query}
          disabled={disabled}
          maxLength={VENUE_SEARCH_MAX_LENGTH}
          autoComplete="off"
          placeholder="Search Roam venues..."
          className={INPUT_CLASS}
          onChange={(event) =>
            changeQuery(event.target.value)
          }
        />
      </label>

      {!selectedVenue &&
        normalizedQuery.length > 0 &&
        normalizedQuery.length <
          VENUE_SEARCH_MIN_LENGTH && (
          <p className="text-xs text-slate-500">
            Enter at least two characters.
          </p>
        )}

      {searching && !disabled && (
        <p
          role="status"
          className="text-xs text-blue-300"
        >
          Searching venues…
        </p>
      )}

      {searchError && (
        <p
          role="alert"
          className="text-xs text-red-300"
        >
          {searchError}
        </p>
      )}

      {!searching &&
        hasSearched &&
        normalizedQuery.length >=
          VENUE_SEARCH_MIN_LENGTH &&
        results.length === 0 && (
          <p className="text-xs text-slate-400">
            No venues found. Try a different name.
          </p>
        )}

      {!selectedVenue && results.length > 0 && (
        <div
          aria-label="Venue search results"
          className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-700 bg-[#0b1423] p-1"
        >
          {results.map((venue) => {
            const venueCity =
              normalizeCityKey(venue.city ?? '')

            const cityLabel =
              SUPPORTED_CITIES.find(
                (city) => city.value === venueCity,
              )?.label ??
              venue.city ??
              'City unavailable'

            return (
              <button
                key={venue.id}
                type="button"
                disabled={disabled}
                onClick={() =>
                  selectVenue(venue)
                }
                className={[
                  'w-full rounded-md px-3 py-2.5',
                  'text-left transition',
                  'hover:bg-white/5',
                  'disabled:opacity-40',
                  venue.id === attachedVenueId
                    ? 'bg-emerald-500/5'
                    : '',
                ].join(' ')}
              >
                <span className="block text-sm font-medium text-white">
                  {venue.name}
                </span>

                <span className="mt-1 block text-xs text-slate-400">
                  {cityLabel}

                  {venue.id === attachedVenueId && (
                    <span className="ml-2 text-emerald-300">
                      · Attached
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {selectedVenue && (
        <div className="rounded-lg border border-blue-400/40 bg-blue-500/10 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                {selectedVenue.name}
              </p>

              <p className="mt-1 text-xs text-slate-400">
                {
                  SUPPORTED_CITIES.find(
                    (city) =>
                      city.value ===
                      normalizeCityKey(
                        selectedVenue.city ?? '',
                      ),
                  )?.label ??
                  selectedVenue.city ??
                  'City unavailable'
                }
              </p>
            </div>

            <button
              type="button"
              disabled={disabled}
              aria-label="Clear selected venue"
              className="shrink-0 rounded-md px-2 py-1 text-sm text-slate-400 transition hover:bg-white/10 hover:text-white"
              onClick={clearSelectedVenue}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={
          disabled ||
          !selectedVenue ||
          selectedVenue.id === attachedVenueId
        }
        className={`${BUTTON_CLASS} w-full`}
      >
        {selectedVenue &&
        selectedVenue.id === attachedVenueId
          ? 'Already attached'
          : attachedVenueId
            ? 'Replace venue reference'
            : 'Attach venue reference'}
      </button>
    </form>
  )
}

/* ============================================================
 * MEDIA ASSOCIATION SELECTOR
 *
 * Only existing ready media is selectable.
 * Original uploads are processed before attachment.
 * ============================================================ */

function MediaSelector({
  label,
  assets,
  selectedAssetId,
  onChange,
}: {
  label: string
  assets: EditorialMediaAssetRecord[]
  selectedAssetId: string | null
  onChange: (assetId: string | null) => void
}) {
  return (
    <label className="block space-y-2">
      <span className="text-xs text-slate-400">
        {label}
      </span>

      <select
        className={INPUT_CLASS}
        value={selectedAssetId ?? ''}
        onChange={(event) =>
          onChange(event.target.value || null)
        }
      >
        <option value="">
          No media selected
        </option>

        {assets.map((asset, index) => (
          <option
            key={asset.id}
            value={asset.id}
            disabled={
              asset.processing_status !== 'ready'
            }
          >
            {formatLabel(asset.media_type)} {index + 1}
            {' · '}
            {formatLabel(asset.processing_status)}
          </option>
        ))}
      </select>
    </label>
  )
}

/* ============================================================
 * EDITORIAL MEDIA PREVIEW
 *
 * Uses the authorized administrator-only media endpoint.
 * Only processed and ready assets are rendered.
 * Original media remains private.
 * ============================================================ */

function editorialMediaPreviewUrl(
  asset: EditorialMediaAssetRecord,
) {
  return `/api/venue-admin/editorial/${encodeURIComponent(
    asset.edition_id,
  )}/composition/media/${encodeURIComponent(
    asset.id,
  )}`
}

function EditorialMediaPreview({
  asset,
}: {
  asset: EditorialMediaAssetRecord
}) {
  if (
    asset.processing_status !== 'ready'
  ) {
    return null
  }

  const url =
    editorialMediaPreviewUrl(asset)

  if (asset.media_type === 'video') {
    return (
      <video
        key={asset.id}
        src={url}
        poster={`${url}?kind=poster`}
        muted
        playsInline
        controls
        preload="metadata"
        className="mx-auto max-h-[600px] w-full rounded-sm object-contain"
      />
    )
  }

  return (
    <Image
      src={url}
      alt=""
      width={asset.width ?? 1200}
      height={asset.height ?? 1600}
      unoptimized
      className="mx-auto max-h-[600px] w-full rounded-sm object-contain"
    />
  )
}

/* ============================================================
 * CONTENT PREVIEW
 *
 * Renders plain-text content using React's escaped text.
 * Photography and video use authorized processed media.
 * ============================================================ */

function BlockPreview({
  block,
  asset,
  hasReference,
}: {
  block: EditorialBlockRecord
  asset: EditorialMediaAssetRecord | null
  hasReference: boolean
}) {
  const content =
    contentString(block, 'text')

  switch (block.block_type) {
    case 'heading':
      return (
        <h2 className="font-serif text-3xl leading-tight">
          {content || 'Heading'}
        </h2>
      )

    case 'subheading':
      return (
        <h3 className="font-serif text-xl">
          {content || 'Subheading'}
        </h3>
      )

    case 'paragraph':
      return (
        <p className="whitespace-pre-wrap font-serif leading-7">
          {content}
        </p>
      )

    case 'caption':
      return (
        <p className="text-xs italic leading-5 text-stone-600">
          {content}
        </p>
      )

    case 'quote':
      return (
        <blockquote className="border-l border-stone-400 pl-5 font-serif text-2xl italic leading-relaxed">
          {content}
        </blockquote>
      )

    case 'author_profile':
      return (
        <div className="space-y-3">
          <h3 className="font-serif text-2xl">
            {contentString(block, 'name')}
          </h3>

          <p className="whitespace-pre-wrap font-serif leading-7">
            {contentString(block, 'bio')}
          </p>
        </div>
      )

    // ========================================================
    // EDITORIAL MEDIA — ACTUAL IMAGE AND VIDEO PREVIEW
    // ========================================================

    case 'image':
    case 'video':
      if (
        asset &&
        asset.processing_status === 'ready' &&
        asset.media_type === block.block_type
      ) {
        return (
          <EditorialMediaPreview
            asset={asset}
          />
        )
      }

      return (
        <div className="flex aspect-[4/3] items-center justify-center border border-dashed border-stone-400 bg-stone-200 px-4 text-center text-sm text-stone-500">
          {`Attach ${block.block_type}`}
        </div>
      )

    case 'venue_reference':
    case 'collection_reference':
      return (
        <div className="border-t border-stone-300 py-3 text-sm text-stone-600">
          {hasReference
            ? 'Reference attached'
            : 'Reference not yet selected'}
        </div>
      )

    case 'divider':
      return (
        <hr className="border-stone-400" />
      )

    default:
      return (
        <p className="text-sm text-stone-500">
          Preview unavailable for this block.
        </p>
      )
  }
}

/* ============================================================
 * EDITORIAL COMPOSER
 * ============================================================ */

export default function RoamEditionComposer({
  editions,
}: Props) {
  const router = useRouter()

  const busyRef = useRef(false)

  const [busy, setBusy] = useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const [notice, setNotice] =
    useState<string | null>(null)

  const [selectedEditionId, setSelectedEditionId] =
    useState<string | null>(null)

  const [composition, setComposition] =
    useState<EditorialCompositionReadResult | null>(
      null,
    )

  const [selectedPageId, setSelectedPageId] =
    useState<string | null>(null)

  const revision =
    composition?.revision ?? null

  const pages =
    composition?.pages ?? []

  const selectedPage =
    pages.find(
      (page) => page.id === selectedPageId,
    ) ?? null

  const pageBlocks =
    composition?.blocks.filter(
      (block) =>
        block.page_id === selectedPageId,
    ) ?? []

  /* ========================================================
   * EDITORIAL MEDIA — COVER AND PAGE BACKGROUND
   *
   * Resolve media through existing revision associations.
   * No changes to the association or mutation contracts.
   * ====================================================== */

  const coverAssetId =
    composition?.mediaAssociations.find(
      (association) =>
        association.usage_role === 'cover',
    )?.asset_id

  const coverAsset =
    composition?.mediaAssets.find(
      (asset) =>
        asset.id === coverAssetId &&
        asset.media_type === 'image' &&
        asset.processing_status === 'ready',
    ) ?? null

  const backgroundAssetId =
    composition?.mediaAssociations.find(
      (association) =>
        association.usage_role === 'page_background' &&
        association.page_id === selectedPageId,
    )?.asset_id

  const backgroundAsset =
    composition?.mediaAssets.find(
      (asset) =>
        asset.id === backgroundAssetId &&
        asset.media_type === 'image' &&
        asset.processing_status === 'ready',
    ) ?? null

  const canEdit =
    composition?.edition.status !== 'archived'

    && revision?.status === 'draft'

  /* ========================================================
   * COMPOSABLE EDITIONS — PUBLICATION STATE
   *
   * Publication state belongs to the Edition itself,
   * independently of any currently open working revision.
   *
   * An existing published revision can remain live
   * while a newer revision is being composed.
   *
   * Publishing requires an approved working revision.
   * Unpublishing does not delete that published revision.
   * ====================================================== */

  const hasPublishedRevision =
    Boolean(
      composition?.edition.published_revision_id,
    )

  const isEditionPublic =
    composition?.edition.is_public === true

  const canPublishRevision =
    Boolean(
      composition &&
      revision &&
      composition.edition.status !== 'archived' &&
      composition.edition.working_revision_id ===
        revision.id &&
      revision.status === 'approved',
    )

  const canManageVisibility =
    Boolean(
      composition &&
      hasPublishedRevision &&
      composition.edition.status !== 'archived',
    )

  /* ========================================================
   * SERIALIZE EDITOR OPERATIONS
   *
   * One mutation at a time.
   * Reload the latest server composition after changes.
   * ====================================================== */

  async function run(
    operation: () => Promise<void>,
  ) {
    if (busyRef.current) return

    busyRef.current = true

    setBusy(true)

    setError(null)

    setNotice(null)

    try {
      await operation()
    } catch (operationError) {
      setError(
        operationError instanceof Error
          ? operationError.message
          : 'Editorial operation failed.',
      )
    } finally {
      busyRef.current = false

      setBusy(false)
    }
  }

  async function loadComposition(
    editionId: string,
  ) {
    setSelectedEditionId(editionId)

    setComposition(null)

    const result = await request<{
      composition: EditorialCompositionReadResult
    }>(
      `/api/venue-admin/editorial/${encodeURIComponent(
        editionId,
      )}/composition?scope=working`,
    )

    setComposition(result.composition)

    setSelectedPageId((current) => {
      if (
        result.composition.pages.some(
          (page) => page.id === current,
        )
      ) {
        return current
      }

      return result.composition.pages[0]?.id ?? null
    })
  }

  async function changeRevision(
    body: Record<string, unknown>,
  ) {
    if (!composition || !revision) return

    await run(async () => {
      await mutate({
        ...body,

        editionId:
          composition.edition.id,

        revisionId:
          revision.id,

        expectedEditVersion:
          revision.edit_version,
      })

      await loadComposition(
        composition.edition.id,
      )
    })
  }

  /* ========================================================
   * CREATE EDITION
   * ====================================================== */

  function createEdition(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const formElement = event.currentTarget

    const form = new FormData(formElement)

    void run(async () => {
      await mutate({
        action:
          'create_edition',

        edition_type:
          'roam_curated',

        title:
          readFormString(form, 'title'),

        city:
          nullableFormString(form, 'city'),
      })

      formElement.reset()

      router.refresh()

      setNotice(
        'Edition created. Select it from the library to begin writing.',
      )
    })
  }

  /* ========================================================
   * OPEN OR CREATE WORKING REVISION
   * ====================================================== */

  function startWorkingRevision() {
    if (!composition) return

    const edition = composition.edition

    void run(async () => {
      await mutate({
        action:
          'get_or_create_working_revision',

        editionId:
          edition.id,

        expectedPublishedRevisionId:
          edition.published_revision_id,
      })

      await loadComposition(edition.id)

      router.refresh()
    })
  }

  /* ========================================================
   * UPDATE EDITORIAL METADATA
   * ====================================================== */

  function saveMetadata(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const form =
      new FormData(event.currentTarget)

    void changeRevision({
      action:
        'update_metadata',

      patch: {
        title:
          readFormString(form, 'title'),

        subtitle:
          nullableFormString(form, 'subtitle'),

        description:
          nullableFormString(form, 'description'),

        city:
          nullableFormString(form, 'city'),
      },
    })
  }

  /* ========================================================
   * CREATE PAGE
   * ====================================================== */

  function createPage(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const form =
      new FormData(event.currentTarget)

    void changeRevision({
      action:
        'mutate_pages',

      operation:
        'create',

      pageId:
        null,

      payload: {
        page_type:
          readFormString(form, 'page_type'),
      },
    })
  }

  /* ========================================================
   * DELETE PAGE
   *
   * Reuse the existing revision-aware page deletion mutation.
   *
   * Accessible from both the page library and the selected
   * page's content controls.
   *
   * The existing server remains authoritative over deletion.
   * The composition reload preserves an existing selection
   * or selects the first remaining page.
   * ====================================================== */

  function deletePage(pageId: string) {
    if (
      busyRef.current ||
      !composition ||
      !revision ||
      !canEdit ||
      !pages.some((page) => page.id === pageId)
    ) {
      return
    }

    if (
      !window.confirm(
        'Delete this page and all of its content?',
      )
    ) {
      return
    }

    void changeRevision({
      action:
        'mutate_pages',

      operation:
        'delete',

      pageId,

      payload: {},
    })
  }

  /* ========================================================
   * CREATE BLOCK
   * ====================================================== */

  function createBlock(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (!selectedPageId) return

    const form =
      new FormData(event.currentTarget)

    void changeRevision({
      action:
        'mutate_blocks',

      operation:
        'create',

      pageId:
        selectedPageId,

      blockId:
        null,

      payload: {
        block_type:
          readFormString(form, 'block_type'),

        content: {},
      },
    })
  }

  /* ========================================================
   * UPLOAD AND PROCESS EDITORIAL MEDIA
   * ====================================================== */

  function uploadMedia(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      !composition ||
      !revision ||
      !canEdit
    ) {
      return
    }

    const form = new FormData(
      event.currentTarget,
    )

    const file = form.get('editorial_media')

    if (
      !(file instanceof File) ||
      file.size === 0
    ) {
      setError(
        'Select a photograph or video to upload.',
      )

      return
    }

    const editionId =
      composition.edition.id

    void run(async () => {
      try {
        const { assetId } =
          await uploadEditorialMedia({
            editionId,

            revisionId: revision.id,

            expectedEditVersion:
              revision.edit_version,

            file,
          })

        await request(
          `/api/venue-admin/editorial/${editionId}/composition/media/${assetId}`,
          {
            method: 'POST',
          },
        )
      } catch (uploadError) {
        await loadComposition(
          editionId,
        ).catch(() => undefined)

        throw uploadError
      }

      await loadComposition(
        editionId,
      )

      setNotice(
        'Media is ready to add to your Edition.',
      )
    })
  }

  /* ========================================================
   * COMPOSABLE EDITIONS — PUBLISH APPROVED REVISION
   *
   * The existing server publication function owns:
   * - Publication eligibility.
   * - Approved revision validation.
   * - Structural readiness.
   * - Published revision promotion.
   * - Edition metadata synchronization.
   * - Existing publication-related database triggers.
   *
   * No direct database writes are performed by the client.
   *
   * Publication clears the working revision pointer,
   * preserves historical revisions and makes the approved
   * revision the publicly accessible version.
   * ====================================================== */

  function publishRevision() {
    if (
      busyRef.current ||
      !composition ||
      !revision ||
      !canPublishRevision
    ) {
      return
    }

    const edition =
      composition.edition

    const approvedRevision =
      revision

    const confirmationMessage =
      edition.is_public
        ? 'Publish this approved revision? It will replace the currently public version of this Edition. The previous revision will be preserved.'
        : edition.published_revision_id
          ? 'Publish this approved revision and make the Edition publicly accessible again? The previous published revision will be preserved.'
          : 'Publish this Edition? It will become publicly accessible in the Roam Editions library.'

    if (
      !window.confirm(confirmationMessage)
    ) {
      return
    }

    void run(async () => {
      await mutate({
        action:
          'publish_revision',

        editionId:
          edition.id,

        revisionId:
          approvedRevision.id,

        expectedEditVersion:
          approvedRevision.edit_version,

        expectedPublishedRevisionId:
          edition.published_revision_id,

        expectedIsPublic:
          edition.is_public,
      })

      await loadComposition(
        edition.id,
      )

      router.refresh()

      setNotice(
        'Edition published successfully.',
      )
    })
  }

  /* ========================================================
   * COMPOSABLE EDITIONS — PUBLICATION VISIBILITY
   *
   * Unpublishing changes public visibility without
   * deleting editorial revisions or media.
   *
   * Republication restores the existing approved
   * published revision, not an unfinished working draft.
   *
   * The server remains authoritative over eligibility.
   * ====================================================== */

  function setPublicationVisibility(
    isPublic: boolean,
  ) {
    if (
      busyRef.current ||
      !composition ||
      !canManageVisibility
    ) {
      return
    }

    const edition =
      composition.edition

    if (
      !edition.published_revision_id ||
      edition.is_public === isPublic
    ) {
      return
    }

    const confirmationMessage =
      isPublic
        ? 'Republish the previously published revision? Any newer working revision will remain private. Save any unsaved edits before continuing.'
        : 'Unpublish this Edition? It will be removed from public access, but its published revision, working revision and media will be preserved. Save any unsaved edits before continuing.'

    if (
      !window.confirm(confirmationMessage)
    ) {
      return
    }

    void run(async () => {
      await mutate({
        action:
          'set_visibility',

        editionId:
          edition.id,

        expectedPublishedRevisionId:
          edition.published_revision_id,

        expectedIsPublic:
          edition.is_public,

        isPublic,
      })

      await loadComposition(
        edition.id,
      )

      router.refresh()

      setNotice(
        isPublic
          ? 'Edition republished successfully.'
          : 'Edition unpublished. Its editorial content and revision history have been preserved.',
      )
    })
  }

  /* ========================================================
   * RENDER COMPOSER
   * ====================================================== */

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl text-white">
            Editorial Composer
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Create and compose a Roam editorial.
          </p>
        </div>

        {busy && (
          <span className="text-sm text-blue-300">
            Working…
          </span>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-sm text-emerald-200"
        >
          {notice}
        </div>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[260px_minmax(0,1fr)_340px]">
        {/* ==================================================
            EDITION AND PAGE LIBRARY
        ================================================== */}

        <aside className={`${PANEL_CLASS} space-y-5`}>
          <h2 className="text-sm font-semibold">
            Edition library
          </h2>

          <form
            onSubmit={createEdition}
            className="space-y-2"
          >
            <fieldset disabled={busy} className="space-y-2">
              <input
                name="title"
                required
                maxLength={160}
                placeholder="New Edition title"
                className={INPUT_CLASS}
              />

              <CitySelect />

              <button
                type="submit"
                className={PRIMARY_BUTTON_CLASS}
              >
                + New Edition
              </button>
            </fieldset>
          </form>

          <div className="space-y-2">
            {editions.map((edition) => (
              <button
                key={edition.id}
                type="button"
                disabled={busy}
                onClick={() => void run(
                  () => loadComposition(edition.id),
                )}
                className={[
                  'w-full rounded-lg border p-3 text-left text-sm',

                  edition.id === selectedEditionId
                    ? 'border-blue-400 bg-blue-500/10'
                    : 'border-slate-700 hover:border-slate-500',
                ].join(' ')}
              >
                <span className="block font-medium">
                  {edition.title}
                </span>

                <span className="mt-1 block text-xs text-slate-400">
                  {edition.is_public ? 'Published' : 'Private'}
                </span>
              </button>
            ))}
          </div>

          {composition && (
            <button
              type="button"
              disabled={busy}
              className={BUTTON_CLASS}
              onClick={() => void run(
                () => loadComposition(
                  composition.edition.id,
                ),
              )}
            >
              Refresh composition
            </button>
          )}

          {selectedEditionId && !composition && !busy && (
            <button
              type="button"
              className={BUTTON_CLASS}
              onClick={() => void run(
                () => loadComposition(
                  selectedEditionId,
                ),
              )}
            >
              Retry loading
            </button>
          )}

          {revision && (
            <fieldset
              disabled={busy || !canEdit}
              className="space-y-3 border-t border-slate-700 pt-4"
            >
              <h2 className="text-sm font-semibold">
                Pages
              </h2>

              <form
                onSubmit={createPage}
                className="space-y-2"
              >
                <select
                  name="page_type"
                  defaultValue="narrative"
                  className={INPUT_CLASS}
                >
                  {EDITORIAL_PAGE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {formatLabel(type)}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  className={PRIMARY_BUTTON_CLASS}
                >
                  + Add page
                </button>
              </form>

              {pages.map((page, index) => (
                <div
                  key={page.id}
                  className="flex items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPageId(page.id)
                    }
                    className="min-w-0 flex-1 text-left text-sm capitalize"
                  >
                    {index + 1}. {formatLabel(page.page_type)}
                  </button>

                  {([-1, 1] as const).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      disabled={
                        direction === -1
                          ? index === 0
                          : index === pages.length - 1
                      }
                      className={BUTTON_CLASS}
                      aria-label={
                        direction === -1
                          ? 'Move page up'
                          : 'Move page down'
                      }
                      onClick={() => void changeRevision({
                        action:
                          'mutate_pages',

                        operation:
                          'reorder',

                        pageId:
                          null,

                        payload: {
                          page_ids:
                            moveItem(
                              pages.map((item) => item.id),
                              page.id,
                              direction,
                            ),
                        },
                      })}
                    >
                      {direction === -1 ? '↑' : '↓'}
                    </button>
                  ))}

                  {/* ========================================
                      EDITORIAL PAGE LIBRARY — DELETE PAGE
                  ======================================== */}

                  <button
                    type="button"
                    disabled={busy || !canEdit}
                    aria-label={`Delete page ${index + 1}`}
                    title={`Delete page ${index + 1}`}
                    className={[
                      'shrink-0 rounded-lg border',
                      'border-red-500/20 px-2 py-2',
                      'text-sm text-red-300 transition',
                      'hover:border-red-400/50',
                      'hover:bg-red-500/10',
                      'disabled:cursor-not-allowed',
                      'disabled:opacity-40',
                    ].join(' ')}
                    onClick={() =>
                      deletePage(page.id)
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </fieldset>
          )}

          {revision && !canEdit && (
            <div className="space-y-2 border-t border-slate-700 pt-3">
              {pages.map((page, index) => (
                <button
                  type="button"
                  key={page.id}
                  disabled={busy}
                  onClick={() =>
                    setSelectedPageId(page.id)
                  }
                  className="block w-full text-left text-sm"
                >
                  {index + 1}. {formatLabel(page.page_type)}
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* ==================================================
            EDITORIAL PAGE PREVIEW
        ================================================== */}

        <main className="min-w-0 space-y-4">
          {!composition ? (
            <div className={PANEL_CLASS}>
              Select an Edition to begin composing.
            </div>
          ) : !revision ? (
            <div className={`${PANEL_CLASS} space-y-3`}>
              <p>No working revision is available.</p>

              <button
                type="button"
                disabled={
                  busy ||
                  composition.edition.status === 'archived'
                }
                className={PRIMARY_BUTTON_CLASS}
                onClick={startWorkingRevision}
              >
                Start working revision
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-2xl">
                    {revision.title}
                  </h2>

                  <p className="mt-1 text-xs capitalize text-slate-400">
                    Revision {revision.revision_number}
                    {' · '}
                    {formatLabel(revision.status)}
                  </p>
                </div>

                {selectedPage && (
                  <span className="text-xs text-slate-400">
                    Page {selectedPage.position + 1}
                    {' of '}
                    {pages.length}
                  </span>
                )}
              </div>

              {/* ==============================================
                  EDITORIAL MEDIA — PAGE BACKGROUND PREVIEW
              ============================================== */}

              <div
                className="mx-auto min-h-[580px] max-w-[680px] rounded-sm bg-[#f1eee6] bg-cover bg-center px-7 py-10 text-[#282721] shadow-2xl sm:px-12 sm:py-14"
                style={
                  backgroundAsset
                    ? {
                        backgroundImage:
                          `linear-gradient(rgba(241,238,230,0.82), rgba(241,238,230,0.82)), url("${editorialMediaPreviewUrl(backgroundAsset)}")`,
                      }
                    : undefined
                }
              >
                {selectedPage?.page_type === 'cover' && (
                  <header className="mb-10 border-b border-stone-400 pb-7">
                    {/* ========================================
                        EDITORIAL MEDIA — COVER PREVIEW
                    ======================================== */}

                    {coverAsset && (
                      <div className="mb-6">
                        <EditorialMediaPreview
                          asset={coverAsset}
                        />
                      </div>
                    )}

                    <p className="mb-5 text-xs tracking-[0.2em]">
                      ROAM
                    </p>

                    <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
                      {revision.title}
                    </h1>

                    {revision.subtitle && (
                      <p className="mt-5 font-serif text-lg italic">
                        {revision.subtitle}
                      </p>
                    )}
                  </header>
                )}

                <div className="space-y-6">
                  {pageBlocks.map((block) => (
                    <BlockPreview
                      key={block.id}

                      block={block}

                      // ======================================
                      // EDITORIAL MEDIA — RESOLVED BLOCK ASSET
                      // ======================================

                      asset={
                        composition.mediaAssets.find(
                          (asset) =>
                            asset.id ===
                              composition.mediaAssociations.find(
                                (association) =>
                                  association.block_id === block.id &&
                                  association.usage_role === 'block',
                              )?.asset_id,
                        ) ?? null
                      }

                      hasReference={
                        composition.references.some(
                          (reference) =>
                            reference.block_id === block.id,
                        )
                      }
                    />
                  ))}
                </div>

                {!selectedPage && (
                  <p className="font-serif text-stone-500">
                    Add a page to begin your editorial.
                  </p>
                )}
              </div>
            </>
          )}
        </main>

        {/* ==================================================
            CONTENT AND EDITORIAL CONTROLS
        ================================================== */}

        <aside className={`${PANEL_CLASS} space-y-6`}>
          {revision && composition && (
            <>
              <form
                key={`${revision.id}:${revision.edit_version}`}
                onSubmit={saveMetadata}
              >
                <fieldset
                  disabled={busy || !canEdit}
                  className="space-y-3"
                >
                  <h2 className="text-sm font-semibold">
                    Edition details
                  </h2>

                  <label className="block space-y-1">
                    <span className="text-xs text-slate-400">
                      Title
                    </span>

                    <input
                      name="title"
                      required
                      defaultValue={revision.title}
                      maxLength={
                        EDITORIAL_METADATA_LIMITS.title
                      }
                      className={INPUT_CLASS}
                    />
                  </label>

                  <input
                    name="subtitle"
                    defaultValue={revision.subtitle ?? ''}
                    maxLength={300}
                    placeholder="Subtitle"
                    className={INPUT_CLASS}
                  />

                  <textarea
                    name="description"
                    defaultValue={revision.description ?? ''}
                    maxLength={2000}
                    placeholder="About this Edition"
                    rows={4}
                    className={INPUT_CLASS}
                  />

                  <CitySelect
                    defaultValue={revision.city}
                  />

                  <button
                    type="submit"
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    Save details
                  </button>
                </fieldset>
              </form>

              {/* ==============================================
                  EDITORIAL MEDIA LIBRARY

                  Upload originals directly to private Storage.
                  Process and validate before attachment.
                  Media is independent of the selected page.
              ============================================== */}

              <form
                onSubmit={uploadMedia}
                className="space-y-3 border-t border-slate-700 pt-4"
              >
                <fieldset
                  disabled={busy || !canEdit}
                  className="space-y-3"
                >
                  <h2 className="text-sm font-semibold">
                    Editorial media
                  </h2>

                  <p className="text-xs leading-5 text-slate-400">
                    Upload photographs or short videos
                    from your device, including iPhone
                    HEIC and MOV files.
                  </p>

                  <input
                    type="file"
                    name="editorial_media"
                    accept={EDITORIAL_MEDIA_ACCEPT}
                    required
                    className={INPUT_CLASS}
                  />

                  <p className="text-xs text-slate-500">
                    Maximum 50 MB per file.
                    Videos up to 60 seconds.
                  </p>

                  <button
                    type="submit"
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    Upload media
                  </button>
                </fieldset>

                {composition.mediaAssets.length > 0 && (
                  <div className="space-y-2">
                    {composition.mediaAssets.map(
                      (asset) => (
                        <div
                          key={asset.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs"
                        >
                          <span className="text-slate-300">
                            {formatLabel(asset.media_type)}
                          </span>

                          <span
                            className={
                              asset.processing_status === 'ready'
                                ? 'text-emerald-400'
                                : asset.processing_status === 'failed'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                            }
                          >
                            {formatLabel(
                              asset.processing_status,
                            )}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </form>

              {selectedPage && (
                <fieldset
                  disabled={busy || !canEdit}
                  className="space-y-4 border-t border-slate-700 pt-4"
                >
                  <h2 className="text-sm font-semibold capitalize">
                    {formatLabel(selectedPage.page_type)} page
                  </h2>

                  <form
                    onSubmit={createBlock}
                    className="space-y-2"
                  >
                    <select
                      name="block_type"
                      defaultValue="paragraph"
                      className={INPUT_CLASS}
                    >
                      {EDITORIAL_BLOCK_CHOICES.map((type) => (
                        <option key={type} value={type}>
                          {formatLabel(type)}
                        </option>
                      ))}
                    </select>

                    <button
                      type="submit"
                      className={PRIMARY_BUTTON_CLASS}
                    >
                      + Add content block
                    </button>
                  </form>

                  <MediaSelector
                    label="Page background"

                    assets={
                      composition.mediaAssets.filter(
                        (asset) => asset.media_type === 'image',
                      )
                    }

                    selectedAssetId={
                      composition.mediaAssociations.find(
                        (association) =>
                          association.page_id === selectedPage.id
                          && association.usage_role === 'page_background',
                      )?.asset_id ?? null
                    }

                    onChange={(assetId) => void changeRevision({
                      action:
                        'set_media',

                      usageRole:
                        'page_background',

                      pageId:
                        selectedPage.id,

                      blockId:
                        null,

                      assetId,
                    })}
                  />

                  {selectedPage.page_type === 'cover' && (
                    <MediaSelector
                      label="Edition cover"

                      assets={
                        composition.mediaAssets.filter(
                          (asset) => asset.media_type === 'image',
                        )
                      }

                      selectedAssetId={
                        composition.mediaAssociations.find(
                          (association) =>
                            association.usage_role === 'cover',
                        )?.asset_id ?? null
                      }

                      onChange={(assetId) => void changeRevision({
                        action:
                          'set_media',

                        usageRole:
                          'cover',

                        pageId:
                          null,

                        blockId:
                          null,

                        assetId,
                      })}
                    />
                  )}

                  {pageBlocks.map((block, index) => {
                    const reference =
                      composition.references.find(
                        (item) =>
                          item.block_id === block.id,
                      )

                    return (
                      <div
                        key={`${block.id}:${revision.edit_version}`}
                        className="space-y-3 rounded-xl border border-slate-700 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium capitalize">
                            {formatLabel(block.block_type)}
                          </span>

                          <div className="flex gap-1">
                            {([-1, 1] as const).map((direction) => (
                              <button
                                key={direction}

                                type="button"

                                className={BUTTON_CLASS}

                                aria-label={
                                  direction === -1
                                    ? 'Move block up'
                                    : 'Move block down'
                                }

                                disabled={
                                  direction === -1
                                    ? index === 0
                                    : index === pageBlocks.length - 1
                                }

                                onClick={() => void changeRevision({
                                  action:
                                    'mutate_blocks',

                                  operation:
                                    'reorder',

                                  pageId:
                                    selectedPage.id,

                                  blockId:
                                    null,

                                  payload: {
                                    block_ids:
                                      moveItem(
                                        pageBlocks.map(
                                          (item) => item.id,
                                        ),
                                        block.id,
                                        direction,
                                      ),
                                  },
                                })}
                              >
                                {direction === -1 ? '↑' : '↓'}
                              </button>
                            ))}

                            <button
                              type="button"

                              className={BUTTON_CLASS}

                              onClick={() => {
                                if (
                                  !window.confirm(
                                    'Delete this content block?',
                                  )
                                ) return

                                void changeRevision({
                                  action:
                                    'mutate_blocks',

                                  operation:
                                    'delete',

                                  pageId:
                                    selectedPage.id,

                                  blockId:
                                    block.id,

                                  payload: {},
                                })
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {TEXT_BLOCK_TYPES.has(block.block_type) && (
                          <form
                            className="space-y-2"

                            onSubmit={(event) => {
                              event.preventDefault()

                              const form =
                                new FormData(event.currentTarget)

                              void changeRevision({
                                action:
                                  'mutate_blocks',

                                operation:
                                  'update',

                                pageId:
                                  selectedPage.id,

                                blockId:
                                  block.id,

                                payload: {
                                  content: {
                                    ...block.content,

                                    text:
                                      readFormString(form, 'text'),
                                  },
                                },
                              })
                            }}
                          >
                            <textarea
                              name="text"
                              rows={4}
                              defaultValue={
                                contentString(block, 'text')
                              }
                              className={INPUT_CLASS}
                            />

                            <button
                              type="submit"
                              className={BUTTON_CLASS}
                            >
                              Save text
                            </button>
                          </form>
                        )}

                        {block.block_type === 'author_profile' && (
                          <form
                            className="space-y-2"

                            onSubmit={(event) => {
                              event.preventDefault()

                              const form =
                                new FormData(event.currentTarget)

                              void changeRevision({
                                action:
                                  'mutate_blocks',

                                operation:
                                  'update',

                                pageId:
                                  selectedPage.id,

                                blockId:
                                  block.id,

                                payload: {
                                  content: {
                                    ...block.content,

                                    name:
                                      readFormString(form, 'name'),

                                    bio:
                                      readFormString(form, 'bio'),
                                  },
                                },
                              })
                            }}
                          >
                            <input
                              name="name"
                              required
                              placeholder="Author name"
                              defaultValue={
                                contentString(block, 'name')
                              }
                              className={INPUT_CLASS}
                            />

                            <textarea
                              name="bio"
                              required
                              placeholder="About the author"
                              rows={4}
                              defaultValue={
                                contentString(block, 'bio')
                              }
                              className={INPUT_CLASS}
                            />

                            <button
                              type="submit"
                              className={BUTTON_CLASS}
                            >
                              Save author
                            </button>
                          </form>
                        )}

                        {(block.block_type === 'image' ||
                          block.block_type === 'video') && (
                          <MediaSelector
                            label="Attached media"

                            assets={
                              composition.mediaAssets.filter(
                                (asset) =>
                                  asset.media_type === block.block_type,
                              )
                            }

                            selectedAssetId={
                              composition.mediaAssociations.find(
                                (association) =>
                                  association.block_id === block.id,
                              )?.asset_id ?? null
                            }

                            onChange={(assetId) => void changeRevision({
                              action:
                                'set_media',

                              usageRole:
                                'block',

                              pageId:
                                selectedPage.id,

                              blockId:
                                block.id,

                              assetId,
                            })}
                          />
                        )}

                        {/* ======================================
                            EDITORIAL VENUE REFERENCE — SEARCH

                            Submit the selected canonical UUID.
                            Preserve the existing revision-aware
                            mutation and reference identity.
                        ====================================== */}

                        {block.block_type === 'venue_reference' && (
                          <VenueReferenceSelector
                            editionCity={revision.city}

                            attachedVenueId={
                              reference?.venue_id ?? null
                            }

                            disabled={busy || !canEdit}

                            onSave={(venue) => void changeRevision({
                              action:
                                'set_reference',

                              pageId:
                                selectedPage.id,

                              blockId:
                                block.id,

                              referenceId:
                                reference?.id ?? null,

                              referenceType:
                                'venue',

                              targetId:
                                venue.id,
                            })}
                          />
                        )}

                        {/* ======================================
                            EDITORIAL COLLECTION REFERENCES

                            Existing Collection ID workflow.
                            No changes to the mutation contract.
                        ====================================== */}

                        {block.block_type === 'collection_reference' && (
                          <form
                            className="space-y-2"

                            onSubmit={(event) => {
                              event.preventDefault()

                              const form =
                                new FormData(event.currentTarget)

                              void changeRevision({
                                action:
                                  'set_reference',

                                pageId:
                                  selectedPage.id,

                                blockId:
                                  block.id,

                                referenceId:
                                  reference?.id ?? null,

                                referenceType:
                                  'collection',

                                targetId:
                                  readFormString(form, 'targetId'),
                              })
                            }}
                          >
                            <input
                              name="targetId"
                              required
                              placeholder="Collection ID"
                              defaultValue={
                                reference?.venue_id ??
                                reference?.collection_id ??
                                ''
                              }
                              className={INPUT_CLASS}
                            />

                            <button
                              type="submit"
                              className={BUTTON_CLASS}
                            >
                              Save reference
                            </button>
                          </form>
                        )}
                      </div>
                    )
                  })}

                  <button
                    type="button"

                    className={`${BUTTON_CLASS} text-red-300`}

                    onClick={() =>
                      deletePage(selectedPage.id)
                    }
                  >
                    Delete page
                  </button>
                </fieldset>
              )}

              {/* ============================================
                  EDITORIAL REVIEW WORKFLOW
              ============================================= */}

              <section className="space-y-3 border-t border-slate-700 pt-4">
                <h2 className="text-sm font-semibold">
                  Editorial review
                </h2>

                <button
                  type="button"

                  disabled={busy}

                  className={BUTTON_CLASS}

                  onClick={() => void run(async () => {
                    await mutate({
                      action:
                        'validate_readiness',

                      editionId:
                        composition.edition.id,

                      revisionId:
                        revision.id,
                    })

                    setNotice(
                      'Editorial structure is ready for review.',
                    )
                  })}
                >
                  Check readiness
                </button>

                {revision.status === 'draft' && (
                  <button
                    type="button"

                    disabled={busy || !canEdit}

                    className={PRIMARY_BUTTON_CLASS}

                    onClick={() => void changeRevision({
                      action:
                        'transition_status',

                      statusAction:
                        'submit_for_review',
                    })}
                  >
                    Submit for review
                  </button>
                )}

                {revision.status === 'in_review' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}

                      className={BUTTON_CLASS}

                      onClick={() => void changeRevision({
                        action:
                          'transition_status',

                        statusAction:
                          'return_to_draft',
                      })}
                    >
                      Return to draft
                    </button>

                    <button
                      type="button"
                      disabled={busy}

                      className={PRIMARY_BUTTON_CLASS}

                      onClick={() => void changeRevision({
                        action:
                          'transition_status',

                        statusAction:
                          'approve',
                      })}
                    >
                      Approve revision
                    </button>
                  </div>
                )}

                {revision.status === 'approved' && (
                  <p className="text-sm text-emerald-300">
                    Revision approved.
                  </p>
                )}
              </section>
            </>
          )}

          {/* ==================================================
              COMPOSABLE EDITIONS — PUBLICATION CONTROLS

              Deliberately outside the working revision
              conditional above.

              These controls remain accessible after publication
              clears the working revision pointer.

              Publication and visibility are separate operations.

              Publishing promotes an approved revision.

              Unpublishing preserves the previously published
              revision and all editorial content.

              Republication restores that published revision
              without publishing an unfinished working draft.
          ================================================== */}

          {composition && (
            <section
              className={[
                'space-y-4',

                revision
                  ? 'border-t border-slate-700 pt-4'
                  : '',
              ].join(' ')}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">
                  Publication
                </h2>

                <span
                  className={[
                    'rounded-full border px-2.5 py-1',

                    'text-xs font-medium',

                    isEditionPublic
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-600 bg-slate-800 text-slate-300',
                  ].join(' ')}
                >
                  {isEditionPublic
                    ? 'Published'
                    : hasPublishedRevision
                      ? 'Unpublished'
                      : 'Private'}
                </span>
              </div>

              {composition.edition.status === 'archived' ? (
                <p className="text-xs leading-5 text-slate-400">
                  This Edition is archived. Publication
                  changes are unavailable.
                </p>
              ) : (
                <>
                  {!hasPublishedRevision && (
                    <p className="text-xs leading-5 text-slate-400">
                      This Edition has not yet been published.
                      Approve a working revision before making
                      it publicly accessible.
                    </p>
                  )}

                  {hasPublishedRevision &&
                    isEditionPublic &&
                    revision && (
                      <p className="text-xs leading-5 text-slate-400">
                        Your previously published revision
                        remains live while you prepare the
                        next version.
                      </p>
                    )}

                  {hasPublishedRevision &&
                    isEditionPublic &&
                    !revision && (
                      <p className="text-xs leading-5 text-slate-400">
                        The published Edition is live. Start
                        a working revision to make further
                        editorial changes.
                      </p>
                    )}

                  {hasPublishedRevision &&
                    !isEditionPublic && (
                      <p className="text-xs leading-5 text-slate-400">
                        This Edition is not publicly accessible.
                        Its previously published revision and
                        editorial content remain preserved.
                      </p>
                    )}

                  {canPublishRevision && (
                    <button
                      type="button"
                      disabled={busy}
                      className={`${PRIMARY_BUTTON_CLASS} w-full`}
                      onClick={publishRevision}
                    >
                      {hasPublishedRevision
                        ? 'Publish updated revision'
                        : 'Publish Edition'}
                    </button>
                  )}

                  {canManageVisibility && (
                    <button
                      type="button"
                      disabled={busy}
                      className={
                        isEditionPublic
                          ? `${BUTTON_CLASS} w-full text-red-300`
                          : `${BUTTON_CLASS} w-full`
                      }
                      onClick={() =>
                        setPublicationVisibility(
                          !isEditionPublic,
                        )
                      }
                    >
                      {isEditionPublic
                        ? 'Unpublish Edition'
                        : 'Republish Edition'}
                    </button>
                  )}

                  {hasPublishedRevision &&
                    !isEditionPublic &&
                    revision && (
                      <p className="text-xs leading-5 text-slate-500">
                        Republishing restores the previously
                        published version. To publish your
                        current changes, approve and publish
                        the working revision instead.
                      </p>
                    )}
                </>
              )}

              {isEditionPublic &&
                hasPublishedRevision && (
                  <Link
                    href={`/editions/${encodeURIComponent(
                      composition.edition.id,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    prefetch={false}
                    className="
                      inline-flex min-h-10 w-full
                      items-center justify-center gap-2
                      rounded-lg border border-slate-700
                      px-3 py-2 text-sm text-slate-200
                      transition hover:border-slate-400
                      hover:bg-white/5
                    "
                  >
                    View published Edition

                    <span aria-hidden="true">
                      ↗
                    </span>
                  </Link>
                )}
            </section>
          )}
        </aside>
      </div>
    </section>
  )
}