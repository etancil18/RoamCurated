import 'server-only'

import {
  normalizeCityKey,
  SUPPORTED_CITIES,
} from '@/lib/cities/normalizeCity'

import {
  INVITATION_CAMPAIGN_LIMITS,
} from '@/lib/invitation-campaigns/constants'

import type {
  InvitationCampaignFeaturedCollectionPreview,
} from '@/lib/invitation-campaigns/types'

type Props = {
  collection:
    | InvitationCampaignFeaturedCollectionPreview
    | null
}

function getCityLabel(
  city: string | null
): string | null {
  const value =
    city?.trim()

  if (!value) {
    return null
  }

  const normalized =
    normalizeCityKey(value)

  return (
    SUPPORTED_CITIES.find(
      (candidate) =>
        candidate.value === normalized
    )?.label ?? value
  )
}

export default function FeaturedCollectionShowcase({
  collection,
}: Props) {
  // The resolver establishes public eligibility.
  // An unavailable showcase must not interrupt the invitation.
  if (!collection) {
    return null
  }

  const places =
    collection.items.slice(
      0,
      INVITATION_CAMPAIGN_LIMITS.featuredCollectionPreviewItems
    )

  const coverImageUrl =
    collection.coverImageUrl ??
    places.find(
      (place) => Boolean(place.imageUrl)
    )?.imageUrl ??
    null

  const creatorName =
    collection.creator.displayName?.trim() ||
    `@${collection.creator.username}`

  const city =
    getCityLabel(collection.city)

  const category =
    collection.category?.trim() || null

  const metadata =
    [city, category]
      .filter(Boolean)
      .join(' · ')

  // Keep the invitation focused on the recipient, not the example.
  // Preserve the configured preview limit and original item order.
  const previewPlaces =
    places.slice(0, 3)

  const placesGridClass =
    previewPlaces.length === 1
      ? 'grid-cols-1 max-w-[10rem]'
      : previewPlaces.length === 2
        ? 'grid-cols-2 max-w-[21rem]'
        : 'grid-cols-3'

  return (
    <section
      aria-label="Featured Collection example"
      className="min-w-0 rounded-2xl border border-white/10 bg-[#15171a] p-3.5 text-[#f5f3ef] sm:p-5"
    >
      <div
        className={
          previewPlaces.length > 0
            ? 'grid min-w-0 gap-3.5 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:items-center lg:gap-6'
            : 'min-w-0'
        }
      >
        <div className="min-w-0">
          <p className="mb-2.5 text-[10px] font-medium uppercase tracking-[0.16em] text-[#d2ab86]">
            A Collection in practice
          </p>

          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            {coverImageUrl && (
              <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-[#25272a] sm:h-24 sm:w-24">
                <img
                  src={coverImageUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <h2
                title={collection.title}
                className="line-clamp-2 break-words font-serif text-[clamp(1.25rem,3vw,1.65rem)] font-normal leading-[1.12] tracking-[-0.035em]"
              >
                {collection.title}
              </h2>

              {metadata && (
                <p className="mt-1 break-words text-xs leading-4 text-[#b9b4ac]">
                  {metadata}
                </p>
              )}

              <div className="mt-2 flex min-w-0 items-center gap-1.5">
                {collection.creator.avatarUrl && (
                  <img
                    src={collection.creator.avatarUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 shrink-0 rounded-full border border-white/15 bg-[#25272a] object-cover"
                  />
                )}

                <p className="min-w-0 break-words text-xs leading-4 text-[#b9b4ac]">
                  By{' '}
                  <span className="font-medium text-[#eeeae4]">
                    {creatorName}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {collection.description?.trim() && (
            <p className="mt-2.5 line-clamp-2 break-words text-xs leading-[1.125rem] text-[#c9c4bc] sm:text-sm sm:leading-5">
              {collection.description.trim()}
            </p>
          )}
        </div>

        {previewPlaces.length > 0 && (
          <div className="min-w-0 border-t border-white/10 pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <h3 className="sr-only">
              Places from this Collection
            </h3>

            <ul
              className={`grid min-w-0 gap-2 sm:gap-2.5 ${placesGridClass}`}
            >
              {previewPlaces.map((place) => (
                <li
                  key={place.id}
                  className="min-w-0"
                >
                  {place.imageUrl ? (
                    <>
                      <div className="relative h-[3.75rem] overflow-hidden rounded-md bg-[#25272a] sm:h-20">
                        <img
                          src={place.imageUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      </div>

                      <p
                        title={place.title}
                        className="mt-1.5 line-clamp-2 break-words text-[11px] font-medium leading-4 text-[#e5e1db] sm:text-xs"
                      >
                        {place.title}
                      </p>
                    </>
                  ) : (
                    <div className="flex min-h-[3.75rem] items-center rounded-md border border-white/10 bg-white/[0.035] p-2 sm:min-h-20">
                      <p
                        title={place.title}
                        className="min-w-0 line-clamp-3 break-words text-[11px] font-medium leading-4 text-[#e5e1db] sm:text-xs"
                      >
                        {place.title}
                      </p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}