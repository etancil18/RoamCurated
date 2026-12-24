'use client'

import Image from 'next/image'
import Link from 'next/link'

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'

import type {
  PublicComposition,
  PublicCompositionMedia,
} from '@/lib/editorial/publicComposition.server'

/* ============================================================
 * ROAM — COMPOSABLE EDITION READER
 *
 * Independent public reader for revision-based editorials.
 *
 * - Published composition only.
 * - Independently authored editorial pages.
 * - Ordered content blocks.
 * - Photography and page backgrounds.
 * - Active-page video playback.
 * - Structured venue and Collection references.
 * - Native touch and trackpad navigation.
 * - Reading-position restoration.
 *
 * The existing legacy Edition reader remains unchanged.
 * ============================================================ */

type Props = {
  editionId: string
  composition: PublicComposition
}

type EditorialPageRecord =
  PublicComposition['pages'][number]

type EditorialBlockRecord =
  PublicComposition['blocks'][number]

type EditorialReferenceRecord =
  PublicComposition['references'][number]

type EditorialMediaPlacement =
  PublicComposition['placements'][number]

const NAVIGATION_BUTTON_CLASS =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 text-[#f1eee7] transition hover:border-[#d2ab86] hover:text-[#d2ab86] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-30'

const FOCUS_CLASS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c68b67]'

/* ============================================================
 * EDITORIAL PRESENTATION HELPERS
 * ============================================================ */

function formatPageType(
  value: string,
): string {
  return value.replaceAll('_', ' ')
}

function getReadingPositionKey(
  editionId: string,
): string {
  return `roam-composable-edition:${editionId}:page`
}

function readSavedPageKey(
  editionId: string,
): string | null {
  try {
    return window.sessionStorage.getItem(
      getReadingPositionKey(editionId),
    )
  } catch {
    return null
  }
}

function savePageKey(
  editionId: string,
  pageKey: string,
): void {
  try {
    window.sessionStorage.setItem(
      getReadingPositionKey(editionId),
      pageKey,
    )
  } catch {
    // Reading remains available when browser storage
    // is unavailable or disabled.
  }
}

function getMediaDimensions(
  media: PublicCompositionMedia,
) {
  return {
    width:
      media.width &&
      Number.isFinite(media.width) &&
      media.width > 0
        ? media.width
        : 1200,

    height:
      media.height &&
      Number.isFinite(media.height) &&
      media.height > 0
        ? media.height
        : 900,
  }
}

/* ============================================================
 * BROWSER PLAYBACK PREFERENCES
 *
 * Browser state is subscribed to independently so that
 * server rendering does not depend on window or document.
 * ============================================================ */

function subscribeReducedMotion(
  onChange: () => void,
): () => void {
  const query = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  )

  query.addEventListener('change', onChange)

  return () => {
    query.removeEventListener(
      'change',
      onChange,
    )
  }
}

function getReducedMotion(): boolean {
  return window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches
}

function getServerReducedMotion(): boolean {
  return true
}

function subscribeDocumentVisibility(
  onChange: () => void,
): () => void {
  document.addEventListener(
    'visibilitychange',
    onChange,
  )

  return () => {
    document.removeEventListener(
      'visibilitychange',
      onChange,
    )
  }
}

function getDocumentVisibility(): boolean {
  return document.visibilityState === 'visible'
}

function getServerDocumentVisibility(): boolean {
  return false
}

/* ============================================================
 * EDITORIAL PHOTOGRAPHY
 *
 * Images are delivered through the visibility-controlled
 * public composition media endpoint.
 *
 * Do not run private, signed Storage redirects through
 * the Next.js image optimization cache.
 * ============================================================ */

function EditorialPhotograph({
  src,
  alt,
  width,
  height,
  eager = false,
}: {
  src: string
  alt: string
  width: number
  height: number
  eager?: boolean
}) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <div
        className="
          flex min-h-32 items-center justify-center
          rounded-sm border border-current/10
          bg-neutral-500/10 px-5 py-10
          text-center text-xs opacity-70
        "
      >
        Photograph currently unavailable.
      </div>
    )
  }

  return (
    <figure className="m-0 w-full">
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        unoptimized
        loading={eager ? 'eager' : 'lazy'}
        draggable={false}
        onError={() => setFailed(true)}
        className="
          block h-auto max-h-[680px] w-full
          rounded-sm object-contain
        "
      />
    </figure>
  )
}

/* ============================================================
 * EDITORIAL BACKGROUND PHOTOGRAPHY
 *
 * Backgrounds are decorative presentation media.
 *
 * A consistent overlay preserves writing legibility.
 * If photography becomes unavailable, the underlying
 * editorial background remains intact.
 * ============================================================ */

function EditorialBackground({
  media,
  eager,
}: {
  media: PublicCompositionMedia
  eager: boolean
}) {
  const [failed, setFailed] = useState(false)

  if (
    failed ||
    media.type !== 'image'
  ) {
    return null
  }

  return (
    <Image
      src={media.url}
      alt=""
      fill
      unoptimized
      loading={eager ? 'eager' : 'lazy'}
      sizes="(max-width: 640px) 100vw, 680px"
      draggable={false}
      onError={() => setFailed(true)}
      className="
        pointer-events-none
        absolute inset-0
        select-none object-cover
      "
    />
  )
}

/* ============================================================
 * EDITORIAL VIDEO POSTER
 *
 * Inactive pages render a still image rather than a
 * running video player.
 * ============================================================ */

function EditorialVideoPoster({
  media,
  altText,
}: {
  media: PublicCompositionMedia
  altText: string
}) {
  const dimensions =
    getMediaDimensions(media)

  if (!media.posterUrl) {
    return (
      <div
        className="
          flex aspect-video w-full
          items-center justify-center
          rounded-sm bg-black/10
          px-4 text-center text-xs
        "
      >
        Video
      </div>
    )
  }

  return (
    <EditorialPhotograph
      key={media.posterUrl}
      src={media.posterUrl}
      alt={altText}
      width={dimensions.width}
      height={dimensions.height}
    />
  )
}

/* ============================================================
 * ACTIVE EDITORIAL VIDEO PLAYER
 *
 * - Muted autoplay is used for editorial motion.
 * - Native controls allow playback and optional sound.
 * - Playback pauses when the reader is offscreen.
 * - Playback pauses when the browser tab is hidden.
 * - Reduced-motion users initiate playback manually.
 * - Inactive pages unmount the player entirely.
 *
 * No global autoplay preferences or soundtrack behavior
 * elsewhere in the platform are modified.
 * ============================================================ */

function EditorialVideoPlayer({
  media,
  altText,
  playbackAllowed,
  autoPlay,
}: {
  media: PublicCompositionMedia
  altText: string
  playbackAllowed: boolean
  autoPlay: boolean
}) {
  const videoRef =
    useRef<HTMLVideoElement | null>(null)

  const [failed, setFailed] =
    useState(false)

  const [retryCount, setRetryCount] =
    useState(0)

  const dimensions =
    getMediaDimensions(media)

  useEffect(() => {
    const video = videoRef.current

    if (!video || failed) {
      return
    }

    if (!playbackAllowed) {
      video.pause()
      return
    }

    if (autoPlay) {
      video.muted = true

      void video.play().catch(() => {
        // Browser autoplay restrictions do not prevent
        // readers from using the native play control.
      })
    }
  }, [
    playbackAllowed,
    autoPlay,
    failed,
    retryCount,
  ])

  useEffect(() => {
    const video = videoRef.current

    return () => {
      video?.pause()
    }
  }, [retryCount])

  if (failed) {
    return (
      <div className="space-y-3">
        <EditorialVideoPoster
          media={media}
          altText={altText}
        />

        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs opacity-70">
            Video playback is currently unavailable.
          </p>

          <button
            type="button"
            onClick={() => {
              setFailed(false)

              setRetryCount(
                (current) => current + 1,
              )
            }}
            className={`
              rounded-full border border-current/30
              px-3 py-2 text-xs font-medium
              transition hover:opacity-70
              ${FOCUS_CLASS}
            `}
          >
            Retry video
          </button>
        </div>
      </div>
    )
  }

  return (
    <figure className="m-0 w-full">
      <video
        key={retryCount}
        ref={videoRef}
        src={media.url}
        poster={media.posterUrl ?? undefined}
        width={dimensions.width}
        height={dimensions.height}
        muted
        playsInline
        controls
        preload="metadata"
        aria-label={altText}
        onError={() => setFailed(true)}
        onPlay={(event) => {
          if (!playbackAllowed) {
            event.currentTarget.pause()
          }
        }}
        className={`
          block h-auto max-h-[680px] w-full
          rounded-sm bg-black object-contain
          ${FOCUS_CLASS}
        `}
      />
    </figure>
  )
}

/* ============================================================
 * EDITORIAL MEDIA BLOCK
 * ============================================================ */

function EditorialMedia({
  media,
  altText,
  active,
  playbackAllowed,
  autoPlay,
}: {
  media: PublicCompositionMedia
  altText: string | null
  active: boolean
  playbackAllowed: boolean
  autoPlay: boolean
}) {
  const dimensions =
    getMediaDimensions(media)

  const accessibleDescription =
    altText?.trim() ||
    (
      media.type === 'video'
        ? 'Editorial video'
        : 'Editorial photograph'
    )

  if (media.type === 'image') {
    return (
      <EditorialPhotograph
        key={media.url}
        src={media.url}
        alt={accessibleDescription}
        width={dimensions.width}
        height={dimensions.height}
        eager={active}
      />
    )
  }

  if (media.type === 'video') {
    if (!active) {
      return (
        <EditorialVideoPoster
          media={media}
          altText={accessibleDescription}
        />
      )
    }

    return (
      <EditorialVideoPlayer
        key={media.id}
        media={media}
        altText={accessibleDescription}
        playbackAllowed={playbackAllowed}
        autoPlay={autoPlay}
      />
    )
  }

  return null
}

/* ============================================================
 * STRUCTURED EDITORIAL REFERENCES
 *
 * Venue links already contain signed Edition referrals
 * generated by the public composition service.
 *
 * Collection links already use their canonical public
 * destinations.
 *
 * Never construct a replacement referral in the browser.
 * ============================================================ */

function EditorialReference({
  reference,
  dark,
}: {
  reference: EditorialReferenceRecord
  dark: boolean
}) {
  if (
    !reference.href ||
    !reference.targetId
  ) {
    return null
  }

  const isVenue =
    reference.type === 'venue'

  const title =
    reference.title?.trim() ||
    (
      isVenue
        ? 'Explore venue'
        : 'Explore Collection'
    )

  return (
    <Link
      href={reference.href}
      prefetch={false}
      className={[
        'group block rounded-sm border p-4',
        'transition-colors sm:p-5',
        FOCUS_CLASS,

        dark
          ? 'border-white/25 bg-black/20 hover:border-white/60 hover:bg-black/35'
          : 'border-stone-400/60 bg-white/25 hover:border-[#70513b] hover:bg-white/60',
      ].join(' ')}
    >
      <span
        className={[
          'block text-[10px] font-semibold',
          'uppercase tracking-[0.17em]',

          dark
            ? 'text-[#e8c4a4]'
            : 'text-[#70513b]',
        ].join(' ')}
      >
        {isVenue
          ? 'Featured place'
          : 'Collection'}
      </span>

      <div className="mt-2 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h3
            className="
              break-words font-serif
              text-xl leading-tight sm:text-2xl
            "
          >
            {title}
          </h3>

          {reference.city && (
            <p className="mt-2 text-xs opacity-70">
              {reference.city}
            </p>
          )}
        </div>

        <span
          aria-hidden="true"
          className="
            shrink-0 text-xl opacity-70
            transition-transform
            group-hover:translate-x-0.5
            group-hover:-translate-y-0.5
            motion-reduce:transform-none
          "
        >
          ↗
        </span>
      </div>

      <span
        className="
          mt-4 block text-[10px] font-semibold
          uppercase tracking-[0.14em]
        "
      >
        {isVenue
          ? 'Explore this place'
          : 'View Collection'}
      </span>
    </Link>
  )
}

/* ============================================================
 * EDITORIAL CONTENT BLOCKS
 *
 * Published content is rendered from explicit supported
 * block types.
 *
 * All text is escaped by React. Arbitrary HTML is never
 * injected into the public reader.
 * ============================================================ */

function EditorialBlock({
  block,
  media,
  references,
  dark,
  active,
  playbackAllowed,
  autoPlay,
}: {
  block: EditorialBlockRecord
  media: PublicCompositionMedia | undefined
  references: EditorialReferenceRecord[]
  dark: boolean
  active: boolean
  playbackAllowed: boolean
  autoPlay: boolean
}) {
  switch (block.type) {
    case 'heading':
      if (!block.text?.trim()) {
        return null
      }

      return (
        <h2
          className="
            break-words font-serif
            text-[clamp(28px,5vw,46px)]
            leading-[1.08] tracking-[-0.035em]
          "
        >
          {block.text}
        </h2>
      )

    case 'subheading':
      if (!block.text?.trim()) {
        return null
      }

      return (
        <h3
          className="
            break-words font-serif
            text-[clamp(20px,3.5vw,29px)]
            leading-snug tracking-[-0.02em]
          "
        >
          {block.text}
        </h3>
      )

    case 'paragraph':
    case 'rich_text':
      if (!block.text?.trim()) {
        return null
      }

      return (
        <p
          className="
            whitespace-pre-wrap break-words
            font-serif text-[clamp(15px,2.6vw,19px)]
            leading-[1.85]
          "
        >
          {block.text}
        </p>
      )

    case 'caption':
      if (!block.text?.trim()) {
        return null
      }

      return (
        <p
          className={[
            'whitespace-pre-wrap break-words',
            'text-xs italic leading-relaxed',

            dark
              ? 'text-white/75'
              : 'text-stone-600',
          ].join(' ')}
        >
          {block.text}
        </p>
      )

    case 'quote':
      if (!block.text?.trim()) {
        return null
      }

      return (
        <blockquote
          className={[
            'my-2 border-l-2 pl-5 sm:pl-7',
            'whitespace-pre-wrap break-words',
            'font-serif text-[clamp(24px,4vw,37px)]',
            'italic leading-[1.4]',

            dark
              ? 'border-[#d2ab86]'
              : 'border-[#9d7757]',
          ].join(' ')}
        >
          {block.text}
        </blockquote>
      )

    case 'author_profile':
      return (
        <section className="space-y-4">
          {block.name?.trim() && (
            <h2
              className="
                break-words font-serif
                text-[clamp(25px,4vw,38px)]
                leading-tight tracking-[-0.025em]
              "
            >
              {block.name}
            </h2>
          )}

          {block.bio?.trim() && (
            <p
              className="
                whitespace-pre-wrap break-words
                font-serif
                text-[clamp(15px,2.6vw,18px)]
                leading-[1.85]
              "
            >
              {block.bio}
            </p>
          )}
        </section>
      )

    case 'image':
    case 'video':
      if (
        !media ||
        media.type !== block.type
      ) {
        return null
      }

      return (
        <EditorialMedia
          media={media}
          altText={block.altText}
          active={active}
          playbackAllowed={playbackAllowed}
          autoPlay={autoPlay}
        />
      )

    case 'venue_reference':
    case 'collection_reference': {
      const referenceType =
        block.type === 'venue_reference'
          ? 'venue'
          : 'collection'

      const matchingReferences =
        references.filter(
          (reference) =>
            reference.type === referenceType,
        )

      if (matchingReferences.length === 0) {
        return null
      }

      return (
        <div className="space-y-3">
          {matchingReferences.map(
            (reference) => (
              <EditorialReference
                key={reference.id}
                reference={reference}
                dark={dark}
              />
            ),
          )}
        </div>
      )
    }

    case 'divider':
      return (
        <hr
          className={[
            'my-5',

            dark
              ? 'border-white/25'
              : 'border-stone-400/70',
          ].join(' ')}
        />
      )

    default:
      // Unsupported content types fail closed rather than
      // rendering raw JSON or arbitrary markup.
      return null
  }
}

/* ============================================================
 * EDITORIAL PAGE
 *
 * Each page is an independent editorial surface.
 *
 * Page content scrolls vertically without preventing
 * horizontal navigation between editorial pages.
 *
 * Cover and page-background photography remain separate
 * from inline photographic and video content blocks.
 * ============================================================ */

function EditorialPage({
  page,
  composition,
  blocks,
  references,
  placements,
  mediaById,
  active,
  playbackAllowed,
  reducedMotion,
}: {
  page: EditorialPageRecord

  composition: PublicComposition

  blocks: EditorialBlockRecord[]

  references: EditorialReferenceRecord[]

  placements: EditorialMediaPlacement[]

  mediaById: Map<string, PublicCompositionMedia>

  active: boolean

  playbackAllowed: boolean

  reducedMotion: boolean
}) {
  const isCover =
    page.type === 'cover'

  const pageBackgroundPlacement =
    placements.find(
      (placement) =>
        placement.role === 'page_background' &&
        placement.pageId === page.id,
    )

  const coverPlacement =
    isCover
      ? placements.find(
          (placement) =>
            placement.role === 'cover',
        )
      : undefined

  const backgroundPlacement =
    pageBackgroundPlacement ??
    coverPlacement

  const backgroundCandidate =
    backgroundPlacement
      ? mediaById.get(
          backgroundPlacement.assetId,
        )
      : undefined

  const backgroundMedia =
    backgroundCandidate?.type === 'image'
      ? backgroundCandidate
      : undefined

  const dark =
    isCover ||
    Boolean(backgroundMedia)

  const pageBlocks = blocks

  const pageReferences =
    references.filter(
      (reference) =>
        reference.pageId === page.id &&
        reference.blockId === null,
    )

  // Only the first eligible video on a page autoplays.
  // Additional clips remain manually playable.
  const firstVideoBlockId =
    pageBlocks.find((block) => {
      if (block.type !== 'video') {
        return false
      }

      const placement = placements.find(
        (item) =>
          item.role === 'block' &&
          item.pageId === page.id &&
          item.blockId === block.id,
      )

      return (
        placement !== undefined &&
        mediaById.get(placement.assetId)?.type ===
          'video'
      )
    })?.id

  return (
    <article
      className={[
        'relative isolate h-full w-full overflow-hidden',

        dark
          ? 'bg-[#132638] text-[#f6f0e7]'
          : 'bg-[#f1eee6] text-[#282721]',
      ].join(' ')}
    >
      {backgroundMedia && (
        <EditorialBackground
          key={backgroundMedia.id}
          media={backgroundMedia}
          eager={active}
        />
      )}

      {dark && (
        <div
          aria-hidden="true"
          className={[
            'pointer-events-none absolute inset-0',

            backgroundMedia
              ? 'bg-gradient-to-b from-black/65 via-black/60 to-black/85'
              : 'bg-[radial-gradient(ellipse_at_75%_15%,#405b70_0%,#182e42_45%,#0b1927_100%)]',
          ].join(' ')}
        />
      )}

      <div
        tabIndex={0}
        data-roam-editorial-page-scroll="true"
        aria-label={`${formatPageType(page.type)} page content`}
        className={`
          relative z-10 h-full min-h-0
          overflow-y-auto overscroll-y-contain
          px-6 py-8 sm:px-10 sm:py-11
          md:px-12 md:py-14
          [scrollbar-width:thin]
          focus-visible:outline-none
          focus-visible:ring-2
          focus-visible:ring-inset
          focus-visible:ring-[#c68b67]
        `}
      >
        {isCover && (
          <header
            className="
              mb-9 border-b border-white/25
              pb-8 sm:mb-11 sm:pb-10
            "
          >
            <p
              className="
                mb-9 font-serif text-3xl
                tracking-[0.22em] text-[#f6f0e7]
                sm:text-4xl
              "
            >
              ROAM
            </p>

            {composition.city && (
              <p
                className="
                  mb-5 text-[10px] font-semibold
                  uppercase tracking-[0.2em]
                  text-[#e8c4a4]
                "
              >
                {composition.city}
              </p>
            )}

            <h1
              className="
                break-words font-serif
                text-[clamp(37px,7vw,68px)]
                leading-[1.02] tracking-[-0.045em]
              "
            >
              {composition.title}
            </h1>

            {composition.subtitle && (
              <p
                className="
                  mt-5 whitespace-pre-wrap
                  break-words font-serif
                  text-[clamp(18px,3vw,25px)]
                  italic leading-relaxed
                  text-white/85
                "
              >
                {composition.subtitle}
              </p>
            )}
          </header>
        )}

        <div className="space-y-6 sm:space-y-8">
          {pageBlocks.map((block) => {
            const mediaPlacement =
              placements.find(
                (placement) =>
                  placement.role === 'block' &&
                  placement.pageId === page.id &&
                  placement.blockId === block.id,
              )

            const media =
              mediaPlacement
                ? mediaById.get(
                    mediaPlacement.assetId,
                  )
                : undefined

            const blockReferences =
              references.filter(
                (reference) =>
                  reference.pageId === page.id &&
                  reference.blockId === block.id,
              )

            return (
              <EditorialBlock
                key={block.id}
                block={block}
                media={media}
                references={blockReferences}
                dark={dark}
                active={active}
                playbackAllowed={playbackAllowed}
                autoPlay={
                  playbackAllowed &&
                  !reducedMotion &&
                  block.id === firstVideoBlockId
                }
              />
            )
          })}

          {pageReferences.length > 0 && (
            <div className="space-y-3">
              {pageReferences.map((reference) => (
                <EditorialReference
                  key={reference.id}
                  reference={reference}
                  dark={dark}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

/* ============================================================
 * PUBLIC COMPOSABLE EDITION READER
 * ============================================================ */

export default function RoamComposableEditionReader({
  editionId,
  composition,
}: Props) {
  const carouselRef =
    useRef<HTMLDivElement | null>(null)

  const activeIndexRef =
    useRef(0)

  const [activeIndex, setActiveIndex] =
    useState(0)

  const [readerVisible, setReaderVisible] =
    useState(false)

  const pageSelectId =
    useId()

  const reducedMotion =
    useSyncExternalStore(
      subscribeReducedMotion,
      getReducedMotion,
      getServerReducedMotion,
    )

  const documentVisible =
    useSyncExternalStore(
      subscribeDocumentVisibility,
      getDocumentVisibility,
      getServerDocumentVisibility,
    )

  /* ========================================================
   * PUBLISHED CONTENT ORDER
   *
   * Sorting is performed on copied arrays.
   *
   * The published composition supplied to this component
   * is never modified.
   * ====================================================== */

  const pages = useMemo(
    () =>
      [...composition.pages].sort(
        (a, b) =>
          a.position - b.position ||
          a.id.localeCompare(b.id),
      ),
    [composition.pages],
  )

  const blocksByPage = useMemo(() => {
    const result = new Map<
      string,
      EditorialBlockRecord[]
    >()

    for (const block of composition.blocks) {
      const existing =
        result.get(block.pageId) ?? []

      existing.push(block)

      result.set(
        block.pageId,
        existing,
      )
    }

    for (const blocks of result.values()) {
      blocks.sort(
        (a, b) =>
          a.position - b.position ||
          a.id.localeCompare(b.id),
      )
    }

    return result
  }, [composition.blocks])

  const mediaById = useMemo(
    () =>
      new Map(
        composition.media.map(
          (media) => [
            media.id,
            media,
          ],
        ),
      ),
    [composition.media],
  )

  const pageCount =
    pages.length

  const currentPage =
    pages[activeIndex] ?? pages[0]

  /* ========================================================
   * READER VISIBILITY
   *
   * Restrict automatic video playback to visible readers.
   *
   * Opening a different tab, scrolling to the Community's
   * Edition or moving away from the reader pauses motion.
   * ====================================================== */

  useEffect(() => {
    const carousel = carouselRef.current

    if (!carousel) {
      return
    }

    if (
      typeof IntersectionObserver === 'undefined'
    ) {
      const frame = window.requestAnimationFrame(
        () => setReaderVisible(true),
      )

      return () => {
        window.cancelAnimationFrame(frame)
      }
    }

    const observer =
      new IntersectionObserver(
        ([entry]) => {
          setReaderVisible(
            Boolean(
              entry?.isIntersecting &&
              entry.intersectionRatio >= 0.35,
            ),
          )
        },
        {
          threshold: [0, 0.35, 1],
        },
      )

    observer.observe(carousel)

    return () => {
      observer.disconnect()
    }
  }, [])

  /* ========================================================
   * PAGE NAVIGATION
   *
   * Native horizontal scrolling supports touch swipes
   * and desktop trackpad gestures.
   *
   * Explicit navigation uses the same scroll container
   * rather than maintaining a separate slide mechanism.
   * ====================================================== */

  const goToPage = useCallback(
    (requestedIndex: number) => {
      const carousel =
        carouselRef.current

      if (
        !carousel ||
        pageCount === 0
      ) {
        return
      }

      const targetIndex =
        Math.max(
          0,
          Math.min(
            requestedIndex,
            pageCount - 1,
          ),
        )

      carousel.scrollTo({
        left:
          targetIndex * carousel.clientWidth,

        behavior:
          reducedMotion
            ? 'auto'
            : 'smooth',
      })
    },
    [pageCount, reducedMotion],
  )

  /* ========================================================
   * READING POSITION RESTORATION
   *
   * Persist logical page keys rather than physical
   * revision-specific page IDs.
   *
   * This allows unchanged pages to retain their reading
   * position across subsequent published revisions.
   *
   * Existing legacy-reader session storage is unaffected.
   * ====================================================== */

  useEffect(() => {
    const carousel =
      carouselRef.current

    if (
      !carousel ||
      pages.length === 0
    ) {
      return
    }

    let scrollFrame = 0

    let restorationFrame = 0

    let restored = false

    let previousWidth =
      carousel.clientWidth

    function synchronizePage() {
      scrollFrame = 0

      if (
        !restored ||
        !carousel ||
        carousel.clientWidth === 0
      ) {
        return
      }

      const nextIndex = Math.max(
        0,
        Math.min(
          pages.length - 1,

          Math.round(
            carousel.scrollLeft /
              carousel.clientWidth,
          ),
        ),
      )

      if (
        activeIndexRef.current === nextIndex
      ) {
        return
      }

      // Prevent keyboard focus from becoming trapped
      // inside a page which is about to become inactive.
      const focusedElement =
        document.activeElement

      if (
        focusedElement instanceof HTMLElement &&
        carousel.contains(focusedElement)
      ) {
        const focusedPage =
          focusedElement.closest(
            '[data-roam-editorial-page]',
          )

        const nextPageElement =
          carousel.children.item(nextIndex)

        if (
          focusedPage &&
          focusedPage !== nextPageElement
        ) {
          carousel.focus({
            preventScroll: true,
          })
        }
      }

      activeIndexRef.current =
        nextIndex

      setActiveIndex(nextIndex)

      const nextPage =
        pages[nextIndex]

      if (nextPage) {
        savePageKey(
          editionId,
          nextPage.pageKey,
        )
      }
    }

    function handleScroll() {
      if (scrollFrame !== 0) {
        return
      }

      scrollFrame =
        window.requestAnimationFrame(
          synchronizePage,
        )
    }

    function restoreReadingPosition() {
      restorationFrame = 0

      if (!carousel) {
        return
      }

      const savedPageKey =
        readSavedPageKey(editionId)

      const savedIndex =
        savedPageKey
          ? pages.findIndex(
              (page) =>
                page.pageKey === savedPageKey,
            )
          : -1

      const initialIndex =
        savedIndex >= 0
          ? savedIndex
          : 0

      activeIndexRef.current =
        initialIndex

      carousel.scrollTo({
        left:
          initialIndex *
          carousel.clientWidth,

        behavior: 'auto',
      })

      setActiveIndex(initialIndex)

      previousWidth =
        carousel.clientWidth

      restored = true
    }

    restorationFrame =
      window.requestAnimationFrame(
        restoreReadingPosition,
      )

    carousel.addEventListener(
      'scroll',
      handleScroll,
      {
        passive: true,
      },
    )

    /* ======================================================
     * RESPONSIVE ALIGNMENT
     *
     * Keep the current page aligned following an
     * orientation change or responsive layout resize.
     * ==================================================== */

    function realignCurrentPage() {
      if (
        !restored ||
        !carousel
      ) {
        return
      }

      const nextWidth =
        carousel.clientWidth

      if (
        nextWidth === 0 ||
        nextWidth === previousWidth
      ) {
        return
      }

      previousWidth =
        nextWidth

      carousel.scrollTo({
        left:
          activeIndexRef.current *
          nextWidth,

        behavior: 'auto',
      })
    }

    let resizeObserver:
      ResizeObserver | undefined

    if (
      typeof ResizeObserver !== 'undefined'
    ) {
      resizeObserver =
        new ResizeObserver(
          realignCurrentPage,
        )

      resizeObserver.observe(carousel)
    } else {
      window.addEventListener(
        'resize',
        realignCurrentPage,
      )
    }

    return () => {
      if (scrollFrame !== 0) {
        window.cancelAnimationFrame(
          scrollFrame,
        )
      }

      if (restorationFrame !== 0) {
        window.cancelAnimationFrame(
          restorationFrame,
        )
      }

      carousel.removeEventListener(
        'scroll',
        handleScroll,
      )

      resizeObserver?.disconnect()

      window.removeEventListener(
        'resize',
        realignCurrentPage,
      )
    }
  }, [editionId, pages])

  /* ========================================================
   * KEYBOARD NAVIGATION
   *
   * Navigation is local to the reader.
   *
   * Do not intercept keyboard commands belonging to
   * native video controls, links, buttons or inputs.
   * ====================================================== */

  function handleReaderKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
  ) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return
    }

    if (
      event.target instanceof Element &&
      event.target.closest(
        'a, button, input, textarea, select, video, [contenteditable="true"]',
      )
    ) {
      return
    }

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault()

        goToPage(
          activeIndexRef.current - 1,
        )

        break

      case 'ArrowRight':
        event.preventDefault()

        goToPage(
          activeIndexRef.current + 1,
        )

        break

      case 'Home':
        // Preserve normal vertical Home behavior when
        // the reader's internal writing region is focused.
        if (
          event.target !== event.currentTarget
        ) {
          return
        }

        event.preventDefault()

        goToPage(0)

        break

      case 'End':
        if (
          event.target !== event.currentTarget
        ) {
          return
        }

        event.preventDefault()

        goToPage(pageCount - 1)

        break

      default:
        break
    }
  }

  /* ========================================================
   * PUBLIC READER RENDER
   * ====================================================== */

  if (pageCount === 0) {
    return null
  }

  const progress =
    ((activeIndex + 1) / pageCount) * 100

  return (
    <section
      aria-label={`${composition.title} interactive editorial`}
      className="mx-auto w-full min-w-0 max-w-[680px]"
    >
      {/* ==================================================
          EDITORIAL PAGE CAROUSEL
      ================================================== */}

      <div
        ref={carouselRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${composition.title} pages`}
        tabIndex={0}
        onKeyDown={handleReaderKeyDown}
        className="
          relative flex w-full
          snap-x snap-mandatory
          overflow-x-auto overflow-y-hidden
          overscroll-x-contain
          rounded-sm border border-white/10
          bg-[#102337]
          shadow-[0_24px_70px_rgba(0,0,0,0.35)]
          [scrollbar-width:none]
          [&::-webkit-scrollbar]:hidden
          focus-visible:outline
          focus-visible:outline-2
          focus-visible:outline-offset-4
          focus-visible:outline-[#d2ab86]
        "
      >
        {pages.map((page, index) => {
          const active =
            index === activeIndex

          const playbackAllowed =
            active &&
            readerVisible &&
            documentVisible

          return (
            <div
              key={page.id}
              role="group"
              aria-roledescription="page"
              aria-label={
                `Page ${index + 1} of ${pageCount}: ` +
                formatPageType(page.type)
              }
              aria-hidden={!active}
              inert={!active}
              data-roam-editorial-page={page.pageKey}
              className="
                relative
                h-[clamp(420px,72svh,760px)]
                w-full min-w-0 shrink-0
                snap-start snap-always overflow-hidden
              "
            >
              <EditorialPage
                page={page}
                composition={composition}
                blocks={
                  blocksByPage.get(page.id) ?? []
                }
                references={composition.references}
                placements={composition.placements}
                mediaById={mediaById}
                active={active}
                playbackAllowed={playbackAllowed}
                reducedMotion={reducedMotion}
              />
            </div>
          )
        })}
      </div>

      {/* ==================================================
          EDITORIAL READING PROGRESS
      ================================================== */}

      <div className="mt-5 space-y-4">
        <div className="flex items-center gap-4">
          <div
            role="progressbar"
            aria-label="Editorial reading progress"
            aria-valuemin={0}
            aria-valuemax={pageCount}
            aria-valuenow={activeIndex + 1}
            className="
              h-[2px] min-w-0 flex-1
              overflow-hidden rounded-full
              bg-white/15
            "
          >
            <div
              style={{
                width: `${progress}%`,
              }}
              className="
                h-full rounded-full bg-[#d2ab86]
                transition-[width] duration-300
                motion-reduce:transition-none
              "
            />
          </div>

          <p
            aria-live="polite"
            aria-atomic="true"
            className="
              shrink-0 text-[11px] font-medium
              tabular-nums tracking-[0.12em]
              text-[#c0c7cd]
            "
          >
            {String(activeIndex + 1).padStart(2, '0')}
            {' / '}
            {String(pageCount).padStart(2, '0')}
          </p>
        </div>

        {/* ================================================
            EDITORIAL PAGE NAVIGATION
        ================================================ */}

        <nav
          aria-label="Editorial page navigation"
          className="
            flex items-center
            justify-between gap-3
          "
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor={pageSelectId}
              className="
                mb-1.5 block text-[10px]
                font-semibold uppercase
                tracking-[0.16em]
                text-[#9da9b4]
              "
            >
              Go to page
            </label>

            <select
              id={pageSelectId}
              value={activeIndex}
              onChange={(event) => {
                const index =
                  Number(event.target.value)

                if (
                  Number.isInteger(index)
                ) {
                  goToPage(index)
                }
              }}
              className={`
                block min-h-11 w-full
                max-w-[250px] rounded-lg
                border border-white/15
                bg-[#122236] px-3 py-2
                text-sm capitalize text-[#e4e1db]
                ${FOCUS_CLASS}
              `}
            >
              {pages.map((page, index) => (
                <option
                  key={page.pageKey}
                  value={index}
                  className="capitalize"
                >
                  {index + 1}.
                  {' '}
                  {formatPageType(page.type)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={activeIndex === 0}
              aria-label="Previous editorial page"
              onClick={() =>
                goToPage(
                  activeIndexRef.current - 1,
                )
              }
              className={NAVIGATION_BUTTON_CLASS}
            >
              <span aria-hidden="true">
                ←
              </span>
            </button>

            <button
              type="button"
              disabled={
                activeIndex >= pageCount - 1
              }
              aria-label="Next editorial page"
              onClick={() =>
                goToPage(
                  activeIndexRef.current + 1,
                )
              }
              className={NAVIGATION_BUTTON_CLASS}
            >
              <span aria-hidden="true">
                →
              </span>
            </button>
          </div>
        </nav>

        {pageCount > 1 && (
          <div
            className="
              flex flex-wrap items-center
              justify-between gap-2
              text-[10px] font-medium
              uppercase tracking-[0.14em]
              text-[#9da9b4]
            "
          >
            <p>
              <span className="sm:hidden">
                Swipe to turn the page
              </span>

              <span className="hidden sm:inline">
                Scroll or use arrows to turn the page
              </span>
            </p>

            {currentPage && (
              <span className="text-[#d2ab86]">
                {formatPageType(currentPage.type)}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  )
}