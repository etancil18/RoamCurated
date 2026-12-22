// app/venue-admin/TastemakerInvitationAdmin.tsx

'use client'

import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'

import type {
  FormEvent,
  ReactNode,
  Ref,
} from 'react'

import {
  z,
} from 'zod'

import {
  normalizeCityKey,
  isSupportedCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_ROUTES,
  INVITATION_DEFAULTS,
  INVITATION_FIELD_LIMITS,
  INVITATION_ADMIN_LIMITS,
  INVITATION_EFFECTIVE_STATUSES,
} from '@/lib/invitations/constants'

import {
  invitationDraftInputSchema,
  invitationAdminListResponseSchema,
  invitationAdminDetailResponseSchema,
  saveInvitationDraftResponseSchema,
  issueInvitationResponseSchema,
  renewInvitationResponseSchema,
  revokeInvitationResponseSchema,
  invitationAdminVenueSearchResponseSchema,
  invitationAdminUserSearchResponseSchema,
  getInvitationDraftFieldErrors,
} from '@/lib/invitations/schemas'

import type {
  InvitationId,
  InvitationDraftInput,
  InvitationDraftFormState,
  InvitationAdminListData,
  InvitationAdminListItem,
  InvitationAdminDetail,
  InvitationAdminDetailData,
  InvitationAdminVenueSearchResult,
  InvitationAdminUserSearchResult,
  InvitationAdminCollectionState,
  InvitationEffectiveStatus,
  InvitationFieldValidationIssue,
  InvitationLifecycleRequest,
  IssuedInvitationDelivery,
  SaveInvitationDraftRpcResult,
  InvitationApiError,
} from '@/lib/invitations/types'

/* =========================================================
 * Presentation
 * ======================================================= */

const INPUT_CLASS =
  'min-h-11 w-full rounded-lg border border-slate-700 bg-[#0d1b2f] px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-400/20 disabled:cursor-not-allowed disabled:opacity-50'

const TEXTAREA_CLASS =
  `${INPUT_CLASS} resize-y leading-6`

const PANEL_CLASS =
  'min-w-0 rounded-xl border border-slate-800 bg-[#0b1728]'

const BUTTON_PRIMARY =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-blue-500 bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-40'

const BUTTON_SECONDARY =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-700 bg-[#101f34] px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-40'

const BUTTON_DANGER =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-rose-800 bg-rose-950/40 px-4 py-2 text-sm font-medium text-rose-300 transition hover:bg-rose-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:opacity-40'

const BUTTON_TEXT =
  'rounded px-1 py-1 text-xs font-medium text-slate-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-40'

const LABEL_CLASS =
  'text-xs font-medium text-slate-300'

const STATUS_PRESENTATION: Record<
  InvitationEffectiveStatus,
  {
    label: string
    className: string
  }
> = {
  draft: {
    label: 'Draft',
    className:
      'border-slate-700 bg-slate-800/60 text-slate-300',
  },

  issued: {
    label: 'Issued',
    className:
      'border-blue-800 bg-blue-950/50 text-blue-300',
  },

  expired: {
    label: 'Expired',
    className:
      'border-amber-800 bg-amber-950/40 text-amber-300',
  },

  revoked: {
    label: 'Revoked',
    className:
      'border-rose-900 bg-rose-950/40 text-rose-300',
  },

  claimed: {
    label: 'Claimed',
    className:
      'border-emerald-800 bg-emerald-950/40 text-emerald-300',
  },
}

const EVENT_LABELS: Record<
  string,
  string
> = {
  issued:
    'Invitation issued',

  renewed:
    'Expired invitation renewed',

  credential_rotated:
    'Invitation link replaced',

  revoked:
    'Invitation withdrawn',

  claimed:
    'Collection ownership established',
}

type StatusFilter =
  | 'all'
  | InvitationEffectiveStatus

type WorkspaceMode =
  | 'empty'
  | 'new'
  | 'detail'

type WorkspaceTab =
  | 'compose'
  | 'preview'
  | 'history'

type LifecycleOperation =
  | 'issue'
  | 'renew'
  | 'revoke'

type PendingOperation =
  | 'create'
  | 'update'
  | LifecycleOperation

type SelectedVenue = {
  id: string

  name: string

  city: string | null

  available: boolean
}

type LifecycleConfirmation = {
  operation:
    LifecycleOperation

  invitationId:
    InvitationId

  expectedCredentialVersion:
    number

  expectedUpdatedAt:
    string

  recipientName:
    string

  effectiveStatus:
    InvitationEffectiveStatus
}

type WorkspaceError = {
  message: string

  code?: string

  status?: number

  fieldErrors?:
    InvitationFieldValidationIssue[]
}

type SearchState<T> = {
  items: T[]

  loading: boolean

  error: string | null

  searched: boolean
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH'

  body?: unknown

  signal?: AbortSignal
}

/* =========================================================
 * API contracts
 * ======================================================= */

class InvitationWorkspaceError extends Error {
  readonly code?: string

  readonly status?: number

  readonly fieldErrors?:
    InvitationFieldValidationIssue[]

  constructor(
    error: WorkspaceError
  ) {
    super(error.message)

    this.name =
      'InvitationWorkspaceError'

    this.code =
      error.code

    this.status =
      error.status

    this.fieldErrors =
      error.fieldErrors
  }
}

function isAbortError(
  error: unknown
): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  )
}

function normalizeWorkspaceError(
  error: unknown,
  fallback =
    'The invitation operation could not be completed.'
): WorkspaceError {
  if (
    error instanceof InvitationWorkspaceError
  ) {
    return {
      message:
        error.message,

      code:
        error.code,

      status:
        error.status,

      fieldErrors:
        error.fieldErrors,
    }
  }

  return {
    message:
      fallback,
  }
}

async function readJsonResponse(
  response: Response
): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    if (
      response.status === 401
    ) {
      throw new InvitationWorkspaceError({
        code:
          'authentication_required',

        status:
          401,

        message:
          'Your session has ended. Sign in again to continue.',
      })
    }

    if (
      response.status === 403
    ) {
      throw new InvitationWorkspaceError({
        code:
          'administrator_required',

        status:
          403,

        message:
          'Administrative access is required.',
      })
    }

    throw new InvitationWorkspaceError({
      status:
        response.status,

      message:
        'The invitation service returned an unexpected response. Refresh before continuing.',
    })
  }
}

async function requestInvitationApi<
  TSchema extends z.ZodTypeAny,
>(
  url: string,
  schema: TSchema,
  options: RequestOptions = {}
): Promise<z.output<TSchema>> {
  const response =
    await fetch(
      url,
      {
        method:
          options.method ?? 'GET',

        credentials:
          'same-origin',

        cache:
          'no-store',

        redirect:
          'error',

        signal:
          options.signal,

        ...(options.body !== undefined
          ? {
              headers: {
                'Content-Type':
                  'application/json',
              },

              body:
                JSON.stringify(
                  options.body
                ),
            }
          : {}),
      }
    )

  const raw =
    await readJsonResponse(
      response
    )

  const result =
    schema.safeParse(
      raw
    )

  if (!result.success) {
    if (
      response.status === 401
    ) {
      throw new InvitationWorkspaceError({
        code:
          'authentication_required',

        status:
          401,

        message:
          'Your session has ended. Sign in again to continue.',
      })
    }

    if (
      response.status === 403
    ) {
      throw new InvitationWorkspaceError({
        code:
          'administrator_required',

        status:
          403,

        message:
          'Administrative access is required.',
      })
    }

    throw new InvitationWorkspaceError({
      code:
        'invalid_response',

      status:
        response.status,

      message:
        'The server response could not be verified. Reload the invitation before repeating this operation.',
    })
  }

  return result.data
}

function unwrapInvitationResponse<T>(
  response:
    | {
        ok: true
        data: T
      }
    | {
        ok: false
        error: InvitationApiError
      }
): T {
  if (response.ok === false) {
    throw new InvitationWorkspaceError({
      message:
        response.error.message,

      code:
        response.error.code,

      fieldErrors:
        response.error.fieldErrors,
    })
  }

  return response.data
}

/* =========================================================
 * Existing directory searches
 * ======================================================= */

function useDirectorySearch<
  TSchema extends z.ZodTypeAny,
  TItem,
>({
  endpoint,
  query,
  enabled,
  minimumLength,
  maximumLength,
  limit,
  schema,
  selectItems,
  debounceMs = 300,
}: {
  endpoint: string

  query: string

  enabled: boolean

  minimumLength: number

  maximumLength: number

  limit?: number

  schema: TSchema

  selectItems:
    (value: z.output<TSchema>) => TItem[]

  debounceMs?: number
}): SearchState<TItem> {
  const [
    state,
    setState,
  ] = useState<SearchState<TItem>>({
    items: [],
    loading: false,
    error: null,
    searched: false,
  })

  const normalizedQuery =
    query
      .trim()
      .replace(/\s+/g, ' ')

  useEffect(() => {
    if (
      !enabled ||
      normalizedQuery.length <
        minimumLength
    ) {
      setState({
        items: [],
        loading: false,
        error: null,
        searched: false,
      })

      return
    }

    if (
      normalizedQuery.length >
      maximumLength
    ) {
      setState({
        items: [],
        loading: false,

        error:
          `Search must contain no more than ${maximumLength} characters.`,

        searched: false,
      })

      return
    }

    const controller =
      new AbortController()

    let active = true

    setState({
      items: [],
      loading: true,
      error: null,
      searched: false,
    })

    const timeout =
      window.setTimeout(
        async () => {
          try {
            const params =
              new URLSearchParams({
                q:
                  normalizedQuery,
              })

            if (
              limit !== undefined
            ) {
              params.set(
                'limit',

                String(limit)
              )
            }

            const response =
              await fetch(
                `${endpoint}?${params.toString()}`,
                {
                  method:
                    'GET',

                  credentials:
                    'same-origin',

                  cache:
                    'no-store',

                  redirect:
                    'error',

                  signal:
                    controller.signal,
                }
              )

            if (!response.ok) {
              throw new InvitationWorkspaceError({
                status:
                  response.status,

                message:
                  response.status === 401
                    ? 'Sign in again to continue.'
                    : response.status === 403
                      ? 'Administrative access is required.'
                      : 'Search is temporarily unavailable.',
              })
            }

            const raw =
              await readJsonResponse(
                response
              )

            const parsed =
              schema.safeParse(raw)

            if (!parsed.success) {
              throw new InvitationWorkspaceError({
                message:
                  'Search results could not be verified.',
              })
            }

            if (
              !active ||
              controller.signal.aborted
            ) {
              return
            }

            setState({
              items:
                selectItems(
                  parsed.data
                ),

              loading: false,

              error: null,

              searched: true,
            })
          } catch (error) {
            if (
              !active ||
              controller.signal.aborted ||
              isAbortError(error)
            ) {
              return
            }

            setState({
              items: [],

              loading: false,

              error:
                normalizeWorkspaceError(
                  error,
                  'Search could not be completed.'
                ).message,

              searched: true,
            })
          }
        },

        debounceMs
      )

    return () => {
      active = false

      window.clearTimeout(
        timeout
      )

      controller.abort()
    }
  }, [
    endpoint,
    normalizedQuery,
    enabled,
    minimumLength,
    maximumLength,
    limit,
    schema,
    selectItems,
    debounceMs,
  ])

  return state
}

function selectUserSearchItems(
  response: {
    users:
      InvitationAdminUserSearchResult[]
  }
): InvitationAdminUserSearchResult[] {
  return response.users
}

function selectVenueSearchItems(
  response: {
    venues:
      InvitationAdminVenueSearchResult[]
  }
): InvitationAdminVenueSearchResult[] {
  return response.venues
}

/* =========================================================
 * Draft normalization
 * ======================================================= */

function createEmptyDraft():
  InvitationDraftFormState {
  return {
    recipientName:
      '',

    recipientEmail:
      '',

    recipientHandle:
      '',

    boundUserId:
      null,

    personalNote:
      '',

    creativePremise:
      '',

    internalNotes:
      '',

    collectionTitle:
      '',

    collectionDescription:
      '',

    collectionCity:
      '',

    collectionCategory:
      '',

    suggestedVenueIds:
      [],

    campaignSource:
      INVITATION_DEFAULTS.campaignSource,
  }
}

function detailToDraft(
  invitation: InvitationAdminDetail
): InvitationDraftFormState {
  return {
    recipientName:
      invitation.recipient.name,

    recipientEmail:
      invitation.recipient.email,

    recipientHandle:
      invitation.recipient.handle ?? '',

    boundUserId:
      invitation.recipient.boundUserId,

    personalNote:
      invitation.personalNote,

    creativePremise:
      invitation.creativePremise,

    internalNotes:
      invitation.internalNotes ?? '',

    collectionTitle:
      invitation.collection.title,

    collectionDescription:
      invitation.collection.description ?? '',

    collectionCity:
      invitation.collection.city,

    collectionCategory:
      invitation.collection.category ?? '',

    suggestedVenueIds:
      [...invitation.collection.suggestedVenueIds],

    campaignSource:
      invitation.campaignSource ?? '',
  }
}

function nullableText(
  value: string
): string | null {
  const normalized =
    value.trim()

  return normalized.length > 0
    ? normalized
    : null
}

function buildDraftPayload(
  draft: InvitationDraftFormState
): InvitationDraftInput {
  return {
    recipientName:
      draft.recipientName.trim(),

    recipientEmail:
      draft.recipientEmail
        .trim()
        .toLowerCase(),

    recipientHandle:
      nullableText(
        draft.recipientHandle
      ),

    boundUserId:
      draft.boundUserId,

    personalNote:
      draft.personalNote.trim(),

    creativePremise:
      draft.creativePremise.trim(),

    internalNotes:
      nullableText(
        draft.internalNotes
      ),

    collectionTitle:
      draft.collectionTitle.trim(),

    collectionDescription:
      nullableText(
        draft.collectionDescription
      ),

    collectionCity:
      draft.collectionCity.trim(),

    collectionCategory:
      nullableText(
        draft.collectionCategory
      ),

    suggestedVenueIds:
      [...draft.suggestedVenueIds],

    campaignSource:
      nullableText(
        draft.campaignSource
      ),
  }
}

function createDraftFingerprint(
  draft: InvitationDraftFormState
): string {
  return JSON.stringify(
    buildDraftPayload(
      draft
    )
  )
}

function draftDetailsToSelectedVenues(
  invitation: InvitationAdminDetail
): SelectedVenue[] {
  const byId =
    new Map(
      invitation.suggestedVenues.map(
        (venue) => [
          venue.id.toLowerCase(),
          venue,
        ]
      )
    )

  return invitation.collection.suggestedVenueIds.map(
    (venueId) => {
      const venue =
        byId.get(
          venueId.toLowerCase()
        )

      return {
        id:
          venueId,

        name:
          venue?.name ??
          'Unavailable venue',

        city:
          venue?.city ?? null,

        available:
          venue !== undefined,
      }
    }
  )
}

function normalizedEmail(
  value: string
): string {
  return value
    .trim()
    .toLowerCase()
}

function formatTimestamp(
  value: string | null
): string {
  if (!value) {
    return 'Not recorded'
  }

  const normalized =
    value
      .replace(' ', 'T')
      .replace(
        /([+-]\d{2})$/,
        '$1:00'
      )
      .replace(
        /([+-]\d{2})(\d{2})$/,
        '$1:$2'
      )

  const date =
    new Date(normalized)

  if (
    !Number.isFinite(
      date.getTime()
    )
  ) {
    return 'Unavailable'
  }

  return new Intl.DateTimeFormat(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }
  ).format(date)
}

function getCityLabel(
  value: string | null
): string {
  if (!value) {
    return 'City not selected'
  }

  const cityKey =
    normalizeCityKey(value)

  const city =
    SUPPORTED_CITIES.find(
      (candidate) =>
        candidate.value === cityKey
    )

  return city?.label ?? value
}

function getCurrentEffectiveStatus(
  invitation: {
    status:
      InvitationAdminDetail['status']

    effectiveStatus:
      InvitationEffectiveStatus

    expiresAt:
      string | null
  }
): InvitationEffectiveStatus {
  if (
    invitation.status !== 'issued' ||
    !invitation.expiresAt
  ) {
    return invitation.effectiveStatus
  }

  const expiration =
    Date.parse(
      invitation.expiresAt
        .replace(' ', 'T')
        .replace(
          /([+-]\d{2})$/,
          '$1:00'
        )
    )

  if (
    Number.isFinite(expiration) &&
    expiration <= Date.now()
  ) {
    return 'expired'
  }

  return invitation.effectiveStatus
}

/* =========================================================
 * Reusable presentation components
 * ======================================================= */

function StatusBadge({
  status,
}: {
  status:
    InvitationEffectiveStatus
}) {
  const presentation =
    STATUS_PRESENTATION[status]

  return (
    <span
      className={[
        'inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[11px] font-medium',
        presentation.className,
      ].join(' ')}
    >
      {presentation.label}
    </span>
  )
}

function SectionHeading({
  title,
  description,
  action,
}: {
  title: string

  description?: string

  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-white">
          {title}
        </h3>

        {description && (
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {description}
          </p>
        )}
      </div>

      {action}
    </div>
  )
}

function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label: string

  required?: boolean

  hint?: string

  error?: string

  children:
    (id: string) => ReactNode
}) {
  const id = useId()

  return (
    <div className="min-w-0 space-y-2">
      <label
        htmlFor={id}
        className={LABEL_CLASS}
      >
        {label}

        {required && (
          <span
            aria-hidden="true"
            className="ml-1 text-blue-400"
          >
            *
          </span>
        )}
      </label>

      {children(id)}

      {error ? (
        <p
          role="alert"
          className="text-xs leading-5 text-rose-300"
        >
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs leading-5 text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function CharacterCount({
  value,
  maximum,
}: {
  value: string

  maximum: number
}) {
  return (
    <div className="text-right text-[10px] tabular-nums text-slate-500">
      {value.length.toLocaleString()}
      {' / '}
      {maximum.toLocaleString()}
    </div>
  )
}

function EmptyState({
  title,
  description,
  action,
}: {
  title: string

  description: string

  action?: ReactNode
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 px-6 py-10 text-center">
      <h3 className="text-sm font-medium text-slate-200">
        {title}
      </h3>

      <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
        {description}
      </p>

      {action && (
        <div className="mt-5">
          {action}
        </div>
      )}
    </div>
  )
}

function LoadingState({
  label,
}: {
  label: string
}) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-lg border border-slate-800 px-4 py-5 text-sm text-slate-400"
    >
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-blue-400"
      />

      {label}
    </div>
  )
}

function ErrorBanner({
  error,
  onDismiss,
}: {
  error: WorkspaceError

  onDismiss?: () => void
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-4 rounded-lg border border-rose-900/80 bg-rose-950/30 px-4 py-3"
    >
      <div className="min-w-0">
        <p className="text-sm leading-6 text-rose-200">
          {error.message}
        </p>

        {error.code === 'stale_state' && (
          <p className="mt-1 text-xs leading-5 text-rose-300/80">
            Your local changes have been preserved.
            Reload the saved invitation before retrying.
          </p>
        )}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 text-xs text-rose-300 hover:text-white"
        >
          Dismiss
        </button>
      )}
    </div>
  )
}

function NoticeBanner({
  message,
  onDismiss,
}: {
  message: string

  onDismiss: () => void
}) {
  return (
    <div
      role="status"
      className="flex items-start justify-between gap-4 rounded-lg border border-emerald-900/70 bg-emerald-950/30 px-4 py-3"
    >
      <p className="text-sm leading-6 text-emerald-200">
        {message}
      </p>

      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 text-xs text-emerald-300 hover:text-white"
      >
        Dismiss
      </button>
    </div>
  )
}

/* =========================================================
 * Existing account binding
 * ======================================================= */

function RecipientAccountBinding({
  draft,
  disabled,
  onBind,
  onUnbind,
}: {
  draft:
    InvitationDraftFormState

  disabled: boolean

  onBind:
    (user: InvitationAdminUserSearchResult) => void

  onUnbind:
    () => void
}) {
  const [
    query,
    setQuery,
  ] = useState('')

  const [
    open,
    setOpen,
  ] = useState(false)

  const search =
    useDirectorySearch({
      endpoint:
        INVITATION_ROUTES.adminUserSearch,

      query,

      enabled:
        open &&
        !disabled &&
        draft.boundUserId === null,

      minimumLength:
        2,

      maximumLength:
        200,

      schema:
        invitationAdminUserSearchResponseSchema,

      selectItems:
        selectUserSearchItems,
    })

  if (
    draft.boundUserId !== null
  ) {
    return (
      <div className="space-y-3 rounded-lg border border-blue-900/70 bg-blue-950/20 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-blue-300">
              Existing Roam account bound
            </p>

            <p className="mt-2 break-all text-sm text-slate-200">
              {draft.recipientEmail}
            </p>

            <p className="mt-1 break-all font-mono text-[10px] text-slate-500">
              {draft.boundUserId}
            </p>
          </div>

          {!disabled && (
            <button
              type="button"
              onClick={onUnbind}
              className={BUTTON_TEXT}
            >
              Remove binding
            </button>
          )}
        </div>

        <p className="text-xs leading-5 text-slate-400">
          Redemption requires this exact account
          and its verified recipient email address.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-[#091423] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-300">
            Existing account binding
          </p>

          <p className="mt-1 text-xs leading-5 text-slate-500">
            Optional. New tastemakers can establish
            ownership using their verified invitation email.
          </p>
        </div>

        {!disabled && (
          <button
            type="button"
            className={BUTTON_SECONDARY}
            onClick={() =>
              setOpen(
                (current) => !current
              )
            }
          >
            {open
              ? 'Close search'
              : 'Find account'}
          </button>
        )}
      </div>

      {open && !disabled && (
        <div className="space-y-3">
          <Field label="Find an existing Roam account">
            {(id) => (
              <input
                id={id}
                type="search"
                value={query}
                maxLength={200}
                autoComplete="off"
                onChange={(event) =>
                  setQuery(
                    event.target.value
                  )
                }
                placeholder="Name, email or account UUID"
                className={INPUT_CLASS}
              />
            )}
          </Field>

          {search.loading && (
            <LoadingState label="Searching accounts..." />
          )}

          {search.error && (
            <p
              role="alert"
              className="text-xs text-rose-300"
            >
              {search.error}
            </p>
          )}

          {search.searched &&
            !search.loading &&
            !search.error &&
            search.items.length === 0 && (
              <p className="text-xs text-slate-500">
                No matching accounts were found.
                An account binding is not required
                for a new recipient.
              </p>
            )}

          {search.items.length > 0 && (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {search.items.map((user) => {
                const emailMatches =
                  !draft.recipientEmail.trim() ||
                  normalizedEmail(
                    draft.recipientEmail
                  ) === normalizedEmail(
                    user.email ?? ''
                  )

                const selectable =
                  Boolean(user.email) &&
                  emailMatches

                return (
                  <div
                    key={user.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 p-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm text-white">
                        {user.fullName ??
                          user.email ??
                          'Roam account'}
                      </p>

                      <p className="mt-1 break-all text-xs text-slate-400">
                        {user.email ??
                          'No email available'}
                      </p>

                      {!emailMatches && (
                        <p className="mt-1 text-xs text-amber-300">
                          Does not match the recipient email.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!selectable}
                      className={BUTTON_SECONDARY}
                      onClick={() => {
                        onBind(user)

                        setQuery('')
                        setOpen(false)
                      }}
                    >
                      Bind
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* =========================================================
 * Suggested venue selection
 * ======================================================= */

function SuggestedVenueSelector({
  selectedVenues,
  collectionCity,
  disabled,
  error,
  onAdd,
  onRemove,
  onMove,
}: {
  selectedVenues:
    SelectedVenue[]

  collectionCity:
    string

  disabled:
    boolean

  error?:
    string

  onAdd:
    (venue: InvitationAdminVenueSearchResult) => void

  onRemove:
    (venueId: string) => void

  onMove:
    (venueId: string, direction: -1 | 1) => void
}) {
  const [
    query,
    setQuery,
  ] = useState('')

  const maximumVenues =
    INVITATION_FIELD_LIMITS.suggestedVenues

  const normalizedCity =
    normalizeCityKey(
      collectionCity
    )

  const supportedCity =
    Boolean(normalizedCity) &&
    isSupportedCityKey(
      normalizedCity
    )

  const canAdd =
    !disabled &&
    supportedCity &&
    selectedVenues.length <
      maximumVenues

  const search =
    useDirectorySearch({
      endpoint:
        INVITATION_ROUTES.adminVenueSearch,

      query,

      enabled:
        canAdd,

      minimumLength:
        INVITATION_ADMIN_LIMITS
          .venueSearchMinQueryLength,

      maximumLength:
        INVITATION_ADMIN_LIMITS
          .venueSearchMaxQueryLength,

      limit:
        INVITATION_ADMIN_LIMITS
          .venueSearchMaxLimit,

      schema:
        invitationAdminVenueSearchResponseSchema,

      selectItems:
        selectVenueSearchItems,

      debounceMs:
        INVITATION_ADMIN_LIMITS
          .venueSearchDebounceMs,
    })

  const selectedIds =
    useMemo(
      () =>
        new Set(
          selectedVenues.map(
            (venue) =>
              venue.id.toLowerCase()
          )
        ),

      [selectedVenues]
    )

  const matchingResults =
    useMemo(
      () =>
        search.items.filter(
          (venue) =>
            typeof venue.city === 'string' &&
            normalizeCityKey(
              venue.city
            ) === normalizedCity
        ),

      [
        search.items,
        normalizedCity,
      ]
    )

  return (
    <div className="space-y-4">
      <SectionHeading
        title="Suggested places"
        description="Seed the proposed Collection with official Roam venues, or leave the creative direction entirely open."
        action={
          <span className="rounded-full border border-slate-700 px-3 py-1 text-xs tabular-nums text-slate-400">
            {selectedVenues.length}
            {' / '}
            {maximumVenues}
          </span>
        }
      />

      {error && (
        <p
          role="alert"
          className="text-xs leading-5 text-rose-300"
        >
          {error}
        </p>
      )}

      {selectedVenues.length > 0 ? (
        <ol className="space-y-2">
          {selectedVenues.map(
            (venue, index) => {
              const cityMismatch =
                venue.city !== null &&
                normalizeCityKey(
                  venue.city
                ) !== normalizedCity

              const invalid =
                !venue.available ||
                cityMismatch

              return (
                <li
                  key={venue.id}
                  className={[
                    'flex items-start gap-3 rounded-lg border p-3',

                    invalid
                      ? 'border-amber-900/80 bg-amber-950/20'
                      : 'border-slate-800 bg-[#091423]',
                  ].join(' ')}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-700 text-xs tabular-nums text-slate-400">
                    {String(
                      index + 1
                    ).padStart(2, '0')}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-white">
                      {venue.name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {getCityLabel(
                        venue.city
                      )}
                    </p>

                    {!venue.available && (
                      <p className="mt-1 break-all text-xs text-amber-300">
                        This venue is no longer available.
                        {' '}
                        {venue.id}
                      </p>
                    )}

                    {cityMismatch && (
                      <p className="mt-1 text-xs text-amber-300">
                        This venue belongs to a different city.
                      </p>
                    )}
                  </div>

                  {!disabled && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Move ${venue.name} up`}
                        disabled={index === 0}
                        onClick={() =>
                          onMove(
                            venue.id,
                            -1
                          )
                        }
                        className={BUTTON_TEXT}
                      >
                        ↑
                      </button>

                      <button
                        type="button"
                        aria-label={`Move ${venue.name} down`}
                        disabled={
                          index ===
                          selectedVenues.length - 1
                        }
                        onClick={() =>
                          onMove(
                            venue.id,
                            1
                          )
                        }
                        className={BUTTON_TEXT}
                      >
                        ↓
                      </button>

                      <button
                        type="button"
                        aria-label={`Remove ${venue.name}`}
                        onClick={() =>
                          onRemove(
                            venue.id
                          )
                        }
                        className="rounded px-1 text-xs text-rose-300 hover:text-rose-100 focus-visible:ring-2 focus-visible:ring-rose-400"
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
        <div className="rounded-lg border border-dashed border-slate-700 px-4 py-6 text-center">
          <p className="text-xs leading-5 text-slate-400">
            No places selected. The recipient can
            build their Collection from scratch.
          </p>
        </div>
      )}

      {!disabled && (
        <div className="space-y-3">
          <Field
            label="Search Roam's venue inventory"
            hint={
              !supportedCity
                ? 'Select a Collection city first.'
                : selectedVenues.length >= maximumVenues
                  ? 'The maximum number of suggested places has been reached.'
                  : `Results are limited to ${getCityLabel(collectionCity)}.`
            }
          >
            {(id) => (
              <input
                id={id}
                type="search"
                value={query}
                disabled={!canAdd}
                maxLength={
                  INVITATION_ADMIN_LIMITS
                    .venueSearchMaxQueryLength
                }
                onChange={(event) =>
                  setQuery(
                    event.target.value
                  )
                }
                placeholder="Venue name, type, vibe or neighborhood"
                autoComplete="off"
                className={INPUT_CLASS}
              />
            )}
          </Field>

          {search.loading && (
            <LoadingState label="Searching official venues..." />
          )}

          {search.error && (
            <p
              role="alert"
              className="text-xs text-rose-300"
            >
              {search.error}
            </p>
          )}

          {search.searched &&
            !search.loading &&
            !search.error &&
            matchingResults.length === 0 && (
              <p className="text-xs leading-5 text-slate-500">
                No matching places from the selected
                city were returned. Try a more specific
                venue name.
              </p>
            )}

          {matchingResults.length > 0 && (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {matchingResults.map((venue) => {
                const selected =
                  selectedIds.has(
                    venue.id.toLowerCase()
                  )

                return (
                  <div
                    key={venue.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 p-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm text-white">
                        {venue.name}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {getCityLabel(
                          venue.city
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={
                        selected ||
                        !canAdd
                      }
                      onClick={() =>
                        onAdd(venue)
                      }
                      className={BUTTON_SECONDARY}
                    >
                      {selected
                        ? 'Added'
                        : 'Add'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* =========================================================
 * Correspondence composer
 * ======================================================= */

function InvitationComposer({
  draft,
  selectedVenues,
  disabled,
  fieldErrors,
  onFieldChange,
  onBindAccount,
  onUnbindAccount,
  onAddVenue,
  onRemoveVenue,
  onMoveVenue,
}: {
  draft:
    InvitationDraftFormState

  selectedVenues:
    SelectedVenue[]

  disabled:
    boolean

  fieldErrors:
    InvitationFieldValidationIssue[]

  onFieldChange:
    <K extends keyof InvitationDraftFormState>(
      field: K,
      value: InvitationDraftFormState[K]
    ) => void

  onBindAccount:
    (user: InvitationAdminUserSearchResult) => void

  onUnbindAccount:
    () => void

  onAddVenue:
    (venue: InvitationAdminVenueSearchResult) => void

  onRemoveVenue:
    (venueId: string) => void

  onMoveVenue:
    (venueId: string, direction: -1 | 1) => void
}) {
  function fieldError(
    field:
      keyof InvitationDraftInput
  ): string | undefined {
    return fieldErrors
      .filter(
        (issue) =>
          issue.field === field
      )
      .map(
        (issue) =>
          issue.message
      )
      .join(' ') || undefined
  }

  return (
    <div className="space-y-5">
      <section className={`${PANEL_CLASS} space-y-5 p-5 sm:p-6`}>
        <SectionHeading
          title="The recipient"
          description="A personal invitation to someone whose perspective belongs on Roam."
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Recipient name"
            required
            error={fieldError('recipientName')}
          >
            {(id) => (
              <input
                id={id}
                required
                disabled={disabled}
                value={draft.recipientName}
                maxLength={
                  INVITATION_FIELD_LIMITS.recipientName
                }
                onChange={(event) =>
                  onFieldChange(
                    'recipientName',
                    event.target.value
                  )
                }
                autoComplete="off"
                placeholder="First and last name"
                className={INPUT_CLASS}
              />
            )}
          </Field>

          <Field
            label="Recipient email"
            required
            error={fieldError('recipientEmail')}
            hint={
              draft.boundUserId
                ? 'Remove the existing account binding to change this address.'
                : 'Ownership will require this verified email address.'
            }
          >
            {(id) => (
              <input
                id={id}
                type="email"
                required
                disabled={
                  disabled ||
                  draft.boundUserId !== null
                }
                value={draft.recipientEmail}
                maxLength={
                  INVITATION_FIELD_LIMITS.recipientEmail
                }
                onChange={(event) =>
                  onFieldChange(
                    'recipientEmail',
                    event.target.value
                  )
                }
                autoComplete="off"
                placeholder="name@example.com"
                className={INPUT_CLASS}
              />
            )}
          </Field>

          <Field
            label="Social handle"
            hint="Optional relationship context."
            error={fieldError('recipientHandle')}
          >
            {(id) => (
              <input
                id={id}
                disabled={disabled}
                value={draft.recipientHandle}
                maxLength={
                  INVITATION_FIELD_LIMITS.recipientHandle
                }
                onChange={(event) =>
                  onFieldChange(
                    'recipientHandle',
                    event.target.value
                  )
                }
                autoComplete="off"
                placeholder="@handle"
                className={INPUT_CLASS}
              />
            )}
          </Field>
        </div>

        <RecipientAccountBinding
          draft={draft}
          disabled={disabled}
          onBind={onBindAccount}
          onUnbind={onUnbindAccount}
        />

        {fieldError('boundUserId') && (
          <p
            role="alert"
            className="text-xs text-rose-300"
          >
            {fieldError('boundUserId')}
          </p>
        )}
      </section>

      <section className={`${PANEL_CLASS} space-y-5 p-5 sm:p-6`}>
        <SectionHeading
          title="The correspondence"
          description="Make the invitation personal, specific and grounded in why this person's taste matters."
        />

        <Field
          label="Personal note"
          required
          error={fieldError('personalNote')}
          hint="This is addressed directly to the recipient."
        >
          {(id) => (
            <>
              <textarea
                id={id}
                required
                disabled={disabled}
                rows={8}
                value={draft.personalNote}
                maxLength={
                  INVITATION_FIELD_LIMITS.personalNote
                }
                onChange={(event) =>
                  onFieldChange(
                    'personalNote',
                    event.target.value
                  )
                }
                placeholder="What about their relationship with the city makes you want to hear their perspective?"
                className={TEXTAREA_CLASS}
              />

              <CharacterCount
                value={draft.personalNote}
                maximum={
                  INVITATION_FIELD_LIMITS.personalNote
                }
              />
            </>
          )}
        </Field>

        <Field
          label="Creative premise"
          required
          error={fieldError('creativePremise')}
          hint="The editorial proposition, not a prescribed itinerary or production brief."
        >
          {(id) => (
            <>
              <textarea
                id={id}
                required
                disabled={disabled}
                rows={5}
                value={draft.creativePremise}
                maxLength={
                  INVITATION_FIELD_LIMITS.creativePremise
                }
                onChange={(event) =>
                  onFieldChange(
                    'creativePremise',
                    event.target.value
                  )
                }
                placeholder="An idea for seeing the city differently..."
                className={TEXTAREA_CLASS}
              />

              <CharacterCount
                value={draft.creativePremise}
                maximum={
                  INVITATION_FIELD_LIMITS.creativePremise
                }
              />
            </>
          )}
        </Field>
      </section>

      <section className={`${PANEL_CLASS} space-y-5 p-5 sm:p-6`}>
        <SectionHeading
          title="The proposed Collection"
          description="A starting point the recipient can reinterpret, edit and eventually publish on their own terms."
        />

        <Field
          label="Working title"
          required
          error={fieldError('collectionTitle')}
        >
          {(id) => (
            <input
              id={id}
              required
              disabled={disabled}
              value={draft.collectionTitle}
              maxLength={
                INVITATION_FIELD_LIMITS.collectionTitle
              }
              onChange={(event) =>
                onFieldChange(
                  'collectionTitle',
                  event.target.value
                )
              }
              placeholder="A title with a distinct point of view"
              className={INPUT_CLASS}
            />
          )}
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Collection city"
            required
            error={fieldError('collectionCity')}
            >
            {(id) => (
                <select
                id={id}
                required
                disabled={disabled}
                value={draft.collectionCity}
                onChange={(event) =>
                    onFieldChange(
                    'collectionCity',
                    event.target.value
                    )
                }
                className={INPUT_CLASS}
                >
                <option value="">
                    Select a city
                </option>

                {draft.collectionCity &&
                    !SUPPORTED_CITIES.some(
                    (city) =>
                        city.value === draft.collectionCity
                    ) && (
                    <option
                        value={draft.collectionCity}
                    >
                        {getCityLabel(
                        draft.collectionCity
                        )}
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
            )}
          </Field>

          <Field
            label="Collection category"
            error={fieldError('collectionCategory')}
            hint="Optional descriptive category."
          >
            {(id) => (
              <input
                id={id}
                disabled={disabled}
                value={draft.collectionCategory}
                maxLength={
                  INVITATION_FIELD_LIMITS.collectionCategory
                }
                onChange={(event) =>
                  onFieldChange(
                    'collectionCategory',
                    event.target.value
                  )
                }
                placeholder="Food, design, music, culture..."
                className={INPUT_CLASS}
              />
            )}
          </Field>
        </div>

        <Field
          label="Collection description"
          error={fieldError('collectionDescription')}
          hint="Optional initial description in the recipient's private Collection draft."
        >
          {(id) => (
            <>
              <textarea
                id={id}
                disabled={disabled}
                rows={5}
                value={draft.collectionDescription}
                maxLength={
                  INVITATION_FIELD_LIMITS.collectionDescription
                }
                onChange={(event) =>
                  onFieldChange(
                    'collectionDescription',
                    event.target.value
                  )
                }
                placeholder="A few sentences establishing the Collection's perspective..."
                className={TEXTAREA_CLASS}
              />

              <CharacterCount
                value={draft.collectionDescription}
                maximum={
                  INVITATION_FIELD_LIMITS.collectionDescription
                }
              />
            </>
          )}
        </Field>

        <div className="rounded-lg border border-slate-800 bg-[#091423] p-4">
          <SuggestedVenueSelector
            selectedVenues={selectedVenues}
            collectionCity={draft.collectionCity}
            disabled={disabled}
            error={fieldError('suggestedVenueIds')}
            onAdd={onAddVenue}
            onRemove={onRemoveVenue}
            onMove={onMoveVenue}
          />
        </div>

        <p className="text-xs leading-5 text-slate-500">
          Upon redemption, ownership is established
          as a private, unfeatured Collection.
          Publication remains a separate recipient decision.
        </p>
      </section>

      <section className={`${PANEL_CLASS} space-y-5 p-5 sm:p-6`}>
        <SectionHeading
          title="Internal relationship context"
          description="Administrative information that is never included in the recipient's correspondence."
        />

        <Field
          label="Campaign source"
          error={fieldError('campaignSource')}
        >
          {(id) => (
            <input
              id={id}
              disabled={disabled}
              value={draft.campaignSource}
              maxLength={
                INVITATION_FIELD_LIMITS.campaignSource
              }
              onChange={(event) =>
                onFieldChange(
                  'campaignSource',
                  event.target.value
                )
              }
              placeholder="founder_outreach"
              className={INPUT_CLASS}
            />
          )}
        </Field>

        <Field
          label="Internal notes"
          error={fieldError('internalNotes')}
          hint="Relationship history, outreach context and relevant follow-up considerations."
        >
          {(id) => (
            <>
              <textarea
                id={id}
                disabled={disabled}
                rows={5}
                value={draft.internalNotes}
                maxLength={
                  INVITATION_FIELD_LIMITS.internalNotes
                }
                onChange={(event) =>
                  onFieldChange(
                    'internalNotes',
                    event.target.value
                  )
                }
                placeholder="Private administrative notes..."
                className={TEXTAREA_CLASS}
              />

              <CharacterCount
                value={draft.internalNotes}
                maximum={
                  INVITATION_FIELD_LIMITS.internalNotes
                }
              />
            </>
          )}
        </Field>
      </section>
    </div>
  )
}

/* =========================================================
 * Editorial correspondence preview
 * ======================================================= */

function CorrespondencePreview({
  draft,
  selectedVenues,
  isDirty,
}: {
  draft:
    InvitationDraftFormState

  selectedVenues:
    SelectedVenue[]

  isDirty:
    boolean
}) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Correspondence preview
          </h3>

          <p className="mt-1 text-xs leading-5 text-slate-400">
            An administrative representation of the
            recipient-facing invitation.
          </p>
        </div>

        <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">
          {isDirty
            ? 'Unsaved preview'
            : 'Preview only'}
        </span>
      </div>

      <article className="overflow-hidden rounded-xl border border-[#d8cdbb] bg-[#f2ede4] text-[#292923]">
        <div className="mx-auto max-w-2xl px-6 py-12 sm:px-12 sm:py-16">
          <header className="border-b border-[#d1c6b5] pb-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="font-serif text-3xl tracking-tight">
                roam.
              </span>

              <span className="text-[10px] uppercase tracking-[0.22em] text-[#827b6c]">
                Private correspondence
              </span>
            </div>

            <p className="mt-10 text-[10px] uppercase tracking-[0.2em] text-[#827b6c]">
              A personal invitation
            </p>

            <h2 className="mt-4 font-serif text-4xl font-normal leading-[1.12] tracking-tight sm:text-5xl">
              A city, through your eyes.
            </h2>
          </header>

          <section className="py-9">
            <p className="font-serif text-xl">
              Dear{' '}
              {draft.recipientName.trim() ||
                'Tastemaker'},
            </p>

            <div className="mt-5 whitespace-pre-wrap break-words text-[15px] leading-8 text-[#49473f]">
              {draft.personalNote.trim() ||
                'Your personal correspondence will appear here.'}
            </div>
          </section>

          <section className="border-t border-[#d1c6b5] py-9">
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#827b6c]">
              An idea to explore
            </p>

            <div className="mt-4 whitespace-pre-wrap break-words font-serif text-xl leading-8 text-[#39382f] sm:text-2xl">
              {draft.creativePremise.trim() ||
                'Your creative premise will appear here.'}
            </div>
          </section>

          <section className="rounded-sm border border-[#d1c6b5] bg-[#e9e1d3] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-[0.16em] text-[#827b6c]">
                A Collection in the making
              </span>

              {draft.collectionCity && (
                <span className="text-xs text-[#716a5d]">
                  {getCityLabel(
                    draft.collectionCity
                  )}
                </span>
              )}
            </div>

            <h3 className="mt-5 break-words font-serif text-3xl leading-tight tracking-tight sm:text-4xl">
              {draft.collectionTitle.trim() ||
                'Your Collection'}
            </h3>

            {draft.collectionCategory.trim() && (
              <p className="mt-3 text-xs text-[#827b6c]">
                {draft.collectionCategory}
              </p>
            )}

            {draft.collectionDescription.trim() && (
              <div className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-[#5b574d]">
                {draft.collectionDescription}
              </div>
            )}

            {selectedVenues.length > 0 && (
              <div className="mt-7 border-t border-[#cfc4b2] pt-6">
                <p className="text-[10px] uppercase tracking-[0.17em] text-[#827b6c]">
                  A few places to begin
                </p>

                <ol className="mt-4 divide-y divide-[#d5cbbb]">
                  {selectedVenues.map(
                    (venue, index) => (
                      <li
                        key={venue.id}
                        className="flex items-start gap-4 py-4"
                      >
                        <span className="mt-1 font-mono text-[11px] text-[#968c7b]">
                          {String(
                            index + 1
                          ).padStart(2, '0')}
                        </span>

                        <div className="min-w-0">
                          <p className="break-words font-serif text-xl">
                            {venue.name}
                          </p>

                          {!venue.available && (
                            <p className="mt-1 text-xs text-[#925d31]">
                              Unavailable in Roam inventory
                            </p>
                          )}
                        </div>
                      </li>
                    )
                  )}
                </ol>
              </div>
            )}
          </section>

          <footer className="pt-10">
            <p className="font-serif text-xl leading-8">
              The perspective is yours.
            </p>

            <p className="mt-3 text-sm leading-7 text-[#655f53]">
              This is a beginning, not a finished
              Collection. Make it your own.
            </p>

            <div
              aria-hidden="true"
              className="mt-7 inline-flex min-h-12 items-center justify-center bg-[#30352c] px-7 py-3 text-sm text-[#f7f2e9]"
            >
              Make it yours
            </div>

            <p className="mt-5 text-xs leading-6 text-[#827b6c]">
              Private until you choose otherwise.
            </p>
          </footer>
        </div>
      </article>

      <p className="text-center text-xs leading-5 text-slate-500">
        Recipient email, account identifiers,
        campaign provenance and internal notes
        are intentionally excluded from this preview.
      </p>
    </section>
  )
}

/* =========================================================
 * Historical ownership
 * ======================================================= */

function CollectionOwnershipCard({
  state,
}: {
  state:
    InvitationAdminCollectionState
}) {
  if (
    state.availability ===
    'not_claimed'
  ) {
    return (
      <div className="rounded-lg border border-slate-800 bg-[#091423] p-4">
        <p className="text-xs font-medium text-slate-300">
          Collection ownership
        </p>

        <p className="mt-2 text-sm leading-6 text-slate-500">
          Ownership has not yet been established.
          Issuance alone does not create a Collection.
        </p>
      </div>
    )
  }

  if (
    state.availability === 'missing' ||
    state.availability === 'unknown'
  ) {
    return (
      <div className="space-y-3 rounded-lg border border-amber-900/60 bg-amber-950/20 p-4">
        <p className="text-xs font-medium text-amber-300">
          {state.availability === 'missing'
            ? 'Original Collection no longer available'
            : 'Collection availability could not be verified'}
        </p>

        <p className="text-xs leading-6 text-slate-300">
          Historical redemption remains recorded.
          This invitation cannot establish a second
          Collection through another claim.
        </p>

        <p className="break-all font-mono text-[10px] text-slate-500">
          {state.historicalCollectionId}
        </p>
      </div>
    )
  }

  const publicationLabel =
    state.publicationStatus === 'publicly_eligible'
      ? 'Publicly eligible'
      : state.publicationStatus ===
          'public_marked_not_eligible'
        ? 'Public setting, eligibility incomplete'
        : 'Private Collection'

  const publicPath =
    state.publicCollectionPath

  const validPublicPath =
    typeof publicPath === 'string' &&
    publicPath.startsWith('/u/') &&
    !publicPath.startsWith('//') &&
    !publicPath.includes('\\')

  return (
    <div className="space-y-4 rounded-lg border border-emerald-900/60 bg-emerald-950/10 p-4">
      <div>
        <p className="text-xs font-medium text-emerald-300">
          Collection ownership established
        </p>

        <p className="mt-3 break-words text-base font-medium text-white">
          {state.title}
        </p>

        <p className="mt-1 text-xs text-slate-400">
          {getCityLabel(state.city)}
        </p>
      </div>

      <dl className="space-y-3 text-xs">
        <div className="flex items-start justify-between gap-4">
          <dt className="text-slate-500">
            Publication
          </dt>

          <dd className="text-right text-slate-200">
            {publicationLabel}
          </dd>
        </div>

        <div className="flex items-start justify-between gap-4">
          <dt className="text-slate-500">
            Creator Mode
          </dt>

          <dd className="text-slate-200">
            {state.creatorModeEnabled
              ? 'Enabled'
              : 'Not enabled'}
          </dd>
        </div>

        <div className="flex items-start justify-between gap-4">
          <dt className="text-slate-500">
            Username
          </dt>

          <dd className="break-all text-right text-slate-200">
            {state.creatorUsername
              ? `@${state.creatorUsername}`
              : 'Not established'}
          </dd>
        </div>

        <div className="flex items-start justify-between gap-4">
          <dt className="text-slate-500">
            Last updated
          </dt>

          <dd className="text-right text-slate-200">
            {formatTimestamp(
              state.updatedAt
            )}
          </dd>
        </div>
      </dl>

      {validPublicPath && (
        <a
          href={publicPath}
          target="_blank"
          rel="noopener noreferrer"
          className={BUTTON_SECONDARY}
        >
          View public Collection
        </a>
      )}

      <p className="text-[11px] leading-5 text-slate-500">
        Ownership establishment is distinct from
        publication, creator activation and verified
        real-world participation.
      </p>
    </div>
  )
}

/* =========================================================
 * Lifecycle history
 * ======================================================= */

function InvitationHistory({
  detail,
}: {
  detail:
    InvitationAdminDetailData
}) {
  const {
    invitation,
    lifecycleEvents,
  } = detail

  return (
    <div className="space-y-5">
      <section className={`${PANEL_CLASS} space-y-5 p-5 sm:p-6`}>
        <SectionHeading
          title="Lifecycle history"
          description="Authoritative transitions recorded by the invitation database."
        />

        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            {
              label:
                'Draft created',

              value:
                formatTimestamp(
                  invitation.createdAt
                ),
            },

            {
              label:
                'Current credential issued',

              value:
                formatTimestamp(
                  invitation.issuedAt
                ),
            },

            {
              label:
                'Current validity ends',

              value:
                formatTimestamp(
                  invitation.expiresAt
                ),
            },

            {
              label:
                'Ownership established',

              value:
                formatTimestamp(
                  invitation.claimedAt
                ),
            },

            {
              label:
                'Withdrawn',

              value:
                formatTimestamp(
                  invitation.revokedAt
                ),
            },

            {
              label:
                'Last record update',

              value:
                formatTimestamp(
                  invitation.updatedAt
                ),
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-slate-800 bg-[#091423] p-3"
            >
              <dt className="text-xs text-slate-500">
                {item.label}
              </dt>

              <dd className="mt-2 text-xs leading-5 text-slate-200">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        {lifecycleEvents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-xs leading-5 text-slate-500">
            No credential lifecycle events have been
            recorded. This invitation remains an
            unissued draft.
          </div>
        ) : (
          <ol className="space-y-0">
            {lifecycleEvents.map(
              (event, index) => (
                <li
                  key={event.id}
                  className="relative flex gap-4 pb-6"
                >
                  {index <
                    lifecycleEvents.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="absolute bottom-0 left-[6px] top-3 w-px bg-slate-700"
                      />
                    )}

                  <span
                    aria-hidden="true"
                    className="relative mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border border-slate-500 bg-[#0b1728]"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">
                        {EVENT_LABELS[
                          event.eventType
                        ] ?? event.eventType}
                      </p>

                      <span className="text-[10px] text-slate-500">
                        Credential v
                        {event.credentialVersion}
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-slate-400">
                      {formatTimestamp(
                        event.occurredAt
                      )}
                    </p>

                    <p className="mt-2 text-xs text-slate-500">
                      {event.previousStatus}
                      {' → '}
                      {event.resultingStatus}
                    </p>

                    <p className="mt-1 break-all font-mono text-[10px] text-slate-600">
                      Actor: {event.actorUserId}
                    </p>
                  </div>
                </li>
              )
            )}
          </ol>
        )}
      </section>

      <section className={`${PANEL_CLASS} space-y-4 p-5 sm:p-6`}>
        <SectionHeading
          title="Creative contribution"
          description="Track what happened after the invitation was accepted."
        />

        <CollectionOwnershipCard
          state={invitation.collectionState}
        />
      </section>

      <section className={`${PANEL_CLASS} space-y-3 p-5 sm:p-6`}>
        <SectionHeading
          title="Administrative provenance"
        />

        <div className="space-y-3 text-xs">
          <div>
            <p className="text-slate-500">
              Invitation identifier
            </p>

            <p className="mt-1 break-all font-mono text-slate-300">
              {invitation.id}
            </p>
          </div>

          <div>
            <p className="text-slate-500">
              Created by
            </p>

            <p className="mt-1 break-all font-mono text-slate-300">
              {invitation.createdBy}
            </p>
          </div>

          {invitation.claimedBy && (
            <div>
              <p className="text-slate-500">
                Claimed by
              </p>

              <p className="mt-1 break-all font-mono text-slate-300">
                {invitation.claimedBy}
              </p>
            </div>
          )}

          {invitation.revokedBy && (
            <div>
              <p className="text-slate-500">
                Withdrawn by
              </p>

              <p className="mt-1 break-all font-mono text-slate-300">
                {invitation.revokedBy}
              </p>
            </div>
          )}

          <div>
            <p className="text-slate-500">
              Campaign source
            </p>

            <p className="mt-1 break-words text-slate-300">
              {invitation.campaignSource ??
                'Not specified'}
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}

/* =========================================================
 * One-time credential delivery
 * ======================================================= */

function CredentialDeliveryPanel({
  delivery,
  onDismiss,
  disabled,
}: {
  delivery:
    IssuedInvitationDelivery

  onDismiss:
    () => void

  disabled:
    boolean
}) {
  const [
    copied,
    setCopied,
  ] = useState(false)

  const [
    copyError,
    setCopyError,
  ] = useState<string | null>(null)

  const inputRef =
    useRef<HTMLInputElement | null>(
      null
    )

  async function copyLink() {
    setCopyError(null)

    try {
      if (
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !==
          'function'
      ) {
        throw new Error(
          'Clipboard unavailable'
        )
      }

      await navigator.clipboard.writeText(
        delivery.invitationUrl
      )

      setCopied(true)
    } catch {
      inputRef.current?.focus()
      inputRef.current?.select()

      setCopyError(
        'Automatic copying is unavailable. Copy the selected invitation link manually.'
      )
    }
  }

  function dismissDelivery() {
    const confirmed =
      window.confirm(
        'Close this private link? Roam cannot retrieve the original credential after this panel is closed. A replacement link will require credential rotation.'
      )

    if (confirmed) {
      onDismiss()
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-emerald-800/70 bg-emerald-950/20 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.17em] text-emerald-400">
            Private credential delivery
          </p>

          <h3 className="mt-2 text-lg font-semibold text-white">
            Your invitation is ready.
          </h3>

          <p className="mt-2 text-sm leading-6 text-slate-300">
            Copy this private link into your personal
            correspondence. Roam has not sent the
            invitation automatically.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={dismissDelivery}
          className={BUTTON_TEXT}
        >
          Close
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={inputRef}
          type="text"
          aria-label="Private invitation link"
          readOnly
          value={delivery.invitationUrl}
          spellCheck={false}
          autoComplete="off"
          onFocus={(event) =>
            event.target.select()
          }
          className={`${INPUT_CLASS} font-mono text-xs`}
        />

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            void copyLink()
          }}
          className={BUTTON_PRIMARY}
        >
          {copied
            ? 'Copied'
            : 'Copy private link'}
        </button>
      </div>

      {copyError && (
        <p
          role="alert"
          className="text-xs leading-5 text-amber-300"
        >
          {copyError}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs text-slate-500">
            Credential version
          </p>

          <p className="mt-1 text-sm text-slate-200">
            {delivery.credentialVersion}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Valid until
          </p>

          <p className="mt-1 text-sm text-slate-200">
            {formatTimestamp(
              delivery.expiresAt
            )}
          </p>
        </div>
      </div>

      <p className="border-t border-emerald-900/60 pt-4 text-xs leading-6 text-emerald-200/80">
        This link is available only through the current
        credential delivery response. Closing this
        panel or leaving the workspace will discard it.
        A replacement link invalidates the existing one.
      </p>
    </section>
  )
}

/* =========================================================
 * Lifecycle confirmation dialog
 * ======================================================= */

function LifecycleConfirmationDialog({
  confirmation,
  busy,
  onCancel,
  onConfirm,
}: {
  confirmation:
    LifecycleConfirmation

  busy:
    boolean

  onCancel:
    () => void

  onConfirm:
    () => void
}) {
  const dialogRef =
    useRef<HTMLDialogElement | null>(
      null
    )

  const cancelRef =
    useRef<HTMLButtonElement | null>(
      null
    )

  const headingId =
    useId()

  const descriptionId =
    useId()

  useEffect(() => {
    const dialog =
      dialogRef.current

    const previousFocus =
      document.activeElement

    if (
      dialog &&
      !dialog.open
    ) {
      dialog.showModal()
    }

    cancelRef.current?.focus()

    return () => {
      if (dialog?.open) {
        dialog.close()
      }

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus()
      }
    }
  }, [])

  const isRevocation =
    confirmation.operation === 'revoke'

  const isRenewal =
    confirmation.operation === 'renew'

  const isExpired =
    confirmation.effectiveStatus === 'expired'

  const title =
    isRevocation
      ? 'Withdraw this invitation?'
      : isRenewal
        ? isExpired
          ? 'Renew this invitation?'
          : 'Replace the private link?'
        : 'Issue this invitation?'

  const description =
    isRevocation
      ? 'This permanently withdraws the invitation. The recipient will no longer be able to establish Collection ownership through this invitation. Historical correspondence and lifecycle records are retained.'
      : isRenewal
        ? 'The previous link and its continuation sessions will become invalid. A new private link will be generated with a fresh 21-day validity window. The original correspondence remains unchanged.'
        : 'This establishes a private invitation link with a 21-day validity window. The correspondence becomes immutable after issuance. Nothing is sent automatically.'

  const confirmLabel =
    isRevocation
      ? 'Withdraw invitation'
      : isRenewal
        ? isExpired
          ? 'Renew invitation'
          : 'Replace private link'
        : 'Issue invitation'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()

        if (!busy) {
          onCancel()
        }
      }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-slate-700 bg-[#0b1728] p-0 text-white shadow-2xl backdrop:bg-black/75"
    >
      <div className="space-y-5 p-6">
        <div>
          <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
            Invitation lifecycle
          </p>

          <h2
            id={headingId}
            className="mt-3 text-xl font-semibold"
          >
            {title}
          </h2>

          <p
            id={descriptionId}
            className="mt-3 text-sm leading-7 text-slate-300"
          >
            {description}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#091423] p-4">
          <p className="text-xs text-slate-500">
            Recipient
          </p>

          <p className="mt-1 break-words text-sm text-white">
            {confirmation.recipientName}
          </p>

          <div className="mt-3 flex items-center justify-between gap-3">
            <StatusBadge
              status={
                confirmation.effectiveStatus
              }
            />

            <span className="text-xs text-slate-500">
              Credential v
              {confirmation.expectedCredentialVersion}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={BUTTON_SECONDARY}
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={
              isRevocation
                ? BUTTON_DANGER
                : BUTTON_PRIMARY
            }
          >
            {busy
              ? 'Processing...'
              : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}

/* =========================================================
 * Invitation inventory
 * ======================================================= */

function InvitationInventory({
  data,
  loading,
  error,
  search,
  status,
  page,
  selectedId,
  disabled,
  onSearch,
  onStatus,
  onPage,
  onSelect,
  onRefresh,
  onCreate,
}: {
  data:
    InvitationAdminListData | null

  loading:
    boolean

  error:
    WorkspaceError | null

  search:
    string

  status:
    StatusFilter

  page:
    number

  selectedId:
    InvitationId | null

  disabled:
    boolean

  onSearch:
    (value: string) => void

  onStatus:
    (value: StatusFilter) => void

  onPage:
    (page: number) => void

  onSelect:
    (invitation: InvitationAdminListItem) => void

  onRefresh:
    () => void

  onCreate:
    () => void
}) {
  const searchId =
    useId()

  const statusId =
    useId()

  return (
    <aside className={`${PANEL_CLASS} min-w-0 overflow-hidden`}>
      <div className="space-y-4 border-b border-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Invitations
            </h3>

            {data && (
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                {data.pagination.totalCount.toLocaleString()}
                {' '}
                matching records
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={onCreate}
            className={BUTTON_PRIMARY}
          >
            + New
          </button>
        </div>

        <div className="space-y-2">
          <label
            htmlFor={searchId}
            className={LABEL_CLASS}
          >
            Search correspondence
          </label>

          <input
            id={searchId}
            type="search"
            value={search}
            disabled={disabled}
            maxLength={
              INVITATION_ADMIN_LIMITS
                .maxSearchQueryLength
            }
            onChange={(event) =>
              onSearch(
                event.target.value
              )
            }
            placeholder="Name, email or Collection"
            autoComplete="off"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="space-y-2">
            <label
              htmlFor={statusId}
              className={LABEL_CLASS}
            >
              Lifecycle status
            </label>

            <select
              id={statusId}
              value={status}
              disabled={disabled}
              onChange={(event) =>
                onStatus(
                  event.target.value as StatusFilter
                )
              }
              className={INPUT_CLASS}
            >
              <option value="all">
                All invitations
              </option>

              {INVITATION_EFFECTIVE_STATUSES.map(
                (value) => (
                  <option
                    key={value}
                    value={value}
                  >
                    {
                      STATUS_PRESENTATION[
                        value
                      ].label
                    }
                  </option>
                )
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={
              disabled ||
              loading
            }
            onClick={onRefresh}
            className={BUTTON_SECONDARY}
          >
            Refresh
          </button>
        </div>
      </div>

      <div
        aria-busy={loading}
        className="space-y-2 p-3"
      >
        {error && (
          <ErrorBanner
            error={error}
          />
        )}

        {loading && (
          <LoadingState label="Loading invitations..." />
        )}

        {!loading &&
          !error &&
          data?.invitations.length === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-slate-400">
                No matching invitations.
              </p>

              <p className="mt-2 text-xs leading-5 text-slate-600">
                Prepare a new invitation or adjust
                the current search.
              </p>
            </div>
          )}

        {!loading &&
          !error &&
          data?.invitations.map(
            (invitation) => {
              const selected =
                selectedId === invitation.id

              return (
                <button
                  key={invitation.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() =>
                    onSelect(invitation)
                  }
                  className={[
                    'block w-full rounded-lg border px-3 py-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50',

                    selected
                      ? 'border-blue-700 bg-blue-950/30'
                      : 'border-slate-800 bg-[#091423] hover:border-slate-600',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words text-sm font-medium text-white">
                      {invitation.recipient.name}
                    </span>

                    <StatusBadge
                      status={
                        getCurrentEffectiveStatus(
                          invitation
                        )
                      }
                    />
                  </div>

                  <p className="mt-2 break-all text-xs text-slate-500">
                    {invitation.recipient.email}
                  </p>

                  <p className="mt-3 break-words text-xs leading-5 text-slate-300">
                    {invitation.collectionTitle}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      {getCityLabel(
                        invitation.collectionCity
                      )}
                    </span>

                    <span>
                      {invitation.suggestedVenueCount}
                      {' '}
                      {invitation.suggestedVenueCount === 1
                        ? 'place'
                        : 'places'}
                    </span>
                  </div>

                  <p className="mt-2 text-[10px] text-slate-600">
                    Updated{' '}
                    {formatTimestamp(
                      invitation.updatedAt
                    )}
                  </p>
                </button>
              )
            }
          )}
      </div>

      {data && !error && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-800 p-3">
          <button
            type="button"
            disabled={
              disabled ||
              loading ||
              !data.pagination.hasPreviousPage
            }
            onClick={() =>
              onPage(
                Math.max(1, page - 1)
              )
            }
            className={BUTTON_SECONDARY}
          >
            Previous
          </button>

          <span className="text-center text-[11px] tabular-nums text-slate-500">
            {data.pagination.totalPages === 0
              ? '0 pages'
              : `${data.pagination.page} / ${data.pagination.totalPages}`}
          </span>

          <button
            type="button"
            disabled={
              disabled ||
              loading ||
              !data.pagination.hasNextPage
            }
            onClick={() =>
              onPage(page + 1)
            }
            className={BUTTON_SECONDARY}
          >
            Next
          </button>
        </div>
      )}
    </aside>
  )
}

/* =========================================================
 * Workspace
 * ======================================================= */

export type TastemakerInvitationAdminHandle = {
  confirmLeavingCurrentWork: () => boolean
}

type TastemakerInvitationAdminProps = {
  workspaceGuardRef?: Ref<TastemakerInvitationAdminHandle>
}

export default function TastemakerInvitationAdmin({
  workspaceGuardRef,
}: TastemakerInvitationAdminProps) {
  const [
    mode,
    setMode,
  ] = useState<WorkspaceMode>(
    'empty'
  )

  const [
    tab,
    setTab,
  ] = useState<WorkspaceTab>(
    'compose'
  )

  const [
    search,
    setSearch,
  ] = useState('')

  const [
    debouncedSearch,
    setDebouncedSearch,
  ] = useState('')

  const [
    statusFilter,
    setStatusFilter,
  ] = useState<StatusFilter>(
    'all'
  )

  const [
    page,
    setPage,
  ] = useState(1)

  const [
    listRevision,
    setListRevision,
  ] = useState(0)

  const [
    listData,
    setListData,
  ] = useState<InvitationAdminListData | null>(
    null
  )

  const [
    loadingList,
    setLoadingList,
  ] = useState(true)

  const [
    listError,
    setListError,
  ] = useState<WorkspaceError | null>(
    null
  )

  const [
    selectedId,
    setSelectedId,
  ] = useState<InvitationId | null>(
    null
  )

  const [
    detail,
    setDetail,
  ] = useState<InvitationAdminDetailData | null>(
    null
  )

  const [
    loadingDetail,
    setLoadingDetail,
  ] = useState(false)

  const [
    detailError,
    setDetailError,
  ] = useState<WorkspaceError | null>(
    null
  )

  const [
    draft,
    setDraft,
  ] = useState<InvitationDraftFormState>(
    createEmptyDraft
  )

  const [
    selectedVenues,
    setSelectedVenues,
  ] = useState<SelectedVenue[]>(
    []
  )

  const [
    savedFingerprint,
    setSavedFingerprint,
  ] = useState(
    () =>
      createDraftFingerprint(
        createEmptyDraft()
      )
  )

  const [
    fieldErrors,
    setFieldErrors,
  ] = useState<InvitationFieldValidationIssue[]>(
    []
  )

  const [
    pendingOperation,
    setPendingOperation,
  ] = useState<PendingOperation | null>(
    null
  )

  const [
    mutationError,
    setMutationError,
  ] = useState<WorkspaceError | null>(
    null
  )

  const [
    notice,
    setNotice,
  ] = useState<string | null>(
    null
  )

  const [
    confirmation,
    setConfirmation,
  ] = useState<LifecycleConfirmation | null>(
    null
  )

  const [
    delivery,
    setDelivery,
  ] = useState<IssuedInvitationDelivery | null>(
    null
  )

  const [
    staleDetail,
    setStaleDetail,
  ] = useState(false)

  const [
    clockRevision,
    setClockRevision,
  ] = useState(0)

  const mountedRef =
    useRef(false)

  const mutationLockRef =
    useRef(false)

  const detailControllerRef =
    useRef<AbortController | null>(
      null
    )

  const detailRequestIdRef =
    useRef(0)

  const selectedIdRef =
    useRef<InvitationId | null>(
      null
    )

  const workspaceRef =
    useRef<HTMLDivElement | null>(
      null
    )

  const busy =
    pendingOperation !== null

  const invitation =
    detail?.invitation ?? null

  const effectiveStatus =
    useMemo(
      () => {
        void clockRevision

        return invitation
          ? getCurrentEffectiveStatus(
              invitation
            )
          : null
      },

      [
        invitation,
        clockRevision,
      ]
    )

  const editable =
    mode === 'new' ||
    (
      mode === 'detail' &&
      invitation?.status === 'draft'
    )

  const isDirty =
    editable &&
    createDraftFingerprint(
      draft
    ) !== savedFingerprint

  const editorDisabled =
    !editable ||
    busy ||
    loadingDetail

  const unavailableSelectedVenues =
    selectedVenues.some(
      (venue) => !venue.available
    )

  const isShowingCurrentDetail =
    invitation !== null &&
    invitation.id === selectedId

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false

      detailControllerRef.current?.abort()

      detailRequestIdRef.current += 1
    }
  }, [])

  useEffect(() => {
    const timeout =
      window.setTimeout(
        () => {
          const normalized =
            search
              .trim()
              .replace(/\s+/g, ' ')

          setPage(1)

          setDebouncedSearch(
            normalized.length >=
              INVITATION_ADMIN_LIMITS.minSearchQueryLength
              ? normalized
              : ''
          )
        },

        300
      )

    return () =>
      window.clearTimeout(
        timeout
      )
  }, [search])

  useEffect(() => {
    const interval =
      window.setInterval(
        () =>
          setClockRevision(
            (current) =>
              current + 1
          ),

        30_000
      )

    return () =>
      window.clearInterval(
        interval
      )
  }, [])

  useEffect(() => {
    if (
      !isDirty &&
      delivery === null &&
      !busy
    ) {
      return
    }

    function onBeforeUnload(
      event: BeforeUnloadEvent
    ) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener(
      'beforeunload',
      onBeforeUnload
    )

    return () =>
      window.removeEventListener(
        'beforeunload',
        onBeforeUnload
      )
  }, [
    isDirty,
    delivery,
    busy,
  ])

  /* =======================================================
   * Administrative list loading
   * ===================================================== */

  useEffect(() => {
    const controller =
      new AbortController()

    let active = true

    async function loadList() {
      setLoadingList(true)
      setListError(null)

      try {
        const params =
          new URLSearchParams({
            status:
              statusFilter,

            page:
              String(page),

            pageSize:
              String(
                INVITATION_ADMIN_LIMITS
                  .defaultPageSize
              ),
          })

        if (debouncedSearch) {
          params.set(
            'search',

            debouncedSearch
          )
        }

        const response =
          await requestInvitationApi(
            `${INVITATION_ROUTES.adminApi}?${params.toString()}`,

            invitationAdminListResponseSchema,

            {
              signal:
                controller.signal,
            }
          )

        const data =
          unwrapInvitationResponse(
            response
          )

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        if (
          data.pagination.totalPages > 0 &&
          page > data.pagination.totalPages
        ) {
          setPage(
            data.pagination.totalPages
          )

          return
        }

        setListData(data)
      } catch (error) {
        if (
          !active ||
          controller.signal.aborted ||
          isAbortError(error)
        ) {
          return
        }

        setListError(
          normalizeWorkspaceError(
            error,

            'Invitations could not be loaded.'
          )
        )
      } finally {
        if (
          active &&
          !controller.signal.aborted
        ) {
          setLoadingList(false)
        }
      }
    }

    void loadList()

    return () => {
      active = false

      controller.abort()
    }
  }, [
    debouncedSearch,
    statusFilter,
    page,
    listRevision,
  ])

  const refreshList =
    useCallback(() => {
      setListRevision(
        (current) =>
          current + 1
      )
    }, [])

  /* =======================================================
   * Administrative detail loading
   * ===================================================== */

  const applyDetail =
    useCallback(
      (
        data:
          InvitationAdminDetailData
      ) => {
        const nextDraft =
          detailToDraft(
            data.invitation
          )

        setDetail(data)

        setDraft(nextDraft)

        setSelectedVenues(
          draftDetailsToSelectedVenues(
            data.invitation
          )
        )

        setSavedFingerprint(
          createDraftFingerprint(
            nextDraft
          )
        )

        setFieldErrors([])
        setStaleDetail(false)
      },

      []
    )

  const loadDetail =
    useCallback(
      async (
        invitationId:
          InvitationId
      ): Promise<boolean> => {
        detailControllerRef.current?.abort()

        const controller =
          new AbortController()

        detailControllerRef.current =
          controller

        const requestId =
          ++detailRequestIdRef.current

        setLoadingDetail(true)
        setDetailError(null)

        try {
          const response =
            await requestInvitationApi(
              INVITATION_ROUTES.adminInvitationApi(
                invitationId
              ),

              invitationAdminDetailResponseSchema,

              {
                signal:
                  controller.signal,
              }
            )

          const data =
            unwrapInvitationResponse(
              response
            )

          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            requestId !== detailRequestIdRef.current ||
            selectedIdRef.current !== invitationId
          ) {
            return false
          }

          if (
            data.invitation.id.toLowerCase() !==
            invitationId.toLowerCase()
          ) {
            throw new InvitationWorkspaceError({
              code:
                'invalid_response',

              message:
                'The returned invitation could not be verified.',
            })
          }

          applyDetail(data)

          return true
        } catch (error) {
          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            requestId !== detailRequestIdRef.current ||
            isAbortError(error)
          ) {
            return false
          }

          setDetailError(
            normalizeWorkspaceError(
              error,

              'Invitation detail could not be loaded.'
            )
          )

          setStaleDetail(true)

          return false
        } finally {
          if (
            mountedRef.current &&
            !controller.signal.aborted &&
            requestId === detailRequestIdRef.current
          ) {
            setLoadingDetail(false)
          }
        }
      },

      [applyDetail]
    )

  /* =======================================================
   * Workspace navigation
   * ===================================================== */

  const confirmLeavingCurrentWork =
    useCallback((): boolean => {
        if (
          busy ||
          mutationLockRef.current
        ) {
          return false
        }

        if (delivery !== null) {
        const confirmed =
            window.confirm(
            'Leaving this invitation will discard its currently displayed private link. Continue?'
            )

        if (!confirmed) {
            return false
          }
        }

        if (isDirty) {
        const confirmed =
            window.confirm(
            'Discard the unsaved changes to this invitation?'
            )

        if (!confirmed) {
            return false
          }
        }

        return true
    }, [
        busy,
        delivery,
        isDirty,
    ])

  useImperativeHandle(
  workspaceGuardRef,

  () => ({
    confirmLeavingCurrentWork,
  }),

  [confirmLeavingCurrentWork]
)

  function resetWorkspaceFeedback() {
    setMutationError(null)
    setDetailError(null)
    setNotice(null)
    setFieldErrors([])
    setConfirmation(null)
    setDelivery(null)
    setStaleDetail(false)
  }

  function scrollToWorkspace() {
    if (
      window.matchMedia(
        '(max-width: 1279px)'
      ).matches
    ) {
      window.requestAnimationFrame(
        () =>
          workspaceRef.current?.scrollIntoView({
            behavior:
              'smooth',

            block:
              'start',
          })
      )
    }
  }

  function startNewInvitation() {
    if (
      !confirmLeavingCurrentWork()
    ) {
      return
    }

    detailControllerRef.current?.abort()

    detailRequestIdRef.current += 1

    selectedIdRef.current = null

    const emptyDraft =
      createEmptyDraft()

    setSelectedId(null)
    setDetail(null)
    setLoadingDetail(false)

    setDraft(emptyDraft)

    setSelectedVenues([])

    setSavedFingerprint(
      createDraftFingerprint(
        emptyDraft
      )
    )

    resetWorkspaceFeedback()

    setMode('new')
    setTab('compose')

    scrollToWorkspace()
  }

  function openInvitation(
    item: InvitationAdminListItem
  ) {
    if (
      selectedId === item.id &&
      mode === 'detail'
    ) {
      scrollToWorkspace()

      return
    }

    if (
      !confirmLeavingCurrentWork()
    ) {
      return
    }

    resetWorkspaceFeedback()

    selectedIdRef.current =
      item.id

    setSelectedId(
      item.id
    )

    setDetail(null)
    setSelectedVenues([])

    setMode('detail')

    setTab(
      item.status === 'draft'
        ? 'compose'
        : 'preview'
    )

    void loadDetail(
      item.id
    )

    scrollToWorkspace()
  }

  function refreshCurrentInvitation() {
    if (
      !selectedId ||
      busy ||
      mutationLockRef.current
    ) {
      return
    }

    if (
      isDirty &&
      !window.confirm(
        'Reloading the saved invitation will discard your unsaved changes. Continue?'
      )
    ) {
      return
    }

    setMutationError(null)
    setFieldErrors([])

    void loadDetail(
      selectedId
    )

    refreshList()
  }

  /* =======================================================
   * Draft editing
   * ===================================================== */

  function clearFieldError(
    field:
      keyof InvitationDraftInput
  ) {
    setFieldErrors(
      (current) =>
        current.filter(
          (issue) =>
            issue.field !== field
        )
    )
  }

  function updateDraftField<
    K extends keyof InvitationDraftFormState,
  >(
    field: K,
    value:
      InvitationDraftFormState[K]
  ) {
    if (
      editorDisabled ||
      mutationLockRef.current
    ) {
      return
    }

    if (
      field === 'recipientEmail' &&
      draft.boundUserId !== null
    ) {
      return
    }

    if (
      field === 'collectionCity' &&
      typeof value === 'string' &&
      selectedVenues.length > 0 &&
      normalizeCityKey(value) !==
        normalizeCityKey(
          draft.collectionCity
        )
    ) {
      const confirmed =
        window.confirm(
          'Changing the Collection city will remove its currently selected places. Continue?'
        )

      if (!confirmed) {
        return
      }

      setSelectedVenues([])

      setDraft(
        (current) => ({
          ...current,

          collectionCity:
            value,

          suggestedVenueIds:
            [],
        })
      )

      clearFieldError(
        'collectionCity'
      )

      clearFieldError(
        'suggestedVenueIds'
      )

      return
    }

    setDraft(
      (current) => ({
        ...current,

        [field]:
          value,
      })
    )

    clearFieldError(field)
  }

  function bindRecipientAccount(
    user:
      InvitationAdminUserSearchResult
  ) {
    if (
      editorDisabled ||
      mutationLockRef.current ||
      !user.email
    ) {
      return
    }

    const email =
      normalizedEmail(
        user.email
      )

    if (
      draft.recipientEmail.trim() &&
      normalizedEmail(
        draft.recipientEmail
      ) !== email
    ) {
      setMutationError({
        code:
          'recipient_mismatch',

        message:
          'The selected account does not match the invitation recipient email.',
      })

      return
    }

    setDraft(
      (current) => ({
        ...current,

        recipientName:
          current.recipientName.trim() ||
          user.fullName ||
          '',

        recipientEmail:
          email,

        boundUserId:
          user.id,
      })
    )

    setFieldErrors(
      (current) =>
        current.filter(
          (issue) =>
            issue.field !== 'recipientName' &&
            issue.field !== 'recipientEmail' &&
            issue.field !== 'boundUserId'
        )
    )
  }

  function unbindRecipientAccount() {
    if (
      editorDisabled ||
      mutationLockRef.current
    ) {
      return
    }

    setDraft(
      (current) => ({
        ...current,

        boundUserId:
          null,
      })
    )

    clearFieldError(
      'boundUserId'
    )
  }

  function addSuggestedVenue(
    venue:
      InvitationAdminVenueSearchResult
  ) {
    if (
      editorDisabled ||
      mutationLockRef.current
    ) {
      return
    }

    if (
      selectedVenues.length >=
      INVITATION_FIELD_LIMITS.suggestedVenues
    ) {
      return
    }

    if (
      !venue.city ||
      normalizeCityKey(
        venue.city
      ) !== normalizeCityKey(
        draft.collectionCity
      )
    ) {
      setMutationError({
        code:
          'venue_city_mismatch',

        message:
          'The selected venue must belong to the proposed Collection city.',
      })

      return
    }

    if (
      selectedVenues.some(
        (selected) =>
          selected.id.toLowerCase() ===
          venue.id.toLowerCase()
      )
    ) {
      return
    }

    const nextVenues = [
      ...selectedVenues,

      {
        id:
          venue.id,

        name:
          venue.name,

        city:
          venue.city,

        available:
          true,
      },
    ]

    setSelectedVenues(
      nextVenues
    )

    setDraft(
      (current) => ({
        ...current,

        suggestedVenueIds:
          nextVenues.map(
            (selected) =>
              selected.id
          ),
      })
    )

    clearFieldError(
      'suggestedVenueIds'
    )
  }

  function removeSuggestedVenue(
    venueId: string
  ) {
    if (
      editorDisabled ||
      mutationLockRef.current
    ) {
      return
    }

    const nextVenues =
      selectedVenues.filter(
        (venue) =>
          venue.id !== venueId
      )

    setSelectedVenues(
      nextVenues
    )

    setDraft(
      (current) => ({
        ...current,

        suggestedVenueIds:
          nextVenues.map(
            (venue) =>
              venue.id
          ),
      })
    )

    clearFieldError(
      'suggestedVenueIds'
    )
  }

  function moveSuggestedVenue(
    venueId: string,
    direction: -1 | 1
  ) {
    if (
      editorDisabled ||
      mutationLockRef.current
    ) {
      return
    }

    const index =
      selectedVenues.findIndex(
        (venue) =>
          venue.id === venueId
      )

    const nextIndex =
      index + direction

    if (
      index < 0 ||
      nextIndex < 0 ||
      nextIndex >= selectedVenues.length
    ) {
      return
    }

    const nextVenues =
      [...selectedVenues]

    const removed =
      nextVenues.splice(
        index,
        1
      )[0]

    if (!removed) {
      return
    }

    nextVenues.splice(
      nextIndex,
      0,
      removed
    )

    setSelectedVenues(
      nextVenues
    )

    setDraft(
      (current) => ({
        ...current,

        suggestedVenueIds:
          nextVenues.map(
            (venue) =>
              venue.id
          ),
      })
    )
  }

  /* =======================================================
   * Mutation coordination
   * ===================================================== */

  function beginMutation(
    operation:
      PendingOperation
  ): boolean {
    if (
      mutationLockRef.current ||
      loadingDetail
    ) {
      return false
    }

    mutationLockRef.current = true

    setPendingOperation(operation)
    setMutationError(null)
    setNotice(null)
    setFieldErrors([])

    return true
  }

  function finishMutation() {
    mutationLockRef.current = false

    if (mountedRef.current) {
      setPendingOperation(null)
    }
  }

  function handleMutationFailure(
    error: unknown
  ) {
    if (!mountedRef.current) {
      return
    }

    const normalized =
      normalizeWorkspaceError(
        error,

        'The operation could not be confirmed. Reload the invitation before repeating it.'
      )

    setMutationError(
      normalized
    )

    setFieldErrors(
      normalized.fieldErrors ?? []
    )

    if (
      normalized.fieldErrors?.length
    ) {
      setTab('compose')
    }

    if (
      normalized.code === 'stale_state' ||
      normalized.code === 'invalid_state' ||
      normalized.code === 'invalid_response' ||
      normalized.code === 'database_error' ||
      normalized.code === 'temporarily_unavailable' ||
      normalized.code === 'internal_error' ||
      normalized.code === undefined ||
      (normalized.status ?? 0) >= 500
    ) {
      setStaleDetail(true)

      refreshList()
    }
  }

  /* =======================================================
   * Draft persistence
   * ===================================================== */

  async function saveDraft(
    event?: FormEvent
  ) {
    event?.preventDefault()

    if (
      !editable ||
      editorDisabled ||
      staleDetail ||
      mutationLockRef.current
    ) {
      return
    }

    setFieldErrors([])
    setMutationError(null)

    if (
      unavailableSelectedVenues
    ) {
      setFieldErrors([
        {
          field:
            'suggestedVenueIds',

          message:
            'Remove unavailable places before saving this draft.',
        },
      ])

      setTab('compose')

      return
    }

    const parsed =
      invitationDraftInputSchema.safeParse(
        buildDraftPayload(
          draft
        )
      )

    if (!parsed.success) {
      setFieldErrors(
        getInvitationDraftFieldErrors(
          parsed.error
        )
      )

      setMutationError({
        code:
          'validation_failed',

        message:
          'Review the highlighted invitation fields before saving.',
      })

      setTab('compose')

      return
    }

    const creating =
      mode === 'new'

    if (
      !creating &&
      (
        !invitation ||
        invitation.status !== 'draft' ||
        invitation.id !== selectedId
      )
    ) {
      return
    }

    if (
      !beginMutation(
        creating
          ? 'create'
          : 'update'
      )
    ) {
      return
    }

    try {
      let saved:
        SaveInvitationDraftRpcResult

      if (creating) {
        const response =
          await requestInvitationApi(
            INVITATION_ROUTES.adminApi,

            saveInvitationDraftResponseSchema,

            {
              method:
                'POST',

              body:
                parsed.data,
            }
          )

        saved =
          unwrapInvitationResponse(
            response
          )

        if (
          saved.outcome !== 'created'
        ) {
          throw new InvitationWorkspaceError({
            code:
              'invalid_response',

            message:
              'Draft creation could not be confirmed. Refresh the invitation list before trying again.',
          })
        }
      } else {
        if (!invitation) {
          return
        }

        const response =
          await requestInvitationApi(
            INVITATION_ROUTES.adminInvitationApi(
              invitation.id
            ),

            saveInvitationDraftResponseSchema,

            {
              method:
                'PATCH',

              body: {
                expectedUpdatedAt:
                  invitation.updatedAt,

                draft:
                  parsed.data,
              },
            }
          )

        saved =
          unwrapInvitationResponse(
            response
          )

        if (
          saved.outcome !== 'updated' ||
          saved.invitationId !== invitation.id
        ) {
          throw new InvitationWorkspaceError({
            code:
              'invalid_response',

            message:
              'The invitation update could not be confirmed. Reload before continuing.',
          })
        }
      }

      if (!mountedRef.current) {
        return
      }

      selectedIdRef.current =
        saved.invitationId

      setSelectedId(
        saved.invitationId
      )

      setMode('detail')

      setSavedFingerprint(
        createDraftFingerprint(
          draft
        )
      )

      setStaleDetail(true)

      refreshList()

      const refreshed =
        await loadDetail(
          saved.invitationId
        )

      if (!mountedRef.current) {
        return
      }

      setNotice(
        refreshed
          ? creating
            ? 'Invitation draft created. Review the correspondence before issuing its private link.'
            : 'Invitation draft saved.'
          : 'Your draft was saved, but its latest revision could not be loaded. Reload before continuing.'
      )
    } catch (error) {
      handleMutationFailure(
        error
      )
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Lifecycle operations
   * ===================================================== */

  function requestLifecycleOperation(
    operation:
      LifecycleOperation
  ) {
    if (
      !invitation ||
      !isShowingCurrentDetail ||
      busy ||
      loadingDetail ||
      staleDetail ||
      isDirty ||
      mutationLockRef.current
    ) {
      return
    }

    if (
      operation === 'issue' &&
      invitation.status !== 'draft'
    ) {
      return
    }

    if (
      operation !== 'issue' &&
      invitation.status !== 'issued'
    ) {
      return
    }

    if (
      delivery !== null
    ) {
      const confirmed =
        window.confirm(
          'Continuing will discard the currently displayed private link. Do you want to proceed?'
        )

      if (!confirmed) {
        return
      }
    }

    setConfirmation({
      operation,

      invitationId:
        invitation.id,

      expectedCredentialVersion:
        invitation.credentialVersion,

      expectedUpdatedAt:
        invitation.updatedAt,

      recipientName:
        invitation.recipient.name,

      effectiveStatus:
        getCurrentEffectiveStatus(
          invitation
        ),
    })
  }

  async function confirmLifecycleOperation() {
    if (
      !confirmation ||
      !invitation ||
      !isShowingCurrentDetail ||
      staleDetail ||
      isDirty ||
      mutationLockRef.current
    ) {
      return
    }

    const operation =
      confirmation.operation

    if (
      confirmation.invitationId !== invitation.id ||

      confirmation.expectedCredentialVersion !==
        invitation.credentialVersion ||

      confirmation.expectedUpdatedAt !==
        invitation.updatedAt
    ) {
      setConfirmation(null)

      setStaleDetail(true)

      setMutationError({
        code:
          'stale_state',

        message:
          'The invitation revision has changed. Reload before continuing.',
      })

      return
    }

    if (
      !beginMutation(
        operation
      )
    ) {
      return
    }

    const request:
      InvitationLifecycleRequest = {
        expectedCredentialVersion:
          confirmation.expectedCredentialVersion,

        expectedUpdatedAt:
          confirmation.expectedUpdatedAt,
      }

    const invitationId =
      confirmation.invitationId

    setDelivery(null)

    try {
      let newDelivery:
        IssuedInvitationDelivery | null =
          null

      let successMessage:
        string

      if (operation === 'issue') {
        const response =
          await requestInvitationApi(
            INVITATION_ROUTES.adminIssueApi(
              invitationId
            ),

            issueInvitationResponseSchema,

            {
              method:
                'POST',

              body:
                request,
            }
          )

        const data =
          unwrapInvitationResponse(
            response
          )

        if (
          data.transition.invitationId !== invitationId ||
          data.delivery.invitationId !== invitationId
        ) {
          throw new InvitationWorkspaceError({
            code:
              'invalid_response',

            message:
              'Invitation issuance could not be verified. Reload before continuing.',
          })
        }

        newDelivery =
          data.delivery

        successMessage =
          'Invitation issued. The private link is ready for personal delivery.'
      } else if (
        operation === 'renew'
      ) {
        const response =
          await requestInvitationApi(
            INVITATION_ROUTES.adminRenewApi(
              invitationId
            ),

            renewInvitationResponseSchema,

            {
              method:
                'POST',

              body:
                request,
            }
          )

        const data =
          unwrapInvitationResponse(
            response
          )

        if (
          data.transition.invitationId !== invitationId ||
          data.delivery.invitationId !== invitationId
        ) {
          throw new InvitationWorkspaceError({
            code:
              'invalid_response',

            message:
              'Credential replacement could not be verified. Reload before continuing.',
          })
        }

        newDelivery =
          data.delivery

        successMessage =
          data.transition.eventType === 'renewed'
            ? 'Invitation renewed. Its original link is no longer valid.'
            : 'Private link replaced. The previous credential is no longer valid.'
      } else {
        const response =
          await requestInvitationApi(
            INVITATION_ROUTES.adminRevokeApi(
              invitationId
            ),

            revokeInvitationResponseSchema,

            {
              method:
                'POST',

              body:
                request,
            }
          )

        const data =
          unwrapInvitationResponse(
            response
          )

        if (
          data.transition.invitationId !== invitationId
        ) {
          throw new InvitationWorkspaceError({
            code:
              'invalid_response',

            message:
              'Invitation withdrawal could not be verified. Reload before continuing.',
          })
        }

        successMessage =
          'Invitation permanently withdrawn. Its historical record has been preserved.'
      }

      if (!mountedRef.current) {
        return
      }

      setConfirmation(null)

      setDelivery(
        newDelivery
      )

      setStaleDetail(true)

      setTab(
        operation === 'revoke'
          ? 'history'
          : 'preview'
      )

      refreshList()

      const refreshed =
        await loadDetail(
          invitationId
        )

      if (!mountedRef.current) {
        return
      }

      setNotice(
        refreshed
          ? successMessage
          : `${successMessage} Reload the invitation to retrieve its latest administrative state.`
      )
    } catch (error) {
      if (mountedRef.current) {
        setConfirmation(null)
      }

      handleMutationFailure(
        error
      )
    } finally {
      finishMutation()
    }
  }

  /* =======================================================
   * Workspace presentation
   * ===================================================== */

  const lifecycleDisabled =
    busy ||
    loadingDetail ||
    staleDetail ||
    isDirty ||
    !isShowingCurrentDetail

  const canSave =
    editable &&
    !busy &&
    !loadingDetail &&
    !staleDetail &&
    (
      mode === 'new' ||
      isDirty
    )

  const visibleTabs: {
    value: WorkspaceTab
    label: string
  }[] = [
    {
      value: 'compose',
      label:
        editable
          ? 'Compose'
          : 'Correspondence',
    },

    {
      value: 'preview',
      label: 'Preview',
    },

    ...(mode === 'detail'
      ? [
          {
            value:
              'history' as const,

            label:
              'History & ownership',
          },
        ]
      : []),
  ]

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-3">
        <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-blue-400">
          Creator relationships
        </p>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Private tastemaker invitations
            </h2>

            <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-400">
              Recognize distinctive perspectives,
              prepare personal creative invitations
              and follow the relationship from
              correspondence to Collection ownership.
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={startNewInvitation}
            className={BUTTON_PRIMARY}
          >
            Prepare invitation
          </button>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#091423] px-4 py-3">
          <p className="text-xs leading-6 text-slate-400">
            Invitations are personal correspondence,
            not automated recruitment. Recipients retain
            creative control and decide independently
            whether to publish their Collections.
          </p>
        </div>
      </header>

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[320px_minmax(0,1fr)] 2xl:grid-cols-[360px_minmax(0,1fr)]">
        <InvitationInventory
          data={listData}
          loading={loadingList}
          error={listError}
          search={search}
          status={statusFilter}
          page={page}
          selectedId={selectedId}
          disabled={busy}
          onSearch={setSearch}
          onStatus={(value) => {
            setStatusFilter(value)
            setPage(1)
          }}
          onPage={setPage}
          onSelect={openInvitation}
          onRefresh={refreshList}
          onCreate={startNewInvitation}
        />

        <main
          ref={workspaceRef}
          className="min-w-0 scroll-mt-24 space-y-5"
        >
          {mutationError && (
            <ErrorBanner
              error={mutationError}
              onDismiss={() =>
                setMutationError(null)
              }
            />
          )}

          {notice && (
            <NoticeBanner
              message={notice}
              onDismiss={() =>
                setNotice(null)
              }
            />
          )}

          {delivery &&
            delivery.invitationId === selectedId && (
              <CredentialDeliveryPanel
                key={`${delivery.invitationId}:${delivery.credentialVersion}`}
                delivery={delivery}
                disabled={busy}
                onDismiss={() =>
                  setDelivery(null)
                }
              />
            )}

          {mode === 'empty' ? (
            <EmptyState
              title="Begin with a perspective."
              description="Select an existing invitation to review its correspondence and lifecycle, or prepare a new invitation for someone whose understanding of the city you value."
              action={
                <button
                  type="button"
                  onClick={startNewInvitation}
                  className={BUTTON_PRIMARY}
                >
                  Prepare a private invitation
                </button>
              }
            />
          ) : (
            <>
              <section className={`${PANEL_CLASS} overflow-hidden`}>
                <div className="space-y-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-[0.17em] text-slate-500">
                        {mode === 'new'
                          ? 'New correspondence'
                          : 'Invitation workspace'}
                      </p>

                      <h3 className="mt-2 break-words text-xl font-semibold text-white">
                        {mode === 'new'
                          ? draft.recipientName.trim() ||
                            'Untitled invitation'
                          : invitation?.recipient.name ??
                            'Invitation detail'}
                      </h3>

                      {mode === 'detail' &&
                        invitation && (
                          <p className="mt-2 break-all text-xs text-slate-400">
                            {invitation.recipient.email}
                          </p>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {effectiveStatus && (
                        <StatusBadge
                          status={effectiveStatus}
                        />
                      )}

                      {isDirty && (
                        <span className="rounded-full border border-amber-800/60 bg-amber-950/20 px-2.5 py-1 text-[11px] text-amber-300">
                          Unsaved changes
                        </span>
                      )}
                    </div>
                  </div>

                  {invitation && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-800 bg-[#091423] p-3">
                        <p className="text-[11px] text-slate-500">
                          Collection city
                        </p>

                        <p className="mt-2 text-sm text-slate-200">
                          {getCityLabel(
                            invitation.collection.city
                          )}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-800 bg-[#091423] p-3">
                        <p className="text-[11px] text-slate-500">
                          Credential version
                        </p>

                        <p className="mt-2 text-sm tabular-nums text-slate-200">
                          {invitation.credentialVersion}
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-800 bg-[#091423] p-3">
                        <p className="text-[11px] text-slate-500">
                          {invitation.status === 'claimed'
                            ? 'Claimed'
                            : 'Validity ends'}
                        </p>

                        <p className="mt-2 text-xs leading-5 text-slate-200">
                          {formatTimestamp(
                            invitation.status === 'claimed'
                              ? invitation.claimedAt
                              : invitation.expiresAt
                          )}
                        </p>
                      </div>
                    </div>
                  )}

                  {mode === 'detail' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          busy ||
                          loadingDetail ||
                          !selectedId
                        }
                        onClick={
                          refreshCurrentInvitation
                        }
                        className={BUTTON_SECONDARY}
                      >
                        Reload saved invitation
                      </button>

                      {invitation?.status === 'draft' && (
                        <button
                          type="button"
                          disabled={
                            lifecycleDisabled ||
                            unavailableSelectedVenues
                          }
                          onClick={() =>
                            requestLifecycleOperation(
                              'issue'
                            )
                          }
                          className={BUTTON_PRIMARY}
                        >
                          Issue invitation
                        </button>
                      )}

                      {invitation?.status === 'issued' && (
                        <>
                          <button
                            type="button"
                            disabled={
                              lifecycleDisabled ||
                              unavailableSelectedVenues
                            }
                            onClick={() =>
                              requestLifecycleOperation(
                                'renew'
                              )
                            }
                            className={BUTTON_SECONDARY}
                          >
                            {effectiveStatus === 'expired'
                              ? 'Renew invitation'
                              : 'Replace private link'}
                          </button>

                          <button
                            type="button"
                            disabled={
                              lifecycleDisabled
                            }
                            onClick={() =>
                              requestLifecycleOperation(
                                'revoke'
                              )
                            }
                            className={BUTTON_DANGER}
                          >
                            Withdraw invitation
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {invitation?.status === 'draft' &&
                    isDirty && (
                      <p className="text-xs leading-5 text-slate-500">
                        Save all correspondence changes
                        before issuing the invitation.
                      </p>
                    )}

                  {invitation &&
                    invitation.status !== 'draft' && (
                      <p className="text-xs leading-5 text-slate-500">
                        Issued correspondence is immutable.
                        {invitation.status === 'issued'
                          ? ' Credential replacement changes the link, not the creative proposition.'
                          : ' Historical records remain available for relationship tracking.'}
                      </p>
                    )}

                  {staleDetail && (
                    <div className="rounded-lg border border-amber-900/70 bg-amber-950/20 px-4 py-3">
                      <p className="text-xs leading-6 text-amber-200">
                        {mode === 'new'
                          ? 'Draft creation may have completed. Refresh the invitation list and verify whether the draft exists before preparing another one.'
                          : 'The current database revision must be reloaded before further changes can be made.'}
                      </p>
                    </div>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Invitation workspace views"
                  className="flex gap-1 overflow-x-auto border-t border-slate-800 px-3 pt-2"
                >
                  {visibleTabs.map(
                    (item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={
                          tab === item.value
                        }
                        disabled={
                          busy ||
                          loadingDetail
                        }
                        onClick={() =>
                          setTab(
                            item.value
                          )
                        }
                        className={[
                          'shrink-0 border-b-2 px-3 py-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50',

                          tab === item.value
                            ? 'border-blue-400 text-white'
                            : 'border-transparent text-slate-500 hover:text-slate-200',
                        ].join(' ')}
                      >
                        {item.label}
                      </button>
                    )
                  )}
                </div>
              </section>

              {detailError && (
                <ErrorBanner
                  error={detailError}
                />
              )}

              {loadingDetail && (
                <LoadingState label="Loading invitation details..." />
              )}

              {!loadingDetail &&
                (
                  mode === 'new' ||
                  isShowingCurrentDetail
                ) && (
                  <>
                    {tab === 'compose' && (
                      <form
                        onSubmit={(event) => {
                          void saveDraft(event)
                        }}
                        className="space-y-5"
                      >
                        <InvitationComposer
                          draft={draft}
                          selectedVenues={selectedVenues}
                          disabled={editorDisabled}
                          fieldErrors={fieldErrors}
                          onFieldChange={updateDraftField}
                          onBindAccount={bindRecipientAccount}
                          onUnbindAccount={unbindRecipientAccount}
                          onAddVenue={addSuggestedVenue}
                          onRemoveVenue={removeSuggestedVenue}
                          onMoveVenue={moveSuggestedVenue}
                        />

                        {editable && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b1728] p-4">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-300">
                                {mode === 'new'
                                  ? 'Save as a private draft'
                                  : isDirty
                                    ? 'Changes are not yet saved'
                                    : 'Draft is up to date'}
                              </p>

                              <p className="mt-1 text-xs leading-5 text-slate-500">
                                Saving does not issue or send
                                the invitation.
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setTab('preview')
                                }
                                className={BUTTON_SECONDARY}
                              >
                                Preview
                              </button>

                              <button
                                type="submit"
                                disabled={!canSave}
                                className={BUTTON_PRIMARY}
                              >
                                {pendingOperation === 'create' ||
                                pendingOperation === 'update'
                                  ? 'Saving...'
                                  : mode === 'new'
                                    ? 'Create draft'
                                    : 'Save changes'}
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    )}

                    {tab === 'preview' && (
                      <>
                        <CorrespondencePreview
                          draft={draft}
                          selectedVenues={selectedVenues}
                          isDirty={isDirty}
                        />

                        {editable && (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setTab('compose')
                              }
                              className={BUTTON_SECONDARY}
                            >
                              Return to composer
                            </button>

                            <button
                              type="button"
                              disabled={!canSave}
                              onClick={() => {
                                void saveDraft()
                              }}
                              className={BUTTON_PRIMARY}
                            >
                              {pendingOperation === 'create' ||
                              pendingOperation === 'update'
                                ? 'Saving...'
                                : mode === 'new'
                                  ? 'Create draft'
                                  : 'Save changes'}
                            </button>
                          </div>
                        )}
                      </>
                    )}

                    {tab === 'history' &&
                      detail && (
                        <InvitationHistory
                          detail={detail}
                        />
                      )}
                  </>
                )}

              {!loadingDetail &&
                mode === 'detail' &&
                !isShowingCurrentDetail && (
                  <EmptyState
                    title="Invitation detail unavailable"
                    description="The saved invitation could not be retrieved. Reload the current record before attempting further operations."
                    action={
                      <button
                        type="button"
                        disabled={
                          busy ||
                          selectedId === null
                        }
                        onClick={
                          refreshCurrentInvitation
                        }
                        className={BUTTON_SECONDARY}
                      >
                        Retry detail
                      </button>
                    }
                  />
                )}
            </>
          )}
        </main>
      </div>

      {confirmation && (
        <LifecycleConfirmationDialog
          confirmation={confirmation}
          busy={busy}
          onCancel={() => {
            if (
              !mutationLockRef.current
            ) {
              setConfirmation(null)
            }
          }}
          onConfirm={() => {
            void confirmLifecycleOperation()
          }}
        />
      )}
    </div>
  )
}