import Link from 'next/link'

import SignaturePlaceVenueImage from './SignaturePlaceVenueImage'

import {
  SIGNATURE_PLACES_TITLE,
  getSignaturePlacePromptLabel,
} from '@/lib/profile/signaturePlaces/constants'

import {
  formatSignaturePlaceCity,
} from '@/lib/profile/signaturePlaces/presentation'

import type {
  PublicSignaturePlace,
} from '@/lib/profile/signaturePlaces/types'

type PublicSignaturePlacesProps = {
  places: PublicSignaturePlace[]
}

export default function PublicSignaturePlaces({
  places,
}: PublicSignaturePlacesProps) {
  if (places.length === 0) {
    return null
  }

  return (
    <section
      id="signature-places"
      aria-labelledby="signature-places-title"
      className="mt-9 w-full min-w-0 scroll-mt-32 sm:mt-12"
    >
      <h2
        id="signature-places-title"
        className="flex min-w-0 items-center gap-2"
    >
        <span
            aria-hidden="true"
            className="h-px w-5 shrink-0 bg-cyan-300/70"
        />

        <span className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300">
            {SIGNATURE_PLACES_TITLE}
        </span>
    </h2>

      <ul className="mt-5 grid min-w-0 grid-cols-2 gap-x-3 gap-y-6 sm:mt-6 sm:grid-cols-4 sm:gap-x-4">
        {places.map((place) => {
          const { venue } = place

          const promptLabel =
            getSignaturePlacePromptLabel(
              place.promptKey
            )

          const cityLabel =
            formatSignaturePlaceCity({
              city: venue.city,
              canonicalCity:
                venue.canonicalCity,
            })

          return (
            <li
              key={place.venueId}
              className="min-w-0"
            >
              <Link
                href={venue.profileHref}
                className="group block h-full min-w-0 rounded-[14px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86]"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[14px] bg-white/[0.045] ring-1 ring-white/[0.08] sm:aspect-[3/4] sm:rounded-[18px]">
                  <SignaturePlaceVenueImage
                    cover={venue.cover}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.035] motion-reduce:transform-none motion-reduce:transition-none"
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent"
                  />

                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/35 text-sm text-white backdrop-blur-md"
                  >
                    ↗
                  </span>
                </div>

                <div className="min-w-0 px-0.5 pt-3">
                  <p className="break-words text-[11px] font-medium leading-[1.45] text-[#d2ab86] sm:text-xs">
                    {promptLabel}
                  </p>

                  <h3 className="mt-1.5 break-words text-[15px] font-semibold leading-snug tracking-tight text-[#f5f3ef] transition-colors group-hover:text-[#e1bd99] sm:text-base">
                    {venue.name}
                  </h3>

                  {cityLabel ? (
                    <p className="mt-1 break-words text-xs leading-5 text-[#a8a39d]">
                      {cityLabel}
                    </p>
                  ) : null}
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}