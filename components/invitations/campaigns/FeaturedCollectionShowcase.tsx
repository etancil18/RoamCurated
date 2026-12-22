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

  // ==========================================================
  // FEATURED COLLECTION — PUBLIC INVITATION REFINEMENT
  //
  // A compact, read-only example of an existing Collection.
  //
  // Presentation complements the simplified public invitation:
  //
  // - Restrained editorial hierarchy
  // - Balanced cover imagery and Collection identity
  // - Consistent venue preview proportions
  // - Responsive spacing and typography
  // - No redundant promotional messaging
  // - No additional navigation or interactive controls
  //
  // Public eligibility, data contracts, creator attribution,
  // image resolution, preview limits and item ordering remain
  // entirely unchanged.
  // ==========================================================

  return (
    <section
      aria-label="Featured Collection example"
      className="min-w-0 overflow-hidden rounded-[20px] border border-white/[0.09] bg-[#15171a] p-4 text-[#f5f3ef] sm:p-6 lg:p-7"
    >
      <div
        className={
          previewPlaces.length > 0
            ? 'grid min-w-0 items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-center lg:gap-8'
            : 'min-w-0'
        }
      >
        {/* Collection identity */}

        <div className="min-w-0">
          <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#d2ab86]">
            Collection example
          </p>

          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            {coverImageUrl && (
              <div className="relative h-[100px] w-[82px] shrink-0 overflow-hidden rounded-xl bg-[#25272a] sm:h-[120px] sm:w-[104px]">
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
                className="line-clamp-2 break-words font-serif text-[clamp(1.45rem,3vw,2rem)] font-normal leading-[1.12] tracking-[-0.04em] text-[#f5f3ef]"
              >
                {collection.title}
              </h2>

              {metadata && (
                <p className="mt-2 break-words text-xs leading-5 text-[#b9b4ac] sm:text-[13px]">
                  {metadata}
                </p>
              )}

              {/* Existing creator attribution */}

              <div className="mt-3 flex min-w-0 items-center gap-2">
                {collection.creator.avatarUrl && (
                  <img
                    src={collection.creator.avatarUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 shrink-0 rounded-full border border-white/15 bg-[#25272a] object-cover"
                  />
                )}

                <p className="min-w-0 break-words text-xs leading-5 text-[#b9b4ac]">
                  By{' '}
                  <span className="font-medium text-[#eeeae4]">
                    {creatorName}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {collection.description?.trim() && (
            <p className="mt-4 line-clamp-2 break-words text-[13px] leading-[1.7] text-[#c9c4bc] sm:text-sm sm:leading-6">
              {collection.description.trim()}
            </p>
          )}
        </div>

        {/* Existing Collection venue previews */}

        {previewPlaces.length > 0 && (
          <div className="min-w-0 border-t border-white/[0.08] pt-5 sm:pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <h3 className="sr-only">
              Places from this Collection
            </h3>

            <ul
              className={`grid min-w-0 gap-2.5 sm:gap-3 ${placesGridClass}`}
            >
              {previewPlaces.map((place) => (
                <li
                  key={place.id}
                  className="min-w-0"
                >
                  {place.imageUrl ? (
                    <>
                      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-[#25272a]">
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
                        className="mt-2 line-clamp-2 break-words text-[11px] font-medium leading-[1.45] text-[#e5e1db] sm:text-xs sm:leading-[1.5]"
                      >
                        {place.title}
                      </p>
                    </>
                  ) : (
                    <div className="flex aspect-[4/3] min-w-0 items-center justify-center overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 text-center sm:px-3">
                      <p
                        title={place.title}
                        className="min-w-0 line-clamp-3 break-words text-[11px] font-medium leading-[1.45] text-[#e5e1db] sm:text-xs sm:leading-[1.5]"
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