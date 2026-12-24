'use client'

import {
  useEffect,
  useId,
  useMemo,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from 'react'

import { useRouter } from 'next/navigation'

import {
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MapPinned,
  Plus,
  Trash2,
} from 'lucide-react'

import {
  saveCreatorSettingsAction,
  type SaveCreatorSettingsResult,
} from '@/app/profile/creator/actions'

import {
  COLLABORATION_CATEGORY_OPTIONS,
  CREATOR_FIELD_LIMITS,
  CREATOR_MODE_DEFAULTS,
  CREATOR_SOCIAL_PLATFORM_DEFINITIONS,
  CREATOR_SOCIAL_PLATFORM_OPTIONS,
} from '@/lib/creator/constants'

import type {
  CollaborationTag,
  CollaborationTagCategory,
  CreatorSettingsData,
  CreatorSocialLinkInput,
  CreatorSocialPlatform,
} from '@/lib/creator/types'

/* =========================================================
 * Public component contract
 * ======================================================= */

type Props = {
  settings: CreatorSettingsData
}

type EditableSocialLink = CreatorSocialLinkInput & {
  clientId: string
}

type FormFieldErrors = NonNullable<
  Extract<
    SaveCreatorSettingsResult,
    { success: false }
  >['fieldErrors']
>

/* =========================================================
 * Creator profile visual system
 *
 * Consumer-facing, mobile-first presentation.
 *
 * Existing persistence, validation and privacy contracts
 * remain authoritative.
 * ======================================================= */

const FIELD_INPUT_CLASS =
  'min-h-12 w-full min-w-0 rounded-xl border bg-[#151618] px-4 py-3 text-base text-[#f5f3ef] outline-none transition-colors placeholder:text-neutral-500 disabled:cursor-not-allowed disabled:opacity-60'

const PRIMARY_ACTION_CLASS =
  'inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#e1bd99] px-6 py-3 text-sm font-semibold text-[#171512] transition-colors hover:bg-[#f2d7ba] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e1bd99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto'

const SECONDARY_ACTION_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-[#e0dcd5] transition-colors hover:border-[#d2ab86]/50 hover:text-[#e1bd99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-50'

/* =========================================================
 * Main form
 * ======================================================= */

export default function CreatorModeForm({
  settings,
}: Props) {
  const router = useRouter()

  const [isPending, startTransition] =
    useTransition()

  const creatorProfile =
    settings.creatorProfile

  const [
    savedCreatorModeEnabled,
    setSavedCreatorModeEnabled,
  ] = useState(
    settings.baseProfile.creator_mode_enabled === true
  )

  const [
    creatorModeEnabled,
    setCreatorModeEnabled,
  ] = useState(
    settings.baseProfile.creator_mode_enabled === true
  )

  const [
    showPublicExplorationMap,
    setShowPublicExplorationMap,
  ] = useState(
    settings.baseProfile
      .show_public_exploration_map === true
  )

  const [creatorHeadline, setCreatorHeadline] =
    useState(
      settings.baseProfile.creator_headline ?? ''
    )

  const [creatorBio, setCreatorBio] =
    useState(creatorProfile?.creator_bio ?? '')

  const [primaryCity, setPrimaryCity] =
    useState(creatorProfile?.primary_city ?? '')

  const [
    availableForTravel,
    setAvailableForTravel,
  ] = useState(
    creatorProfile?.available_for_travel ??
      CREATOR_MODE_DEFAULTS.availableForTravel
  )

  const [
    acceptingCollaborations,
    setAcceptingCollaborations,
  ] = useState(
    creatorProfile?.accepting_collaborations ??
      CREATOR_MODE_DEFAULTS.acceptingCollaborations
  )

  const [publicEmail, setPublicEmail] =
    useState(creatorProfile?.public_email ?? '')

  const [socialLinks, setSocialLinks] =
    useState<EditableSocialLink[]>(() =>
      settings.socialLinks.map((link, index) => ({
        id: link.id,
        platform: link.platform,
        url: link.url,
        handle: link.handle,
        sort_order: index,
        is_public: link.is_public,
        clientId: link.id,
      }))
    )

  const [
    selectedCollaborationTagIds,
    setSelectedCollaborationTagIds,
  ] = useState<number[]>(
    settings.selectedTagIds
  )

  const [result, setResult] =
    useState<SaveCreatorSettingsResult | null>(
      null
    )

  const [
    showDisableConfirmation,
    setShowDisableConfirmation,
  ] = useState(false)

  /*
   * Existing active creators manage their settings.
   *
   * Inactive creators activate directly through the
   * primary form action, without a preliminary toggle.
   */

  const isCreating =
    !savedCreatorModeEnabled

  const selectedTagIdSet = useMemo(
    () => new Set(selectedCollaborationTagIds),
    [selectedCollaborationTagIds]
  )

  const availableSocialPlatforms =
    useMemo(() => {
      const usedPlatforms = new Set(
        socialLinks.map(
          (link) => link.platform
        )
      )

      return CREATOR_SOCIAL_PLATFORM_OPTIONS.filter(
        (option) =>
          !usedPlatforms.has(option.value)
      )
    }, [socialLinks])

  const collaborationTagsByCategory =
    useMemo(() => {
      return groupTagsByCategory(
        settings.availableTags
      )
    }, [settings.availableTags])

  const fieldErrors =
    result && !result.success
      ? result.fieldErrors
      : undefined

  const socialLinksError =
    getFirstSectionError(
      fieldErrors,
      'socialLinks'
    )

  const canAddSocialLink =
    socialLinks.length <
      CREATOR_FIELD_LIMITS.socialLinksPerCreator &&
    availableSocialPlatforms.length > 0

  const hasUnsavedChanges = useMemo(() => {
    const initialSocialLinks =
      settings.socialLinks.map(
        (link, index) => ({
          id: link.id,
          platform: link.platform,
          url: link.url,
          handle: link.handle,
          sort_order: index,
          is_public: link.is_public,
        })
      )

    const currentSocialLinks =
      normalizeSocialLinkOrder(
        socialLinks
      ).map(
        ({
          clientId: _clientId,
          ...link
        }) => link
      )

    const initialTagIds = [
      ...settings.selectedTagIds,
    ].sort((a, b) => a - b)

    const currentTagIds = [
      ...selectedCollaborationTagIds,
    ].sort((a, b) => a - b)

    return (
      creatorModeEnabled !==
        (settings.baseProfile
          .creator_mode_enabled === true) ||
      showPublicExplorationMap !==
        (settings.baseProfile
          .show_public_exploration_map === true) ||
      creatorHeadline !==
        (settings.baseProfile.creator_headline ?? '') ||
      creatorBio !==
        (creatorProfile?.creator_bio ?? '') ||
      primaryCity !==
        (creatorProfile?.primary_city ?? '') ||
      availableForTravel !==
        (creatorProfile?.available_for_travel ??
          CREATOR_MODE_DEFAULTS.availableForTravel) ||
      acceptingCollaborations !==
        (creatorProfile?.accepting_collaborations ??
          CREATOR_MODE_DEFAULTS.acceptingCollaborations) ||
      publicEmail !==
        (creatorProfile?.public_email ?? '') ||
      JSON.stringify(currentSocialLinks) !==
        JSON.stringify(initialSocialLinks) ||
      JSON.stringify(currentTagIds) !==
        JSON.stringify(initialTagIds)
    )
  }, [
    acceptingCollaborations,
    availableForTravel,
    creatorBio,
    creatorHeadline,
    creatorModeEnabled,
    creatorProfile,
    primaryCity,
    publicEmail,
    selectedCollaborationTagIds,
    settings.baseProfile.creator_headline,
    settings.baseProfile.creator_mode_enabled,
    settings.baseProfile.show_public_exploration_map,
    settings.selectedTagIds,
    settings.socialLinks,
    showPublicExplorationMap,
    socialLinks,
  ])

  function clearResult() {
    if (result) {
      setResult(null)
    }
  }

  function requestCreatorModeChange(
    enabled: boolean
  ) {
    clearResult()

    if (!enabled && creatorModeEnabled) {
      setShowDisableConfirmation(true)
      return
    }

    setCreatorModeEnabled(enabled)

    if (!enabled) {
      setShowPublicExplorationMap(false)
    }
  }

  function confirmDisableCreatorMode() {
    setCreatorModeEnabled(false)
    setShowPublicExplorationMap(false)
    setShowDisableConfirmation(false)
  }

  function updatePublicExplorationMap(
    enabled: boolean
  ) {
    clearResult()

    if (!creatorModeEnabled) {
      setShowPublicExplorationMap(false)
      return
    }

    setShowPublicExplorationMap(enabled)
  }

  function addSocialLink() {
    if (!canAddSocialLink) {
      return
    }

    clearResult()

    const nextPlatform =
      availableSocialPlatforms[0]?.value

    if (!nextPlatform) {
      return
    }

    setSocialLinks((current) => [
      ...current,
      {
        clientId: createClientId(),
        platform: nextPlatform,
        url: '',
        handle: null,
        sort_order: current.length,
        is_public:
          CREATOR_MODE_DEFAULTS.socialLinksPublic,
      },
    ])
  }

  function updateSocialLink(
    clientId: string,
    updates: Partial<EditableSocialLink>
  ) {
    clearResult()

    setSocialLinks((current) =>
      current.map((link) =>
        link.clientId === clientId
          ? {
              ...link,
              ...updates,
            }
          : link
      )
    )
  }

  function changeSocialPlatform(
    clientId: string,
    platform: CreatorSocialPlatform
  ) {
    const definition =
      CREATOR_SOCIAL_PLATFORM_DEFINITIONS[
        platform
      ]

    updateSocialLink(clientId, {
      platform,
      handle: definition.supportsHandle
        ? null
        : null,
      url: '',
    })
  }

  function removeSocialLink(clientId: string) {
    clearResult()

    setSocialLinks((current) =>
      normalizeSocialLinkOrder(
        current.filter(
          (link) =>
            link.clientId !== clientId
        )
      )
    )
  }

  function moveSocialLink(
    clientId: string,
    direction: 'up' | 'down'
  ) {
    clearResult()

    setSocialLinks((current) => {
      const currentIndex =
        current.findIndex(
          (link) =>
            link.clientId === clientId
        )

      if (currentIndex < 0) {
        return current
      }

      const targetIndex =
        direction === 'up'
          ? currentIndex - 1
          : currentIndex + 1

      if (
        targetIndex < 0 ||
        targetIndex >= current.length
      ) {
        return current
      }

      const next = [...current]

      const [movedLink] = next.splice(
        currentIndex,
        1
      )

      if (!movedLink) {
        return current
      }

      next.splice(
        targetIndex,
        0,
        movedLink
      )

      return normalizeSocialLinkOrder(next)
    })
  }

  function toggleCollaborationTag(
    tagId: number
  ) {
    clearResult()

    setSelectedCollaborationTagIds(
      (current) => {
        if (current.includes(tagId)) {
          return current.filter(
            (currentId) =>
              currentId !== tagId
          )
        }

        if (
          current.length >=
          CREATOR_FIELD_LIMITS
            .collaborationTagsPerCreator
        ) {
          return current
        }

        return [...current, tagId]
      }
    )
  }

  function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault()

    if (isPending) {
      return
    }

    setResult(null)

    /*
     * The first successful submission explicitly activates
     * Creator Mode.
     *
     * Existing creators retain the original enable/disable
     * save behavior.
     *
     * No additional mutation endpoint is introduced.
     */

    const nextCreatorModeEnabled =
      isCreating
        ? true
        : creatorModeEnabled

    const payload = {
      creatorModeEnabled:
        nextCreatorModeEnabled,

      /*
       * Initial activation never automatically publishes
       * the exploration map.
       *
       * Existing creators retain explicit opt-in controls.
       */

      showPublicExplorationMap:
        !isCreating &&
        nextCreatorModeEnabled &&
        showPublicExplorationMap,

      creatorHeadline:
        nullableTrimmedString(
          creatorHeadline
        ),

      creatorBio:
        nullableTrimmedString(
          creatorBio
        ),

      primaryCity:
        nullableTrimmedString(
          primaryCity
        ),

      availableForTravel,

      acceptingCollaborations,

      publicEmail:
        nullableTrimmedString(
          publicEmail
        ),

      /*
       * Collapsing an optional section never removes
       * its data from the persistence payload.
       *
       * An empty social link array is permitted by
       * the updated creator settings schema.
       */

      socialLinks:
        normalizeSocialLinkOrder(
          socialLinks
        ).map(
          ({
            clientId: _clientId,
            ...link
          }) => ({
            ...link,

            handle:
              nullableTrimmedString(
                link.handle
              ),
          })
        ),

      collaborationTagIds:
        selectedCollaborationTagIds,
    }

    startTransition(async () => {
      const actionResult =
        await saveCreatorSettingsAction(
          payload
        )

      setResult(actionResult)

      if (actionResult.success) {
        const savedSettings =
          actionResult.data ?? payload

        setSavedCreatorModeEnabled(
          savedSettings.creatorModeEnabled
        )

        setCreatorModeEnabled(
          savedSettings.creatorModeEnabled
        )

        setShowPublicExplorationMap(
          savedSettings.showPublicExplorationMap
        )

        router.refresh()
        scrollToFormTop()
      }
    })
  }

  const actionLabel =
    isCreating
      ? creatorProfile
        ? 'Enable Creator Mode'
        : 'Create profile'
      : !creatorModeEnabled
        ? 'Save changes'
        : 'Save changes'

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="w-full min-w-0"
        noValidate
      >
        {isCreating ? (
          <FieldError
            message={getFirstFieldError(
              fieldErrors,
              'creatorModeEnabled'
            )}
          />
        ) : (
          <CreatorModeToggleSection
            enabled={creatorModeEnabled}
            disabled={isPending}
            onChange={requestCreatorModeChange}
            error={getFirstFieldError(
              fieldErrors,
              'creatorModeEnabled'
            )}
          />
        )}

        <CreatorIdentitySection
          creatorHeadline={creatorHeadline}
          creatorBio={creatorBio}
          primaryCity={primaryCity}
          publicEmail={publicEmail}
          availableForTravel={availableForTravel}
          acceptingCollaborations={
            acceptingCollaborations
          }
          disabled={isPending}
          errors={fieldErrors}
          onCreatorHeadlineChange={
            setCreatorHeadline
          }
          onCreatorBioChange={
            setCreatorBio
          }
          onPrimaryCityChange={
            setPrimaryCity
          }
          onPublicEmailChange={
            setPublicEmail
          }
          onAvailableForTravelChange={
            setAvailableForTravel
          }
          onAcceptingCollaborationsChange={
            setAcceptingCollaborations
          }
          onInteraction={clearResult}
        />

        <CreatorCollaborationTagsSection
          tagsByCategory={
            collaborationTagsByCategory
          }
          selectedTagIds={
            selectedTagIdSet
          }
          disabled={isPending}
          required={
            isCreating || creatorModeEnabled
          }
          error={getFirstFieldError(
            fieldErrors,
            'collaborationTagIds'
          )}
          onToggle={
            toggleCollaborationTag
          }
        />

        <DisclosureSection
          title="Social links"
          optional
          initialOpen={false}
          hasError={Boolean(socialLinksError)}
          summary={
            socialLinks.length > 0
              ? `${socialLinks.length} ${
                  socialLinks.length === 1
                    ? 'link'
                    : 'links'
                }`
              : undefined
          }
        >
          <CreatorSocialLinksSection
            links={socialLinks}
            availablePlatforms={
              availableSocialPlatforms.map(
                (option) => option.value
              )
            }
            disabled={isPending}
            canAdd={canAddSocialLink}
            error={socialLinksError}
            onAdd={addSocialLink}
            onRemove={removeSocialLink}
            onMove={moveSocialLink}
            onPlatformChange={
              changeSocialPlatform
            }
            onUpdate={updateSocialLink}
          />
        </DisclosureSection>

        {!isCreating && (
          <DisclosureSection
            title="Exploration map"
            optional
            initialOpen={false}
            hasError={Boolean(
              getFirstFieldError(
                fieldErrors,
                'showPublicExplorationMap'
              )
            )}
            summary={
              creatorModeEnabled &&
              showPublicExplorationMap
                ? 'Public'
                : 'Private'
            }
          >
            <PublicExplorationMapSection
              enabled={
                showPublicExplorationMap
              }
              creatorModeEnabled={
                creatorModeEnabled
              }
              disabled={isPending}
              error={getFirstFieldError(
                fieldErrors,
                'showPublicExplorationMap'
              )}
              onChange={
                updatePublicExplorationMap
              }
            />
          </DisclosureSection>
        )}

        <FormResultMessage
          result={result}
        />

        {/* Single primary creation / save action */}

        <div className="sticky bottom-0 z-20 mt-6 border-t border-white/10 bg-[#101113]/95 px-1 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-4 backdrop-blur-xl sm:bottom-3 sm:rounded-2xl sm:border sm:px-4 sm:py-3 sm:shadow-xl sm:shadow-black/30">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {isCreating ? (
                <p className="text-xs leading-5 text-[#a8a39d]">
                  You can add more to your
                  profile later.
                </p>
              ) : (
                <p
                  aria-live="polite"
                  className={[
                    'text-xs font-medium leading-5',
                    isPending
                      ? 'text-[#e1bd99]'
                      : result?.success
                        ? 'text-emerald-300'
                        : hasUnsavedChanges
                          ? 'text-[#d9c4af]'
                          : 'text-neutral-500',
                  ].join(' ')}
                >
                  {isPending
                    ? 'Saving changes…'
                    : result?.success
                      ? 'Changes saved'
                      : hasUnsavedChanges
                        ? 'Unsaved changes'
                        : 'All changes saved'}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                isPending ||
                (
                  !isCreating &&
                  !hasUnsavedChanges
                )
              }
              className={PRIMARY_ACTION_CLASS}
            >
              {isPending ? (
                <>
                  <Loader2
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />

                  {isCreating
                    ? 'Setting up your profile…'
                    : 'Saving…'}
                </>
              ) : (
                <>
                  {actionLabel}

                  {isCreating ? (
                    <span
                      aria-hidden="true"
                      className="text-lg leading-none"
                    >
                      →
                    </span>
                  ) : (
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  )}
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {showDisableConfirmation ? (
        <DisableCreatorModeDialog
          disabled={isPending}
          onCancel={() =>
            setShowDisableConfirmation(false)
          }
          onConfirm={
            confirmDisableCreatorMode
          }
        />
      ) : null}
    </>
  )
}

/* =========================================================
 * Progressive disclosure
 *
 * Optional settings remain mounted and retain their values
 * when collapsed.
 *
 * Validation errors automatically reveal the relevant
 * settings section.
 * ======================================================= */

function DisclosureSection({
  title,
  optional = false,
  summary,
  initialOpen = false,
  hasError = false,
  children,
}: {
  title: string
  optional?: boolean
  summary?: string
  initialOpen?: boolean
  hasError?: boolean
  children: ReactNode
}) {
  const panelId = useId()

  const [expanded, setExpanded] =
    useState(initialOpen)

  useEffect(() => {
    if (hasError) {
      setExpanded(true)
    }
  }, [hasError])

  return (
    <section className="min-w-0 border-b border-white/[0.08]">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() =>
          setExpanded((current) => !current)
        }
        className="flex min-h-16 w-full min-w-0 items-center justify-between gap-4 rounded-sm py-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86]"
      >
        <span className="min-w-0">
          <span className="block text-sm font-medium text-[#f5f3ef] sm:text-[15px]">
            {title}
          </span>

          {optional && (
            <span className="mt-1 block text-xs text-neutral-500">
              Optional
            </span>
          )}
        </span>

        <span className="flex shrink-0 items-center gap-3">
          {summary && (
            <span className="text-xs text-neutral-500">
              {summary}
            </span>
          )}

          <ChevronDown
            aria-hidden="true"
            className={[
              'h-4 w-4 text-neutral-400 transition-transform motion-reduce:transition-none',
              expanded
                ? 'rotate-180'
                : '',
            ].join(' ')}
          />
        </span>
      </button>

      <div
        id={panelId}
        hidden={!expanded}
        className="min-w-0 pb-6"
      >
        {children}
      </div>
    </section>
  )
}

/* =========================================================
 * Creator Mode toggle
 *
 * Existing creators retain the ability to disable and
 * subsequently re-enable Creator Mode.
 * ======================================================= */

function CreatorModeToggleSection({
  enabled,
  disabled,
  error,
  onChange,
}: {
  enabled: boolean
  disabled: boolean
  error?: string
  onChange: (enabled: boolean) => void
}) {
  return (
    <section
      aria-labelledby="creator-mode-toggle-title"
      className="w-full min-w-0 border-b border-white/[0.08] pb-5"
    >
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="min-w-0">
          <h3
            id="creator-mode-toggle-title"
            className="text-sm font-semibold text-[#f5f3ef] sm:text-base"
          >
            Creator Mode
          </h3>

          <p className="mt-1 text-xs leading-5 text-neutral-500">
            {enabled
              ? 'Creator profile enabled'
              : 'Your profile will be hidden when you save.'}
          </p>
        </div>

        <ToggleSwitch
          checked={enabled}
          disabled={disabled}
          label={
            enabled
              ? 'Disable Creator Mode'
              : 'Enable Creator Mode'
          }
          onChange={onChange}
        />
      </div>

      <FieldError message={error} />
    </section>
  )
}

/* =========================================================
 * Public exploration map
 *
 * Existing explicit public opt-in and privacy safeguards
 * remain intact.
 * ======================================================= */

function PublicExplorationMapSection({
  enabled,
  creatorModeEnabled,
  disabled,
  error,
  onChange,
}: {
  enabled: boolean
  creatorModeEnabled: boolean
  disabled: boolean
  error?: string
  onChange: (enabled: boolean) => void
}) {
  const controlDisabled =
    disabled || !creatorModeEnabled

  return (
    <section
      aria-labelledby="public-exploration-map-title"
      className="w-full min-w-0"
    >
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <MapPinned
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-[#d2ab86]"
          />

          <div className="min-w-0">
            <h3
              id="public-exploration-map-title"
              className="text-sm font-medium text-[#f5f3ef]"
            >
              Show on public profile
            </h3>

            <p className="mt-1 text-xs text-neutral-500">
              {enabled && creatorModeEnabled
                ? 'Public'
                : 'Private'}
            </p>
          </div>
        </div>

        <ToggleSwitch
          checked={
            creatorModeEnabled && enabled
          }
          disabled={controlDisabled}
          label={
            enabled
              ? 'Hide public exploration map'
              : 'Show public exploration map'
          }
          descriptionId="public-exploration-map-privacy"
          onChange={onChange}
        />
      </div>

      <p
        id="public-exploration-map-privacy"
        className="mt-4 text-xs leading-6 text-neutral-400"
      >
        Turning this on authorizes Roam to
        display eligible venue activity on your
        public creator profile. Your raw location
        coordinates, check-in distance, device
        location accuracy, and private visit
        records are not displayed.
      </p>

      {!creatorModeEnabled ? (
        <p className="mt-3 text-xs leading-5 text-neutral-500">
          Turn on Creator Mode before making your
          exploration map public.
        </p>
      ) : null}

      <FieldError message={error} />
    </section>
  )
}

/* =========================================================
 * Creator identity
 *
 * Headline is immediately visible.
 *
 * Additional identity and commercial preferences are
 * available through progressive disclosure.
 * ======================================================= */

function CreatorIdentitySection({
  creatorHeadline,
  creatorBio,
  primaryCity,
  publicEmail,
  availableForTravel,
  acceptingCollaborations,
  disabled,
  errors,
  onCreatorHeadlineChange,
  onCreatorBioChange,
  onPrimaryCityChange,
  onPublicEmailChange,
  onAvailableForTravelChange,
  onAcceptingCollaborationsChange,
  onInteraction,
}: {
  creatorHeadline: string
  creatorBio: string
  primaryCity: string
  publicEmail: string
  availableForTravel: boolean
  acceptingCollaborations: boolean
  disabled: boolean
  errors?: FormFieldErrors
  onCreatorHeadlineChange: (
    value: string
  ) => void
  onCreatorBioChange: (
    value: string
  ) => void
  onPrimaryCityChange: (
    value: string
  ) => void
  onPublicEmailChange: (
    value: string
  ) => void
  onAvailableForTravelChange: (
    value: boolean
  ) => void
  onAcceptingCollaborationsChange: (
    value: boolean
  ) => void
  onInteraction: () => void
}) {
  const hasIdentityError = Boolean(
    getFirstFieldError(
      errors,
      'creatorBio'
    ) ||
    getFirstFieldError(
      errors,
      'primaryCity'
    )
  )

  const hasPreferenceError = Boolean(
    getFirstFieldError(
      errors,
      'publicEmail'
    ) ||
    getFirstFieldError(
      errors,
      'acceptingCollaborations'
    ) ||
    getFirstFieldError(
      errors,
      'availableForTravel'
    )
  )

  return (
    <section
      aria-label="Creator profile details"
      className="w-full min-w-0"
    >
      <div className="py-6 sm:py-7">
        <TextField
          id="creator-headline"
          label="Headline"
          value={creatorHeadline}
          placeholder="Food, culture and life in Atlanta"
          maxLength={
            CREATOR_FIELD_LIMITS.headline
          }
          description="A few words about what you love to explore."
          required
          disabled={disabled}
          error={getFirstFieldError(
            errors,
            'creatorHeadline'
          )}
          onChange={(value) => {
            onInteraction()
            onCreatorHeadlineChange(value)
          }}
        />
      </div>

      <div className="border-t border-white/[0.08]">
        <DisclosureSection
          title="About you"
          optional
          initialOpen={false}
          hasError={hasIdentityError}
        >
          <div className="space-y-5">
            <TextAreaField
              id="creator-bio"
              label="Bio"
              value={creatorBio}
              placeholder="A little about you and what you love."
              maxLength={
                CREATOR_FIELD_LIMITS.bio
              }
              rows={3}
              disabled={disabled}
              error={getFirstFieldError(
                errors,
                'creatorBio'
              )}
              onChange={(value) => {
                onInteraction()
                onCreatorBioChange(value)
              }}
            />

            <TextField
              id="creator-primary-city"
              label="Primary city"
              value={primaryCity}
              placeholder="Where are you based?"
              maxLength={
                CREATOR_FIELD_LIMITS.primaryCity
              }
              disabled={disabled}
              error={getFirstFieldError(
                errors,
                'primaryCity'
              )}
              onChange={(value) => {
                onInteraction()
                onPrimaryCityChange(value)
              }}
            />
          </div>
        </DisclosureSection>

        <DisclosureSection
          title="Contact and preferences"
          optional
          initialOpen={false}
          hasError={hasPreferenceError}
        >
          <div className="space-y-5">
            <TextField
              id="creator-public-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              label="Public email"
              value={publicEmail}
              placeholder="Email for public inquiries"
              maxLength={
                CREATOR_FIELD_LIMITS.publicEmail
              }
              description="Visible on your public creator profile when provided."
              disabled={disabled}
              error={getFirstFieldError(
                errors,
                'publicEmail'
              )}
              onChange={(value) => {
                onInteraction()
                onPublicEmailChange(value)
              }}
            />

            <div className="divide-y divide-white/[0.08] rounded-xl border border-white/10">
              <BooleanPreferenceCard
                checked={
                  acceptingCollaborations
                }
                disabled={disabled}
                title="Open to collaborations"
                error={getFirstFieldError(
                  errors,
                  'acceptingCollaborations'
                )}
                onChange={(value) => {
                  onInteraction()
                  onAcceptingCollaborationsChange(
                    value
                  )
                }}
              />

              <BooleanPreferenceCard
                checked={
                  availableForTravel
                }
                disabled={disabled}
                title="Available for travel"
                error={getFirstFieldError(
                  errors,
                  'availableForTravel'
                )}
                onChange={(value) => {
                  onInteraction()
                  onAvailableForTravelChange(
                    value
                  )
                }}
              />
            </div>
          </div>
        </DisclosureSection>
      </div>
    </section>
  )
}

/* =========================================================
 * Social links
 *
 * Social links are optional.
 *
 * Existing platform selection, limits, ordering, URL
 * derivation, visibility and removal behavior are preserved.
 * ======================================================= */

function CreatorSocialLinksSection({
  links,
  availablePlatforms,
  disabled,
  canAdd,
  error,
  onAdd,
  onRemove,
  onMove,
  onPlatformChange,
  onUpdate,
}: {
  links: EditableSocialLink[]
  availablePlatforms: CreatorSocialPlatform[]
  disabled: boolean
  canAdd: boolean
  error?: string
  onAdd: () => void
  onRemove: (clientId: string) => void
  onMove: (
    clientId: string,
    direction: 'up' | 'down'
  ) => void
  onPlatformChange: (
    clientId: string,
    platform: CreatorSocialPlatform
  ) => void
  onUpdate: (
    clientId: string,
    updates: Partial<EditableSocialLink>
  ) => void
}) {
  return (
    <section
      aria-label="Manage social links"
      className="w-full min-w-0"
    >
      <FieldError message={error} />

      {links.length > 0 ? (
        <div className="space-y-3">
          {links.map((link, index) => (
            <SocialLinkEditor
              key={link.clientId}
              link={link}
              index={index}
              totalLinks={links.length}
              availablePlatforms={
                availablePlatforms
              }
              disabled={disabled}
              onRemove={() =>
                onRemove(link.clientId)
              }
              onMove={(direction) =>
                onMove(
                  link.clientId,
                  direction
                )
              }
              onPlatformChange={(platform) =>
                onPlatformChange(
                  link.clientId,
                  platform
                )
              }
              onUpdate={(updates) =>
                onUpdate(
                  link.clientId,
                  updates
                )
              }
            />
          ))}
        </div>
      ) : (
        <p className="mb-4 text-xs leading-6 text-neutral-500 sm:text-sm">
          Connect your other profiles if
          you&apos;d like.
        </p>
      )}

      <div
        className={[
          'flex flex-wrap items-center justify-between gap-3',
          links.length > 0 ? 'mt-4' : '',
        ].join(' ')}
      >
        <button
          type="button"
          disabled={disabled || !canAdd}
          onClick={onAdd}
          className={SECONDARY_ACTION_CLASS}
        >
          <Plus
            aria-hidden="true"
            className="h-4 w-4"
          />

          Add link
        </button>

        {links.length > 0 && (
          <span className="text-xs text-neutral-500">
            {links.length.toLocaleString()}/
            {CREATOR_FIELD_LIMITS.socialLinksPerCreator.toLocaleString()}
          </span>
        )}
      </div>
    </section>
  )
}

function SocialLinkEditor({
  link,
  index,
  totalLinks,
  availablePlatforms,
  disabled,
  onRemove,
  onMove,
  onPlatformChange,
  onUpdate,
}: {
  link: EditableSocialLink
  index: number
  totalLinks: number
  availablePlatforms: CreatorSocialPlatform[]
  disabled: boolean
  onRemove: () => void
  onMove: (
    direction: 'up' | 'down'
  ) => void
  onPlatformChange: (
    platform: CreatorSocialPlatform
  ) => void
  onUpdate: (
    updates: Partial<EditableSocialLink>
  ) => void
}) {
  const definition =
    CREATOR_SOCIAL_PLATFORM_DEFINITIONS[
      link.platform
    ]

  const platformOptions = [
    link.platform,
    ...availablePlatforms.filter(
      (platform) =>
        platform !== link.platform
    ),
  ]

  const canDeriveProfileUrl =
    Boolean(
      getSocialProfileUrl(
        link.platform,
        'handle'
      )
    )

  return (
    <article className="w-full min-w-0 rounded-2xl border border-white/10 bg-[#151618] p-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#f5f3ef]">
            {definition.label}
          </p>

          <p className="mt-0.5 text-xs text-neutral-500">
            {link.is_public
              ? 'Public'
              : 'Hidden'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {totalLinks > 1 && (
            <>
              <button
                type="button"
                aria-label={`Move ${definition.label} up`}
                disabled={
                  disabled || index === 0
                }
                onClick={() => onMove('up')}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-sm text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                ↑
              </button>

              <button
                type="button"
                aria-label={`Move ${definition.label} down`}
                disabled={
                  disabled ||
                  index === totalLinks - 1
                }
                onClick={() => onMove('down')}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-sm text-neutral-400 transition-colors hover:bg-white/[0.05] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                ↓
              </button>
            </>
          )}

          <button
            type="button"
            aria-label={`Remove ${definition.label}`}
            disabled={disabled}
            onClick={onRemove}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-red-500/10 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2
              aria-hidden="true"
              className="h-4 w-4"
            />
          </button>
        </div>
      </div>

      <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="block min-w-0">
          <span className="text-xs font-medium text-neutral-300">
            Platform
          </span>

          <select
            value={link.platform}
            disabled={disabled}
            onChange={(event) =>
              onPlatformChange(
                event.target
                  .value as CreatorSocialPlatform
              )
            }
            className={`${FIELD_INPUT_CLASS} mt-2 border-white/10 focus:border-[#d2ab86]`}
          >
            {platformOptions.map(
              (platform) => (
                <option
                  key={platform}
                  value={platform}
                >
                  {
                    CREATOR_SOCIAL_PLATFORM_DEFINITIONS[
                      platform
                    ].label
                  }
                </option>
              )
            )}
          </select>
        </label>

        {definition.supportsHandle ? (
          <label className="block min-w-0">
            <span className="text-xs font-medium text-neutral-300">
              Handle
            </span>

            <input
              type="text"
              value={link.handle ?? ''}
              disabled={disabled}
              maxLength={
                CREATOR_FIELD_LIMITS.socialHandle
              }
              placeholder={
                definition.handlePlaceholder
              }
              onChange={(event) => {
                const handle =
                  normalizeSocialHandle(
                    event.target.value
                  )

                onUpdate({
                  handle,
                  url:
                    getSocialProfileUrl(
                      link.platform,
                      handle
                    ) ?? link.url,
                })
              }}
              className={`${FIELD_INPUT_CLASS} mt-2 border-white/10 focus:border-[#d2ab86]`}
            />
          </label>
        ) : (
          <div className="hidden sm:block" />
        )}
      </div>

      {canDeriveProfileUrl ? (
        link.url.trim() ? (
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${definition.label} URL`}
            className="mt-4 inline-flex max-w-full items-center gap-2 text-xs font-medium text-neutral-400 transition-colors hover:text-[#e1bd99]"
          >
            <ExternalLink
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0"
            />

            <span className="truncate">
              {getSocialProfileUrlDisplay(
                link.url
              )}
            </span>
          </a>
        ) : null
      ) : (
        <label className="mt-4 block min-w-0">
          <span className="text-xs font-medium text-neutral-300">
            Profile URL
          </span>

          <div className="relative mt-2">
            <input
              type="url"
              inputMode="url"
              value={link.url}
              disabled={disabled}
              maxLength={
                CREATOR_FIELD_LIMITS.socialUrl
              }
              placeholder={
                definition.placeholder
              }
              onChange={(event) =>
                onUpdate({
                  url: event.target.value,
                })
              }
              className={`${FIELD_INPUT_CLASS} border-white/10 pr-12 focus:border-[#d2ab86]`}
            />

            {link.url.trim() ? (
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${definition.label} URL`}
                className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-neutral-500 transition-colors hover:text-[#e1bd99]"
              >
                <ExternalLink
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              </a>
            ) : null}
          </div>
        </label>
      )}

      <div className="mt-4 flex min-h-12 items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
        <div className="flex min-w-0 items-start gap-3">
          {link.is_public ? (
            <Eye
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[#d2ab86]"
            />
          ) : (
            <EyeOff
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500"
            />
          )}

          <div className="min-w-0">
            <p className="text-sm font-medium text-neutral-200">
              Show on profile
            </p>

            <p className="mt-0.5 text-xs leading-5 text-neutral-500">
              {link.is_public
                ? 'Visible on your public creator profile.'
                : 'Saved privately.'}
            </p>
          </div>
        </div>

        <ToggleSwitch
          checked={link.is_public}
          disabled={disabled}
          label={`Show ${definition.label} on public profile`}
          onChange={(value) =>
            onUpdate({
              is_public: value,
            })
          }
        />
      </div>
    </article>
  )
}

function normalizeSocialHandle(
  value: string
): string {
  return value
    .trimStart()
    .replace(/^@+/, '')
}

function getSocialProfileUrl(
  platform: CreatorSocialPlatform,
  handle: string
): string | null {
  const normalizedHandle =
    normalizeSocialHandle(handle).trim()

  if (!normalizedHandle) {
    return null
  }

  switch (platform) {
    case 'instagram':
      return `https://www.instagram.com/${normalizedHandle}`

    case 'tiktok':
      return `https://www.tiktok.com/@${normalizedHandle}`

    case 'x':
      return `https://x.com/${normalizedHandle}`

    case 'youtube':
      return `https://www.youtube.com/@${normalizedHandle}`

    default:
      return null
  }
}

function getSocialProfileUrlDisplay(
  value: string
): string {
  try {
    const parsed = new URL(value)

    return `${parsed.hostname.replace(
      /^www\./,
      ''
    )}${parsed.pathname.replace(/\/$/, '')}`
  } catch {
    return value
  }
}

/* =========================================================
 * Collaboration tags
 *
 * Existing selection requirements and limits are preserved.
 *
 * The redundant activation requirements checklist has
 * been removed; actual validation remains server-managed.
 * ======================================================= */

function CreatorCollaborationTagsSection({
  tagsByCategory,
  selectedTagIds,
  disabled,
  required,
  error,
  onToggle,
}: {
  tagsByCategory: Record<
    CollaborationTagCategory,
    CollaborationTag[]
  >
  selectedTagIds: Set<number>
  disabled: boolean
  required: boolean
  error?: string
  onToggle: (tagId: number) => void
}) {
  const selectionCount =
    selectedTagIds.size

  const selectionLimitReached =
    selectionCount >=
    CREATOR_FIELD_LIMITS
      .collaborationTagsPerCreator

  return (
    <section
      aria-labelledby="creator-collaboration-tags-title"
      className="w-full min-w-0 border-b border-white/[0.08] py-6 sm:py-7"
    >
      <div className="flex min-w-0 items-center justify-between gap-4">
        <h3
          id="creator-collaboration-tags-title"
          className="text-sm font-medium text-[#f5f3ef] sm:text-[15px]"
        >
          Collaboration interests

          {required && (
            <span className="ml-1 text-[#d2ab86]">
              *
            </span>
          )}
        </h3>

        <span className="shrink-0 text-xs text-neutral-500">
          {selectionCount > 0
            ? `${selectionCount} selected`
            : required
              ? 'Select at least one'
              : 'Optional'}
        </span>
      </div>

      <FieldError message={error} />

      <div className="mt-5 space-y-5">
        {COLLABORATION_CATEGORY_OPTIONS.map(
          (category) => {
            const tags =
              tagsByCategory[
                category.value
              ]

            if (tags.length === 0) {
              return null
            }

            return (
              <div key={category.value}>
                <p className="text-xs font-medium text-neutral-400">
                  {category.label}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {tags.map((tag) => {
                    const selected =
                      selectedTagIds.has(
                        tag.id
                      )

                    const unavailable =
                      disabled ||
                      (
                        !selected &&
                        selectionLimitReached
                      )

                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={selected}
                        disabled={unavailable}
                        onClick={() =>
                          onToggle(tag.id)
                        }
                        className={[
                          'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-40',
                          selected
                            ? 'border-[#e1bd99] bg-[#e1bd99] text-[#171512]'
                            : 'border-white/10 bg-white/[0.025] text-neutral-300 hover:border-[#d2ab86]/50 hover:text-[#f5f3ef]',
                        ].join(' ')}
                      >
                        {selected ? (
                          <Check
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0"
                          />
                        ) : null}

                        {tag.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          }
        )}
      </div>

      {selectionLimitReached && (
        <p className="mt-4 text-xs leading-5 text-neutral-500">
          Maximum of{' '}
          {CREATOR_FIELD_LIMITS.collaborationTagsPerCreator.toLocaleString()}{' '}
          interests selected.
        </p>
      )}
    </section>
  )
}

/* =========================================================
 * Shared toggle
 * ======================================================= */

function ToggleSwitch({
  checked,
  disabled,
  label,
  descriptionId,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  label: string
  descriptionId?: string
  onChange: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={descriptionId}
      disabled={disabled}
      onClick={() =>
        onChange(!checked)
      }
      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d2ab86] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={[
          'relative block h-7 w-12 rounded-full border transition-colors',
          checked
            ? 'border-[#e1bd99] bg-[#e1bd99]'
            : 'border-white/10 bg-[#292b2e]',
        ].join(' ')}
      >
        <span
          className={[
            'absolute left-[3px] top-[3px] h-5 w-5 rounded-full transition-transform motion-reduce:transition-none',
            checked
              ? 'translate-x-5 bg-[#171512]'
              : 'translate-x-0 bg-neutral-400',
          ].join(' ')}
        />
      </span>
    </button>
  )
}

/* =========================================================
 * Shared fields
 * ======================================================= */

function TextField({
  id,
  label,
  value,
  placeholder,
  maxLength,
  required = false,
  disabled,
  type = 'text',
  inputMode,
  autoComplete,
  description,
  error,
  onChange,
}: {
  id: string
  label: string
  value: string
  placeholder?: string
  maxLength: number
  required?: boolean
  disabled: boolean
  type?: 'text' | 'email' | 'url'
  inputMode?:
    | 'text'
    | 'email'
    | 'url'
  autoComplete?: string
  description?: string
  error?: string
  onChange: (value: string) => void
}) {
  const descriptionId =
    `${id}-description`

  const errorId =
    `${id}-error`

  return (
    <label
      htmlFor={id}
      className="block min-w-0"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-[#f5f3ef]">
          {label}

          {required ? (
            <span className="ml-1 text-[#d2ab86]">
              *
            </span>
          ) : null}
        </span>

        <CharacterCount
          current={value.length}
          maximum={maxLength}
        />
      </span>

      <input
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={[
          description
            ? descriptionId
            : null,

          error
            ? errorId
            : null,
        ]
          .filter(Boolean)
          .join(' ') || undefined}
        onChange={(event) =>
          onChange(event.target.value)
        }
        className={[
          FIELD_INPUT_CLASS,
          'mt-2',
          error
            ? 'border-red-500/70 focus:border-red-400'
            : 'border-white/10 focus:border-[#d2ab86]',
        ].join(' ')}
      />

      {description ? (
        <span
          id={descriptionId}
          className="mt-2 block text-xs leading-5 text-neutral-500"
        >
          {description}
        </span>
      ) : null}

      <FieldError
        id={errorId}
        message={error}
      />
    </label>
  )
}

function TextAreaField({
  id,
  label,
  value,
  placeholder,
  maxLength,
  rows,
  disabled,
  error,
  onChange,
}: {
  id: string
  label: string
  value: string
  placeholder?: string
  maxLength: number
  rows: number
  disabled: boolean
  error?: string
  onChange: (value: string) => void
}) {
  const errorId = `${id}-error`

  return (
    <label
      htmlFor={id}
      className="block min-w-0"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-[#f5f3ef]">
          {label}
        </span>

        <CharacterCount
          current={value.length}
          maximum={maxLength}
        />
      </span>

      <textarea
        id={id}
        value={value}
        rows={rows}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={
          error
            ? errorId
            : undefined
        }
        onChange={(event) =>
          onChange(event.target.value)
        }
        className={[
          FIELD_INPUT_CLASS,
          'mt-2 resize-y leading-6',
          error
            ? 'border-red-500/70 focus:border-red-400'
            : 'border-white/10 focus:border-[#d2ab86]',
        ].join(' ')}
      />

      <FieldError
        id={errorId}
        message={error}
      />
    </label>
  )
}

function BooleanPreferenceCard({
  checked,
  disabled,
  title,
  error,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  title: string
  error?: string
  onChange: (value: boolean) => void
}) {
  return (
    <div className="min-w-0 px-4 py-2">
      <div className="flex min-h-12 items-center justify-between gap-4">
        <p className="min-w-0 text-sm font-medium text-[#f5f3ef]">
          {title}
        </p>

        <ToggleSwitch
          checked={checked}
          disabled={disabled}
          label={title}
          onChange={onChange}
        />
      </div>

      <FieldError message={error} />
    </div>
  )
}

function CharacterCount({
  current,
  maximum,
}: {
  current: number
  maximum: number
}) {
  const nearLimit =
    current >= maximum * 0.9

  /*
   * Avoid persistent visual noise on untouched fields.
   *
   * Existing field limits remain enforced.
   */

  if (current === 0) {
    return null
  }

  return (
    <span
      className={[
        'shrink-0 text-[11px] tabular-nums',
        nearLimit
          ? 'text-amber-300'
          : 'text-neutral-500',
      ].join(' ')}
    >
      {current.toLocaleString()}/
      {maximum.toLocaleString()}
    </span>
  )
}

function FieldError({
  id,
  message,
}: {
  id?: string
  message?: string
}) {
  if (!message) {
    return null
  }

  return (
    <p
      id={id}
      role="alert"
      className="mt-2 text-xs leading-5 text-red-300"
    >
      {message}
    </p>
  )
}

/* =========================================================
 * Result messages
 *
 * Successful saves are acknowledged in the existing
 * primary action area instead of a duplicate status card.
 * ======================================================= */

function FormResultMessage({
  result,
}: {
  result: SaveCreatorSettingsResult | null
}) {
  if (!result || result.success) {
    return null
  }

  return (
    <div
      role="alert"
      className="mt-5 rounded-xl border border-red-500/25 bg-red-500/[0.06] px-4 py-3"
    >
      <p className="text-sm font-medium text-red-200">
        {result.error}
      </p>
    </div>
  )
}

/* =========================================================
 * Disable confirmation
 *
 * Existing confirmation and subsequent save semantics
 * remain unchanged.
 * ======================================================= */

function DisableCreatorModeDialog({
  disabled,
  onCancel,
  onConfirm,
}: {
  disabled: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="disable-creator-mode-title"
      aria-describedby="disable-creator-mode-description"
      className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/80 p-3 text-white backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-[24px] border border-white/10 bg-[#181a1d] p-6 shadow-2xl"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <p
          id="disable-creator-mode-title"
          className="font-serif text-2xl leading-tight tracking-tight text-[#f5f3ef]"
        >
          Disable Creator Mode?
        </p>

        <p
          id="disable-creator-mode-description"
          className="mt-3 text-sm leading-6 text-neutral-400"
        >
          Your creator details, social links,
          tags, and collections will remain
          saved. Your public exploration map
          opt-in will be turned off, and the
          Creator Mode layer will be hidden from
          your public profile after you save.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={disabled}
            onClick={onCancel}
            className={SECONDARY_ACTION_CLASS}
          >
            Keep enabled
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={onConfirm}
            className="min-h-11 rounded-full bg-red-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-400 disabled:opacity-50"
          >
            Disable Creator Mode
          </button>
        </div>
      </div>
    </div>
  )
}

/* =========================================================
 * Utilities
 * ======================================================= */

function groupTagsByCategory(
  tags: CollaborationTag[]
): Record<
  CollaborationTagCategory,
  CollaborationTag[]
> {
  const grouped: Record<
    CollaborationTagCategory,
    CollaborationTag[]
  > = {
    campaign: [],
    deliverable: [],
    industry: [],
  }

  for (const tag of tags) {
    grouped[tag.category].push(tag)
  }

  return grouped
}

function normalizeSocialLinkOrder(
  links: EditableSocialLink[]
): EditableSocialLink[] {
  return links.map((link, index) => ({
    ...link,
    sort_order: index,
  }))
}

function nullableTrimmedString(
  value: string | null | undefined
): string | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value
    .trim()
    .replace(/\s+/g, ' ')

  return normalized.length > 0
    ? normalized
    : null
}

function getFirstFieldError(
  errors: FormFieldErrors | undefined,
  field: keyof FormFieldErrors
): string | undefined {
  return errors?.[field]?.[0]
}

/*
 * Surface nested social link validation errors even when
 * the optional social links section was collapsed.
 */

function getFirstSectionError(
  errors: FormFieldErrors | undefined,
  section: string
): string | undefined {
  if (!errors) {
    return undefined
  }

  const exactError =
    getFirstFieldError(
      errors,
      section as keyof FormFieldErrors
    )

  if (exactError) {
    return exactError
  }

  const nestedError =
    Object.entries(errors).find(
      ([field, messages]) =>
        field.startsWith(`${section}.`) &&
        Array.isArray(messages) &&
        messages.length > 0
    )

  return nestedError?.[1]?.[0]
}

function createClientId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }

  return [
    Date.now().toString(36),
    Math.random().toString(36).slice(2),
  ].join('-')
}

function scrollToFormTop() {
  if (typeof window === 'undefined') {
    return
  }

  window.requestAnimationFrame(() => {
    document
      .getElementById(
        'creator-settings-form-title'
      )
      ?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
  })
}