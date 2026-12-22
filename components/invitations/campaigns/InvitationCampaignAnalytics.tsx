// components/invitations/campaigns/InvitationCampaignAnalytics.tsx

'use client'

import { useEffect, useRef } from 'react'

import {
  INVITATION_CAMPAIGN_ANALYTICS_ATTRIBUTES,
  INVITATION_CAMPAIGN_ANALYTICS_ENDPOINT,
  INVITATION_CAMPAIGN_ANALYTICS_LIMITS,
  INVITATION_CAMPAIGN_PAGE_VIEW_EVENTS,
  invitationCampaignAnalyticsBrowserIdSchema,
  invitationCampaignAnalyticsBrowserRequestSchema,
  invitationCampaignAnalyticsPageTypeSchema,
  invitationCampaignAnalyticsRevisionSchema,
  invitationCampaignAnalyticsSlugSchema,
  isInvitationCampaignBrowserEvent,
  isInvitationCampaignBrowserEventAllowed,
  type InvitationCampaignAnalyticsPageType,
  type InvitationCampaignBrowserEvent,
} from '@/lib/invitation-campaigns/analytics'

type Props = {
  campaignSlug: string
  pageType: InvitationCampaignAnalyticsPageType
}

const ATTR = INVITATION_CAMPAIGN_ANALYTICS_ATTRIBUTES

const SESSION_STORAGE_KEY =
  'roam:invitation-campaign:analytics:session:v1'

let memorySessionId: string | null = null

type VisitState = {
  key: string
  pageViewSent: boolean
  seenViews: Set<string>
}

/* =========================================================
 * Anonymous session identity
 * ======================================================= */

function createBrowserId(): string | null {
  try {
    const crypto = window.crypto

    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }

    const bytes = crypto.getRandomValues(
      new Uint8Array(16)
    )

    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80

    const hex = Array.from(
      bytes,
      (byte) => byte.toString(16).padStart(2, '0')
    ).join('')

    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-')
  } catch {
    return null
  }
}

function getSessionId(): string | null {
  try {
    const stored =
      invitationCampaignAnalyticsBrowserIdSchema.safeParse(
        window.sessionStorage.getItem(SESSION_STORAGE_KEY)
      )

    if (stored.success) {
      memorySessionId = stored.data
      return stored.data
    }
  } catch {
    // Storage can be unavailable in restricted browsers.
  }

  memorySessionId ??= createBrowserId()

  if (!memorySessionId) {
    return null
  }

  try {
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      memorySessionId
    )
  } catch {
    // Continue using the in-memory session identifier.
  }

  return memorySessionId
}

/* =========================================================
 * Presentation context
 * ======================================================= */

function getRenderedRevision(
  scope: Element,
  target?: Element
): number | undefined {
  const selector = `[${ATTR.revision}]`

  const closest = target?.closest(selector)

  const marker =
    closest && scope.contains(closest)
      ? closest
      : scope.matches(selector)
        ? scope
        : scope.querySelector(selector)

  const raw = marker?.getAttribute(ATTR.revision)

  if (!raw || !/^\d+$/.test(raw)) {
    return undefined
  }

  const parsed =
    invitationCampaignAnalyticsRevisionSchema.safeParse(
      Number(raw)
    )

  return parsed.success ? parsed.data : undefined
}

function isRendered(element: Element): boolean {
  if (!element.isConnected || !element.getClientRects().length) {
    return false
  }

  const visibility = window.getComputedStyle(element).visibility

  return visibility !== 'hidden' && visibility !== 'collapse'
}

/* =========================================================
 * Non-blocking browser transport
 * ======================================================= */

function sendImpression({
  campaignSlug,
  pageType,
  sessionId,
  impressionType,
  renderedRevision,
}: {
  campaignSlug: string
  pageType: InvitationCampaignAnalyticsPageType
  sessionId: string
  impressionType: InvitationCampaignBrowserEvent
  renderedRevision?: number
}): boolean {
  try {
    const eventId = createBrowserId()

    if (!eventId) {
      return false
    }

    const parsed =
      invitationCampaignAnalyticsBrowserRequestSchema.safeParse({
        impression_type: impressionType,
        campaign_slug: campaignSlug,
        page_type: pageType,
        event_id: eventId,
        session_id: sessionId,
        rendered_campaign_revision: renderedRevision,
      })

    if (!parsed.success) {
      return false
    }

    const body = JSON.stringify(parsed.data)

    if (
      new TextEncoder().encode(body).byteLength >
      INVITATION_CAMPAIGN_ANALYTICS_LIMITS.maximumRequestBytes
    ) {
      return false
    }

    // Navigation never waits for analytics. Do not retry failed
    // requests or report server-confirmed conversions here.
    void fetch(INVITATION_CAMPAIGN_ANALYTICS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body,
      credentials: 'same-origin',
      mode: 'same-origin',
      keepalive: true,
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    }).catch(() => undefined)

    return true
  } catch {
    return false
  }
}

/* =========================================================
 * Nonvisual invitation analytics
 * ======================================================= */

export default function InvitationCampaignAnalytics({
  campaignSlug,
  pageType,
}: Props) {
  const visitRef = useRef<VisitState | null>(null)

  useEffect(() => {
    if (
      !invitationCampaignAnalyticsSlugSchema.safeParse(campaignSlug).success ||
      !invitationCampaignAnalyticsPageTypeSchema.safeParse(pageType).success
    ) {
      return
    }

    const key = `${pageType}:${campaignSlug}`

    if (visitRef.current?.key !== key) {
      visitRef.current = {
        key,
        pageViewSent: false,
        seenViews: new Set<string>(),
      }
    }

    const visit = visitRef.current

    const scopeSelector =
      `[${ATTR.scope}="${pageType}"]`

    let frame: number | null = null

    function getScope(): Element | null {
      return document.querySelector(scopeSelector)
    }

    function emit(
      impressionType: unknown,
      scope: Element,
      target?: Element
    ): boolean {
      if (
        document.visibilityState !== 'visible' ||
        !isInvitationCampaignBrowserEvent(impressionType) ||
        !isInvitationCampaignBrowserEventAllowed(impressionType, pageType)
      ) {
        return false
      }

      const sessionId = getSessionId()

      if (!sessionId) {
        return false
      }

      return sendImpression({
        campaignSlug,
        pageType,
        sessionId,
        impressionType,
        renderedRevision: getRenderedRevision(scope, target),
      })
    }

    function scanViews() {
      const scope = getScope()

      if (
        document.visibilityState !== 'visible' ||
        !scope ||
        !isRendered(scope)
      ) {
        return
      }

      if (!visit.pageViewSent) {
        visit.pageViewSent = emit(
          INVITATION_CAMPAIGN_PAGE_VIEW_EVENTS[pageType],
          scope
        )
      }

      const selector = `[${ATTR.view}]`

      const markers = [
        ...(scope.matches(selector) ? [scope] : []),
        ...Array.from(scope.querySelectorAll(selector)),
      ]

      for (const marker of markers) {
        const event = marker.getAttribute(ATTR.view)

        if (
          (event !== 'invitation_campaign_review_viewed' &&
            event !== 'invitation_campaign_unavailable_viewed') ||
          !isRendered(marker)
        ) {
          continue
        }

        const revision = getRenderedRevision(scope, marker)

        const viewKey = `${event}:${revision ?? 'unknown'}`

        if (visit.seenViews.has(viewKey)) {
          continue
        }

        if (emit(event, scope, marker)) {
          visit.seenViews.add(viewKey)
        }
      }
    }

    function scheduleScan() {
      if (frame !== null) {
        return
      }

      frame = window.requestAnimationFrame(() => {
        frame = null
        scanViews()
      })
    }

    function handleClick(event: MouseEvent) {
      if (
        !event.isTrusted ||
        (event.type === 'click' && event.button !== 0) ||
        (event.type === 'auxclick' && event.button !== 1) ||
        !(event.target instanceof Element)
      ) {
        return
      }

      const scope = getScope()

      const marker = event.target.closest(`[${ATTR.event}]`)

      if (
        !scope ||
        !marker ||
        !scope.contains(marker) ||
        marker.closest(':disabled, [aria-disabled="true"]') ||
        (event.type === 'auxclick' && !marker.matches('a[href]'))
      ) {
        return
      }

      const impressionType = marker.getAttribute(ATTR.event)

      if (!impressionType?.endsWith('_clicked')) {
        return
      }

      scanViews()
      emit(impressionType, scope, marker)
    }

    function handleSubmit(event: Event) {
      if (
        !event.isTrusted ||
        !(event.target instanceof HTMLFormElement)
      ) {
        return
      }

      const scope = getScope()

      const marker = event.target.closest(`[${ATTR.submit}]`)

      if (
        !scope ||
        !marker ||
        !scope.contains(marker) ||
        marker.getAttribute(ATTR.submit) !==
          'invitation_campaign_auth_started'
      ) {
        return
      }

      // Never inspect the form data, credentials or input values.
      scanViews()
      emit('invitation_campaign_auth_started', scope, marker)
    }

    function handleToggle(event: Event) {
      if (
        !(event.target instanceof HTMLDetailsElement) ||
        !event.target.open
      ) {
        return
      }

      const scope = getScope()

      const marker = event.target

      const impressionType = marker.getAttribute(ATTR.disclosure)

      if (
        !scope ||
        !scope.contains(marker) ||
        !impressionType?.endsWith('_expanded')
      ) {
        return
      }

      scanViews()
      emit(impressionType, scope, marker)
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        scheduleScan()
      }
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        // A restored history entry is a new page visit.
        visit.pageViewSent = false
        visit.seenViews.clear()
      }

      scheduleScan()
    }

    // Capture delegated events without intercepting native navigation,
    // form submissions or disclosure behavior.
    document.addEventListener('click', handleClick, true)
    document.addEventListener('auxclick', handleClick, true)
    document.addEventListener('submit', handleSubmit, true)
    document.addEventListener('toggle', handleToggle, true)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)

    // Account for server-rendered/streamed presentation changes.
    const observer = new MutationObserver(scheduleScan)

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        ATTR.scope,
        ATTR.view,
        ATTR.revision,
        'hidden',
      ],
    })

    scheduleScan()

    return () => {
      observer.disconnect()

      if (frame !== null) {
        window.cancelAnimationFrame(frame)
      }

      document.removeEventListener('click', handleClick, true)
      document.removeEventListener('auxclick', handleClick, true)
      document.removeEventListener('submit', handleSubmit, true)
      document.removeEventListener('toggle', handleToggle, true)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [campaignSlug, pageType])

  return null
}