import 'server-only'

import { z } from 'zod'

import { supabaseAdmin } from '@/lib/supabase/admin'

import {
  createEditionReferral,
} from '@/lib/editorial/editionReferral.server'

const UUID = z.string().uuid()

const snapshotSchema = z.object({

  revisionId: UUID,

  title: z.string(),
  subtitle: z.string().nullable(),
  description: z.string().nullable(),
  city: z.string().nullable(),
  themeKey: z.string().nullable(),

  pages: z.array(
    z.object({
      id: UUID,
      pageKey: UUID,
      position: z.number().int().nonnegative(),
      type: z.string(),
      layout: z.string(),
    }),
  ),

  blocks: z.array(
    z.object({
      id: UUID,
      pageId: UUID,
      position: z.number().int().nonnegative(),
      type: z.string(),
      text: z.string().nullable(),
      name: z.string().nullable(),
      bio: z.string().nullable(),
      altText: z.string().nullable(),
    }),
  ),

  media: z.array(
    z.object({
      id: UUID,
      type: z.enum(['image', 'video']),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }),
  ),

  placements: z.array(
    z.object({
      assetId: UUID,
      pageId: UUID.nullable(),
      blockId: UUID.nullable(),
      role: z.enum([
        'cover',
        'page_background',
        'block',
      ]),
    }),
  ),

  references: z.array(
    z.object({
      id: UUID,
      pageId: UUID,
      blockId: UUID.nullable(),
      type: z.enum([
        'venue',
        'collection',
      ]),
      targetId: UUID,
      title: z.string().nullable(),
      city: z.string().nullable(),
      venueCover: z.string().nullable(),
      venueDescription: z.string().nullable(),
      username: z.string().nullable(),
      slug: z.string().nullable(),
    }),
  ),

})

type PublishedSnapshot =
  z.infer<typeof snapshotSchema>

export type PublicCompositionMedia =
  PublishedSnapshot['media'][number] & {
    url: string
    posterUrl: string | null
  }

export type PublicCompositionReference =
  PublishedSnapshot['references'][number] & {
    href: string
  }

export type PublicCompositionBlock =
  PublishedSnapshot['blocks'][number]

export type PublicCompositionPage =
  PublishedSnapshot['pages'][number]

export type PublicComposition =
  Omit<
    PublishedSnapshot,
    'media' | 'references'
  > & {
    media: PublicCompositionMedia[]
    references: PublicCompositionReference[]
    coverImageUrl: string | null
  }

// ============================================================
// CURRENTLY PUBLISHED COMPOSITION
// ============================================================

export async function loadPublicCompositionSnapshot(
  editionId: string,
  summaryOnly = false,
): Promise<PublishedSnapshot | null> {

  if (!UUID.safeParse(editionId).success) {
    return null
  }

  const { data, error } = await supabaseAdmin.rpc(
    'roam_editorial_get_public_composition',
    {
      p_edition_id: editionId,
      p_summary_only: summaryOnly,
    },
  )

  if (error) {
    throw error
  }

  if (data === null) {
    return null
  }

  return snapshotSchema.parse(data)
}

// ============================================================
// PUBLIC MEDIA DELIVERY URL
// ============================================================

function buildMediaUrl(
  editionId: string,
  assetId: string,
) {
  return `/api/editions/${encodeURIComponent(
    editionId,
  )}/composition/media/${encodeURIComponent(
    assetId,
  )}`
}

// ============================================================
// PUBLIC EDITORIAL READ MODEL
// ============================================================

export async function getPublicComposition(
  editionId: string,
  summaryOnly = false,
): Promise<PublicComposition | null> {

  const snapshot =
    await loadPublicCompositionSnapshot(
      editionId,
      summaryOnly,
    )

  if (!snapshot) {
    return null
  }

  const media: PublicCompositionMedia[] =
    snapshot.media.map((asset) => {

      const url =
        buildMediaUrl(
          editionId,
          asset.id,
        )

      return {
        ...asset,
        url,
        posterUrl:
          asset.type === 'video'
            ? `${url}?kind=poster`
            : null,
      }

    })

  const references: PublicCompositionReference[] =
    snapshot.references.flatMap((reference) => {

      if (reference.type === 'venue') {

        const referral =
          createEditionReferral({
            editionId,
            venueId: reference.targetId,
          })

        const query = new URLSearchParams({
          edition_ref: referral,
        })

        return [{
          ...reference,
          href:
            `/venue-profile/${encodeURIComponent(
              reference.targetId,
            )}?${query.toString()}`,
        }]

      }

      if (
        !reference.username ||
        !reference.slug
      ) {
        return []
      }

      return [{
        ...reference,
        href:
          `/u/${encodeURIComponent(
            reference.username,
          )}/collections/${encodeURIComponent(
            reference.slug,
          )}`,
      }]

    })

  const coverAssetId =
    snapshot.placements.find(
      (placement) =>
        placement.role === 'cover',
    )?.assetId

  const coverImageUrl =
    media.find(
      (asset) =>
        asset.id === coverAssetId &&
        asset.type === 'image',
    )?.url ?? null

  return {
    ...snapshot,
    media,
    references,
    coverImageUrl,
  }

}