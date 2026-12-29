/**
 * Canonical configuration for Roam's signature places
 * profile identity initiative.
 *
 * Prompt keys must remain aligned with the database
 * constraint:
 *
 * profile_signature_places_prompt_key_check
 *
 * Existing prompt keys should remain stable.
 * Display labels may be refined independently.
 */

/* =========================================================
 * Configuration
 * ======================================================= */

export const SIGNATURE_PLACES_MAX_COUNT = 4

export const SIGNATURE_PLACES_TITLE =
  'If you know me, you know these places.'

/* =========================================================
 * Canonical prompt registry
 * ======================================================= */

export const SIGNATURE_PLACE_PROMPT_LABELS = {
  // Personal rituals

  my_morning_ritual:
    'My morning ritual',

  my_usual_haunt:
    'My usual haunt',

  my_default_answer:
    'My default answer',

  my_sunday_institution:
    'My Sunday institution',

  where_i_go_to_disappear:
    'Where I go to disappear',

  where_i_lose_track_of_time:
    'Where I lose track of time',

  somewhere_i_never_tire_of:
    'Somewhere I never tire of',

  my_home_away_from_home:
    'My home away from home',

  // Taste and cultural identity

  somewhere_that_feeds_my_curiosity:
    'Somewhere that feeds my curiosity',

  a_place_that_sums_me_up:
    'A place that sums me up',

  somewhere_that_shaped_my_taste:
    'Somewhere that shaped my taste',

  a_place_i_wish_more_people_understood:
    'A place I wish more people understood',

  an_establishment_i_have_a_soft_spot_for:
    'An establishment I have a soft spot for',

  somewhere_worth_crossing_town_for:
    'Somewhere worth crossing town for',

  a_place_ill_always_defend:
    "A place I'll always defend",

  my_preferred_form_of_escapism:
    'My preferred form of escapism',

  // Social identity

  somewhere_id_take_you:
    "Somewhere I'd take you",

  where_id_take_someone_on_a_first_date:
    "Where I'd take someone on a first date",

  where_my_friends_know_to_find_me:
    'Where my friends know to find me',

  where_one_drink_becomes_three:
    'Where one drink becomes three',

  where_id_introduce_you_to_my_city:
    "Where I'd introduce you to my city",

  where_id_reconnect_with_an_old_friend:
    "Where I'd reconnect with an old friend",

  somewhere_id_take_someone_with_good_taste:
    "Somewhere I'd take someone with particularly good taste",

  // Memory and personal history

  where_it_all_started:
    'Where it all started',

  a_place_that_feels_like_a_previous_life:
    'A place that feels like a previous life',

  somewhere_i_always_return_to:
    'Somewhere I always return to',

  a_place_attached_to_a_good_memory:
    'A place attached to a good memory',

  somewhere_that_feels_like_home:
    'Somewhere that feels like home',

  a_place_id_miss_if_i_moved_away:
    "A place I'd miss if I moved away",

  // Discovery and spontaneity

  my_favorite_accidental_discovery:
    'My favorite accidental discovery',

  somewhere_id_happily_go_alone:
    "Somewhere I'd happily go alone",

  somewhere_that_surprised_me:
    'Somewhere that surprised me',

  where_id_start_an_unplanned_afternoon:
    "Where I'd start an unplanned afternoon",

  a_place_that_deserves_a_second_visit:
    'A place that deserves a second visit',

  somewhere_worth_getting_a_little_lost_for:
    'Somewhere worth getting a little lost for',

} as const

/* =========================================================
 * Derived prompt contracts
 * ======================================================= */

export type SignaturePlacePromptKey =
  keyof typeof SIGNATURE_PLACE_PROMPT_LABELS

export const SIGNATURE_PLACE_PROMPT_KEYS =
  Object.keys(
    SIGNATURE_PLACE_PROMPT_LABELS
  ) as [
    SignaturePlacePromptKey,
    ...SignaturePlacePromptKey[],
  ]

export const SIGNATURE_PLACE_PROMPTS =
  SIGNATURE_PLACE_PROMPT_KEYS.map(
    (key) => ({
      key,
      label:
        SIGNATURE_PLACE_PROMPT_LABELS[key],
    })
  )

/* =========================================================
 * Canonical venue identity validation
 *
 * Aligned with existing Explore venue eligibility.
 * ======================================================= */

export const SIGNATURE_PLACE_VENUE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/* =========================================================
 * Prompt helpers
 * ======================================================= */

export function isSignaturePlacePromptKey(
  value: unknown
): value is SignaturePlacePromptKey {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(
      SIGNATURE_PLACE_PROMPT_LABELS,
      value
    )
  )
}

export function getSignaturePlacePromptLabel(
  promptKey: SignaturePlacePromptKey
): string {
  return SIGNATURE_PLACE_PROMPT_LABELS[
    promptKey
  ]
}