import type {
  SignaturePlacePromptKey,
} from './constants'

/* =========================================================
 * Database persistence contracts
 * ======================================================= */

export type SignaturePlacePosition =
  | 1
  | 2
  | 3
  | 4

/**
 * Input accepted by the atomic persistence RPC.
 *
 * Array order determines the saved position.
 *
 * The authenticated owner's user_id and individual
 * selection positions are assigned by the database.
 */

export type SignaturePlaceSelectionInput = {
  venue_id: string
  prompt_key: SignaturePlacePromptKey
}

export type SignaturePlacesSaveInput =
  SignaturePlaceSelectionInput[]

/**
 * Persisted signature place database row.
 */

export type SignaturePlaceRow = {
  id: string
  user_id: string
  venue_id: string
  prompt_key: string
  position: number
  created_at: string
  updated_at: string
}

/* =========================================================
 * Public-safe venue metadata
 *
 * Contains only fields required by the signature places
 * picker, editor and public profile cards.
 * ======================================================= */

export type SignaturePlaceVenue = {
  id: string

  name: string

  city: string

  canonicalCity: string | null

  address: string | null

  cover: string | null

  profileHref: string
}

/* =========================================================
 * Private editor model
 * ======================================================= */

/**
 * Venue metadata may be unavailable when an existing
 * selection becomes ineligible after being saved.
 *
 * The owner must still be able to remove or replace
 * that selection.
 */

export type SignaturePlaceEditorItem = {
  venueId: string

  promptKey: SignaturePlacePromptKey

  venue: SignaturePlaceVenue | null
}

/* =========================================================
 * Public profile model
 *
 * Ineligible and unresolved venues must be filtered
 * out before constructing this model.
 * ======================================================= */

export type PublicSignaturePlace = {
  venueId: string

  promptKey: SignaturePlacePromptKey

  position: SignaturePlacePosition

  venue: SignaturePlaceVenue
}

/* =========================================================
 * Server action result
 * ======================================================= */

export type SaveSignaturePlacesResult =
  | {
      success: true

      savedCount: number
    }
  | {
      success: false

      error: string
    }