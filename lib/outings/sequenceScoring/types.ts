// lib/outings/sequenceScoring/types.ts

import type {
  CandidateScoreComponents,
  CandidateSemanticMatch,
  SelectionPass,
  StopRole,
  VenueHours,
  VenueHoursEntry as SharedVenueHoursEntry,
  VenueRecord,
  VenueStringCollection,
} from "../types"

/**
 * Backward-compatible export for modules that historically imported
 * VenueHoursEntry from sequenceScoring/types.
 */
export type VenueHoursEntry = SharedVenueHoursEntry

/**
 * Venue shape consumed by temporal and availability scoring.
 *
 * VenueRecord already supports both structured hours and legacy string hours,
 * but this named type keeps existing temporal imports stable.
 */
export type VenueWithHours = VenueRecord & {
  hours?: VenueHours
  type?: VenueStringCollection
  vibe?: VenueStringCollection
  tags?: VenueStringCollection
  time_category?: VenueStringCollection
}

/**
 * Normalized venue features used throughout semantic-first scoring.
 *
 * These fields are optional so existing ranking and selection code can migrate
 * incrementally without requiring every caller to prepare all features first.
 */
export type CandidateNormalizedFeatures = {
  normalizedTags?: string[]
  normalizedVibes?: string[]
  normalizedTypes?: string[]
  normalizedTimeCategories?: string[]

  /**
   * Combined normalized searchable tokens across type, tags, vibe,
   * time category, name, and description.
   */
  normalizedTokens?: string[]

  hasKnownHours?: boolean
  anchorDistanceMeters?: number | null

  /**
   * energy_ramp coverage is currently incomplete, so downstream scoring must
   * treat this only as a weak optional signal.
   */
  normalizedEnergyRamp?: number | null
  hasKnownEnergyRamp?: boolean
}

/**
 * Scoring candidate used by ranking, sequence search, and final selection.
 *
 * The original required fields remain unchanged:
 * - inferredRoles
 * - distanceMeters
 * - score
 *
 * Semantic and component-level diagnostics are optional for backward
 * compatibility while the scoring pipeline is migrated.
 */
export type CandidateVenue = VenueRecord &
  CandidateNormalizedFeatures & {
    inferredRoles: StopRole[]
    distanceMeters: number | null
    score: number

    semanticMatch?: CandidateSemanticMatch | null
    scoreComponents?: Partial<CandidateScoreComponents> | null

    /**
     * Selection metadata may be attached during sequence search or validation.
     * It remains optional so ranking code does not need to know about passes.
     */
    selectedPass?: SelectionPass | null
  }

/**
 * Candidate whose role compatibility has already been inferred.
 *
 * Kept intentionally lightweight for role utilities and hard-constraint
 * checks that do not require full scoring data.
 */
export type RoleCompatibleVenue = Pick<
  VenueRecord,
  "type" | "tags" | "vibe" | "time_category" | "name"
> & {
  inferredRoles: StopRole[]
}

/**
 * Structured result returned by individual scoring modules.
 */
export type CandidateFitScore = {
  score: number
  confidence?: number | null
  matchedTokens?: string[]
  matchedTypes?: string[]
  matchedTags?: string[]
  matchedVibes?: string[]
  matchedTimeCategories?: string[]
  reasons?: string[]
}

/**
 * Consolidated scoring result used by candidateScore.ts.
 */
export type CandidateCompositeScore = {
  total: number
  components: CandidateScoreComponents
  semanticMatch?: CandidateSemanticMatch | null
}

/**
 * Sequence-level score contribution for a candidate transition.
 */
export type CandidateTransitionScore = {
  score: number
  distanceMeters: number | null
  reasons?: string[]
}

/**
 * Minimal selected-candidate representation shared by sequence search,
 * validation, debugging, and output construction.
 */
export type SelectedCandidateVenue = {
  venue: CandidateVenue
  selectedPass: SelectionPass
}