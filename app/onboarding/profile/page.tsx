'use client'

import { useState } from 'react'

import {
  useRouter,
  useSearchParams,
} from 'next/navigation'

const VIBE_OPTIONS = [
  'rooftops',
  'cocktails',
  'coffee',
  'live music',
  'art',
  'fitness',
  'food',
  'hidden gems',
  'networking',
  'wellness',
]

const INTEREST_OPTIONS = [
  'restaurants',
  'bars',
  'events',
  'social sports',
  'music',
  'art',
  'fitness',
  'networking',
  'dating',
  'new friends',
]

const DAY_OPTIONS = [
  'weekdays',
  'fridays',
  'saturdays',
  'sundays',
]

const ALLOWED_NEXT_PATHS = [
  '/profile',
  '/onboarding/creator',
] as const

type AllowedNextPath =
  (typeof ALLOWED_NEXT_PATHS)[number]

// ============================================================
// PROFILE ONBOARDING — VISUAL SYSTEM
//
// Maintain Roam's established editorial identity.
//
// Mobile-first, understated and participation-oriented.
//
// Presentation only. No changes to profile persistence,
// authentication, onboarding destinations or data contracts.
// ============================================================

const FIELD_INPUT_CLASS =
  'block min-h-[52px] w-full rounded-xl border border-white/[0.12] bg-[#191b1e] px-4 py-3 text-base leading-6 text-[#f5f3ef] outline-none transition-colors placeholder:text-[#777773] hover:border-white/20 focus:border-[#d2ab86] focus:ring-2 focus:ring-[#d2ab86]/15 disabled:cursor-not-allowed disabled:opacity-60'

const FIELD_LABEL_CLASS =
  'mb-2 block text-[13px] font-medium leading-5 text-[#e5e1db]'

const SUPPORTING_TEXT_CLASS =
  'text-xs leading-5 text-[#a8a49d]'

const PRIMARY_ACTION_CLASS =
  'group inline-flex min-h-[54px] w-full items-center justify-between gap-5 rounded-full border border-[#e1bd99] bg-[#e1bd99] px-6 py-3.5 text-[15px] font-semibold leading-6 text-[#171512] transition-colors hover:border-[#f2d7ba] hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-60'

function getValidatedNextPath(
  value: string | null
): AllowedNextPath {
  if (
    value &&
    (
      ALLOWED_NEXT_PATHS as readonly string[]
    ).includes(value)
  ) {
    return value as AllowedNextPath
  }

  return '/profile'
}

export default function OnboardingProfilePage() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const nextPath =
    getValidatedNextPath(
      searchParams?.get('next') ?? null
    )

  // ==========================================================
  // EXISTING PROFILE PAYLOAD
  //
  // Preserve all existing fields and their original types.
  //
  // The required profile attributes are presented immediately.
  // Additional personalization remains available through an
  // optional native disclosure.
  //
  // No changes to the API payload contract.
  // ==========================================================

  const [form, setForm] = useState({
    full_name: '',
    username: '',
    instagram_handle: '',
    age_range: '',
    home_neighborhood: '',
    preferred_vibes: [] as string[],
    interest_categories: [] as string[],
    frequency: '',
    crawl_type: '',
    days_out: [] as string[],
    intent_level: '',
    personality_style: '',
    social_comfort: '',
  })

  const [loading, setLoading] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  function normalizeUsername(
    value: string
  ) {
    return value
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 30)
  }

  function toggleArrayField(
    field:
      | 'preferred_vibes'
      | 'interest_categories'
      | 'days_out',

    value: string
  ) {
    setForm((prev) => {
      const current =
        prev[field]

      const next =
        current.includes(value)
          ? current.filter(
              (item) => item !== value
            )
          : [...current, value]

      return {
        ...prev,
        [field]: next,
      }
    })
  }

  async function handleSubmit(
    e: React.FormEvent
  ) {
    e.preventDefault()

    if (loading) {
      return
    }

    setError(null)

    // ========================================================
    // UNIVERSAL PROFILE REQUIREMENTS
    //
    // Align the frontend submission requirements with the
    // existing canonical profile completion evaluator.
    //
    // - Full name
    // - Username
    // - Home city
    // - At least one preferred vibe
    // - At least one interest
    //
    // No additional personalization fields are mandatory.
    // Existing username creation requirements are preserved.
    // ========================================================

    if (!form.full_name.trim()) {
      setError(
        'Please enter your full name.'
      )
      return
    }

    if (
      form.username.trim().length < 3
    ) {
      setError(
        'Username must be at least 3 characters.'
      )
      return
    }

    if (
      !form.home_neighborhood.trim()
    ) {
      setError(
        'Please enter your home city.'
      )
      return
    }

    if (
      form.preferred_vibes.length === 0
    ) {
      setError(
        'Choose at least one preferred vibe.'
      )
      return
    }

    if (
      form.interest_categories.length === 0
    ) {
      setError(
        'Choose at least one interest.'
      )
      return
    }

    setLoading(true)

    try {
      const res = await fetch(
        '/api/profile/onboarding',
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify(form),
        }
      )

      const json =
        await res.json()

      if (!res.ok) {
        setError(
          json.details ||
          json.error ||
          'Failed to save profile'
        )

        return
      }

      router.replace(nextPath)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save profile'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="relative min-h-[100svh] bg-[#101113] text-[#f5f3ef]">
      <div className="mx-auto w-full max-w-[540px] px-5 pb-12 pt-20 sm:px-8 sm:pb-16 sm:pt-24">

        {/* ==================================================
            PROFILE ONBOARDING — INTRODUCTION

            One concise introduction.

            No progress percentages, Passport explanation,
            decorative cards or competing calls to action.
            ================================================== */}

        <header className="mb-9 sm:mb-10">
          <p
            aria-label="Roam"
            className="font-serif text-[2.75rem] leading-none tracking-[-0.075em] text-[#f5f3ef]"
          >
            roam.
          </p>

          <h1 className="mt-7 font-serif text-[clamp(2.6rem,7vw,3.65rem)] font-normal leading-[1.04] tracking-[-0.055em] text-[#f5f3ef]">
            Let&apos;s make it
            <span className="block text-[#d2ab86]">
              yours.
            </span>
          </h1>

          <p className="mt-4 max-w-[380px] text-sm leading-7 text-[#b9b4ac] sm:text-base">
            A few details to make Roam feel a little
            more like you.
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          aria-busy={loading}
        >
          <fieldset
            disabled={loading}
            className="min-w-0 space-y-8 border-0 p-0"
          >

            {/* ==============================================
                REQUIRED PROFILE — IDENTITY

                Preserve the original profile field names
                and username normalization behavior.
                ============================================== */}

            <section
              aria-labelledby="profile-identity-heading"
              className="space-y-5"
            >
              <h2
                id="profile-identity-heading"
                className="sr-only"
              >
                Your profile
              </h2>

              <Field
                label="Full name"
                htmlFor="profile-full-name"
              >
                <input
                  id="profile-full-name"
                  name="full_name"
                  required
                  type="text"
                  autoComplete="name"
                  enterKeyHint="next"
                  value={form.full_name}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      full_name: e.target.value,
                    })
                  }
                  className={FIELD_INPUT_CLASS}
                  placeholder="Your name"
                />
              </Field>

              <Field
                label="Username"
                htmlFor="profile-username"
              >
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-[#d2ab86]"
                  >
                    @
                  </span>

                  <input
                    id="profile-username"
                    name="username"
                    required
                    type="text"
                    minLength={3}
                    maxLength={30}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    aria-describedby="profile-username-help"
                    value={form.username}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        username: normalizeUsername(
                          e.target.value
                        ),
                      })
                    }
                    className={`${FIELD_INPUT_CLASS} !pl-10`}
                    placeholder="yourusername"
                  />
                </div>

                <p
                  id="profile-username-help"
                  className={`mt-2 ${SUPPORTING_TEXT_CLASS}`}
                >
                  3–30 characters. Letters, numbers
                  and underscores.
                </p>
              </Field>

              <Field
                label="Home city"
                htmlFor="profile-home-city"
              >
                <input
                  id="profile-home-city"
                  name="home_neighborhood"
                  required
                  type="text"
                  autoComplete="address-level2"
                  enterKeyHint="done"
                  value={form.home_neighborhood}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      home_neighborhood: e.target.value,
                    })
                  }
                  className={FIELD_INPUT_CLASS}
                  placeholder="Where are you based?"
                />
              </Field>
            </section>

            {/* ==============================================
                REQUIRED PROFILE — TASTE

                Preserve all existing preference options,
                option values and array-selection behavior.

                Each group requires at least one selection
                under the existing completion architecture.
                ============================================== */}

            <section
              aria-labelledby="profile-taste-heading"
              className="border-t border-white/[0.09] pt-7 sm:pt-8"
            >
              <h2
                id="profile-taste-heading"
                className="font-serif text-[1.8rem] font-normal leading-tight tracking-[-0.035em] text-[#f5f3ef] sm:text-[2rem]"
              >
                What are you into?
              </h2>

              <p className={`mt-2 ${SUPPORTING_TEXT_CLASS}`}>
                Pick at least one from each group.
              </p>

              <div className="mt-6 space-y-7">
                <ChipSection
                  title="Preferred vibes"
                  options={VIBE_OPTIONS}
                  selected={form.preferred_vibes}
                  onToggle={(value) =>
                    toggleArrayField(
                      'preferred_vibes',
                      value
                    )
                  }
                />

                <ChipSection
                  title="Interests"
                  options={INTEREST_OPTIONS}
                  selected={form.interest_categories}
                  onToggle={(value) =>
                    toggleArrayField(
                      'interest_categories',
                      value
                    )
                  }
                />
              </div>
            </section>

            {/* ==============================================
                OPTIONAL PERSONALIZATION

                Preserve every previously supported
                personalization field and option.

                Collapsed by default so optional information
                does not become an onboarding barrier.

                No changes to the existing data model.
                ============================================== */}

            <details className="group min-w-0 border-t border-white/[0.09]">
              <summary className="flex min-h-[64px] cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-6 text-[#e5e1db]">
                    Personalize a little more
                  </span>

                  <span className="mt-0.5 block text-xs leading-5 text-[#a8a49d]">
                    Optional
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className="relative flex h-6 w-6 shrink-0 items-center justify-center text-[#d2ab86]"
                >
                  <span className="absolute h-px w-3 bg-current" />

                  <span className="absolute h-3 w-px bg-current transition-transform group-open:scale-y-0 motion-reduce:transition-none" />
                </span>
              </summary>

              <div className="space-y-7 pb-3 pt-3">

                {/* Additional identity preferences */}

                <div className="space-y-5">
                  <Field
                    label="Instagram"
                    htmlFor="profile-instagram"
                  >
                    <input
                      id="profile-instagram"
                      name="instagram_handle"
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={form.instagram_handle}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          instagram_handle:
                            e.target.value,
                        })
                      }
                      className={FIELD_INPUT_CLASS}
                      placeholder="@yourhandle"
                    />
                  </Field>

                  <Field
                    label="Age range"
                    htmlFor="profile-age-range"
                  >
                    <select
                      id="profile-age-range"
                      name="age_range"
                      value={form.age_range}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          age_range: e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select age range
                      </option>

                      <option value="18-24">
                        18–24
                      </option>

                      <option value="25-34">
                        25–34
                      </option>

                      <option value="35-44">
                        35–44
                      </option>

                      <option value="45-54">
                        45–54
                      </option>

                      <option value="55+">
                        55+
                      </option>
                    </select>
                  </Field>
                </div>

                {/* Existing rhythm preferences */}

                <section
                  aria-labelledby="profile-rhythm-heading"
                  className="space-y-5 border-t border-white/[0.07] pt-6"
                >
                  <h3
                    id="profile-rhythm-heading"
                    className="font-serif text-xl font-normal tracking-[-0.025em] text-[#f5f3ef]"
                  >
                    How you like to roam
                  </h3>

                  <Field
                    label="How often do you go out?"
                    htmlFor="profile-frequency"
                  >
                    <select
                      id="profile-frequency"
                      name="frequency"
                      value={form.frequency}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          frequency: e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select frequency
                      </option>

                      <option value="rarely">
                        Rarely
                      </option>

                      <option value="monthly">
                        A few times a month
                      </option>

                      <option value="weekly">
                        Weekly
                      </option>

                      <option value="multiple_weekly">
                        Multiple times a week
                      </option>
                    </select>
                  </Field>

                  <Field
                    label="Ideal Roam style"
                    htmlFor="profile-crawl-type"
                  >
                    <select
                      id="profile-crawl-type"
                      name="crawl_type"
                      value={form.crawl_type}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          crawl_type: e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select style
                      </option>

                      <option value="low_key">
                        Low-key
                      </option>

                      <option value="curated">
                        Curated and polished
                      </option>

                      <option value="social">
                        Social and lively
                      </option>

                      <option value="adventurous">
                        Adventurous
                      </option>
                    </select>
                  </Field>

                  <ChipSection
                    title="Best days out"
                    options={DAY_OPTIONS}
                    selected={form.days_out}
                    onToggle={(value) =>
                      toggleArrayField(
                        'days_out',
                        value
                      )
                    }
                  />
                </section>

                {/* Existing social preferences */}

                <section
                  aria-labelledby="profile-social-heading"
                  className="space-y-5 border-t border-white/[0.07] pt-6"
                >
                  <h3
                    id="profile-social-heading"
                    className="font-serif text-xl font-normal tracking-[-0.025em] text-[#f5f3ef]"
                  >
                    Your social style
                  </h3>

                  <Field
                    label="What are you here for?"
                    htmlFor="profile-intent-level"
                  >
                    <select
                      id="profile-intent-level"
                      name="intent_level"
                      value={form.intent_level}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          intent_level: e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select intent
                      </option>

                      <option value="browse">
                        Just browsing
                      </option>

                      <option value="plan_soon">
                        Planning something soon
                      </option>

                      <option value="meet_people">
                        Trying to meet people
                      </option>

                      <option value="host">
                        Interested in hosting
                      </option>
                    </select>
                  </Field>

                  <Field
                    label="Personality style"
                    htmlFor="profile-personality-style"
                  >
                    <select
                      id="profile-personality-style"
                      name="personality_style"
                      value={form.personality_style}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          personality_style:
                            e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select personality style
                      </option>

                      <option value="planner">
                        Planner
                      </option>

                      <option value="spontaneous">
                        Spontaneous
                      </option>

                      <option value="curator">
                        Curator
                      </option>

                      <option value="connector">
                        Connector
                      </option>
                    </select>
                  </Field>

                  <Field
                    label="Social comfort"
                    htmlFor="profile-social-comfort"
                  >
                    <select
                      id="profile-social-comfort"
                      name="social_comfort"
                      value={form.social_comfort}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          social_comfort:
                            e.target.value,
                        })
                      }
                      className={`${FIELD_INPUT_CLASS} [color-scheme:dark]`}
                    >
                      <option value="">
                        Select comfort level
                      </option>

                      <option value="solo">
                        I usually go solo
                      </option>

                      <option value="small_group">
                        Small groups
                      </option>

                      <option value="large_group">
                        Large groups
                      </option>

                      <option value="open_to_new_people">
                        Open to meeting new people
                      </option>
                    </select>
                  </Field>
                </section>
              </div>
            </details>

            {/* ==============================================
                PROFILE SUBMISSION

                One primary action.

                Existing API persistence and validated
                continuation destination remain unchanged.

                Errors remain close to the submission action
                so the recipient does not need to scroll back
                to the top of the page to understand them.
                ============================================== */}

            <div>
              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-4 py-3 text-sm leading-6 text-red-200"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className={PRIMARY_ACTION_CLASS}
              >
                <span>
                  {loading
                    ? 'Saving your profile…'
                    : 'Continue'}
                </span>

                {loading ? (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="shrink-0 text-xl font-normal leading-none transition-transform motion-safe:group-hover:translate-x-1"
                  >
                    →
                  </span>
                )}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </main>
  )
}

// ============================================================
// PROFILE FIELD
//
// Explicit label associations improve accessibility while
// preserving the existing controlled-input architecture.
// ============================================================

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={htmlFor}
        className={FIELD_LABEL_CLASS}
      >
        {label}
      </label>

      {children}
    </div>
  )
}

// ============================================================
// PROFILE PREFERENCE CHIPS
//
// Existing option values and multi-selection behavior.
//
// Accessible pressed states, touch-friendly sizing and
// restrained selected-state presentation.
// ============================================================

function ChipSection({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string
  options: string[]
  selected: string[]
  onToggle: (value: string) => void
}) {
  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-3 text-[13px] font-medium leading-5 text-[#e5e1db]">
        {title}
      </legend>

      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active =
            selected.includes(option)

          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() =>
                onToggle(option)
              }
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium capitalize leading-5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-60 ${
                active
                  ? 'border-[#e1bd99] bg-[#e1bd99] text-[#171512]'
                  : 'border-white/[0.12] bg-white/[0.025] text-[#c9c4bc] hover:border-white/30 hover:text-[#f5f3ef]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="text-xs font-semibold"
                >
                  ✓
                </span>
              )}

              {option}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}