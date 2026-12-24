/* ============================================================
 * ROAM EDITORIAL COMPOSITION
 *
 * Shared application contracts for the composable Edition engine.
 *
 * Database foundation: Migrations 001–016.
 *
 * This module is intentionally:
 *
 * - Independent of Supabase clients.
 * - Independent of React.
 * - Safe to import from server and client components.
 * - Separate from the existing legacy editorial contracts.
 * ============================================================ */


/* ============================================================
 * JSON CONTRACTS
 * ============================================================ */

export type EditorialJsonValue =
  | string
  | number
  | boolean
  | null
  | EditorialJsonObject
  | EditorialJsonValue[]

export type EditorialJsonObject = {
  [key: string]: EditorialJsonValue
}


/* ============================================================
 * EDITION IDENTITY
 * ============================================================ */

export const EDITORIAL_COMPOSITION_MODES = [
  'legacy',
  'composable',
] as const

export type EditorialCompositionMode =
  (typeof EDITORIAL_COMPOSITION_MODES)[number]


export const EDITORIAL_EDITION_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'archived',
] as const

export type EditorialEditionStatus =
  (typeof EDITORIAL_EDITION_STATUSES)[number]


export type EditorialCompositionPointers = {
  id: string
  composition_mode: EditorialCompositionMode
  status: EditorialEditionStatus
  working_revision_id: string | null
  published_revision_id: string | null
  is_public: boolean
  published_at: string | null
}


/* ============================================================
 * CONTENT SCHEMA
 * ============================================================ */

export const EDITORIAL_CONTENT_SCHEMA_VERSION = 1


/* ============================================================
 * REVISION CONTRACTS
 * ============================================================ */

export const EDITORIAL_REVISION_STATUSES = [
  'draft',
  'in_review',
  'approved',
] as const

export type EditorialRevisionStatus =
  (typeof EDITORIAL_REVISION_STATUSES)[number]


export type EditorialRevisionRecord = {
  id: string

  edition_id: string

  revision_number: number

  based_on_revision_id: string | null

  based_on_revision_number: number | null

  status: EditorialRevisionStatus

  title: string

  subtitle: string | null

  description: string | null

  city: string | null

  theme_key: string | null

  design_settings: EditorialJsonObject

  author_presentation: EditorialJsonObject

  content_schema_version: number

  edit_version: number

  created_by: string | null

  updated_by: string | null

  approved_by: string | null

  approved_at: string | null

  created_at: string

  updated_at: string
}


/* ============================================================
 * REVISION METADATA MUTATIONS
 * ============================================================ */

export type EditorialRevisionMetadataPatch = Partial<
  Pick<
    EditorialRevisionRecord,
    | 'title'
    | 'subtitle'
    | 'description'
    | 'city'
    | 'theme_key'
  >
>


export const EDITORIAL_METADATA_LIMITS = {
  title: 160,
  subtitle: 300,
  description: 2000,
  city: 160,
  themeKey: 80,
} as const


/* ============================================================
 * PAGE CONTRACTS
 * ============================================================ */

export const EDITORIAL_PAGE_TYPES = [
  'cover',
  'author',
  'narrative',
  'photography',
  'video',
  'place_feature',
  'mixed_media',
  'quotation',
  'closing',
] as const

export type EditorialPageType =
  (typeof EDITORIAL_PAGE_TYPES)[number]


export type EditorialPageRecord = {
  id: string

  revision_id: string

  page_key: string

  position: number

  page_type: EditorialPageType

  layout_key: string

  presentation_settings: EditorialJsonObject

  created_at: string

  updated_at: string
}


export type EditorialPageCreateInput = {
  page_type: EditorialPageType

  layout_key?: string

  presentation_settings?: EditorialJsonObject
}


export type EditorialPageUpdateInput =
  Partial<EditorialPageCreateInput>


export const EDITORIAL_PAGE_OPERATIONS = [
  'create',
  'update',
  'reorder',
  'delete',
] as const

export type EditorialPageOperation =
  (typeof EDITORIAL_PAGE_OPERATIONS)[number]


/* ============================================================
 * BLOCK CONTRACTS
 * ============================================================ */

export const EDITORIAL_BLOCK_TYPES = [
  'heading',
  'subheading',
  'paragraph',
  'rich_text',
  'image',
  'video',
  'caption',
  'quote',
  'author_profile',
  'venue_reference',
  'collection_reference',
  'divider',
] as const

export type EditorialBlockType =
  (typeof EDITORIAL_BLOCK_TYPES)[number]


export type EditorialBlockRecord = {
  id: string

  revision_id: string

  page_id: string

  block_key: string

  position: number

  block_type: EditorialBlockType

  content: EditorialJsonObject

  presentation_settings: EditorialJsonObject

  created_at: string

  updated_at: string
}


export type EditorialBlockCreateInput = {
  block_type: EditorialBlockType

  content?: EditorialJsonObject

  presentation_settings?: EditorialJsonObject
}


export type EditorialBlockUpdateInput = {
  content?: EditorialJsonObject

  presentation_settings?: EditorialJsonObject
}


export const EDITORIAL_BLOCK_OPERATIONS = [
  'create',
  'update',
  'reorder',
  'move',
  'delete',
] as const

export type EditorialBlockOperation =
  (typeof EDITORIAL_BLOCK_OPERATIONS)[number]


/* ============================================================
 * MEDIA TYPES
 * ============================================================ */

export const EDITORIAL_MEDIA_TYPES = [
  'image',
  'video',
] as const

export type EditorialMediaType =
  (typeof EDITORIAL_MEDIA_TYPES)[number]


export const EDITORIAL_MEDIA_PROCESSING_STATUSES = [
  'pending_upload',
  'uploaded',
  'processing',
  'ready',
  'failed',
  'deleting',
] as const

export type EditorialMediaProcessingStatus =
  (typeof EDITORIAL_MEDIA_PROCESSING_STATUSES)[number]


/* ============================================================
 * SUPPORTED ORIGINAL MEDIA FORMATS
 * ============================================================ */

export const EDITORIAL_IMAGE_SOURCE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
] as const


export const EDITORIAL_VIDEO_SOURCE_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
] as const


export const EDITORIAL_MEDIA_SOURCE_MIME_TYPES = [
  ...EDITORIAL_IMAGE_SOURCE_MIME_TYPES,
  ...EDITORIAL_VIDEO_SOURCE_MIME_TYPES,
] as const


export type EditorialImageSourceMimeType =
  (typeof EDITORIAL_IMAGE_SOURCE_MIME_TYPES)[number]


export type EditorialVideoSourceMimeType =
  (typeof EDITORIAL_VIDEO_SOURCE_MIME_TYPES)[number]


export type EditorialMediaSourceMimeType =
  (typeof EDITORIAL_MEDIA_SOURCE_MIME_TYPES)[number]


/* ============================================================
 * PROCESSED MEDIA FORMATS
 * ============================================================ */

export const EDITORIAL_MEDIA_PROCESSED_MIME_TYPES = [
  'image/webp',
  'video/mp4',
] as const

export type EditorialMediaProcessedMimeType =
  (typeof EDITORIAL_MEDIA_PROCESSED_MIME_TYPES)[number]


/* ============================================================
 * MEDIA LIMITS
 *
 * Derived from Migrations 015 and 016.
 * ============================================================ */

export const EDITORIAL_MEDIA_LIMITS = {

  maximumOriginalBytes:
    50 * 1024 * 1024,

  maximumProcessedBytes:
    50 * 1024 * 1024,

  maximumVideoDurationSeconds:
    60,

  maximumVideoLongEdge:
    1920,

  maximumVideoShortEdge:
    1080,

} as const


/* ============================================================
 * PRIVATE MEDIA STORAGE
 * ============================================================ */

export const EDITORIAL_MEDIA_BUCKETS = {

  originals:
    'edition-composition-originals',

  processed:
    'edition-composition-processed',

} as const


/* ============================================================
 * FILE INPUT ACCEPT CONTRACT
 *
 * Explicit extensions accommodate browsers that do not
 * consistently supply MIME types for iPhone media files.
 *
 * This is a file-picker hint, not upload authorization.
 * ============================================================ */

export const EDITORIAL_MEDIA_ACCEPT = [

  ...EDITORIAL_MEDIA_SOURCE_MIME_TYPES,

  '.heic',

  '.heif',

  '.mov',

].join(',')


/* ============================================================
 * MEDIA ASSET RECORD
 * ============================================================ */

export type EditorialMediaAssetRecord = {
  id: string

  edition_id: string

  media_type: EditorialMediaType

  processing_status: EditorialMediaProcessingStatus

  original_storage_path: string

  processed_storage_path: string | null

  poster_storage_path: string | null

  original_mime_type:
    EditorialMediaSourceMimeType | null

  processed_mime_type:
    EditorialMediaProcessedMimeType | null

  file_size_bytes: number | null

  processed_file_size_bytes: number | null

  width: number | null

  height: number | null

  duration_seconds: number | null

  processing_attempt_count: number

  processing_error_code: string | null

  uploaded_by: string | null

  processed_at: string | null

  created_at: string

  updated_at: string
}


/* ============================================================
 * MEDIA LIFECYCLE OPERATIONS
 * ============================================================ */

export const EDITORIAL_MEDIA_LIFECYCLE_ACTIONS = [
  'confirm_upload',
  'start_processing',
  'complete_processing',
  'fail_processing',
  'reserve_deletion',
  'finalize_deletion',
] as const

export type EditorialMediaLifecycleAction =
  (typeof EDITORIAL_MEDIA_LIFECYCLE_ACTIONS)[number]


export type EditorialMediaUploadConfirmation = {
  original_mime_type: EditorialMediaSourceMimeType

  file_size_bytes: number
}


export type EditorialMediaProcessingCompletion = {
  processed_file_size_bytes: number

  width: number

  height: number

  duration_seconds?: number
}


export type EditorialMediaProcessingFailure = {
  processing_error_code: string
}


/* ============================================================
 * REVISION MEDIA ASSOCIATIONS
 * ============================================================ */

export const EDITORIAL_MEDIA_USAGE_ROLES = [
  'cover',
  'page_background',
  'block',
] as const

export type EditorialMediaUsageRole =
  (typeof EDITORIAL_MEDIA_USAGE_ROLES)[number]


export type EditorialRevisionMediaRecord = {
  id: string

  edition_id: string

  revision_id: string

  asset_id: string

  page_id: string | null

  block_id: string | null

  usage_role: EditorialMediaUsageRole

  created_at: string
}


/* ============================================================
 * EDITORIAL REFERENCES
 * ============================================================ */

export const EDITORIAL_REFERENCE_TYPES = [
  'venue',
  'collection',
] as const

export type EditorialReferenceType =
  (typeof EDITORIAL_REFERENCE_TYPES)[number]


export type EditorialReferenceRecord = {
  id: string

  revision_id: string

  page_id: string

  block_id: string | null

  reference_key: string

  reference_type: EditorialReferenceType

  venue_id: string | null

  collection_id: string | null

  created_at: string

  updated_at: string
}


/* ============================================================
 * REVISION APPROVAL OPERATIONS
 * ============================================================ */

export const EDITORIAL_REVISION_STATUS_ACTIONS = [
  'submit_for_review',
  'return_to_draft',
  'approve',
] as const

export type EditorialRevisionStatusAction =
  (typeof EDITORIAL_REVISION_STATUS_ACTIONS)[number]


/* ============================================================
 * STRUCTURAL READINESS
 *
 * Mirrors Migration 013's successful response contract.
 * ============================================================ */

export type EditorialRevisionReadiness = {
  edition_id: string

  revision_id: string

  content_schema_version: number

  structurally_ready: true

  page_count: number

  block_count: number

  media_association_count: number

  reference_count: number
}


/* ============================================================
 * PUBLICATION CONTRACTS
 * ============================================================ */

export type EditorialPublicationResult = {
  edition_id: string

  published_revision_id: string

  previous_published_revision_id: string | null

  working_revision_id: null

  revision_number: number

  edit_version: number

  status: EditorialEditionStatus

  is_public: true

  published_at: string

  approved_at: string

  first_publication: boolean
}


export type EditorialPublicationVisibilityResult = {
  edition_id: string

  published_revision_id: string | null

  working_revision_id: string | null

  status: EditorialEditionStatus

  is_public: boolean

  published_at: string | null

  approved_at: string | null

  changed: boolean
}


/* ============================================================
 * WORKING REVISION MUTATION CONTEXT
 * ============================================================ */

export type EditorialMutationContext = {
  editionId: string

  revisionId: string

  expectedEditVersion: number
}


/* ============================================================
 * INTERNAL COMPOSITION READ MODEL
 *
 * Used by authorized editorial application code.
 *
 * Public delivery will use a separate, sanitized contract
 * that excludes draft revisions, original Storage paths
 * and internal processing information.
 * ============================================================ */

export type EditorialRevisionComposition = {
  edition: EditorialCompositionPointers

  revision: EditorialRevisionRecord

  pages: EditorialPageRecord[]

  blocks: EditorialBlockRecord[]

  mediaAssets: EditorialMediaAssetRecord[]

  mediaAssociations: EditorialRevisionMediaRecord[]

  references: EditorialReferenceRecord[]
}