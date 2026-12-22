'use client'

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_CAMPAIGN_ROUTES,
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_PATTERNS,
} from '@/lib/invitation-campaigns/constants'

import {
  createInvitationCampaignSchema,
  updateInvitationCampaignSchema,
  transitionInvitationCampaignSchema,
  listInvitationCampaignsResponseSchema,
  getInvitationCampaignResponseSchema,
  createInvitationCampaignResponseSchema,
  updateInvitationCampaignResponseSchema,
  transitionInvitationCampaignResponseSchema,
  listInvitationCampaignClaimsResponseSchema,
  listInvitationCampaignEventsResponseSchema,
  searchInvitationCampaignFeaturedCollectionsResponseSchema,
} from '@/lib/invitation-campaigns/schemas'

import type {
  InvitationCampaignDraftInput,
  InvitationCampaignAdminSummary,
  InvitationCampaignAdminDetail,
  InvitationCampaignAdminClaim,
  InvitationCampaignAdminEvent,
  InvitationCampaignPagination,
  InvitationCampaignFeaturedCollectionSummary,
  InvitationCampaignFeaturedCollectionSearchResult,
} from '@/lib/invitation-campaigns/types'

export type TastemakerInvitationCampaignAdminHandle = {
  confirmLeavingCurrentWork: () => boolean
}

type Props = {
  workspaceGuardRef?: Ref<TastemakerInvitationCampaignAdminHandle>
}

type CampaignOperation =
  | 'activate'
  | 'pause'
  | 'resume'
  | 'close'

type PendingMutation =
  | 'create'
  | 'update'
  | CampaignOperation

type StatusFilter =
  | 'all'
  | InvitationCampaignAdminSummary['effectiveStatus']

type HistoryTab =
  | 'claims'
  | 'events'

type VenueOption = {
  id: string
  name: string
  city: string | null
  category?: string | null
}

type DraftForm = {
  campaignName: string
  slug: string
  introductoryNote: string
  creativePremise: string
  internalNotes: string
  collectionTitle: string
  collectionDescription: string
  collectionCity: string
  collectionCategory: string
  suggestedVenueIds: string[]
  featuredCollectionId: string | null
  campaignSource: string
  maxClaims: string
  expiresAt: string
}

type ApiSchema<T> = {
  safeParse: (
    value: unknown
  ) =>
    | {
        success: true
        data:
          | {
              success: true
              data: T
            }
          | {
              success: false
              error: string
            }
      }
    | {
        success: false
      }
}

type HistoryResult =
  | {
      kind: 'claims'
      claims: InvitationCampaignAdminClaim[]
      pagination: InvitationCampaignPagination
    }
  | {
      kind: 'events'
      events: InvitationCampaignAdminEvent[]
      pagination: InvitationCampaignPagination
    }

const DEFAULT_PAGE_SIZE = 20

const HISTORY_PAGE_SIZE = 20

const MAX_SUGGESTED_VENUES = 10

const STATUS_FILTERS: Array<{
  value: StatusFilter
  label: string
}> = [
  { value: 'all', label: 'All campaigns' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'expired', label: 'Expired' },
  { value: 'capacity_reached', label: 'Capacity reached' },
  { value: 'closed', label: 'Closed' },
]

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  expired: 'Expired',
  capacity_reached: 'Capacity reached',
  closed: 'Closed',
}

const EVENT_LABELS: Record<string, string> = {
  created: 'Campaign created',
  draft_updated: 'Draft updated',
  activated: 'Campaign activated',
  paused: 'Campaign paused',
  resumed: 'Campaign resumed',
  closed: 'Campaign closed',
  claimed: 'Invitation claimed',
}

const OPERATION_LABELS: Record<
  CampaignOperation,
  string
> = {
  activate: 'Activate campaign',
  pause: 'Pause campaign',
  resume: 'Resume campaign',
  close: 'Close campaign',
}

const OPERATION_CONFIRMATIONS: Record<
  CampaignOperation,
  string
> = {
  activate:
    'Activate this public invitation campaign? Anyone with its link may claim an invitation, subject to account eligibility, expiration and remaining capacity. The campaign’s creative configuration will no longer be editable.',

  pause:
    'Pause this campaign? New claims will be temporarily unavailable. Existing participant Collections will not be affected.',

  resume:
    'Resume this campaign? Eligible recipients will be able to claim invitations again while the campaign remains available.',

  close:
    'Permanently close this campaign? No new claims will be accepted, and the campaign cannot be reopened. Existing participant Collections will remain unaffected.',
}

const INPUT_CLASS =
  'min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:placeholder-zinc-500'

const TEXTAREA_CLASS =
  `${INPUT_CLASS} resize-y leading-6`

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-cyan-400 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50'

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-10 items-center justify-center rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'

const DANGER_BUTTON_CLASS =
  'inline-flex min-h-10 items-center justify-center rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60'

const SECTION_CLASS =
  'rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950 sm:p-6'

const EYEBROW_CLASS =
  'text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400'

function createEmptyDraft(): DraftForm {
  return {
    campaignName: '',
    slug: '',
    introductoryNote: '',
    creativePremise: '',
    internalNotes: '',
    collectionTitle: '',
    collectionDescription: '',
    collectionCity: '',
    collectionCategory: '',
    suggestedVenueIds: [],
    featuredCollectionId: null,
    campaignSource: '',
    maxClaims: '100',
    expiresAt: '',
  }
}

function toUtcDateTimeInput(
  value: string | null
): string {
  if (!value) {
    return ''
  }

  const parsed = new Date(value)

  if (
    !Number.isFinite(parsed.getTime())
  ) {
    return ''
  }

  return parsed
    .toISOString()
    .slice(0, 23)
}

function campaignToDraft(
  campaign: InvitationCampaignAdminDetail
): DraftForm {
  return {
    campaignName:
      campaign.campaignName,

    slug:
      campaign.slug,

    introductoryNote:
      campaign.introductoryNote,

    creativePremise:
      campaign.creativePremise,

    internalNotes:
      campaign.internalNotes ?? '',

    collectionTitle:
      campaign.collection.title,

    collectionDescription:
      campaign.collection.description ?? '',

    collectionCity:
      campaign.collection.city,

    collectionCategory:
      campaign.collection.category ?? '',

    suggestedVenueIds:
      [...campaign.suggestedVenueIds],

    featuredCollectionId:
      campaign.featuredCollectionId,

    campaignSource:
      campaign.campaignSource ?? '',

    maxClaims:
      campaign.maxClaims === null
        ? ''
        : String(campaign.maxClaims),

    expiresAt:
      toUtcDateTimeInput(
        campaign.expiresAt
      ),
  }
}

function optionalText(
  value: string
): string | null {
  const normalized = value.trim()

  return normalized || null
}

function draftToInput(
  form: DraftForm
): InvitationCampaignDraftInput {
  let expiresAt: string | null = null

  if (form.expiresAt.trim()) {
    const expiration = new Date(
      `${form.expiresAt.trim()}Z`
    )

    if (
      !Number.isFinite(
        expiration.getTime()
      )
    ) {
      throw new Error(
        'Enter a valid campaign expiration date and time.'
      )
    }

    expiresAt =
      expiration.toISOString()
  }

  return {
    campaignName:
      form.campaignName.trim(),

    slug:
      form.slug.trim(),

    introductoryNote:
      form.introductoryNote.trim(),

    creativePremise:
      form.creativePremise.trim(),

    internalNotes:
      optionalText(
        form.internalNotes
      ),

    collectionTitle:
      form.collectionTitle.trim(),

    collectionDescription:
      optionalText(
        form.collectionDescription
      ),

    collectionCity:
      form.collectionCity.trim(),

    collectionCategory:
      optionalText(
        form.collectionCategory
      ),

    suggestedVenueIds:
      [...form.suggestedVenueIds],

    campaignSource:
      optionalText(
        form.campaignSource
      ),

    maxClaims:
      form.maxClaims.trim() === ''
        ? null
        : Number(form.maxClaims),

    expiresAt,
  }
}

function generateSlug(
  value: string
): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '')
}

function formatDate(
  value: string | null
): string {
  if (!value) {
    return 'Not configured'
  }

  const date = new Date(value)

  if (
    !Number.isFinite(date.getTime())
  ) {
    return 'Unavailable'
  }

  return new Intl.DateTimeFormat(
    undefined,
    {
      dateStyle: 'medium',
      timeStyle: 'short',
    }
  ).format(date)
}

function getCityLabel(
  city: string | null
): string {
  if (!city) {
    return 'Unknown city'
  }

  const normalized =
    normalizeCityKey(city)

  return (
    SUPPORTED_CITIES.find(
      (candidate) =>
        candidate.value === normalized
    )?.label ?? city
  )
}

function getErrorMessage(
  error: unknown,
  fallback: string
): string {
  return (
    error instanceof Error &&
    error.message.trim()
  )
    ? error.message
    : fallback
}

function isAbortError(
  error: unknown
): boolean {
  return (
    error instanceof Error &&
    error.name === 'AbortError'
  )
}

async function requestData<T>(
  path: string,

  schema: ApiSchema<T>,

  options?: RequestInit
): Promise<T> {
  const headers = new Headers(
    options?.headers
  )

  headers.set(
    'Accept',
    'application/json'
  )

  if (options?.body !== undefined) {
    headers.set(
      'Content-Type',
      'application/json'
    )
  }

  const response = await fetch(
    path,
    {
      ...options,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    }
  )

  const payload: unknown =
    await response.json().catch(
      () => null
    )

  const parsed =
    schema.safeParse(payload)

  if (parsed.success === false) {
    if (response.status === 401) {
      throw new Error(
        'Your administrator session has expired. Sign in again to continue.'
      )
    }

    if (response.status === 403) {
      throw new Error(
        'Administrator access is required.'
      )
    }

    if (response.status === 409) {
      throw new Error(
        'This campaign has changed. Refresh its current state before continuing.'
      )
    }

    throw new Error(
      'Roam returned an unexpected campaign response. Refresh the workspace before retrying.'
    )
  }

  if (parsed.data.success === false) {
    throw new Error(
      parsed.data.error
    )
  }

  if (!response.ok) {
    throw new Error(
      'The campaign request could not be completed.'
    )
  }

  return parsed.data.data
}

function normalizeVenueOptions(
  payload: unknown
): VenueOption[] {
  if (
    !payload ||
    typeof payload !== 'object'
  ) {
    throw new Error(
      'The venue search response is invalid.'
    )
  }

  const record =
    payload as Record<string, unknown>

  if (
    !Array.isArray(record.venues)
  ) {
    throw new Error(
      'The venue search response is invalid.'
    )
  }

  const venues: VenueOption[] = []

  const encountered =
    new Set<string>()

  for (const value of record.venues) {
    if (
      !value ||
      typeof value !== 'object'
    ) {
      continue
    }

    const venue =
      value as Record<string, unknown>

    if (
      typeof venue.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        venue.id
      ) ||
      typeof venue.name !== 'string' ||
      !venue.name.trim() ||
      encountered.has(venue.id)
    ) {
      continue
    }

    encountered.add(venue.id)

    venues.push({
      id: venue.id,

      name: venue.name,

      city:
        typeof venue.city === 'string'
          ? venue.city
          : null,

      category:
        typeof venue.category === 'string'
          ? venue.category
          : null,
    })
  }

  return venues
}

function StatusBadge({
  status,
}: {
  status: string
}) {
  const className =
    status === 'active'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
      : status === 'paused' ||
          status === 'capacity_reached'
        ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300'
        : status === 'closed' ||
            status === 'expired'
          ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
          : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${className}`}
    >
      {
        STATUS_LABELS[status] ??
        status
      }
    </span>
  )
}

function Field({
  label,
  description,
  children,
}: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <label className="block min-w-0 space-y-2">
      <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {label}
      </span>

      {children}

      {description && (
        <span className="block text-xs leading-5 text-zinc-500 dark:text-zinc-400">
          {description}
        </span>
      )}
    </label>
  )
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string
  title: string
  description?: string
}) {
  return (
    <div className="space-y-2">
      {eyebrow && (
        <p className={EYEBROW_CLASS}>
          {eyebrow}
        </p>
      )}

      <h3 className="text-lg font-semibold text-zinc-900 dark:text-white">
        {title}
      </h3>

      {description && (
        <p className="text-sm leading-6 text-zinc-500 dark:text-zinc-400">
          {description}
        </p>
      )}
    </div>
  )
}

function Notice({
  message,
  variant = 'info',
}: {
  message: string
  variant?: 'info' | 'error' | 'success'
}) {
  const styles =
    variant === 'error'
      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
      : variant === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
        : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'

  return (
    <div
      role={
        variant === 'error'
          ? 'alert'
          : 'status'
      }
      className={`rounded-xl border px-4 py-3 text-sm leading-6 ${styles}`}
    >
      {message}
    </div>
  )
}

function PaginationControls({
  pagination,
  loading,
  onPageChange,
}: {
  pagination: InvitationCampaignPagination
  loading: boolean
  onPageChange: (page: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {pagination.totalCount}{' '}
        {pagination.totalCount === 1
          ? 'result'
          : 'results'}

        {pagination.totalPages > 0 && (
          <>
            {' · '}
            Page {pagination.page} of{' '}
            {pagination.totalPages}
          </>
        )}
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          disabled={
            loading ||
            !pagination.hasPreviousPage
          }
          onClick={() =>
            onPageChange(
              pagination.page - 1
            )
          }
        >
          Previous
        </button>

        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          disabled={
            loading ||
            !pagination.hasNextPage
          }
          onClick={() =>
            onPageChange(
              pagination.page + 1
            )
          }
        >
          Next
        </button>
      </div>
    </div>
  )
}

function FeaturedCollectionIdentity({
  collection,
}: {
  collection: InvitationCampaignFeaturedCollectionSummary
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800">
        {collection.coverImageUrl ? (
          <img
            src={collection.coverImageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="font-serif text-2xl text-zinc-400 dark:text-zinc-500">
              r.
            </span>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <p className="break-words text-sm font-semibold text-zinc-900 dark:text-white">
          {collection.title}
        </p>

        <p className="break-words text-xs leading-5 text-zinc-600 dark:text-zinc-300">
          {collection.creator.displayName
            ? `${collection.creator.displayName} · @${collection.creator.username}`
            : `@${collection.creator.username}`}
        </p>

        {(collection.city || collection.category) && (
          <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            {[
              collection.city
                ? getCityLabel(collection.city)
                : null,

              collection.category,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {collection.description && (
          <p className="line-clamp-2 break-words text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            {collection.description}
          </p>
        )}
      </div>
    </div>
  )
}

function FeaturedCollectionPicker({
  selectedId,
  savedId,
  savedCollection,
  disabled,
  onChange,
}: {
  selectedId: string | null
  savedId: string | null
  savedCollection:
    | InvitationCampaignFeaturedCollectionSummary
    | null
  disabled: boolean
  onChange: (collectionId: string | null) => void
}) {
  const [open, setOpen] =
    useState(false)

  const [query, setQuery] =
    useState('')

  const [page, setPage] =
    useState(1)

  const [retryVersion, setRetryVersion] =
    useState(0)

  const [
    pickedCollection,
    setPickedCollection,
  ] = useState<
    InvitationCampaignFeaturedCollectionSummary | null
  >(null)

  const [searchState, setSearchState] =
    useState<{
      key: string
      result:
        | InvitationCampaignFeaturedCollectionSearchResult
        | null
      error: string
    } | null>(null)

  const normalizedSearch =
    query.trim()

  const minimumSearchLength =
    INVITATION_CAMPAIGN_LIMITS.minSearchLength

  const maximumSearchLength =
    INVITATION_CAMPAIGN_LIMITS.maxSearchLength

  const searchValid =
    normalizedSearch.length === 0 ||
    (
      normalizedSearch.length >= minimumSearchLength &&
      normalizedSearch.length <= maximumSearchLength
    )

  const requestKey =
    JSON.stringify([
      normalizedSearch,
      page,
      retryVersion,
    ])

  const currentSearchState =
    searchState?.key === requestKey
      ? searchState
      : null

  const loading =
    open &&
    !disabled &&
    searchValid &&
    currentSearchState === null

  const selectedCollection =
    selectedId === null
      ? null
      : selectedId === savedId
        ? savedCollection?.id === selectedId
          ? savedCollection
          : null
        : pickedCollection?.id === selectedId
          ? pickedCollection
          : null

  useEffect(() => {
    if (
      !open ||
      disabled ||
      !searchValid
    ) {
      return
    }

    const controller =
      new AbortController()

    let cancelled = false

    setSearchState(null)

    const timeout =
      window.setTimeout(
        async () => {
          try {
            const parameters =
              new URLSearchParams({
                page:
                  String(page),

                pageSize:
                  String(
                    INVITATION_CAMPAIGN_LIMITS.defaultPageSize
                  ),
              })

            if (normalizedSearch) {
              parameters.set(
                'search',
                normalizedSearch
              )
            }

            const result =
              await requestData<
                InvitationCampaignFeaturedCollectionSearchResult
              >(
                `${INVITATION_CAMPAIGN_ROUTES.adminFeaturedCollections}?${parameters.toString()}`,

                searchInvitationCampaignFeaturedCollectionsResponseSchema,

                {
                  method: 'GET',

                  signal:
                    controller.signal,
                }
              )

            if (cancelled) {
              return
            }

            if (
              result.pagination.totalPages > 0 &&
              page > result.pagination.totalPages
            ) {
              setPage(result.pagination.totalPages)
              return
            }

            setSearchState({
              key:
                requestKey,

              result,

              error: '',
            })
          } catch (searchError) {
            if (
              cancelled ||
              isAbortError(searchError)
            ) {
              return
            }

            setSearchState({
              key:
                requestKey,

              result:
                null,

              error:
                getErrorMessage(
                  searchError,
                  'Featured Collections could not be retrieved.'
                ),
            })
          }
        },

        300
      )

    return () => {
      cancelled = true

      window.clearTimeout(timeout)

      controller.abort()
    }
  }, [
    open,
    disabled,
    searchValid,
    normalizedSearch,
    page,
    requestKey,
  ])

  function chooseCollection(
    collection: InvitationCampaignFeaturedCollectionSummary
  ) {
    if (disabled) {
      return
    }

    setPickedCollection(collection)

    onChange(collection.id)

    setOpen(false)
  }

  function removeCollection() {
    if (disabled) {
      return
    }

    setPickedCollection(null)

    onChange(null)
  }

  function togglePicker() {
    if (disabled) {
      return
    }

    if (!open) {
      setSearchState(null)

      setRetryVersion(
        (current) => current + 1
      )
    }

    setOpen(!open)
  }

  return (
    <div className="space-y-4">
      {selectedId !== null ? (
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/70">
          <p className={EYEBROW_CLASS}>
            Selected Collection
          </p>

          {selectedCollection ? (
            <>
              <FeaturedCollectionIdentity
                collection={selectedCollection}
              />

              <a
                href={selectedCollection.publicPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex text-sm font-medium text-cyan-700 underline decoration-cyan-700/30 underline-offset-4 hover:decoration-cyan-700 dark:text-cyan-300 dark:decoration-cyan-300/30 dark:hover:decoration-cyan-300"
              >
                View public Collection ↗
              </a>
            </>
          ) : (
            <div className="space-y-2">
              <Notice message="The selected Collection could not be previewed. The invitation can remain available without its showcase." />

              <p className="break-all font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {selectedId}
              </p>
            </div>
          )}

          {!disabled && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={togglePicker}
                aria-expanded={open}
                className={SECONDARY_BUTTON_CLASS}
              >
                {open
                  ? 'Close Collection picker'
                  : 'Replace Collection'}
              </button>

              <button
                type="button"
                onClick={removeCollection}
                className={DANGER_BUTTON_CLASS}
              >
                Remove
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-dashed border-zinc-300 p-4 dark:border-zinc-700">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            No featured Collection selected.
          </p>

          {!disabled && (
            <button
              type="button"
              onClick={togglePicker}
              aria-expanded={open}
              className={SECONDARY_BUTTON_CLASS}
            >
              {open
                ? 'Close Collection picker'
                : 'Choose a Collection'}
            </button>
          )}
        </div>
      )}

      {open && !disabled && (
        <div className="space-y-4 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
          <Field
            label="Find a Collection"
            description="Search public Collections by title or creator. Only Collections belonging to authorized Roam accounts are eligible."
          >
            <input
              type="search"
              value={query}
              maxLength={maximumSearchLength}
              placeholder="Search Collections or creators..."
              autoComplete="off"
              className={INPUT_CLASS}
              onChange={(event) => {
                setQuery(event.target.value)

                setPage(1)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                }
              }}
            />
          </Field>

          {!searchValid && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Enter at least {minimumSearchLength} characters.
            </p>
          )}

          {loading && (
            <Notice message="Finding eligible Collections..." />
          )}

          {searchValid &&
            currentSearchState?.error && (
              <div className="space-y-3">
                <Notice
                  variant="error"
                  message={currentSearchState.error}
                />

                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  onClick={() =>
                    setRetryVersion(
                      (current) => current + 1
                    )
                  }
                >
                  Retry
                </button>
              </div>
            )}

          {searchValid &&
            currentSearchState?.result && (
              <>
                {currentSearchState.result.collections.length === 0 ? (
                  <Notice message="No eligible Collections were found." />
                ) : (
                  <div className="max-h-[28rem] space-y-2 overflow-y-auto overscroll-contain pr-1">
                    {currentSearchState.result.collections.map(
                      (collection) => {
                        const isSelected =
                          collection.id === selectedId

                        return (
                          <div
                            key={collection.id}
                            className={`space-y-3 rounded-xl border p-3 ${
                              isSelected
                                ? 'border-cyan-500/60 bg-cyan-50 dark:bg-cyan-950/20'
                                : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950'
                            }`}
                          >
                            <FeaturedCollectionIdentity
                              collection={collection}
                            />

                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={isSelected}
                                onClick={() =>
                                  chooseCollection(
                                    collection
                                  )
                                }
                                className={SECONDARY_BUTTON_CLASS}
                              >
                                {isSelected
                                  ? 'Selected'
                                  : 'Feature this Collection'}
                              </button>
                            </div>
                          </div>
                        )
                      }
                    )}
                  </div>
                )}

                <PaginationControls
                  pagination={
                    currentSearchState.result.pagination
                  }
                  loading={loading}
                  onPageChange={setPage}
                />
              </>
            )}
        </div>
      )}
    </div>
  )
}

function VenuePicker({
  city,
  selectedIds,
  selectedVenues,
  disabled,
  onAdd,
  onRemove,
  onMove,
}: {
  city: string

  selectedIds: string[]

  selectedVenues: Record<
    string,
    VenueOption
  >

  disabled: boolean

  onAdd: (venue: VenueOption) => void

  onRemove: (venueId: string) => void

  onMove: (
    venueId: string,
    direction: -1 | 1
  ) => void
}) {
  const [query, setQuery] =
    useState('')

  const [results, setResults] =
    useState<VenueOption[]>([])

  const [loading, setLoading] =
    useState(false)

  const [error, setError] =
    useState('')

  const [searched, setSearched] =
    useState(false)

  const normalizedCity =
    city
      ? normalizeCityKey(city)
      : null

  const atCapacity =
    selectedIds.length >=
    MAX_SUGGESTED_VENUES

  useEffect(() => {
    setQuery('')
    setResults([])
    setError('')
    setSearched(false)
  }, [city])

  useEffect(() => {
    setResults([])
    setError('')
    setSearched(false)
    setLoading(false)

    const search =
      query.trim()

    if (
      disabled ||
      atCapacity ||
      !normalizedCity ||
      search.length < 2
    ) {
      return
    }

    const controller =
      new AbortController()

    let cancelled = false

    const timeout = window.setTimeout(
      async () => {
        if (cancelled) {
          return
        }

        setLoading(true)

        try {
          const params =
            new URLSearchParams({
              q: search,
              limit: '20',
            })

          const response =
            await fetch(
              `/api/venue-admin/editorial/venues/search?${params.toString()}`,
              {
                method: 'GET',
                credentials: 'same-origin',
                cache: 'no-store',
                signal: controller.signal,
                headers: {
                  Accept: 'application/json',
                },
              }
            )

          if (!response.ok) {
            throw new Error(
              response.status === 401
                ? 'Your administrator session has expired.'
                : 'Roam could not search its venue inventory.'
            )
          }

          const payload: unknown =
            await response.json()

          const venues =
            normalizeVenueOptions(
              payload
            ).filter(
              (venue) =>
                venue.city !== null &&
                normalizeCityKey(
                  venue.city
                ) === normalizedCity
            )

          if (!cancelled) {
            setResults(venues)
            setSearched(true)
          }
        } catch (searchError) {
          if (
            !cancelled &&
            !isAbortError(searchError)
          ) {
            setError(
              getErrorMessage(
                searchError,
                'Venue search failed.'
              )
            )
          }
        } finally {
          if (!cancelled) {
            setLoading(false)
          }
        }
      },
      300
    )

    return () => {
      cancelled = true

      window.clearTimeout(timeout)

      controller.abort()
    }
  }, [
    query,
    normalizedCity,
    disabled,
    atCapacity,
  ])

  const availableResults =
    results.filter(
      (venue) =>
        !selectedIds.includes(
          venue.id
        )
    )

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Suggested starting places
          </h4>

          <p className="mt-1 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            Optional. Each participant receives an independent copy of these starting places.
          </p>
        </div>

        <span className="shrink-0 rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {selectedIds.length}/{MAX_SUGGESTED_VENUES}
        </span>
      </div>

      {selectedIds.length > 0 ? (
        <ol className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {selectedIds.map(
            (venueId, index) => {
              const venue =
                selectedVenues[venueId]

              return (
                <li
                  key={venueId}
                  className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap"
                >
                  <span className="w-5 shrink-0 text-xs tabular-nums text-zinc-400">
                    {index + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-zinc-900 dark:text-white">
                      {
                        venue?.name ??
                        'Unavailable venue'
                      }
                    </p>

                    <p className="mt-1 break-all text-xs text-zinc-500 dark:text-zinc-400">
                      {venue
                        ? getCityLabel(
                            venue.city
                          )
                        : venueId}
                    </p>
                  </div>

                  {!disabled && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Move ${venue?.name ?? 'venue'} up`}
                        className={SECONDARY_BUTTON_CLASS}
                        disabled={index === 0}
                        onClick={() =>
                          onMove(
                            venueId,
                            -1
                          )
                        }
                      >
                        ↑
                      </button>

                      <button
                        type="button"
                        aria-label={`Move ${venue?.name ?? 'venue'} down`}
                        className={SECONDARY_BUTTON_CLASS}
                        disabled={
                          index ===
                          selectedIds.length - 1
                        }
                        onClick={() =>
                          onMove(
                            venueId,
                            1
                          )
                        }
                      >
                        ↓
                      </button>

                      <button
                        type="button"
                        className="min-h-10 px-2 text-xs font-semibold text-red-600 hover:text-red-700 dark:text-red-300"
                        onClick={() =>
                          onRemove(venueId)
                        }
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              )
            }
          )}
        </ol>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          No starting places selected.
        </div>
      )}

      {!disabled && (
        <div className="space-y-3">
          <input
            type="search"
            aria-label="Search campaign starting places"
            value={query}
            maxLength={120}
            onChange={(event) =>
              setQuery(
                event.target.value
              )
            }
            disabled={
              !normalizedCity ||
              atCapacity
            }
            placeholder={
              !normalizedCity
                ? 'Choose a Collection city first'
                : atCapacity
                  ? 'Starting-place limit reached'
                  : 'Search Roam venues...'
            }
            className={INPUT_CLASS}
          />

          {loading && (
            <p
              role="status"
              className="text-xs text-zinc-500 dark:text-zinc-400"
            >
              Searching venue inventory...
            </p>
          )}

          {error && (
            <Notice
              message={error}
              variant="error"
            />
          )}

          {!loading &&
            !error &&
            searched &&
            availableResults.length === 0 && (
              <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                No additional matching places were found in the selected city.
              </p>
            )}

          {availableResults.length > 0 &&
            !atCapacity && (
              <ul className="max-h-72 divide-y divide-zinc-200 overflow-y-auto rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {availableResults.map(
                  (venue) => (
                    <li key={venue.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-3 p-3 text-left transition hover:bg-zinc-50 dark:hover:bg-zinc-900"
                        onClick={() =>
                          onAdd(venue)
                        }
                      >
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium text-zinc-900 dark:text-white">
                            {venue.name}
                          </span>

                          <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
                            {getCityLabel(
                              venue.city
                            )}
                          </span>
                        </span>

                        <span className="shrink-0 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                          Add
                        </span>
                      </button>
                    </li>
                  )
                )}
              </ul>
            )}
        </div>
      )}
    </div>
  )
}

function CampaignHistory({
  campaignId,
  tab,
  refreshVersion,
}: {
  campaignId: string
  tab: HistoryTab
  refreshVersion: number
}) {
  const [page, setPage] =
    useState(1)

  const [result, setResult] =
    useState<HistoryResult | null>(
      null
    )

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [retryVersion, setRetryVersion] =
    useState(0)

  useEffect(() => {
    const controller =
      new AbortController()

    let cancelled = false

    setLoading(true)
    setError('')
    setResult(null)

    async function loadHistory() {
      try {
        const params =
          new URLSearchParams({
            page: String(page),

            pageSize:
              String(HISTORY_PAGE_SIZE),
          })

        const base =
          INVITATION_CAMPAIGN_ROUTES.adminDetail(
            campaignId
          )

        if (tab === 'claims') {
          const data =
            await requestData(
              `${base}/claims?${params.toString()}`,

              listInvitationCampaignClaimsResponseSchema,

              {
                signal:
                  controller.signal,
              }
            )

          if (!cancelled) {
            setResult({
              kind: 'claims',

              claims: data.claims,

              pagination:
                data.pagination,
            })
          }
        } else {
          const data =
            await requestData(
              `${base}/events?${params.toString()}`,

              listInvitationCampaignEventsResponseSchema,

              {
                signal:
                  controller.signal,
              }
            )

          if (!cancelled) {
            setResult({
              kind: 'events',

              events: data.events,

              pagination:
                data.pagination,
            })
          }
        }
      } catch (historyError) {
        if (
          !cancelled &&
          !isAbortError(historyError)
        ) {
          setError(
            getErrorMessage(
              historyError,

              'Campaign history could not be retrieved.'
            )
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadHistory()

    return () => {
      cancelled = true

      controller.abort()
    }
  }, [
    campaignId,
    tab,
    page,
    refreshVersion,
    retryVersion,
  ])

  if (loading) {
    return (
      <p
        role="status"
        className="py-6 text-sm text-zinc-500 dark:text-zinc-400"
      >
        Loading campaign history...
      </p>
    )
  }

  if (error) {
    return (
      <div className="space-y-3">
        <Notice
          message={error}
          variant="error"
        />

        <button
          type="button"
          className={SECONDARY_BUTTON_CLASS}
          onClick={() =>
            setRetryVersion(
              (current) => current + 1
            )
          }
        >
          Try again
        </button>
      </div>
    )
  }

  if (!result) {
    return null
  }

  return (
    <div className="space-y-4">
      {result.kind === 'claims' ? (
        result.claims.length === 0 ? (
          <Notice message="No recipient has claimed an invitation from this campaign yet." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                <tr>
                  <th
                    scope="col"
                    className="px-4 py-3"
                  >
                    Recipient account
                  </th>

                  <th
                    scope="col"
                    className="px-4 py-3"
                  >
                    Collection
                  </th>

                  <th
                    scope="col"
                    className="px-4 py-3"
                  >
                    Revision
                  </th>

                  <th
                    scope="col"
                    className="px-4 py-3"
                  >
                    Claimed
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {result.claims.map(
                  (claim) => (
                    <tr key={claim.id}>
                      <td className="px-4 py-4">
                        <span className="break-all font-mono text-xs text-zinc-700 dark:text-zinc-300">
                          {claim.recipientUserId}
                        </span>
                      </td>

                      <td className="px-4 py-4">
                        <span className="break-all font-mono text-xs text-zinc-700 dark:text-zinc-300">
                          {claim.collectionId}
                        </span>
                      </td>

                      <td className="px-4 py-4 tabular-nums text-zinc-600 dark:text-zinc-400">
                        {claim.campaignRevision}
                      </td>

                      <td className="px-4 py-4 text-xs text-zinc-600 dark:text-zinc-400">
                        {formatDate(
                          claim.claimedAt
                        )}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )
      ) : (
        result.events.length === 0 ? (
          <Notice message="No lifecycle events have been recorded for this campaign." />
        ) : (
          <ol className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {result.events.map(
              (event) => (
                <li
                  key={event.id}
                  className="space-y-2 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {
                        EVENT_LABELS[
                          event.eventType
                        ] ??
                        event.eventType
                      }
                    </p>

                    <time
                      dateTime={
                        event.occurredAt
                      }
                      className="text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      {formatDate(
                        event.occurredAt
                      )}
                    </time>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {event.previousStatus && (
                      <>
                        <StatusBadge
                          status={
                            event.previousStatus
                          }
                        />

                        <span
                          aria-hidden="true"
                          className="text-xs text-zinc-400"
                        >
                          →
                        </span>
                      </>
                    )}

                    <StatusBadge
                      status={
                        event.resultingStatus
                      }
                    />

                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      Revision{' '}
                      {event.campaignRevision}
                    </span>
                  </div>

                  <p className="break-all text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                    Actor:{' '}

                    <span className="font-mono">
                      {event.actorUserId}
                    </span>
                  </p>

                  {event.claimId && (
                    <p className="break-all text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                      Claim:{' '}

                      <span className="font-mono">
                        {event.claimId}
                      </span>
                    </p>
                  )}
                </li>
              )
            )}
          </ol>
        )
      )}

      <PaginationControls
        pagination={
          result.pagination
        }
        loading={loading}
        onPageChange={setPage}
      />
    </div>
  )
}

function CampaignOverview({
  campaign,
  now,
}: {
  campaign: InvitationCampaignAdminDetail
  now: number
}) {
  const progress =
    campaign.maxClaims === null
      ? null
      : Math.min(
          100,

          Math.max(
            0,

            (
              campaign.claimCount /
              campaign.maxClaims
            ) * 100
          )
        )

  const expirationPassed =
    campaign.expiresAt !== null &&
    Number.isFinite(
      Date.parse(campaign.expiresAt)
    ) &&
    Date.parse(campaign.expiresAt) <= now

  const currentlyAccepting =
    campaign.acceptingClaims &&
    !expirationPassed

  return (
    <div className={SECTION_CLASS}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className={EYEBROW_CLASS}>
            Campaign overview
          </p>

          <h3 className="mt-2 break-words text-xl font-semibold text-zinc-900 dark:text-white">
            {campaign.campaignName}
          </h3>

          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {getCityLabel(
              campaign.collection.city
            )}
            {' · '}
            Revision {campaign.revision}
          </p>
        </div>

        <StatusBadge
          status={
            campaign.status === 'active' &&
            expirationPassed
              ? 'expired'
              : campaign.effectiveStatus
          }
        />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Claimed
          </p>

          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-white">
            {
              campaign.claimCount.toLocaleString()
            }
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Capacity
          </p>

          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-white">
            {campaign.maxClaims === null
              ? 'Unlimited'
              : campaign.maxClaims.toLocaleString()}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:col-span-1">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Remaining
          </p>

          <p className="mt-2 text-2xl font-semibold tabular-nums text-zinc-900 dark:text-white">
            {campaign.remainingClaims === null
              ? 'Unlimited'
              : campaign.remainingClaims.toLocaleString()}
          </p>
        </div>
      </div>

      {progress !== null && (
        <div className="mt-5 space-y-2">
          <div className="flex justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <span>
              Campaign capacity used
            </span>

            <span className="tabular-nums">
              {Math.round(progress)}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Campaign capacity used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              Math.round(progress)
            }
            className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all"
              style={{
                width: `${progress}%`,
              }}
            />
          </div>
        </div>
      )}

      <dl className="mt-5 grid gap-4 border-t border-zinc-200 pt-5 text-sm dark:border-zinc-800 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Created
          </dt>

          <dd className="mt-1 text-zinc-800 dark:text-zinc-200">
            {formatDate(
              campaign.createdAt
            )}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Last updated
          </dt>

          <dd className="mt-1 text-zinc-800 dark:text-zinc-200">
            {formatDate(
              campaign.updatedAt
            )}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Activated
          </dt>

          <dd className="mt-1 text-zinc-800 dark:text-zinc-200">
            {formatDate(
              campaign.activatedAt
            )}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Expires
          </dt>

          <dd className="mt-1 text-zinc-800 dark:text-zinc-200">
            {formatDate(
              campaign.expiresAt
            )}
          </dd>
        </div>

        {campaign.closedAt && (
          <div>
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">
              Closed
            </dt>

            <dd className="mt-1 text-zinc-800 dark:text-zinc-200">
              {formatDate(
                campaign.closedAt
              )}
            </dd>
          </div>
        )}

        <div>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Accepting new claims
          </dt>

          <dd
            className={`mt-1 font-medium ${
              currentlyAccepting
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {
              currentlyAccepting
                ? 'Yes'
                : 'No'
            }
          </dd>
        </div>
      </dl>
    </div>
  )
}

function CampaignSharing({
  campaign,
  origin,
  now,
}: {
  campaign: InvitationCampaignAdminDetail
  origin: string
  now: number
}) {
  const [copied, setCopied] =
    useState(false)

  const [error, setError] =
    useState('')

  const inputRef =
    useRef<HTMLInputElement | null>(
      null
    )

  const expectedPath =
    INVITATION_CAMPAIGN_ROUTES.publicInvitation(
      campaign.slug
    )

  const publicUrl =
    origin &&
    campaign.publicPath === expectedPath
      ? new URL(
          expectedPath,
          origin
        ).toString()
      : null

  const expired =
    campaign.expiresAt !== null &&
    Date.parse(
      campaign.expiresAt
    ) <= now

  const currentlyAccepting =
    campaign.acceptingClaims &&
    !expired

  useEffect(() => {
    setCopied(false)
    setError('')
  }, [publicUrl])

  useEffect(() => {
    if (!copied) {
      return
    }

    const timeout = window.setTimeout(
      () => setCopied(false),
      2500
    )

    return () =>
      window.clearTimeout(timeout)
  }, [copied])

  async function copyLink() {
    if (!publicUrl) {
      return
    }

    setError('')
    setCopied(false)

    try {
      if (!navigator.clipboard) {
        throw new Error(
          'Clipboard unavailable.'
        )
      }

      await navigator.clipboard.writeText(
        publicUrl
      )

      setCopied(true)
    } catch {
      inputRef.current?.focus()

      inputRef.current?.select()

      setError(
        'Automatic copying was unavailable. Copy the selected invitation link manually.'
      )
    }
  }

  return (
    <section className={SECTION_CLASS}>
      <SectionHeading
        title="Public invitation link"
        description="Share a single campaign with multiple potential tastemakers through Instagram, TikTok, email or other channels."
      />

      {!publicUrl ? (
        <div className="mt-4">
          <Notice message="Activate this campaign before distributing its public invitation link." />
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {!currentlyAccepting && (
            <Notice message="This campaign is not currently accepting new claims. Previously established participant ownership is unaffected." />
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              type="text"
              aria-label="Public invitation URL"
              readOnly
              value={publicUrl}
              onFocus={(event) =>
                event.target.select()
              }
              className={`${INPUT_CLASS} font-mono text-xs`}
            />

            <button
              type="button"
              onClick={() =>
                void copyLink()
              }
              className={`${PRIMARY_BUTTON_CLASS} shrink-0`}
            >
              {
                copied
                  ? 'Copied'
                  : 'Copy link'
              }
            </button>
          </div>

          {copied && (
            <p
              role="status"
              className="text-xs text-emerald-700 dark:text-emerald-300"
            >
              Invitation link copied.
            </p>
          )}

          {error && (
            <Notice
              message={error}
              variant="error"
            />
          )}

          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className={SECONDARY_BUTTON_CLASS}
          >
            Open public invitation ↗
          </a>

          <p className="text-xs leading-6 text-zinc-500 dark:text-zinc-400">
            Each eligible recipient establishes ownership of their own private Collection. Sharing the link does not publish a Collection or create ownership automatically.
          </p>
        </div>
      )}
    </section>
  )
}

export default function TastemakerInvitationCampaignAdmin({
  workspaceGuardRef,
}: Props) {
  const [campaigns, setCampaigns] =
    useState<InvitationCampaignAdminSummary[]>([])

  const [pagination, setPagination] =
    useState<InvitationCampaignPagination | null>(
      null
    )

  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>('all')

  const [search, setSearch] =
    useState('')

  const [debouncedSearch, setDebouncedSearch] =
    useState('')

  const [page, setPage] =
    useState(1)

  const [listLoading, setListLoading] =
    useState(true)

  const [listError, setListError] =
    useState('')

  const [listRefreshVersion, setListRefreshVersion] =
    useState(0)

  const [selectedId, setSelectedId] =
    useState<string | null>(null)

  const [campaign, setCampaign] =
    useState<InvitationCampaignAdminDetail | null>(
      null
    )

  const [detailLoading, setDetailLoading] =
    useState(false)

  const [detailError, setDetailError] =
    useState('')

  const [detailRefreshVersion, setDetailRefreshVersion] =
    useState(0)

  const [form, setForm] =
    useState<DraftForm>(
      createEmptyDraft
    )

  const [baseline, setBaseline] =
    useState<DraftForm>(
      createEmptyDraft
    )

  const [selectedVenues, setSelectedVenues] =
    useState<Record<string, VenueOption>>({})

  const [pendingMutation, setPendingMutation] =
    useState<PendingMutation | null>(
      null
    )

  const [mutationError, setMutationError] =
    useState('')

  const [successMessage, setSuccessMessage] =
    useState('')

  const [historyTab, setHistoryTab] =
    useState<HistoryTab>('claims')

  const [historyRefreshVersion, setHistoryRefreshVersion] =
    useState(0)

  const [origin, setOrigin] =
    useState('')

  const [now, setNow] =
    useState(0)

  const mutationLockRef =
    useRef(false)

  const busy =
    pendingMutation !== null

  const isDirty =
    JSON.stringify(form) !==
    JSON.stringify(baseline)

  const isDraft =
    campaign?.status === 'draft'

  const canEdit =
    !busy &&
    !detailLoading &&
    (
      selectedId === null ||
      isDraft
    )

  const canSave =
    canEdit &&
    (
      selectedId === null ||
      isDirty
    )

  const hasFutureExpiration =
    campaign?.expiresAt !== null &&
    campaign?.expiresAt !== undefined &&
    Number.isFinite(
      Date.parse(campaign.expiresAt)
    ) &&
    Date.parse(
      campaign.expiresAt
    ) > now

  const canActivate =
    isDraft &&
    !isDirty &&
    !busy &&
    !detailLoading &&
    hasFutureExpiration &&
    campaign?.inventoryAvailable === true

  const canResume =
    campaign?.status === 'paused' &&
    !busy &&
    !detailLoading &&
    hasFutureExpiration &&
    !campaign.capacityReached &&
    campaign.inventoryAvailable

  useEffect(() => {
    setOrigin(
      window.location.origin
    )

    setNow(Date.now())

    const interval =
      window.setInterval(
        () => setNow(Date.now()),
        15000
      )

    return () =>
      window.clearInterval(interval)
  }, [])

  const confirmLeavingCurrentWork =
    useCallback((): boolean => {
      if (
        busy ||
        mutationLockRef.current
      ) {
        return false
      }

      if (isDirty) {
        return window.confirm(
          'Discard the unsaved changes to this public invitation campaign?'
        )
      }

      return true
    }, [
      busy,
      isDirty,
    ])

  useImperativeHandle(
    workspaceGuardRef,

    () => ({
      confirmLeavingCurrentWork,
    }),

    [
      confirmLeavingCurrentWork,
    ]
  )

  useEffect(() => {
    if (
      !isDirty &&
      !busy
    ) {
      return
    }

    function handleBeforeUnload(
      event: BeforeUnloadEvent
    ) {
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
    const timeout =
      window.setTimeout(
        () => {
          const normalized =
            search.trim()

          setDebouncedSearch(
            normalized.length >= 2
              ? normalized
              : ''
          )

          setPage(1)
        },
        300
      )

    return () =>
      window.clearTimeout(timeout)
  }, [search])

  useEffect(() => {
    const controller =
      new AbortController()

    let cancelled = false

    setListLoading(true)
    setListError('')

    async function loadCampaigns() {
      try {
        const params =
          new URLSearchParams({
            page: String(page),

            pageSize:
              String(DEFAULT_PAGE_SIZE),
          })

        if (statusFilter !== 'all') {
          params.set(
            'status',
            statusFilter
          )
        }

        if (debouncedSearch) {
          params.set(
            'search',
            debouncedSearch
          )
        }

        const data =
          await requestData(
            `${INVITATION_CAMPAIGN_ROUTES.adminList}?${params.toString()}`,

            listInvitationCampaignsResponseSchema,

            {
              signal:
                controller.signal,
            }
          )

        if (cancelled) {
          return
        }

        setCampaigns(
          data.campaigns
        )

        setPagination(
          data.pagination
        )

        if (
          data.pagination.totalPages > 0 &&
          page >
            data.pagination.totalPages
        ) {
          setPage(
            data.pagination.totalPages
          )
        }
      } catch (loadError) {
        if (
          !cancelled &&
          !isAbortError(loadError)
        ) {
          setListError(
            getErrorMessage(
              loadError,

              'Public invitation campaigns could not be retrieved.'
            )
          )
        }
      } finally {
        if (!cancelled) {
          setListLoading(false)
        }
      }
    }

    void loadCampaigns()

    return () => {
      cancelled = true

      controller.abort()
    }
  }, [
    page,
    statusFilter,
    debouncedSearch,
    listRefreshVersion,
  ])

  const installCampaign =
    useCallback(
      (
        nextCampaign:
          InvitationCampaignAdminDetail
      ) => {
        const nextForm =
          campaignToDraft(
            nextCampaign
          )

        const venueMap: Record<
          string,
          VenueOption
        > = {}

        for (
          const venue of
          nextCampaign.collection.suggestedVenues
        ) {
          venueMap[venue.id] = {
            id:
              venue.id,

            name:
              venue.name,

            city:
              venue.city,

            category:
              venue.category,
          }
        }

        setCampaign(nextCampaign)

        setForm(nextForm)

        setBaseline(nextForm)

        setSelectedVenues(
          venueMap
        )
      },
      []
    )

  useEffect(() => {
    if (!selectedId) {
      setDetailLoading(false)
      return
    }

    const controller =
      new AbortController()

    let cancelled = false

    setDetailLoading(true)
    setDetailError('')

    async function loadCampaign() {
      try {
        const data =
          await requestData(
            INVITATION_CAMPAIGN_ROUTES.adminDetail(
              selectedId!
            ),

            getInvitationCampaignResponseSchema,

            {
              signal:
                controller.signal,
            }
          )

        if (cancelled) {
          return
        }

        if (
          data.campaign.id !==
          selectedId
        ) {
          throw new Error(
            'Roam returned a different campaign than requested.'
          )
        }

        installCampaign(
          data.campaign
        )
      } catch (loadError) {
        if (
          !cancelled &&
          !isAbortError(loadError)
        ) {
          setDetailError(
            getErrorMessage(
              loadError,

              'The selected campaign could not be retrieved.'
            )
          )
        }
      } finally {
        if (!cancelled) {
          setDetailLoading(false)
        }
      }
    }

    void loadCampaign()

    return () => {
      cancelled = true

      controller.abort()
    }
  }, [
    selectedId,
    detailRefreshVersion,
    installCampaign,
  ])

  function refreshCampaignList() {
    setListRefreshVersion(
      (current) => current + 1
    )
  }

  function clearFeedback() {
    setMutationError('')
    setSuccessMessage('')
    setDetailError('')
  }

  function startNewCampaign() {
    if (
      !confirmLeavingCurrentWork()
    ) {
      return
    }

    const empty =
      createEmptyDraft()

    clearFeedback()

    setSelectedId(null)

    setCampaign(null)

    setForm(empty)

    setBaseline(empty)

    setSelectedVenues({})

    setDetailLoading(false)

    setHistoryTab('claims')
  }

  function selectCampaign(
    campaignId: string
  ) {
    if (
      campaignId === selectedId ||
      !confirmLeavingCurrentWork()
    ) {
      return
    }

    const empty =
      createEmptyDraft()

    clearFeedback()

    setCampaign(null)

    setForm(empty)

    setBaseline(empty)

    setSelectedVenues({})

    setHistoryTab('claims')

    setDetailLoading(true)

    setSelectedId(
      campaignId
    )
  }

  function refreshSelectedCampaign() {
    if (
      !selectedId ||
      !confirmLeavingCurrentWork()
    ) {
      return
    }

    clearFeedback()

    setForm(baseline)

    setDetailLoading(true)

    setDetailRefreshVersion(
      (current) => current + 1
    )

    setHistoryRefreshVersion(
      (current) => current + 1
    )

    refreshCampaignList()
  }

  function updateField<
    Key extends keyof DraftForm
  >(
    key: Key,

    value: DraftForm[Key]
  ) {
    if (
      !canEdit ||
      mutationLockRef.current
    ) {
      return
    }

    setForm(
      (current) => ({
        ...current,

        [key]: value,
      })
    )

    setMutationError('')

    setSuccessMessage('')
  }

  function changeCollectionCity(
    nextCity: string
  ) {
    if (
      !canEdit ||
      mutationLockRef.current ||
      nextCity === form.collectionCity
    ) {
      return
    }

    if (
      form.suggestedVenueIds.length > 0 &&
      !window.confirm(
        'Changing the Collection city will remove its currently selected starting places. Continue?'
      )
    ) {
      return
    }

    setForm(
      (current) => ({
        ...current,

        collectionCity:
          nextCity,

        suggestedVenueIds:
          [],
      })
    )

    setSelectedVenues({})

    setMutationError('')

    setSuccessMessage('')
  }

  function addVenue(
    venue: VenueOption
  ) {
    if (
      !canEdit ||
      mutationLockRef.current ||
      !venue.city ||
      !form.collectionCity ||
      normalizeCityKey(
        venue.city
      ) !==
        normalizeCityKey(
          form.collectionCity
        ) ||
      form.suggestedVenueIds.includes(
        venue.id
      ) ||
      form.suggestedVenueIds.length >=
        MAX_SUGGESTED_VENUES
    ) {
      return
    }

    setSelectedVenues(
      (current) => ({
        ...current,

        [venue.id]:
          venue,
      })
    )

    setForm(
      (current) => {
        if (
          current.suggestedVenueIds.includes(
            venue.id
          ) ||
          current.suggestedVenueIds.length >=
            MAX_SUGGESTED_VENUES
        ) {
          return current
        }

        return {
          ...current,

          suggestedVenueIds: [
            ...current.suggestedVenueIds,
            venue.id,
          ],
        }
      }
    )

    setMutationError('')

    setSuccessMessage('')
  }

  function removeVenue(
    venueId: string
  ) {
    if (
      !canEdit ||
      mutationLockRef.current
    ) {
      return
    }

    setForm(
      (current) => ({
        ...current,

        suggestedVenueIds:
          current.suggestedVenueIds.filter(
            (id) =>
              id !== venueId
          ),
      })
    )

    setMutationError('')

    setSuccessMessage('')
  }

  function moveVenue(
    venueId: string,

    direction: -1 | 1
  ) {
    if (
      !canEdit ||
      mutationLockRef.current
    ) {
      return
    }

    setForm(
      (current) => {
        const index =
          current.suggestedVenueIds.indexOf(
            venueId
          )

        const nextIndex =
          index + direction

        if (
          index < 0 ||
          nextIndex < 0 ||
          nextIndex >=
            current.suggestedVenueIds.length
        ) {
          return current
        }

        const ids = [
          ...current.suggestedVenueIds,
        ]

        ;[
          ids[index],
          ids[nextIndex],
        ] = [
          ids[nextIndex],
          ids[index],
        ]

        return {
          ...current,

          suggestedVenueIds:
            ids,
        }
      }
    )

    setMutationError('')

    setSuccessMessage('')
  }

  async function handleSave(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (
      !canSave ||
      mutationLockRef.current
    ) {
      return
    }

    setMutationError('')
    setSuccessMessage('')

    mutationLockRef.current = true

    const creating =
      selectedId === null

    setPendingMutation(
      creating
        ? 'create'
        : 'update'
    )

    try {
      const input: InvitationCampaignDraftInput = {
        ...draftToInput(form),

        ...(
          form.featuredCollectionId !==
          baseline.featuredCollectionId
            ? {
                featuredCollectionId:
                  form.featuredCollectionId,
              }
            : {}
        ),
      }

      if (creating) {
        const parsed =
          createInvitationCampaignSchema.safeParse(
            input
          )

        if (
          parsed.success === false
        ) {
          throw new Error(
            parsed.error.issues[0]?.message ??
            'Review the campaign draft before saving.'
          )
        }

        const data =
          await requestData(
            INVITATION_CAMPAIGN_ROUTES.adminList,

            createInvitationCampaignResponseSchema,

            {
              method: 'POST',

              body: JSON.stringify(
                parsed.data
              ),
            }
          )

        if (
          data.campaign.status !== 'draft'
        ) {
          throw new Error(
            'The saved campaign did not return a valid draft state. Refresh the workspace before continuing.'
          )
        }

        installCampaign(
          data.campaign
        )

        setSelectedId(
          data.campaign.id
        )

        setSuccessMessage(
          'Public invitation campaign draft created.'
        )
      } else {
        if (
          !campaign ||
          campaign.id !== selectedId ||
          campaign.status !== 'draft'
        ) {
          throw new Error(
            'Only the current saved draft can be updated.'
          )
        }

        const parsed =
          updateInvitationCampaignSchema.safeParse({
            ...input,

            expectedRevision:
              campaign.revision,
          })

        if (
          parsed.success === false
        ) {
          throw new Error(
            parsed.error.issues[0]?.message ??
            'Review the campaign draft before saving.'
          )
        }

        const data =
          await requestData(
            INVITATION_CAMPAIGN_ROUTES.adminDetail(
              campaign.id
            ),

            updateInvitationCampaignResponseSchema,

            {
              method: 'PATCH',

              body: JSON.stringify(
                parsed.data
              ),
            }
          )

        if (
          data.campaign.id !==
            campaign.id ||
          data.campaign.status !==
            'draft'
        ) {
          throw new Error(
            'Roam returned an unexpected campaign state. Refresh before continuing.'
          )
        }

        installCampaign(
          data.campaign
        )

        setSuccessMessage(
          'Campaign draft changes saved.'
        )
      }

      refreshCampaignList()

      setHistoryRefreshVersion(
        (current) => current + 1
      )
    } catch (saveError) {
      setMutationError(
        getErrorMessage(
          saveError,

          'The campaign draft could not be saved.'
        )
      )
    } finally {
      mutationLockRef.current = false

      setPendingMutation(null)
    }
  }

  async function handleTransition(
    operation: CampaignOperation
  ) {
    if (
      !campaign ||
      campaign.id !== selectedId ||
      busy ||
      detailLoading ||
      isDirty ||
      mutationLockRef.current
    ) {
      return
    }

    const validOperation =
      (
        operation === 'activate' &&
        canActivate
      ) ||
      (
        operation === 'pause' &&
        campaign.status === 'active'
      ) ||
      (
        operation === 'resume' &&
        canResume
      ) ||
      (
        operation === 'close' &&
        (
          campaign.status === 'active' ||
          campaign.status === 'paused'
        )
      )

    if (!validOperation) {
      return
    }

    if (
      !window.confirm(
        OPERATION_CONFIRMATIONS[
          operation
        ]
      )
    ) {
      return
    }

    const parsed =
      transitionInvitationCampaignSchema.safeParse({
        operation,

        expectedRevision:
          campaign.revision,
      })

    if (
      parsed.success === false
    ) {
      setMutationError(
        parsed.error.issues[0]?.message ??
        'The campaign lifecycle request is invalid.'
      )

      return
    }

    const expectedStatus =
      operation === 'activate' ||
      operation === 'resume'
        ? 'active'
        : operation === 'pause'
          ? 'paused'
          : 'closed'

    mutationLockRef.current = true

    setPendingMutation(operation)

    setMutationError('')

    setSuccessMessage('')

    try {
      const data =
        await requestData(
          INVITATION_CAMPAIGN_ROUTES.adminTransition(
            campaign.id
          ),

          transitionInvitationCampaignResponseSchema,

          {
            method: 'POST',

            body: JSON.stringify(
              parsed.data
            ),
          }
        )

      if (
        data.campaign.id !==
          campaign.id ||
        data.campaign.status !==
          expectedStatus
      ) {
        throw new Error(
          'Roam returned an unexpected lifecycle state. Refresh this campaign before continuing.'
        )
      }

      installCampaign(
        data.campaign
      )

      setNow(Date.now())

      setSuccessMessage(
        operation === 'activate'
          ? 'Campaign activated. Its public invitation link is now available.'
          : operation === 'pause'
            ? 'Campaign paused. New invitation claims are unavailable.'
            : operation === 'resume'
              ? 'Campaign resumed.'
              : 'Campaign permanently closed.'
      )

      refreshCampaignList()

      setHistoryRefreshVersion(
        (current) => current + 1
      )
    } catch (transitionError) {
      setMutationError(
        getErrorMessage(
          transitionError,

          'The campaign lifecycle operation could not be completed.'
        )
      )
    } finally {
      mutationLockRef.current = false

      setPendingMutation(null)
    }
  }

  function renderLifecycleControls() {
    if (!campaign) {
      return null
    }

    const lifecycleDisabled =
      busy ||
      detailLoading ||
      isDirty

    return (
      <section className={SECTION_CLASS}>
        <SectionHeading
          title="Campaign availability"
          description="Manage whether new recipients can establish ownership through this public invitation."
        />

        <div className="mt-5 space-y-4">
          {!campaign.inventoryAvailable && (
            <Notice
              variant="error"
              message="One or more of this campaign’s suggested places are unavailable or no longer match the configured city. New claims may be prevented until inventory requirements are satisfied."
            />
          )}

          {campaign.status === 'draft' && (
            <>
              {isDirty ? (
                <Notice message="Save all draft changes before activating this campaign." />
              ) : !hasFutureExpiration ? (
                <Notice message="Configure and save a future expiration date before activating this campaign." />
              ) : (
                <Notice message="Activation makes this invitation available through its public link and locks the campaign’s creative configuration." />
              )}

              <button
                type="button"
                disabled={!canActivate}
                className={PRIMARY_BUTTON_CLASS}
                onClick={() =>
                  void handleTransition(
                    'activate'
                  )
                }
              >
                {
                  pendingMutation === 'activate'
                    ? 'Activating...'
                    : OPERATION_LABELS.activate
                }
              </button>
            </>
          )}

          {campaign.status === 'active' && (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={
                  lifecycleDisabled
                }
                onClick={() =>
                  void handleTransition(
                    'pause'
                  )
                }
                className={SECONDARY_BUTTON_CLASS}
              >
                {
                  pendingMutation === 'pause'
                    ? 'Pausing...'
                    : OPERATION_LABELS.pause
                }
              </button>

              <button
                type="button"
                disabled={
                  lifecycleDisabled
                }
                onClick={() =>
                  void handleTransition(
                    'close'
                  )
                }
                className={DANGER_BUTTON_CLASS}
              >
                {
                  pendingMutation === 'close'
                    ? 'Closing...'
                    : OPERATION_LABELS.close
                }
              </button>
            </div>
          )}

          {campaign.status === 'paused' && (
            <>
              <Notice message="New claims are temporarily disabled. Previously claimed Collections remain under their respective owners." />

              {!hasFutureExpiration && (
                <Notice message="This campaign has expired and cannot be resumed." />
              )}

              {campaign.capacityReached && (
                <Notice message="This campaign has reached its configured claim capacity." />
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!canResume}
                  onClick={() =>
                    void handleTransition(
                      'resume'
                    )
                  }
                  className={PRIMARY_BUTTON_CLASS}
                >
                  {
                    pendingMutation === 'resume'
                      ? 'Resuming...'
                      : OPERATION_LABELS.resume
                  }
                </button>

                <button
                  type="button"
                  disabled={
                    lifecycleDisabled
                  }
                  onClick={() =>
                    void handleTransition(
                      'close'
                    )
                  }
                  className={DANGER_BUTTON_CLASS}
                >
                  {
                    pendingMutation === 'close'
                      ? 'Closing...'
                      : OPERATION_LABELS.close
                  }
                </button>
              </div>
            </>
          )}

          {campaign.status === 'closed' && (
            <Notice message="This campaign has been permanently closed. Its historical claims and lifecycle records remain available. Create a new campaign if you wish to distribute another invitation." />
          )}
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className={EYEBROW_CLASS}>
            Tastemaker acquisition
          </p>

          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
            Public invitation campaigns
          </h2>

          <p className="text-sm leading-6 text-zinc-500 dark:text-zinc-400">
            Establish a creative premise, design a starting Collection, and distribute a reusable invitation to prospective Roam tastemakers without requiring their email addresses beforehand.
          </p>
        </div>

        <button
          type="button"
          className={PRIMARY_BUTTON_CLASS}
          disabled={busy}
          onClick={
            startNewCampaign
          }
        >
          + New campaign
        </button>
      </header>

      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(270px,0.75fr)_minmax(0,1.6fr)]">
        <aside className="min-w-0 space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Campaigns
            </h3>

            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              disabled={listLoading}
              onClick={
                refreshCampaignList
              }
            >
              Refresh
            </button>
          </div>

          <div className="space-y-3">
            <input
              type="search"
              aria-label="Search public invitation campaigns"
              placeholder="Search campaigns..."
              maxLength={120}
              value={search}
              onChange={(event) =>
                setSearch(
                  event.target.value
                )
              }
              className={INPUT_CLASS}
            />

            <select
              aria-label="Filter campaign status"
              value={statusFilter}
              className={INPUT_CLASS}
              onChange={(event) => {
                const value =
                  STATUS_FILTERS.find(
                    (filter) =>
                      filter.value ===
                      event.target.value
                  )?.value

                if (value) {
                  setStatusFilter(value)
                  setPage(1)
                }
              }}
            >
              {STATUS_FILTERS.map(
                (filter) => (
                  <option
                    key={filter.value}
                    value={filter.value}
                  >
                    {filter.label}
                  </option>
                )
              )}
            </select>
          </div>

          {listError && (
            <Notice
              message={listError}
              variant="error"
            />
          )}

          {listLoading && (
            <p
              role="status"
              className="px-1 text-xs text-zinc-500 dark:text-zinc-400"
            >
              Loading campaigns...
            </p>
          )}

          {!listLoading &&
            !listError &&
            campaigns.length === 0 && (
              <div className="rounded-xl border border-dashed border-zinc-300 p-5 text-center dark:border-zinc-700">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No campaigns found
                </p>

                <p className="mt-2 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                  {
                    debouncedSearch ||
                    statusFilter !== 'all'
                      ? 'Try a different search or status filter.'
                      : 'Create your first public tastemaker invitation campaign.'
                  }
                </p>
              </div>
            )}

          <div className="max-h-[760px] space-y-2 overflow-y-auto">
            {campaigns.map(
              (item) => {
                const selected =
                  selectedId === item.id

                const effectiveStatus =
                  item.status === 'active' &&
                  item.expiresAt &&
                  Date.parse(
                    item.expiresAt
                  ) <= now
                    ? 'expired'
                    : item.effectiveStatus

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy}
                    aria-pressed={
                      selected
                    }
                    onClick={() =>
                      selectCampaign(
                        item.id
                      )
                    }
                    className={`w-full rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? 'border-cyan-400 bg-cyan-50 dark:border-cyan-800 dark:bg-cyan-950/20'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-semibold text-zinc-900 dark:text-white">
                        {
                          item.campaignName
                        }
                      </p>

                      <StatusBadge
                        status={
                          effectiveStatus
                        }
                      />
                    </div>

                    <p className="mt-2 break-words text-xs text-zinc-500 dark:text-zinc-400">
                      {
                        item.collectionTitle
                      }
                    </p>

                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {getCityLabel(
                        item.collectionCity
                      )}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-3 text-xs dark:border-zinc-800">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {item.claimCount}
                        {item.maxClaims !== null
                          ? ` / ${item.maxClaims}`
                          : ''}
                        {' claimed'}
                      </span>

                      <span className="text-zinc-500 dark:text-zinc-400">
                        Rev. {item.revision}
                      </span>
                    </div>
                  </button>
                )
              }
            )}
          </div>

          {pagination && (
            <PaginationControls
              pagination={
                pagination
              }
              loading={
                listLoading
              }
              onPageChange={
                setPage
              }
            />
          )}
        </aside>

        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="break-words text-xl font-semibold text-zinc-900 dark:text-white">
                {
                  selectedId
                    ? campaign?.campaignName ??
                      'Campaign details'
                    : 'Create a public campaign'
                }
              </h3>

              {isDirty && (
                <p
                  role="status"
                  className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300"
                >
                  Unsaved changes
                </p>
              )}
            </div>

            {selectedId && (
              <button
                type="button"
                disabled={
                  busy ||
                  detailLoading
                }
                className={SECONDARY_BUTTON_CLASS}
                onClick={
                  refreshSelectedCampaign
                }
              >
                Refresh campaign
              </button>
            )}
          </div>

          {successMessage && (
            <Notice
              message={successMessage}
              variant="success"
            />
          )}

          {mutationError && (
            <Notice
              message={mutationError}
              variant="error"
            />
          )}

          {detailError && (
            <Notice
              message={detailError}
              variant="error"
            />
          )}

          {detailLoading && (
            <Notice message="Retrieving the current campaign state..." />
          )}

          {campaign && (
            <CampaignOverview
              campaign={campaign}
              now={now}
            />
          )}

          {campaign &&
            campaign.status !== 'draft' && (
              <CampaignSharing
                key={campaign.id}
                campaign={campaign}
                origin={origin}
                now={now}
              />
            )}

          {(
            selectedId === null ||
            campaign !== null
          ) && (
            <form
              onSubmit={handleSave}
              className="space-y-5"
            >
              {campaign &&
                campaign.status !== 'draft' && (
                  <Notice message="The campaign’s creative configuration is locked following activation. Lifecycle controls and historical participation remain available." />
                )}

              <fieldset
                disabled={!canEdit}
                className="min-w-0 space-y-5"
              >
                <div className={`${SECTION_CLASS} space-y-5`}>
                  <SectionHeading
                    eyebrow="Campaign identity"
                    title="Name and distribution"
                    description="Identify the campaign internally and establish its reusable public URL."
                  />

                  <Field
                    label="Campaign name"
                    description="An identifiable name for this outreach initiative."
                  >
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={
                        form.campaignName
                      }
                      onChange={(event) =>
                        updateField(
                          'campaignName',
                          event.target.value
                        )
                      }
                      placeholder="Atlanta tastemaker outreach"
                      className={INPUT_CLASS}
                    />
                  </Field>

                  <div className="space-y-2">
                    <Field
                      label="Public invitation slug"
                      description="Lowercase letters, numbers and hyphens only. This becomes part of the permanent public invitation URL."
                    >
                      <input
                        type="text"
                        required
                        maxLength={100}
                        pattern="[a-z0-9]+(-[a-z0-9]+)*"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={form.slug}
                        onChange={(event) =>
                          updateField(
                            'slug',
                            event.target.value
                          )
                        }
                        placeholder="atlanta-tastemakers"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </Field>

                    {canEdit && (
                      <button
                        type="button"
                        disabled={
                          !generateSlug(
                            form.campaignName
                          )
                        }
                        onClick={() =>
                          updateField(
                            'slug',

                            generateSlug(
                              form.campaignName
                            )
                          )
                        }
                        className={SECONDARY_BUTTON_CLASS}
                      >
                        Generate from campaign name
                      </button>
                    )}

                    {form.slug.length > 0 &&
                      form.slug.length <=
                        INVITATION_CAMPAIGN_LIMITS.slug &&
                      INVITATION_CAMPAIGN_PATTERNS.slug.test(
                        form.slug
                      ) && (
                        <p className="break-all text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                          Proposed path:{' '}

                          <span className="font-mono">
                            {INVITATION_CAMPAIGN_ROUTES.publicInvitation(
                              form.slug
                            )}
                          </span>
                        </p>
                      )}
                  </div>

                  <Field
                    label="Campaign source"
                    description="Optional internal attribution, such as Instagram, TikTok or a specific outreach initiative. Not a recipient-specific tracking identifier."
                  >
                    <input
                      type="text"
                      maxLength={120}
                      value={
                        form.campaignSource
                      }
                      onChange={(event) =>
                        updateField(
                          'campaignSource',
                          event.target.value
                        )
                      }
                      placeholder="instagram-outreach"
                      className={INPUT_CLASS}
                    />
                  </Field>
                </div>

                <div className={`${SECTION_CLASS} space-y-5`}>
                  <SectionHeading
                    eyebrow="Recipient experience"
                    title="The correspondence"
                    description="Introduce Roam and give potential tastemakers a considered reason to begin creating."
                  />

                  <Field
                    label="Introductory note"
                    description="Visible to prospective recipients opening the public invitation."
                  >
                    <textarea
                      required
                      rows={7}
                      maxLength={4000}
                      value={
                        form.introductoryNote
                      }
                      onChange={(event) =>
                        updateField(
                          'introductoryNote',
                          event.target.value
                        )
                      }
                      placeholder="Introduce the invitation and why you are interested in the perspectives of local tastemakers..."
                      className={TEXTAREA_CLASS}
                    />
                  </Field>

                  <Field
                    label="Creative premise"
                    description="The editorial idea or perspective participants are invited to develop."
                  >
                    <textarea
                      required
                      rows={5}
                      maxLength={2000}
                      value={
                        form.creativePremise
                      }
                      onChange={(event) =>
                        updateField(
                          'creativePremise',
                          event.target.value
                        )
                      }
                      placeholder="What do you notice about your city that other people tend to overlook?"
                      className={TEXTAREA_CLASS}
                    />
                  </Field>

                  <Field
                    label="Internal notes"
                    description="Administrator-only context. Never included in the public correspondence."
                  >
                    <textarea
                      rows={4}
                      maxLength={4000}
                      value={
                        form.internalNotes
                      }
                      onChange={(event) =>
                        updateField(
                          'internalNotes',
                          event.target.value
                        )
                      }
                      placeholder="Outreach strategy, intended audience or internal campaign notes..."
                      className={TEXTAREA_CLASS}
                    />
                  </Field>
                </div>

                <div className={`${SECTION_CLASS} space-y-5`}>
                  <SectionHeading
                    eyebrow="Editorial showcase"
                    title="Featured Collection"
                    description="Show prospective tastemakers a real example of what they can create on Roam."
                  />

                  <FeaturedCollectionPicker
                    key={`${selectedId ?? 'new'}:${campaign?.revision ?? 'unsaved'}`}

                    selectedId={
                      form.featuredCollectionId
                    }

                    savedId={
                      campaign?.featuredCollectionId ?? null
                    }

                    savedCollection={
                      campaign?.featuredCollection ?? null
                    }

                    disabled={
                      !canEdit
                    }

                    onChange={(collectionId) =>
                      updateField(
                        'featuredCollectionId',
                        collectionId
                      )
                    }
                  />

                  <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                    Optional. This Collection is displayed as an example
                    on the public invitation. Its contents and ownership
                    are not transferred to participants.
                  </p>
                </div>

                <div className={`${SECTION_CLASS} space-y-5`}>
                  <SectionHeading
                    eyebrow="Creative starting point"
                    title="Participant Collection"
                    description="Each successful claim creates a separate private Collection belonging exclusively to that participant."
                  />

                  <Field label="Collection title">
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={
                        form.collectionTitle
                      }
                      onChange={(event) =>
                        updateField(
                          'collectionTitle',
                          event.target.value
                        )
                      }
                      placeholder="A city through your eyes"
                      className={INPUT_CLASS}
                    />
                  </Field>

                  <Field
                    label="Collection description"
                    description="Optional starting description. Participants can reinterpret it after establishing ownership."
                  >
                    <textarea
                      rows={5}
                      maxLength={1000}
                      value={
                        form.collectionDescription
                      }
                      onChange={(event) =>
                        updateField(
                          'collectionDescription',
                          event.target.value
                        )
                      }
                      placeholder="A starting point for the places, people and experiences that shape your relationship with the city."
                      className={TEXTAREA_CLASS}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Collection city">
                      <select
                        required
                        value={
                          form.collectionCity
                        }
                        onChange={(event) =>
                          changeCollectionCity(
                            event.target.value
                          )
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="">
                          Select a city
                        </option>

                        {form.collectionCity &&
                          !SUPPORTED_CITIES.some(
                            (city) =>
                              city.value ===
                              form.collectionCity
                          ) && (
                            <option
                              value={
                                form.collectionCity
                              }
                            >
                              {
                                getCityLabel(
                                  form.collectionCity
                                )
                              }
                            </option>
                          )}

                        {SUPPORTED_CITIES.map(
                          (city) => (
                            <option
                              key={city.value}
                              value={
                                city.value
                              }
                            >
                              {
                                city.label
                              }
                            </option>
                          )
                        )}
                      </select>
                    </Field>

                    <Field label="Collection category">
                      <input
                        type="text"
                        maxLength={100}
                        value={
                          form.collectionCategory
                        }
                        onChange={(event) =>
                          updateField(
                            'collectionCategory',
                            event.target.value
                          )
                        }
                        placeholder="Optional category"
                        className={INPUT_CLASS}
                      />
                    </Field>
                  </div>

                  <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
                    <VenuePicker
                      city={
                        form.collectionCity
                      }
                      selectedIds={
                        form.suggestedVenueIds
                      }
                      selectedVenues={
                        selectedVenues
                      }
                      disabled={
                        !canEdit
                      }
                      onAdd={addVenue}
                      onRemove={removeVenue}
                      onMove={moveVenue}
                    />
                  </div>
                </div>

                <div className={`${SECTION_CLASS} space-y-5`}>
                  <SectionHeading
                    eyebrow="Distribution boundaries"
                    title="Capacity and expiration"
                    description="Control the number of participants and the period during which this invitation accepts new claims."
                  />

                  <Field
                    label="Maximum successful claims"
                    description="Between 1 and 100,000 participants. Leave blank for unlimited capacity. Each account can claim this campaign only once."
                  >
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      step={1}
                      inputMode="numeric"
                      value={
                        form.maxClaims
                      }
                      onChange={(event) =>
                        updateField(
                          'maxClaims',
                          event.target.value
                        )
                      }
                      placeholder="Unlimited"
                      className={INPUT_CLASS}
                    />
                  </Field>

                  <Field
                    label="Campaign expiration (UTC)"
                    description="Enter the expiration date and time in UTC. A future expiration is required before activation."
                  >
                    <input
                      type="datetime-local"
                      step="0.001"
                      value={
                        form.expiresAt
                      }
                      onChange={(event) =>
                        updateField(
                          'expiresAt',
                          event.target.value
                        )
                      }
                      className={INPUT_CLASS}
                    />
                  </Field>

                  <Notice message="Expiration, capacity limits and campaign lifecycle restrictions are enforced by Roam’s server and database. They do not revoke previously established Collection ownership." />
                </div>
              </fieldset>

              {(
                selectedId === null ||
                isDraft
              ) && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
                  <button
                    type="submit"
                    disabled={!canSave}
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    {
                      pendingMutation === 'create' ||
                      pendingMutation === 'update'
                        ? 'Saving campaign...'
                        : selectedId === null
                          ? 'Create campaign draft'
                          : 'Save draft changes'
                    }
                  </button>

                  {isDirty && (
                    <button
                      type="button"
                      disabled={
                        busy ||
                        detailLoading
                      }
                      className={SECONDARY_BUTTON_CLASS}
                      onClick={() => {
                        if (
                          mutationLockRef.current ||
                          !window.confirm(
                            'Discard the unsaved changes to this campaign?'
                          )
                        ) {
                          return
                        }

                        setForm(baseline)

                        setMutationError('')

                        setSuccessMessage('')
                      }}
                    >
                      Discard changes
                    </button>
                  )}
                </div>
              )}
            </form>
          )}

          {campaign &&
            renderLifecycleControls()}

          {campaign && (
            <section className={SECTION_CLASS}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <SectionHeading
                  eyebrow="Campaign records"
                  title="Participation and lifecycle"
                  description="Review successful recipient claims and the campaign’s recorded administrative history."
                />

                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  onClick={() => {
                    setHistoryRefreshVersion(
                      (current) =>
                        current + 1
                    )

                    refreshCampaignList()
                  }}
                >
                  Refresh history
                </button>
              </div>

              <div
                role="group"
                aria-label="Campaign history"
                className="mt-5 flex gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  aria-pressed={
                    historyTab === 'claims'
                  }
                  onClick={() =>
                    setHistoryTab(
                      'claims'
                    )
                  }
                  className={`min-h-10 flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    historyTab === 'claims'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  Recipient claims
                </button>

                <button
                  type="button"
                  aria-pressed={
                    historyTab === 'events'
                  }
                  onClick={() =>
                    setHistoryTab(
                      'events'
                    )
                  }
                  className={`min-h-10 flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    historyTab === 'events'
                      ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  Lifecycle history
                </button>
              </div>

              <div className="mt-5">
                <CampaignHistory
                  key={`${campaign.id}:${historyTab}`}
                  campaignId={
                    campaign.id
                  }
                  tab={
                    historyTab
                  }
                  refreshVersion={
                    historyRefreshVersion
                  }
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}