'use client'

import {
  useEffect,
  useState,
} from 'react'

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  X,
} from 'lucide-react'

import { z } from 'zod'

import SignaturePlaceVenueImage from './SignaturePlaceVenueImage'

import {
  SIGNATURE_PLACE_VENUE_ID_PATTERN,
} from '@/lib/profile/signaturePlaces/constants'

import {
  formatSignaturePlaceCity,
} from '@/lib/profile/signaturePlaces/presentation'

import type {
  SignaturePlaceVenue,
} from '@/lib/profile/signaturePlaces/types'

/* =========================================================
 * Search configuration
 * ======================================================= */

const SEARCH_DEBOUNCE_MS = 450

const SEARCH_MINIMUM_LENGTH = 2

const SEARCH_MAXIMUM_LENGTH = 120

const SEARCH_PAGE_SIZE = 8

/* =========================================================
 * Existing Explore API response contract
 *
 * Only fields required by this picker are retained.
 * ======================================================= */

const exploreVenueSearchResultSchema =
  z.object({
    id:
      z.string().regex(
        SIGNATURE_PLACE_VENUE_ID_PATTERN
      ),

    name:
      z.string().trim().min(1),

    city:
      z.string().trim().min(1),

    canonicalCity:
      z.string().nullable(),

    address:
      z.string().nullable(),

    cover:
      z.string().nullable(),
  })

const exploreVenueSearchResponseSchema =
  z.object({
    venues:
      z.array(
        exploreVenueSearchResultSchema
      ),

    pagination:
      z.object({
        hasMore:
          z.boolean(),
      }),
  })

/* =========================================================
 * Internal search state
 * ======================================================= */

type SearchResult =
  | {
      requestKey: string

      status: 'success'

      venues: SignaturePlaceVenue[]

      hasMore: boolean
    }
  | {
      requestKey: string

      status: 'error'
    }

/* =========================================================
 * Component contract
 * ======================================================= */

type Props = {
  excludedVenueIds: readonly string[]

  onSelect: (
    venue: SignaturePlaceVenue
  ) => void

  disabled?: boolean
}

/* =========================================================
 * Venue picker
 * ======================================================= */

export default function SignaturePlacePicker({
  excludedVenueIds,
  onSelect,
  disabled = false,
}: Props) {
  const [
    search,
    setSearch,
  ] = useState('')

  const [
    page,
    setPage,
  ] = useState(1)

  const [
    retryCount,
    setRetryCount,
  ] = useState(0)

  const [
    result,
    setResult,
  ] = useState<SearchResult | null>(
    null
  )

  const normalizedQuery =
    search.trim()

  const canSearch =
    normalizedQuery.length >=
    SEARCH_MINIMUM_LENGTH

  const requestKey =
    JSON.stringify([
      normalizedQuery,
      page,
      retryCount,
    ])

  const currentResult =
    result?.requestKey ===
    requestKey
      ? result
      : null

  const isLoading =
    canSearch &&
    !currentResult

  const excludedIds =
    new Set(
      excludedVenueIds
    )

  /* =====================================================
   * Debounced venue search
   * =================================================== */

  useEffect(() => {
    if (
      normalizedQuery.length <
      SEARCH_MINIMUM_LENGTH
    ) {
      return
    }

    const controller =
      new AbortController()

    const timeout =
      window.setTimeout(
        async () => {
          try {
            const params =
              new URLSearchParams({
                q:
                  normalizedQuery,

                page:
                  String(page),

                limit:
                  String(
                    SEARCH_PAGE_SIZE
                  ),

                sort:
                  'relevance',
              })

            const response =
              await fetch(
                `/api/explore/venues?${params.toString()}`,

                {
                  method: 'GET',

                  credentials:
                    'same-origin',

                  cache:
                    'no-store',

                  signal:
                    controller.signal,

                  headers: {
                    Accept:
                      'application/json',
                  },
                }
              )

            if (!response.ok) {
              throw new Error(
                'Venue search failed.'
              )
            }

            const payload: unknown =
              await response.json()

            const parsed =
              exploreVenueSearchResponseSchema
                .safeParse(
                  payload
                )

            if (!parsed.success) {
              throw new Error(
                'Invalid venue search response.'
              )
            }

            if (
              controller.signal.aborted
            ) {
              return
            }

            const venues:
              SignaturePlaceVenue[] =
              parsed.data.venues.map(
                (venue) => {
                  const id =
                    venue.id.toLowerCase()

                  return {
                    id,

                    name:
                      venue.name,

                    city:
                      venue.city,

                    canonicalCity:
                      venue.canonicalCity,

                    address:
                      venue.address,

                    cover:
                      venue.cover,

                    profileHref:
                      `/venue-profile/${encodeURIComponent(
                        id
                      )}`,
                  }
                }
              )

            setResult({
              requestKey,

              status:
                'success',

              venues,

              hasMore:
                parsed.data
                  .pagination
                  .hasMore,
            })

          } catch {
            if (
              controller.signal.aborted
            ) {
              return
            }

            setResult({
              requestKey,

              status:
                'error',
            })
          }
        },

        SEARCH_DEBOUNCE_MS
      )

    return () => {
      window.clearTimeout(
        timeout
      )

      controller.abort()
    }
  }, [
    normalizedQuery,
    page,
    requestKey,
  ])

  /* =====================================================
   * Search controls
   * =================================================== */

  function updateSearch(
    value: string
  ) {
    setSearch(value)

    setPage(1)
  }

  /* =====================================================
   * Render
   * =================================================== */

  return (
    <div className="w-full min-w-0 space-y-3">
      <label className="block text-sm font-medium text-[#e0dcd5]">
        Find a place

        <div className="relative mt-2">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35"
          />

          <input
            type="search"
            inputMode="search"
            autoComplete="off"
            value={search}
            disabled={disabled}
            maxLength={
              SEARCH_MAXIMUM_LENGTH
            }
            placeholder="Search Roam's places"
            onChange={(event) =>
              updateSearch(
                event.target.value
              )
            }
            className="min-h-12 w-full min-w-0 rounded-xl border border-white/10 bg-black/20 py-3 pl-10 pr-11 text-base text-white outline-none transition placeholder:text-white/30 focus:border-[#e1bd99]/65 disabled:opacity-60 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
          />

          {search ? (
            <button
              type="button"
              aria-label="Clear venue search"
              disabled={disabled}
              onClick={() =>
                updateSearch('')
              }
              className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-white/40 transition hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </label>

      {!canSearch ? (
        <p className="px-1 text-xs leading-5 text-white/40">
          Search by venue name or city.
        </p>
      ) : isLoading ? (
        <div
          role="status"
          className="flex min-h-20 items-center justify-center gap-2 text-sm text-white/50"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin"
          />

          Finding places…
        </div>
      ) : currentResult?.status ===
        'error' ? (
        <div
          role="alert"
          className="rounded-xl border border-white/10 p-4"
        >
          <p className="text-sm text-white/65">
            Places could not be loaded.
          </p>

          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              setRetryCount(
                (count) => count + 1
              )
            }
            className="mt-2 min-h-10 text-sm font-medium text-[#e1bd99]"
          >
            Try again
          </button>
        </div>
      ) : currentResult?.status ===
        'success' ? (
        <>
          {currentResult.venues.length ===
          0 ? (
            <div
              role="status"
              className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/45"
            >
              No matching places found.
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.055] overflow-hidden rounded-xl border border-white/[0.08]">
              {currentResult.venues.map(
                (venue) => {
                  const alreadySelected =
                    excludedIds.has(
                      venue.id
                    )

                  return (
                    <li key={venue.id}>
                      <button
                        type="button"
                        disabled={
                          disabled ||
                          alreadySelected
                        }
                        onClick={() => {
                          if (
                            !alreadySelected &&
                            !disabled
                          ) {
                            onSelect(venue)
                          }
                        }}
                        className="flex w-full min-w-0 items-center gap-3 px-3 py-3 text-left transition hover:bg-white/[0.045] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <SignaturePlaceVenueImage
                          cover={venue.cover}
                          className="h-14 w-14 shrink-0 rounded-lg"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-semibold text-white">
                            {venue.name}
                          </p>

                          <p className="mt-1 truncate text-xs text-white/45">
                            {formatSignaturePlaceCity(
                              {
                                city:
                                  venue.city,

                                canonicalCity:
                                  venue.canonicalCity,
                              }
                            )}
                          </p>

                          {venue.address ? (
                            <p className="mt-0.5 truncate text-[11px] text-white/35">
                              {venue.address}
                            </p>
                          ) : null}
                        </div>

                        {alreadySelected ? (
                          <span className="flex shrink-0 items-center gap-1 text-xs text-white/40">
                            <Check className="h-3.5 w-3.5" />

                            Added
                          </span>
                        ) : (
                          <ChevronRight
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-white/35"
                          />
                        )}
                      </button>
                    </li>
                  )
                }
              )}
            </ul>
          )}

          {page > 1 ||
          currentResult.hasMore ? (
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={
                  disabled ||
                  page <= 1
                }
                onClick={() =>
                  setPage(
                    (value) =>
                      Math.max(
                        1,
                        value - 1
                      )
                  )
                }
                className="inline-flex min-h-10 items-center gap-1 text-xs font-medium text-white/60 disabled:opacity-25"
              >
                <ChevronLeft className="h-4 w-4" />

                Previous
              </button>

              <button
                type="button"
                disabled={
                  disabled ||
                  !currentResult.hasMore
                }
                onClick={() =>
                  setPage(
                    (value) =>
                      value + 1
                  )
                }
                className="inline-flex min-h-10 items-center gap-1 text-xs font-medium text-[#e1bd99] disabled:opacity-25"
              >
                Next results

                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}