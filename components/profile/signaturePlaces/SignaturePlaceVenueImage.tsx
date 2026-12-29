'use client'

import {
  useState,
} from 'react'

import {
  MapPin,
} from 'lucide-react'

import {
  resolveSignaturePlaceCoverSrc,
} from '@/lib/profile/signaturePlaces/presentation'

/* =========================================================
 * Component contract
 * ======================================================= */

type Props = {
  cover: string | null | undefined

  className?: string

  loading?: 'lazy' | 'eager'
}

/* =========================================================
 * Shared signature place imagery
 * ======================================================= */

export default function SignaturePlaceVenueImage({
  cover,
  className = '',
  loading = 'lazy',
}: Props) {
  const src =
    resolveSignaturePlaceCoverSrc(
      cover
    )

  const [
    failedSrc,
    setFailedSrc,
  ] = useState<string | null>(
    null
  )

  const showImage =
    src !== null &&
    failedSrc !== src

  return (
    <div
      className={[
        'relative min-w-0 overflow-hidden bg-[#20262e]',

        className,
      ].join(' ')}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-white/[0.055] to-transparent"
      >
        <MapPin
          className="h-5 w-5 text-white/25"
        />
      </div>

      {showImage ? (
        <img
          src={src}
          alt=""
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            setFailedSrc(src)
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : null}
    </div>
  )
}