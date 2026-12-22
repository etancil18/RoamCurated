// lib/invitation-campaigns/schemas.ts

import { z } from 'zod'

import {
  creatorCollectionTitleSchema,
  creatorCollectionDescriptionSchema,
  creatorCollectionCitySchema,
  creatorCollectionCategorySchema,
  creatorCollectionCoverImageUrlSchema,
  creatorCollectionItemImageUrlSchema,
  creatorUsernameSchema,
  nullablePublicUrlSchema,
} from '@/lib/creator/schemas'

import {
  INVITATION_CAMPAIGN_STATUSES,
  INVITATION_CAMPAIGN_EFFECTIVE_STATUSES,
  INVITATION_CAMPAIGN_OPERATIONS,
  INVITATION_CAMPAIGN_EVENT_TYPES,
  INVITATION_CAMPAIGN_DRAFT_OUTCOMES,
  INVITATION_CAMPAIGN_LIMITS,
  INVITATION_CAMPAIGN_PATTERNS,
} from './constants'

import type {
  InvitationCampaignApiErrorCode,
  InvitationCampaignValidationIssue,
} from './types'

/* Shared primitives */

const SINGLE_LINE_CONTROL_CHARACTERS =
  /[\u0000-\u001f\u007f-\u009f]/

const MULTILINE_CONTROL_CHARACTERS =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/

function requiredText(
  maxLength: number,
  multiline = false
) {
  return z
    .string()
    .trim()
    .min(1, 'This field is required.')
    .max(
      maxLength,
      `Must contain no more than ${maxLength} characters.`
    )
    .refine(
      (value) =>
        !(
          multiline
            ? MULTILINE_CONTROL_CHARACTERS
            : SINGLE_LINE_CONTROL_CHARACTERS
        ).test(value),
      'Contains unsupported control characters.'
    )
}

function nullableText(
  maxLength: number,
  multiline = false
) {
  return z
    .string()
    .trim()
    .max(
      maxLength,
      `Must contain no more than ${maxLength} characters.`
    )
    .refine(
      (value) =>
        !(
          multiline
            ? MULTILINE_CONTROL_CHARACTERS
            : SINGLE_LINE_CONTROL_CHARACTERS
        ).test(value),
      'Contains unsupported control characters.'
    )
    .nullable()
    .transform((value) =>
      value === null || value.length === 0
        ? null
        : value
    )
}

function parseQueryInteger(
  value: unknown
): unknown {
  if (
    typeof value === 'string' &&
    /^[0-9]+$/.test(value)
  ) {
    return Number(value)
  }

  return value
}

export const invitationCampaignIdSchema =
  z
    .string()
    .regex(
      INVITATION_CAMPAIGN_PATTERNS.uuid,
      'A valid UUID is required.'
    )
    .transform((value) =>
      value.toLowerCase()
    )

export const invitationCampaignSlugSchema =
  z
    .string()
    .min(1)
    .max(
      INVITATION_CAMPAIGN_LIMITS.slug
    )
    .regex(
      INVITATION_CAMPAIGN_PATTERNS.slug,
      'Use lowercase letters, numbers and single hyphens.'
    )

export const invitationCampaignCollectionSlugSchema =
  z
    .string()
    .min(1)
    .max(
      INVITATION_CAMPAIGN_LIMITS.collectionSlug
    )
    .regex(
      INVITATION_CAMPAIGN_PATTERNS.slug,
      'Invalid Collection slug.'
    )

export const invitationCampaignTimestampSchema =
  z
    .string()
    .datetime({
      offset: true,
    })
    .refine(
      (value) =>
        Number.isFinite(
          Date.parse(value)
        ),
      'A valid timestamp is required.'
    )

export const invitationCampaignRevisionSchema =
  z
    .number()
    .int()
    .min(
      INVITATION_CAMPAIGN_LIMITS.minRevision
    )
    .max(
      INVITATION_CAMPAIGN_LIMITS.maxRevision
    )

export const invitationCampaignExpectedClaimRevisionSchema =
  z
    .number()
    .int()
    .min(1)
    .max(
      INVITATION_CAMPAIGN_LIMITS.maxRevision
    )

export const invitationCampaignStatusSchema =
  z.enum(
    INVITATION_CAMPAIGN_STATUSES
  )

export const invitationCampaignEffectiveStatusSchema =
  z.enum(
    INVITATION_CAMPAIGN_EFFECTIVE_STATUSES
  )

export const invitationCampaignOperationSchema =
  z.enum(
    INVITATION_CAMPAIGN_OPERATIONS
  )

export const invitationCampaignEventTypeSchema =
  z.enum(
    INVITATION_CAMPAIGN_EVENT_TYPES
  )

export const invitationCampaignMaxClaimsSchema =
  z
    .number()
    .int()
    .min(
      INVITATION_CAMPAIGN_LIMITS.minClaims
    )
    .max(
      INVITATION_CAMPAIGN_LIMITS.maxClaims
    )
    .nullable()

export const invitationCampaignCountSchema =
  z
    .number()
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)

export const invitationCampaignSuggestedVenueIdsSchema =
  z
    .array(
      invitationCampaignIdSchema
    )
    .max(
      INVITATION_CAMPAIGN_LIMITS.suggestedVenues,
      `A maximum of ${INVITATION_CAMPAIGN_LIMITS.suggestedVenues} suggested venues is permitted.`
    )
    .refine(
      (venueIds) =>
        new Set(venueIds).size ===
        venueIds.length,
      'Suggested venues must be unique.'
    )

export const invitationCampaignExpectedVenueCitiesSchema =
  z
    .array(
      z
        .string()
        .refine(
          (value) =>
            value.trim().length > 0 &&
            !SINGLE_LINE_CONTROL_CHARACTERS.test(
              value
            ),
          'A valid observed venue city is required.'
        )
    )
    .max(
      INVITATION_CAMPAIGN_LIMITS.suggestedVenues
    )

/* Administrative request schemas */

export const invitationCampaignDraftSchema =
  z
    .object({
      campaignName: requiredText(
        INVITATION_CAMPAIGN_LIMITS.campaignName
      ),

      slug:
        invitationCampaignSlugSchema,

      introductoryNote: requiredText(
        INVITATION_CAMPAIGN_LIMITS.introductoryNote,
        true
      ),

      creativePremise: requiredText(
        INVITATION_CAMPAIGN_LIMITS.creativePremise,
        true
      ),

      internalNotes: nullableText(
        INVITATION_CAMPAIGN_LIMITS.internalNotes,
        true
      ),

      collectionTitle: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionTitle
      ),

      collectionDescription: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionDescription,
        true
      ),

      collectionCity: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      collectionCategory: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionCategory
      ),

      suggestedVenueIds:
        invitationCampaignSuggestedVenueIdsSchema,

      campaignSource: nullableText(
        INVITATION_CAMPAIGN_LIMITS.campaignSource
      ),

      maxClaims:
        invitationCampaignMaxClaimsSchema,

      expiresAt:
        invitationCampaignTimestampSchema.nullable(),

      // Omitted preserves the existing selection.
      // Explicit null removes it.
      featuredCollectionId:
        invitationCampaignIdSchema
          .nullable()
          .optional(),
    })
    .strict()

export const createInvitationCampaignSchema =
  invitationCampaignDraftSchema

export const updateInvitationCampaignSchema =
  invitationCampaignDraftSchema
    .extend({
      expectedRevision:
        invitationCampaignRevisionSchema,
    })
    .strict()

export const transitionInvitationCampaignSchema =
  z
    .object({
      operation:
        invitationCampaignOperationSchema,

      expectedRevision:
        invitationCampaignRevisionSchema,
    })
    .strict()

export const invitationCampaignAdminParamsSchema =
  z
    .object({
      campaignId:
        invitationCampaignIdSchema,
    })
    .strict()

export const invitationCampaignPublicParamsSchema =
  z
    .object({
      slug:
        invitationCampaignSlugSchema,
    })
    .strict()

export const invitationCampaignPaginationQuerySchema =
  z
    .object({
      page: z
        .preprocess(
          parseQueryInteger,
          z
            .number()
            .int()
            .min(1)
            .max(Number.MAX_SAFE_INTEGER)
            .default(1)
        ),

      pageSize: z
        .preprocess(
          parseQueryInteger,
          z
            .number()
            .int()
            .min(1)
            .max(
              INVITATION_CAMPAIGN_LIMITS.maxPageSize
            )
            .default(
              INVITATION_CAMPAIGN_LIMITS.defaultPageSize
            )
        ),
    })
    .strict()

export const invitationCampaignAdminListQuerySchema =
  invitationCampaignPaginationQuerySchema
    .extend({
      search: z
        .preprocess(
          (value) =>
            typeof value === 'string' &&
            value.trim().length === 0
              ? null
              : value,

          z
            .string()
            .trim()
            .min(
              INVITATION_CAMPAIGN_LIMITS.minSearchLength
            )
            .max(
              INVITATION_CAMPAIGN_LIMITS.maxSearchLength
            )
            .refine(
              (value) =>
                !SINGLE_LINE_CONTROL_CHARACTERS.test(
                  value
                ),
              'Search contains unsupported control characters.'
            )
            .nullable()
            .default(null)
        ),

      status: z
        .preprocess(
          (value) =>
            value === ''
              ? null
              : value,

          invitationCampaignEffectiveStatusSchema
            .nullable()
            .default(null)
        ),
    })
    .strict()

export const invitationCampaignFeaturedCollectionSearchQuerySchema =
  invitationCampaignPaginationQuerySchema
    .extend({
      search:
        invitationCampaignAdminListQuerySchema
          .shape.search,

      city: z
        .preprocess(
          (value) =>
            typeof value === 'string' &&
            value.trim().length === 0
              ? null
              : value,

          requiredText(
            INVITATION_CAMPAIGN_LIMITS.collectionCity
          )
            .nullable()
            .default(null)
        ),
    })
    .strict()

/* Database projections */

export const invitationCampaignRowSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      created_by:
        invitationCampaignIdSchema,

      campaign_name: requiredText(
        INVITATION_CAMPAIGN_LIMITS.campaignName
      ),

      slug:
        invitationCampaignSlugSchema,

      introductory_note: requiredText(
        INVITATION_CAMPAIGN_LIMITS.introductoryNote,
        true
      ),

      creative_premise: requiredText(
        INVITATION_CAMPAIGN_LIMITS.creativePremise,
        true
      ),

      internal_notes: nullableText(
        INVITATION_CAMPAIGN_LIMITS.internalNotes,
        true
      ),

      collection_title: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionTitle
      ),

      collection_description: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionDescription,
        true
      ),

      collection_city: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      collection_category: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionCategory
      ),

      suggested_venue_ids:
        invitationCampaignSuggestedVenueIdsSchema,

      campaign_source: nullableText(
        INVITATION_CAMPAIGN_LIMITS.campaignSource
      ),

      max_claims:
        invitationCampaignMaxClaimsSchema,

      status:
        invitationCampaignStatusSchema,

      revision:
        invitationCampaignRevisionSchema,

      activated_at:
        invitationCampaignTimestampSchema.nullable(),

      expires_at:
        invitationCampaignTimestampSchema.nullable(),

      closed_at:
        invitationCampaignTimestampSchema.nullable(),

      closed_by:
        invitationCampaignIdSchema.nullable(),

      created_at:
        invitationCampaignTimestampSchema,

      updated_at:
        invitationCampaignTimestampSchema,

      featured_collection_id:
        invitationCampaignIdSchema.nullable(),
    })
    .superRefine(
      (row, context) => {
        if (
          row.status === 'draft'
        ) {
          if (
            row.activated_at !== null ||
            row.closed_at !== null ||
            row.closed_by !== null
          ) {
            context.addIssue({
              code: 'custom',
              path: ['status'],
              message:
                'Invalid draft campaign lifecycle.',
            })
          }

          return
        }

        if (
          !row.activated_at ||
          !row.expires_at ||
          row.revision < 1
        ) {
          context.addIssue({
            code: 'custom',
            path: ['status'],
            message:
              'Invalid activated campaign lifecycle.',
          })

          return
        }

        if (
          Date.parse(row.expires_at) <=
          Date.parse(row.activated_at)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['expires_at'],
            message:
              'Campaign expiration must follow activation.',
          })
        }

        if (
          row.status === 'closed'
        ) {
          if (
            !row.closed_at ||
            !row.closed_by ||
            row.revision < 2
          ) {
            context.addIssue({
              code: 'custom',
              path: ['status'],
              message:
                'Invalid closed campaign lifecycle.',
            })
          }

          return
        }

        if (
          row.closed_at !== null ||
          row.closed_by !== null
        ) {
          context.addIssue({
            code: 'custom',
            path: ['status'],
            message:
              'An open campaign cannot contain closure metadata.',
          })
        }
      }
    )

export const invitationCampaignClaimRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    campaign_id:
      invitationCampaignIdSchema,

    recipient_user_id:
      invitationCampaignIdSchema,

    collection_id:
      invitationCampaignIdSchema,

    campaign_revision:
      invitationCampaignExpectedClaimRevisionSchema,

    claimed_at:
      invitationCampaignTimestampSchema,
  })

export const invitationCampaignEventRowSchema =
  z.object({
    id:
      invitationCampaignIdSchema,

    campaign_id:
      invitationCampaignIdSchema,

    claim_id:
      invitationCampaignIdSchema.nullable(),

    event_type:
      invitationCampaignEventTypeSchema,

    actor_user_id:
      invitationCampaignIdSchema,

    campaign_revision:
      invitationCampaignRevisionSchema,

    previous_status:
      invitationCampaignStatusSchema.nullable(),

    resulting_status:
      invitationCampaignStatusSchema,

    occurred_at:
      invitationCampaignTimestampSchema,
  })

/* Venue inventory */

export const invitationCampaignVenuePreviewSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      name:
        z.string().trim().min(1),

      city:
        z.string().nullable(),

      category:
        z.string().nullable(),
    })
    .strict()

export const invitationCampaignInventorySchema =
  z
    .object({
      venueIds:
        invitationCampaignSuggestedVenueIdsSchema,

      expectedVenueCities:
        invitationCampaignExpectedVenueCitiesSchema,

      venues: z
        .array(
          invitationCampaignVenuePreviewSchema
        )
        .max(
          INVITATION_CAMPAIGN_LIMITS.suggestedVenues
        ),
    })
    .strict()
    .superRefine(
      (inventory, context) => {
        if (
          inventory.venueIds.length !==
            inventory.expectedVenueCities.length ||
          inventory.venueIds.length !==
            inventory.venues.length
        ) {
          context.addIssue({
            code: 'custom',
            path: ['venueIds'],
            message:
              'Campaign inventory lengths do not match.',
          })

          return
        }

        for (
          let index = 0;
          index < inventory.venueIds.length;
          index += 1
        ) {
          const venue =
            inventory.venues[index]

          if (
            !venue ||
            venue.id !==
              inventory.venueIds[index]
          ) {
            context.addIssue({
              code: 'custom',
              path: ['venues', index],
              message:
                'Campaign venue ordering does not match.',
            })

            continue
          }

          // Preserve exact observed inventory city values
          // for PostgreSQL's locked city verification.

          if (
            venue.city !==
            inventory.expectedVenueCities[index]
          ) {
            context.addIssue({
              code: 'custom',
              path: [
                'expectedVenueCities',
                index,
              ],
              message:
                'Observed venue city does not match.',
            })
          }
        }
      }
    )

export const invitationCampaignInventoryValidationSchema =
  z
    .object({
      collectionCity: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      suggestedVenueIds:
        invitationCampaignSuggestedVenueIdsSchema,
    })
    .strict()

/* Collection projections */

export const invitationCampaignCollectionTemplateSchema =
  z
    .object({
      title: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionTitle
      ),

      description: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionDescription,
        true
      ),

      city: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      category: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionCategory
      ),

      suggestedVenueIds:
        invitationCampaignSuggestedVenueIdsSchema,
    })
    .strict()

export const invitationCampaignCollectionPreviewSchema =
  invitationCampaignCollectionTemplateSchema
    .omit({
      suggestedVenueIds: true,
    })
    .extend({
      suggestedVenues: z
        .array(
          invitationCampaignVenuePreviewSchema
        )
        .max(
          INVITATION_CAMPAIGN_LIMITS.suggestedVenues
        )
        .refine(
          (venues) =>
            new Set(
              venues.map(
                (venue) => venue.id
              )
            ).size === venues.length,
          'Suggested venue previews must be unique.'
        ),
    })
    .strict()

/* Featured Collection showcase */

export const invitationCampaignFeaturedCollectionUsernameSchema =
  creatorUsernameSchema
    .refine(
      (value) =>
        value === value.toLowerCase() &&
        !value.startsWith('@') &&
        value !== '.' &&
        value !== '..' &&
        !value.includes('/') &&
        !value.includes('\\') &&
        !value.includes('%') &&
        !SINGLE_LINE_CONTROL_CHARACTERS.test(
          value
        ),
      'Invalid featured Collection creator username.'
    )

export const invitationCampaignFeaturedCollectionSlugSchema =
  z
    .string()
    .min(1)
    .max(160)
    .regex(
      INVITATION_CAMPAIGN_PATTERNS.slug,
      'Invalid featured Collection slug.'
    )

export const invitationCampaignFeaturedCollectionCreatorSchema =
  z
    .object({
      username:
        invitationCampaignFeaturedCollectionUsernameSchema,

      displayName:
        nullableText(160),

      avatarUrl:
        nullablePublicUrlSchema,
    })
    .strict()

export const invitationCampaignFeaturedCollectionItemPreviewSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      sourceType:
        z.literal('venue'),

      title: z
        .string()
        .trim()
        .min(1)
        .refine(
          (value) =>
            !SINGLE_LINE_CONTROL_CHARACTERS.test(
              value
            ),
          'Invalid featured Collection item title.'
        ),

      imageUrl:
        creatorCollectionItemImageUrlSchema,
    })
    .strict()

const invitationCampaignFeaturedCollectionSummaryBaseSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      title:
        creatorCollectionTitleSchema,

      slug:
        invitationCampaignFeaturedCollectionSlugSchema,

      description:
        creatorCollectionDescriptionSchema,

      city:
        creatorCollectionCitySchema,

      category:
        creatorCollectionCategorySchema,

      coverImageUrl:
        creatorCollectionCoverImageUrlSchema,

      creator:
        invitationCampaignFeaturedCollectionCreatorSchema,

      publicPath:
        z.string().min(1),
    })
    .strict()

function validateFeaturedCollectionPublicPath(
  collection: {
    slug: string
    creator: {
      username: string
    }
    publicPath: string
  },
  context: z.RefinementCtx
) {
  try {
    const expectedPath =
      `/u/${encodeURIComponent(
        collection.creator.username
      )}/collections/${encodeURIComponent(
        collection.slug
      )}`

    if (
      collection.publicPath === expectedPath
    ) {
      return
    }
  } catch {
    // Invalid route segments must not produce a public link.
  }

  context.addIssue({
    code: 'custom',
    path: ['publicPath'],
    message:
      'Invalid featured Collection public path.',
  })
}

export const invitationCampaignFeaturedCollectionSummarySchema =
  invitationCampaignFeaturedCollectionSummaryBaseSchema
    .superRefine(
      validateFeaturedCollectionPublicPath
    )

export const invitationCampaignFeaturedCollectionPreviewSchema =
  invitationCampaignFeaturedCollectionSummaryBaseSchema
    .extend({
      items: z
        .array(
          invitationCampaignFeaturedCollectionItemPreviewSchema
        )
        .max(
          INVITATION_CAMPAIGN_LIMITS.featuredCollectionPreviewItems
        )
        .refine(
          (items) =>
            new Set(
              items.map(
                (item) => item.id
              )
            ).size === items.length,
          'Featured Collection item previews must be unique.'
        ),
    })
    .strict()
    .superRefine(
      validateFeaturedCollectionPublicPath
    )

/* Administrative projections */

export const invitationCampaignCapacitySchema =
  z
    .object({
      maxClaims:
        invitationCampaignMaxClaimsSchema,

      claimCount:
        invitationCampaignCountSchema,

      remainingClaims:
        invitationCampaignCountSchema.nullable(),

      capacityReached:
        z.boolean(),
    })
    .strict()

export const invitationCampaignAvailabilitySchema =
  z
    .object({
      status:
        invitationCampaignStatusSchema,

      effectiveStatus:
        invitationCampaignEffectiveStatusSchema,

      activatedAt:
        invitationCampaignTimestampSchema.nullable(),

      expiresAt:
        invitationCampaignTimestampSchema.nullable(),

      closedAt:
        invitationCampaignTimestampSchema.nullable(),

      acceptingClaims:
        z.boolean(),
    })
    .strict()

const invitationCampaignPublicPathSchema =
  z
    .string()
    .regex(
      /^\/invite\/campaign\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Invalid public campaign path.'
    )
    .max(
      '/invite/campaign/'.length +
        INVITATION_CAMPAIGN_LIMITS.slug
    )

export const invitationCampaignAdminSummarySchema =
  invitationCampaignAvailabilitySchema
    .merge(
      invitationCampaignCapacitySchema
    )
    .extend({
      id:
        invitationCampaignIdSchema,

      campaignName: requiredText(
        INVITATION_CAMPAIGN_LIMITS.campaignName
      ),

      slug:
        invitationCampaignSlugSchema,

      collectionTitle: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionTitle
      ),

      collectionCity: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      collectionCategory: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionCategory
      ),

      suggestedVenueCount: z
        .number()
        .int()
        .min(0)
        .max(
          INVITATION_CAMPAIGN_LIMITS.suggestedVenues
        ),

      campaignSource: nullableText(
        INVITATION_CAMPAIGN_LIMITS.campaignSource
      ),

      revision:
        invitationCampaignRevisionSchema,

      createdAt:
        invitationCampaignTimestampSchema,

      updatedAt:
        invitationCampaignTimestampSchema,

      publicPath:
        invitationCampaignPublicPathSchema.nullable(),
    })
    .strict()

export const invitationCampaignAdminDetailSchema =
  invitationCampaignAdminSummarySchema
    .extend({
      createdBy:
        invitationCampaignIdSchema,

      introductoryNote: requiredText(
        INVITATION_CAMPAIGN_LIMITS.introductoryNote,
        true
      ),

      creativePremise: requiredText(
        INVITATION_CAMPAIGN_LIMITS.creativePremise,
        true
      ),

      internalNotes: nullableText(
        INVITATION_CAMPAIGN_LIMITS.internalNotes,
        true
      ),

      collection:
        invitationCampaignCollectionPreviewSchema,

      suggestedVenueIds:
        invitationCampaignSuggestedVenueIdsSchema,

      inventoryAvailable:
        z.boolean(),

      closedBy:
        invitationCampaignIdSchema.nullable(),

      featuredCollectionId:
        invitationCampaignIdSchema.nullable(),

      featuredCollection:
        invitationCampaignFeaturedCollectionPreviewSchema.nullable(),
    })
    .strict()
    .superRefine(
      (campaign, context) => {
        if (
          campaign.featuredCollection !== null &&
          campaign.featuredCollection.id !==
            campaign.featuredCollectionId
        ) {
          context.addIssue({
            code: 'custom',
            path: ['featuredCollection'],
            message:
              'Featured Collection does not match the configured campaign selection.',
          })
        }
      }
    )

export const invitationCampaignAdminEventSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      campaignId:
        invitationCampaignIdSchema,

      claimId:
        invitationCampaignIdSchema.nullable(),

      eventType:
        invitationCampaignEventTypeSchema,

      actorUserId:
        invitationCampaignIdSchema,

      campaignRevision:
        invitationCampaignRevisionSchema,

      previousStatus:
        invitationCampaignStatusSchema.nullable(),

      resultingStatus:
        invitationCampaignStatusSchema,

      occurredAt:
        invitationCampaignTimestampSchema,
    })
    .strict()

export const invitationCampaignAdminClaimSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      campaignId:
        invitationCampaignIdSchema,

      recipientUserId:
        invitationCampaignIdSchema,

      collectionId:
        invitationCampaignIdSchema,

      campaignRevision:
        invitationCampaignExpectedClaimRevisionSchema,

      claimedAt:
        invitationCampaignTimestampSchema,
    })
    .strict()

export const invitationCampaignPaginationSchema =
  z
    .object({
      page: z
        .number()
        .int()
        .min(1)
        .max(Number.MAX_SAFE_INTEGER),

      pageSize: z
        .number()
        .int()
        .min(1)
        .max(
          INVITATION_CAMPAIGN_LIMITS.maxPageSize
        ),

      totalCount:
        invitationCampaignCountSchema,

      totalPages:
        invitationCampaignCountSchema,

      hasNextPage:
        z.boolean(),

      hasPreviousPage:
        z.boolean(),
    })
    .strict()

export const invitationCampaignAdminListResultSchema =
  z
    .object({
      campaigns: z.array(
        invitationCampaignAdminSummarySchema
      ),

      pagination:
        invitationCampaignPaginationSchema,
    })
    .strict()

export const invitationCampaignAdminDetailResultSchema =
  z
    .object({
      campaign:
        invitationCampaignAdminDetailSchema,
    })
    .strict()

export const invitationCampaignAdminClaimListResultSchema =
  z
    .object({
      claims: z.array(
        invitationCampaignAdminClaimSchema
      ),

      pagination:
        invitationCampaignPaginationSchema,
    })
    .strict()

export const invitationCampaignAdminEventListResultSchema =
  z
    .object({
      events: z.array(
        invitationCampaignAdminEventSchema
      ),

      pagination:
        invitationCampaignPaginationSchema,
    })
    .strict()

export const invitationCampaignFeaturedCollectionSearchResultSchema =
  z
    .object({
      collections: z
        .array(
          invitationCampaignFeaturedCollectionSummarySchema
        )
        .max(
          INVITATION_CAMPAIGN_LIMITS.maxPageSize
        ),

      pagination:
        invitationCampaignPaginationSchema,
    })
    .strict()

/* Public recipient projections */

export const invitationCampaignPublicPreviewSchema =
  z
    .object({
      id:
        invitationCampaignIdSchema,

      slug:
        invitationCampaignSlugSchema,

      campaignName: requiredText(
        INVITATION_CAMPAIGN_LIMITS.campaignName
      ),

      introductoryNote: requiredText(
        INVITATION_CAMPAIGN_LIMITS.introductoryNote,
        true
      ),

      creativePremise: requiredText(
        INVITATION_CAMPAIGN_LIMITS.creativePremise,
        true
      ),

      collection:
        invitationCampaignCollectionPreviewSchema,

      revision:
        invitationCampaignExpectedClaimRevisionSchema,

      expiresAt:
        invitationCampaignTimestampSchema,
    })
    .strict()

export const invitationCampaignUnavailableReasonSchema =
  z.enum([
    'campaign_unavailable',
    'campaign_paused',
    'campaign_closed',
    'campaign_expired',
    'capacity_reached',
    'account_unavailable',
    'inventory_unavailable',
    'collection_capacity_reached',
    'temporarily_unavailable',
  ])

const campaignCorrespondenceStateSchema =
  z
    .object({
      state:
        z.literal('correspondence'),

      preview:
        invitationCampaignPublicPreviewSchema,
    })
    .strict()

const campaignPublicCorrespondenceStateSchema =
  campaignCorrespondenceStateSchema
    .extend({
      featuredCollection:
        invitationCampaignFeaturedCollectionPreviewSchema.nullable(),
    })
    .strict()

const campaignUnavailableStateSchema =
  z
    .object({
      state:
        z.literal('unavailable'),

      reason:
        invitationCampaignUnavailableReasonSchema,
    })
    .strict()

export const invitationCampaignPublicPageStateSchema =
  z.discriminatedUnion('state', [
    campaignPublicCorrespondenceStateSchema,
    campaignUnavailableStateSchema,
  ])

export const invitationCampaignRecipientPageStateSchema =
  z.discriminatedUnion('state', [
    campaignCorrespondenceStateSchema,

    z
      .object({
        state:
          z.literal(
            'authentication_required'
          ),

        preview:
          invitationCampaignPublicPreviewSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'email_confirmation_required'
          ),
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'legal_acceptance_required'
          ),
      })
      .strict(),

    z
      .object({
        state:
          z.literal('ready_to_claim'),

        preview:
          invitationCampaignPublicPreviewSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal('already_claimed'),

        collectionId:
          invitationCampaignIdSchema,

        collectionSlug:
          invitationCampaignCollectionSlugSchema,

        claimedAt:
          invitationCampaignTimestampSchema,
      })
      .strict(),

    z
      .object({
        state:
          z.literal(
            'claimed_collection_missing'
          ),

        claimedAt:
          invitationCampaignTimestampSchema,
      })
      .strict(),

    campaignUnavailableStateSchema,
  ])

export const invitationCampaignRecipientRouteSchema =
  z.enum([
    'welcome',
    'continue',
  ])

export const invitationCampaignRecipientResolutionSchema =
  z.discriminatedUnion('kind', [
    z
      .object({
        kind:
          z.literal('resolved'),

        page:
          invitationCampaignRecipientPageStateSchema,
      })
      .strict(),

    z
      .object({
        kind:
          z.literal(
            'authentication_required_for_recovery'
          ),

        slug:
          invitationCampaignSlugSchema,
      })
      .strict(),
  ])

/* Ownership confirmation */

// Confirmation values must originate from the server.
// Shape validation does not establish authorization.

export const invitationCampaignClaimConfirmationSchema =
  z
    .object({
      campaignId:
        invitationCampaignIdSchema,

      campaignSlug:
        invitationCampaignSlugSchema,

      expectedRevision:
        invitationCampaignExpectedClaimRevisionSchema,

      expectedRecipientUserId:
        invitationCampaignIdSchema,
    })
    .strict()

export const prepareInvitationCampaignClaimResultSchema =
  z
    .object({
      confirmation:
        invitationCampaignClaimConfirmationSchema,

      preview:
        invitationCampaignPublicPreviewSchema,
    })
    .strict()

export const claimInvitationCampaignSchema =
  z
    .object({
      confirm:
        z.literal(true),
    })
    .strict()

export const invitationCampaignContinuationFeedbackSchema =
  z.enum([
    'claim_failed',
    'confirmation_required',
    'campaign_changed',
    'account_changed',
    'account_switch_failed',
    'temporarily_unavailable',
  ])

export const invitationCampaignLegalConfigurationSchema =
  z
    .object({
      rolloutCutoff:
        invitationCampaignTimestampSchema,

      termsVersion:
        z.string().trim().min(1),

      guidelinesVersion:
        z.string().trim().min(1),
    })
    .strict()

/* RPC argument validation */

const saveInvitationCampaignDraftRpcArgsBaseSchema =
  z
    .object({
      p_actor_user_id:
        invitationCampaignIdSchema,

      p_campaign_id:
        invitationCampaignIdSchema.nullable(),

      p_expected_revision:
        invitationCampaignRevisionSchema.nullable(),

      p_campaign_name: requiredText(
        INVITATION_CAMPAIGN_LIMITS.campaignName
      ),

      p_slug:
        invitationCampaignSlugSchema,

      p_introductory_note: requiredText(
        INVITATION_CAMPAIGN_LIMITS.introductoryNote,
        true
      ),

      p_creative_premise: requiredText(
        INVITATION_CAMPAIGN_LIMITS.creativePremise,
        true
      ),

      p_internal_notes: nullableText(
        INVITATION_CAMPAIGN_LIMITS.internalNotes,
        true
      ),

      p_collection_title: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionTitle
      ),

      p_collection_description: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionDescription,
        true
      ),

      p_collection_city: requiredText(
        INVITATION_CAMPAIGN_LIMITS.collectionCity
      ),

      p_collection_category: nullableText(
        INVITATION_CAMPAIGN_LIMITS.collectionCategory
      ),

      p_suggested_venue_ids:
        invitationCampaignSuggestedVenueIdsSchema,

      p_expected_venue_cities:
        invitationCampaignExpectedVenueCitiesSchema,

      p_campaign_source: nullableText(
        INVITATION_CAMPAIGN_LIMITS.campaignSource
      ),

      p_max_claims:
        invitationCampaignMaxClaimsSchema,

      p_expires_at:
        invitationCampaignTimestampSchema.nullable(),
    })
    .strict()

function validateSaveInvitationCampaignDraftRpcArgs(
  input: z.infer<
    typeof saveInvitationCampaignDraftRpcArgsBaseSchema
  >,
  context: z.RefinementCtx
) {
  if (
    (
      input.p_campaign_id === null &&
      input.p_expected_revision !== null
    ) ||
    (
      input.p_campaign_id !== null &&
      input.p_expected_revision === null
    )
  ) {
    context.addIssue({
      code: 'custom',
      path: ['p_expected_revision'],
      message:
        'Campaign identity and expected revision are inconsistent.',
    })
  }

  if (
    input.p_suggested_venue_ids.length !==
    input.p_expected_venue_cities.length
  ) {
    context.addIssue({
      code: 'custom',
      path: ['p_expected_venue_cities'],
      message:
        'Suggested venue city verification is incomplete.',
    })
  }
}

export const saveInvitationCampaignDraftRpcArgsSchema =
  saveInvitationCampaignDraftRpcArgsBaseSchema
    .superRefine(
      validateSaveInvitationCampaignDraftRpcArgs
    )

export const saveInvitationCampaignDraftV2RpcArgsSchema =
  z
    .discriminatedUnion(
      'p_set_featured_collection',
      [
        saveInvitationCampaignDraftRpcArgsBaseSchema
          .extend({
            p_featured_collection_id:
              z.null(),

            p_set_featured_collection:
              z.literal(false),
          })
          .strict(),

        saveInvitationCampaignDraftRpcArgsBaseSchema
          .extend({
            p_featured_collection_id:
              invitationCampaignIdSchema.nullable(),

            p_set_featured_collection:
              z.literal(true),
          })
          .strict(),
      ]
    )
    .superRefine(
      validateSaveInvitationCampaignDraftRpcArgs
    )

export const transitionInvitationCampaignRpcArgsSchema =
  z
    .object({
      p_actor_user_id:
        invitationCampaignIdSchema,

      p_campaign_id:
        invitationCampaignIdSchema,

      p_operation:
        invitationCampaignOperationSchema,

      p_expected_revision:
        invitationCampaignRevisionSchema,

      p_expected_venue_cities:
        invitationCampaignExpectedVenueCitiesSchema.nullable(),
    })
    .strict()
    .superRefine(
      (input, context) => {
        if (
          (
            input.p_operation === 'activate' ||
            input.p_operation === 'resume'
          ) &&
          input.p_expected_venue_cities === null
        ) {
          context.addIssue({
            code: 'custom',
            path: ['p_expected_venue_cities'],
            message:
              'Venue verification is required to activate or resume a campaign.',
          })
        }
      }
    )

export const claimInvitationCampaignRpcArgsSchema =
  z
    .object({
      p_campaign_id:
        invitationCampaignIdSchema,

      p_recipient_user_id:
        invitationCampaignIdSchema,

      p_expected_revision:
        invitationCampaignExpectedClaimRevisionSchema,

      p_legal_rollout_cutoff:
        invitationCampaignTimestampSchema,

      p_terms_version:
        z.string().trim().min(1),

      p_guidelines_version:
        z.string().trim().min(1),

      p_collection_slug_base:
        invitationCampaignCollectionSlugSchema,

      p_expected_venue_cities:
        invitationCampaignExpectedVenueCitiesSchema,
    })
    .strict()

/* RPC result validation */

export const saveInvitationCampaignDraftRpcResultSchema =
  z
    .object({
      campaignId:
        invitationCampaignIdSchema,

      slug:
        invitationCampaignSlugSchema,

      status:
        z.literal('draft'),

      revision:
        invitationCampaignRevisionSchema,

      updatedAt:
        invitationCampaignTimestampSchema,

      expiresAt:
        invitationCampaignTimestampSchema.nullable(),

      outcome:
        z.enum(
          INVITATION_CAMPAIGN_DRAFT_OUTCOMES
        ),
    })
    .strict()
    .superRefine(
      (result, context) => {
        if (
          (
            result.outcome === 'created' &&
            result.revision !== 0
          ) ||
          (
            result.outcome === 'updated' &&
            result.revision < 1
          )
        ) {
          context.addIssue({
            code: 'custom',
            path: ['revision'],
            message:
              'Invalid campaign draft result revision.',
          })
        }
      }
    )

const campaignTransitionResultBaseSchema =
  z.object({
    campaignId:
      invitationCampaignIdSchema,

    slug:
      invitationCampaignSlugSchema,

    revision:
      invitationCampaignExpectedClaimRevisionSchema,

    activatedAt:
      invitationCampaignTimestampSchema,

    expiresAt:
      invitationCampaignTimestampSchema,

    updatedAt:
      invitationCampaignTimestampSchema,
  })

export const transitionInvitationCampaignRpcResultSchema =
  z.discriminatedUnion('outcome', [
    campaignTransitionResultBaseSchema
      .extend({
        outcome:
          z.literal('activated'),

        status:
          z.literal('active'),

        closedAt:
          z.null(),
      })
      .strict(),

    campaignTransitionResultBaseSchema
      .extend({
        outcome:
          z.literal('resumed'),

        status:
          z.literal('active'),

        closedAt:
          z.null(),
      })
      .strict(),

    campaignTransitionResultBaseSchema
      .extend({
        outcome:
          z.literal('paused'),

        status:
          z.literal('paused'),

        closedAt:
          z.null(),
      })
      .strict(),

    campaignTransitionResultBaseSchema
      .extend({
        outcome:
          z.literal('closed'),

        status:
          z.literal('closed'),

        closedAt:
          invitationCampaignTimestampSchema,
      })
      .strict(),
  ])

const campaignClaimResultBaseSchema =
  z.object({
    campaignId:
      invitationCampaignIdSchema,

    campaignRevision:
      invitationCampaignExpectedClaimRevisionSchema,

    claimId:
      invitationCampaignIdSchema,

    claimedAt:
      invitationCampaignTimestampSchema,
  })

export const claimInvitationCampaignRpcResultSchema =
  z.discriminatedUnion('outcome', [
    campaignClaimResultBaseSchema
      .extend({
        outcome:
          z.literal('claimed'),

        campaignStatus:
          z.literal('active'),

        collectionId:
          invitationCampaignIdSchema,

        collectionSlug:
          invitationCampaignCollectionSlugSchema,
      })
      .strict(),

    campaignClaimResultBaseSchema
      .extend({
        outcome:
          z.literal('already_claimed'),

        campaignStatus:
          invitationCampaignStatusSchema,

        collectionId:
          invitationCampaignIdSchema,

        collectionSlug:
          invitationCampaignCollectionSlugSchema,
      })
      .strict(),

    campaignClaimResultBaseSchema
      .extend({
        outcome:
          z.literal(
            'claimed_collection_missing'
          ),

        campaignStatus:
          invitationCampaignStatusSchema,

        collectionId:
          z.null(),

        collectionSlug:
          z.never().optional(),
      })
      .strict(),
  ])

/* Application mutation results */

export const saveInvitationCampaignDraftResultSchema =
  z
    .object({
      mutation:
        saveInvitationCampaignDraftRpcResultSchema,

      campaign:
        invitationCampaignAdminDetailSchema,
    })
    .strict()

export const transitionInvitationCampaignResultSchema =
  z
    .object({
      mutation:
        transitionInvitationCampaignRpcResultSchema,

      campaign:
        invitationCampaignAdminDetailSchema,
    })
    .strict()

const safeInternalDestinationSchema =
  z
    .string()
    .min(1)
    .refine(
      (value) => {
        if (
          !value.startsWith('/') ||
          value.startsWith('//') ||
          value.includes('\\') ||
          value.includes('%') ||
          SINGLE_LINE_CONTROL_CHARACTERS.test(
            value
          )
        ) {
          return false
        }

        try {
          const origin =
            'https://roam.internal'

          const parsed =
            new URL(
              value,
              origin
            )

          return (
            parsed.origin === origin &&
            !parsed.pathname.startsWith('//') &&
            value ===
              `${parsed.pathname}${parsed.search}${parsed.hash}`
          )
        } catch {
          return false
        }
      },
      'Invalid internal destination.'
    )

const campaignClaimApplicationResultBaseSchema =
  z.object({
    campaignId:
      invitationCampaignIdSchema,

    claimId:
      invitationCampaignIdSchema,

    claimedAt:
      invitationCampaignTimestampSchema,
  })

export const claimInvitationCampaignResultSchema =
  z.discriminatedUnion('outcome', [
    campaignClaimApplicationResultBaseSchema
      .extend({
        outcome:
          z.literal('claimed'),

        collectionId:
          invitationCampaignIdSchema,

        collectionSlug:
          invitationCampaignCollectionSlugSchema,

        redirectTo:
          safeInternalDestinationSchema,
      })
      .strict(),

    campaignClaimApplicationResultBaseSchema
      .extend({
        outcome:
          z.literal('already_claimed'),

        collectionId:
          invitationCampaignIdSchema,

        collectionSlug:
          invitationCampaignCollectionSlugSchema,

        redirectTo:
          safeInternalDestinationSchema,
      })
      .strict(),

    campaignClaimApplicationResultBaseSchema
      .extend({
        outcome:
          z.literal(
            'claimed_collection_missing'
          ),

        collectionId:
          z.null(),

        redirectTo:
          z.null(),
      })
      .strict(),
  ])

/* API response contracts */

const INVITATION_CAMPAIGN_API_ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'INVALID_REQUEST',
  'METHOD_NOT_ALLOWED',
  'UNSUPPORTED_MEDIA_TYPE',
  'NOT_FOUND',
  'CAMPAIGN_UNAVAILABLE',
  'CAMPAIGN_CHANGED',
  'CAMPAIGN_NOT_DRAFT',
  'CAMPAIGN_NOT_ACTIVE',
  'CAMPAIGN_PAUSED',
  'CAMPAIGN_CLOSED',
  'CAMPAIGN_EXPIRED',
  'CAMPAIGN_CAPACITY_REACHED',
  'INVALID_TRANSITION',
  'SLUG_CONFLICT',
  'INVENTORY_UNAVAILABLE',
  'INVENTORY_CHANGED',
  'ACCOUNT_UNAVAILABLE',
  'ACCOUNT_CHANGED',
  'EMAIL_CONFIRMATION_REQUIRED',
  'LEGAL_ACCEPTANCE_REQUIRED',
  'CONFIRMATION_REQUIRED',
  'COLLECTION_CAPACITY_REACHED',
  'COLLECTION_SLUG_CONFLICT',
  'RATE_LIMITED',
  'CONFIGURATION_ERROR',
  'DATABASE_ERROR',
  'INTERNAL_ERROR',
] as const satisfies readonly InvitationCampaignApiErrorCode[]

export const invitationCampaignApiErrorCodeSchema =
  z.enum(
    INVITATION_CAMPAIGN_API_ERROR_CODES
  )

export const invitationCampaignValidationIssueSchema =
  z
    .object({
      path:
        z.string(),

      message:
        z.string().min(1),
    })
    .strict()

export const invitationCampaignApiErrorResponseSchema =
  z
    .object({
      success:
        z.literal(false),

      code:
        invitationCampaignApiErrorCodeSchema,

      error:
        z.string().min(1),

      details: z
        .array(
          invitationCampaignValidationIssueSchema
        )
        .optional(),
    })
    .strict()

export function createInvitationCampaignApiSuccessSchema<
  T extends z.ZodTypeAny
>(
  dataSchema: T
) {
  return z
    .object({
      success:
        z.literal(true),

      data:
        dataSchema,
    })
    .strict()
}

export function createInvitationCampaignApiResponseSchema<
  T extends z.ZodTypeAny
>(
  dataSchema: T
) {
  return z.discriminatedUnion('success', [
    createInvitationCampaignApiSuccessSchema(
      dataSchema
    ),

    invitationCampaignApiErrorResponseSchema,
  ])
}

export const listInvitationCampaignsResponseSchema =
  createInvitationCampaignApiResponseSchema(
    invitationCampaignAdminListResultSchema
  )

export const getInvitationCampaignResponseSchema =
  createInvitationCampaignApiResponseSchema(
    invitationCampaignAdminDetailResultSchema
  )

export const createInvitationCampaignResponseSchema =
  createInvitationCampaignApiResponseSchema(
    saveInvitationCampaignDraftResultSchema
  )

export const updateInvitationCampaignResponseSchema =
  createInvitationCampaignApiResponseSchema(
    saveInvitationCampaignDraftResultSchema
  )

export const transitionInvitationCampaignResponseSchema =
  createInvitationCampaignApiResponseSchema(
    transitionInvitationCampaignResultSchema
  )

export const listInvitationCampaignClaimsResponseSchema =
  createInvitationCampaignApiResponseSchema(
    invitationCampaignAdminClaimListResultSchema
  )

export const listInvitationCampaignEventsResponseSchema =
  createInvitationCampaignApiResponseSchema(
    invitationCampaignAdminEventListResultSchema
  )

export const searchInvitationCampaignFeaturedCollectionsResponseSchema =
  createInvitationCampaignApiResponseSchema(
    invitationCampaignFeaturedCollectionSearchResultSchema
  )

export const claimInvitationCampaignResponseSchema =
  createInvitationCampaignApiResponseSchema(
    claimInvitationCampaignResultSchema
  )

/* Validation error formatting */

export function formatInvitationCampaignValidationError(
  error: z.ZodError
): InvitationCampaignValidationIssue[] {
  return error.issues.map(
    (issue) => ({
      path:
        issue.path.length > 0
          ? issue.path
              .map(
                (segment) =>
                  String(segment)
              )
              .join('.')
          : 'request',

      message:
        issue.message,
    })
  )
}