// components/flows/FlowHandoffProvider.tsx

'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { usePathname } from 'next/navigation'

import FlowHandoffOverlay from './FlowHandoffOverlay'

// ============================================================
// FLOW HANDOFF — CONFIGURATION
// ============================================================

const STORAGE_KEY = 'roam:venue-flow-handoff:v1'

const HANDOFF_TIMEOUT_MS = 15000
const EXIT_DURATION_MS = 350

// ============================================================
// FLOW HANDOFF — CONTRACTS
// ============================================================

type FlowHandoffNavigationMode = 'client' | 'document'

type StartFlowHandoffInput = {
  venueId: string
  venueName: string
  destination: string
  navigationMode?: FlowHandoffNavigationMode
}

type FlowHandoffRecord = {
  id: string
  venueId: string
  venueName: string
  destination: string
  sourcePathname: string
  navigationMode: FlowHandoffNavigationMode
  startedAt: number
}

type FlowHandoffPresentation = {
  record: FlowHandoffRecord
  visible: boolean
}

type FlowHandoffContextValue = {
  activeHandoff: FlowHandoffRecord | null
  isHandoffActive: boolean
  startHandoff: (input: StartFlowHandoffInput) => string | null
  completeHandoff: (handoffId: string, venueId: string) => boolean
  cancelHandoff: (handoffId: string) => void
}

const FlowHandoffContext =
  createContext<FlowHandoffContextValue | null>(null)

// ============================================================
// FLOW HANDOFF — VALIDATION
// ============================================================

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function normalizeDestination(
  destination: string,
  venueId: string,
): string | null {
  if (
    typeof window === 'undefined' ||
    !destination.startsWith('/') ||
    destination.startsWith('//')
  ) {
    return null
  }

  try {
    const url = new URL(
      destination,
      window.location.origin,
    )

    if (
      url.origin !== window.location.origin ||
      url.pathname !== '/' ||
      url.searchParams.get('venue') !== venueId ||
      url.searchParams.get('buildFlow') !== '1' ||
      !url.searchParams.get('city')?.trim()
    ) {
      return null
    }

    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

function isVenueProfilePath(pathname: string): boolean {
  return /^\/venue-profile\/[^/]+\/?$/.test(pathname)
}

function matchesDestination(
  record: FlowHandoffRecord,
  requireBuildFlow: boolean,
): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  try {
    const currentUrl = new URL(window.location.href)

    const destinationUrl = new URL(
      record.destination,
      window.location.origin,
    )

    return (
      currentUrl.pathname === destinationUrl.pathname &&
      currentUrl.searchParams.get('venue') === record.venueId &&
      currentUrl.searchParams.get('city') ===
        destinationUrl.searchParams.get('city') &&
      (
        !requireBuildFlow ||
        currentUrl.searchParams.get('buildFlow') === '1'
      )
    )
  } catch {
    return false
  }
}

function isExpired(record: FlowHandoffRecord): boolean {
  const elapsed = Date.now() - record.startedAt

  return elapsed < 0 || elapsed >= HANDOFF_TIMEOUT_MS
}

// ============================================================
// FLOW HANDOFF — TAB-SCOPED STORAGE
//
// Presentation metadata only.
//
// Never store authentication credentials, session tokens,
// user IDs, signed Edition referrals or generated routes.
// ============================================================

function persistHandoff(record: FlowHandoffRecord): void {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(record),
    )
  } catch {
    // Storage may be unavailable. In-memory client-side
    // transitions remain functional.
  }
}

function clearStoredHandoff(handoffId?: string): void {
  try {
    if (!handoffId) {
      window.sessionStorage.removeItem(STORAGE_KEY)
      return
    }

    const raw = window.sessionStorage.getItem(STORAGE_KEY)

    if (!raw) return

    const parsed: unknown = JSON.parse(raw)

    if (
      !isRecord(parsed) ||
      parsed.id === handoffId
    ) {
      window.sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // Storage failures must never interrupt navigation.
  }
}

function readStoredHandoff(): FlowHandoffRecord | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)

    if (!raw) {
      return null
    }

    const parsed: unknown = JSON.parse(raw)

    if (
      !isRecord(parsed) ||
      typeof parsed.id !== 'string' ||
      !parsed.id.trim() ||
      typeof parsed.venueId !== 'string' ||
      !parsed.venueId.trim() ||
      typeof parsed.venueName !== 'string' ||
      parsed.venueName.length > 300 ||
      typeof parsed.destination !== 'string' ||
      typeof parsed.sourcePathname !== 'string' ||
      !isVenueProfilePath(parsed.sourcePathname) ||
      typeof parsed.startedAt !== 'number' ||
      !Number.isFinite(parsed.startedAt) ||
      (
        parsed.navigationMode !== 'client' &&
        parsed.navigationMode !== 'document'
      )
    ) {
      clearStoredHandoff()
      return null
    }

    const destination = normalizeDestination(
      parsed.destination,
      parsed.venueId,
    )

    if (!destination) {
      clearStoredHandoff()
      return null
    }

    const record: FlowHandoffRecord = {
      id: parsed.id,
      venueId: parsed.venueId,
      venueName: parsed.venueName,
      destination,
      sourcePathname: parsed.sourcePathname,
      navigationMode: parsed.navigationMode,
      startedAt: parsed.startedAt,
    }

    // Restore only when a document navigation has reached
    // the exact intended map destination.
    //
    // Never restore an abandoned overlay on a venue page,
    // unrelated route or previously consumed Flow request.

    if (
      record.navigationMode !== 'document' ||
      isExpired(record) ||
      !matchesDestination(record, true)
    ) {
      clearStoredHandoff(record.id)
      return null
    }

    return record
  } catch {
    clearStoredHandoff()
    return null
  }
}

// ============================================================
// FLOW HANDOFF — PRESENTATION UTILITIES
// ============================================================

function createHandoffId(): string {
  if (
    typeof window !== 'undefined' &&
    typeof window.crypto?.randomUUID === 'function'
  ) {
    return window.crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function prefersReducedMotion(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false
  }

  return window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches
}

// ============================================================
// FLOW HANDOFF — PROVIDER
// ============================================================

export default function FlowHandoffProvider({
  children,
}: {
  children: ReactNode
}) {
  const pathname = usePathname()

  const [activeHandoff, setActiveHandoff] =
    useState<FlowHandoffRecord | null>(null)

  const [presentation, setPresentation] =
    useState<FlowHandoffPresentation | null>(null)

  const activeHandoffRef =
    useRef<FlowHandoffRecord | null>(null)

  const hasRestoredRef = useRef(false)

  const recoveryTimerRef =
    useRef<number | null>(null)

  const exitTimerRef =
    useRef<number | null>(null)

  const entranceFrameRef =
    useRef<number | null>(null)

  const entranceSecondFrameRef =
    useRef<number | null>(null)

  // ==========================================================
  // FLOW HANDOFF — TIMER AND FRAME CLEANUP
  // ==========================================================

  const clearScheduledWork = useCallback(() => {
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current)
      recoveryTimerRef.current = null
    }

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }

    if (entranceFrameRef.current !== null) {
      window.cancelAnimationFrame(
        entranceFrameRef.current,
      )

      entranceFrameRef.current = null
    }

    if (entranceSecondFrameRef.current !== null) {
      window.cancelAnimationFrame(
        entranceSecondFrameRef.current,
      )

      entranceSecondFrameRef.current = null
    }
  }, [])

  // ==========================================================
  // FLOW HANDOFF — DISMISSAL
  //
  // Completion and recovery affect presentation only.
  // They never cancel or retry an existing Flow request.
  // ==========================================================

  const dismissHandoff = useCallback(
    (handoffId: string, immediate = false) => {
      const current = activeHandoffRef.current

      if (!current || current.id !== handoffId) {
        return
      }

      clearScheduledWork()

      activeHandoffRef.current = null

      clearStoredHandoff(handoffId)

      setActiveHandoff(null)

      if (immediate || prefersReducedMotion()) {
        setPresentation(null)
        return
      }

      setPresentation((previous) => {
        if (
          !previous ||
          previous.record.id !== handoffId
        ) {
          return previous
        }

        return {
          ...previous,
          visible: false,
        }
      })

      exitTimerRef.current = window.setTimeout(() => {
        setPresentation((previous) => {
          return previous?.record.id === handoffId
            ? null
            : previous
        })

        exitTimerRef.current = null
      }, EXIT_DURATION_MS)
    },
    [clearScheduledWork],
  )

  // ==========================================================
  // FLOW HANDOFF — RECOVERY TIMEOUT
  //
  // A slow or failed destination must never permanently
  // obscure the application.
  //
  // The timeout does not terminate Flow generation.
  // ==========================================================

  const scheduleRecovery = useCallback(
    (record: FlowHandoffRecord) => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current)
      }

      const remaining = Math.max(
        0,
        HANDOFF_TIMEOUT_MS -
          (Date.now() - record.startedAt),
      )

      recoveryTimerRef.current = window.setTimeout(() => {
        recoveryTimerRef.current = null

        console.warn(
          '[FlowHandoffProvider] Handoff readiness timeout.',
          {
            venueId: record.venueId,
          },
        )

        dismissHandoff(record.id)
      }, remaining)
    },
    [dismissHandoff],
  )

  // ==========================================================
  // FLOW HANDOFF — ACTIVATION
  // ==========================================================

  const activateHandoff = useCallback(
    (
      record: FlowHandoffRecord,
      restored = false,
    ) => {
      clearScheduledWork()

      activeHandoffRef.current = record
      setActiveHandoff(record)

      // A restored document transition starts visible
      // rather than animating from a second blank state.

      const showImmediately =
        restored || prefersReducedMotion()

      setPresentation({
        record,
        visible: showImmediately,
      })

      if (!showImmediately) {
        entranceFrameRef.current =
          window.requestAnimationFrame(() => {
            entranceFrameRef.current = null

            entranceSecondFrameRef.current =
              window.requestAnimationFrame(() => {
                entranceSecondFrameRef.current = null

                if (
                  activeHandoffRef.current?.id !== record.id
                ) {
                  return
                }

                setPresentation((previous) => {
                  if (
                    !previous ||
                    previous.record.id !== record.id
                  ) {
                    return previous
                  }

                  return {
                    ...previous,
                    visible: true,
                  }
                })
              })
          })
      }

      scheduleRecovery(record)
    },
    [clearScheduledWork, scheduleRecovery],
  )

  // ==========================================================
  // FLOW HANDOFF — START
  //
  // Called exclusively when the existing Build a Flow
  // action is ready to navigate.
  //
  // Does not perform navigation itself.
  // ==========================================================

  const startHandoff = useCallback(
    (
      input: StartFlowHandoffInput,
    ): string | null => {
      if (typeof window === 'undefined') {
        return null
      }

      // A synchronous ref protects against duplicate
      // handoffs before React commits its next render.

      if (activeHandoffRef.current) {
        return null
      }

      const sourcePathname = window.location.pathname

      if (!isVenueProfilePath(sourcePathname)) {
        return null
      }

      const venueId = input.venueId.trim()

      if (!venueId) {
        return null
      }

      const destination = normalizeDestination(
        input.destination,
        venueId,
      )

      if (!destination) {
        return null
      }

      const navigationMode =
        input.navigationMode ?? 'client'

      const record: FlowHandoffRecord = {
        id: createHandoffId(),
        venueId,
        venueName: input.venueName.trim().slice(0, 300),
        destination,
        sourcePathname,
        navigationMode,
        startedAt: Date.now(),
      }

      if (navigationMode === 'document') {
        persistHandoff(record)
      } else {
        clearStoredHandoff()
      }

      activateHandoff(record)

      return record.id
    },
    [activateHandoff],
  )

  // ==========================================================
  // FLOW HANDOFF — DESTINATION COMPLETION
  //
  // Match both the handoff identifier and canonical
  // venue ID. Ignore unrelated or stale notifications.
  //
  // buildFlow may already have been consumed by the
  // existing MapCanvas generation handler.
  // ==========================================================

  const completeHandoff = useCallback(
    (
      handoffId: string,
      venueId: string,
    ): boolean => {
      const current = activeHandoffRef.current

      if (
        !current ||
        current.id !== handoffId ||
        current.venueId !== venueId ||
        !matchesDestination(current, false)
      ) {
        return false
      }

      dismissHandoff(handoffId)

      return true
    },
    [dismissHandoff],
  )

  const cancelHandoff = useCallback(
    (handoffId: string) => {
      dismissHandoff(handoffId)
    },
    [dismissHandoff],
  )

  // ==========================================================
  // FLOW HANDOFF — DOCUMENT NAVIGATION RESTORATION
  //
  // Used when an existing authentication continuation
  // requires full-document navigation.
  // ==========================================================

  useEffect(() => {
    if (!hasRestoredRef.current) {
      hasRestoredRef.current = true

      if (!activeHandoffRef.current) {
        const restored = readStoredHandoff()

        if (restored) {
          activateHandoff(restored, true)
        }
      }
    }

    const current = activeHandoffRef.current

    if (current) {
      scheduleRecovery(current)
    }

    return () => {
      clearScheduledWork()
    }
  }, [
    activateHandoff,
    scheduleRecovery,
    clearScheduledWork,
  ])

  // ==========================================================
  // FLOW HANDOFF — ROUTE RECOVERY
  //
  // Ordinary navigation remains unaffected.
  // Abandoned handoffs must not follow users elsewhere.
  // ==========================================================

  useEffect(() => {
    const current = activeHandoffRef.current

    if (!current) {
      return
    }

    if (pathname === current.sourcePathname) {
      return
    }

    if (matchesDestination(current, false)) {
      return
    }

    dismissHandoff(current.id, true)
  }, [
    pathname,
    activeHandoff,
    dismissHandoff,
  ])

  // ==========================================================
  // FLOW HANDOFF — BROWSER HISTORY RECOVERY
  // ==========================================================

  useEffect(() => {
    function handlePopState() {
      const current = activeHandoffRef.current

      if (
        current &&
        !matchesDestination(current, false)
      ) {
        dismissHandoff(current.id, true)
      }
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (!event.persisted) {
        return
      }

      const current = activeHandoffRef.current

      if (current) {
        dismissHandoff(current.id, true)
      } else {
        clearStoredHandoff()
        setPresentation(null)
      }
    }

    window.addEventListener('popstate', handlePopState)
    window.addEventListener('pageshow', handlePageShow)

    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [dismissHandoff])

  // ==========================================================
  // FLOW HANDOFF — PRESENTATION
  //
  // No overlay or branding asset is mounted during
  // ordinary application usage.
  // ==========================================================

  return (
    <FlowHandoffContext.Provider
      value={{
        activeHandoff,
        isHandoffActive: activeHandoff !== null,
        startHandoff,
        completeHandoff,
        cancelHandoff,
      }}
    >
      {children}

      {presentation && (
        <FlowHandoffOverlay
          key={presentation.record.id}
          venueName={presentation.record.venueName}
          visible={presentation.visible}
        />
      )}
    </FlowHandoffContext.Provider>
  )
}

// ============================================================
// FLOW HANDOFF — OPTIONAL CONSUMER
//
// Return null outside the provider so existing consumers
// can retain their original behavior if the transition
// infrastructure is unavailable.
// ============================================================

export function useFlowHandoff(): FlowHandoffContextValue | null {
  return useContext(FlowHandoffContext)
}