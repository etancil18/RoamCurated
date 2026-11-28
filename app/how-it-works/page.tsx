
import Link from 'next/link'
import type { ReactNode } from 'react'

/* =========================================================
 * ROAM — HOW IT WORKS
 *
 * Clean, concise product introduction.
 * Server-rendered. No additional dependencies.
 * ======================================================= */

const steps = [
  {
    number: '01',
    icon: '⌕',
    title: 'Find your places',
    text: 'Explore restaurants, bars, cafés, and hidden gems in your city.',
  },
  {
    number: '02',
    icon: '↗',
    title: 'Make a Flow',
    text: 'Turn one place or a favorite vibe into a full outing.',
  },
  {
    number: '03',
    icon: '◎',
    title: 'Get out there',
    text: 'Visit your stops, check in, and earn Passport XP.',
  },
  {
    number: '04',
    icon: '✦',
    title: 'Make it yours',
    text: 'Save favorites, share Collections, and build your local reputation.',
  },
]

const flowIdeas = [
  {
    icon: '☀️',
    title: 'Slow Sunday',
    stops: 'Coffee → Shops → Brunch',
  },
  {
    icon: '♡',
    title: 'Date Night',
    stops: 'Drinks → Dinner → Cocktails',
  },
  {
    icon: '✳',
    title: 'Culture Day',
    stops: 'Gallery → Lunch → Exploring',
  },
  {
    icon: '☾',
    title: 'Night Out',
    stops: 'Dinner → Music → Late Night',
  },
]

const xpActivities = [
  { label: 'Complete a Flow stop', xp: '+25 XP' },
  { label: 'Complete a Flow', xp: '+100 XP' },
  { label: 'Visit a new venue', xp: '+5 XP' },
  { label: 'Save a guide', xp: '+10 XP' },
]

const faqs = [
  {
    question: 'What is a Flow?',
    answer:
      'A Flow is an outing made up of multiple places. Start with a venue or choose a theme, and Roam helps connect the stops.',
  },
  {
    question: 'How close do I need to be to check in?',
    answer:
      'The standard Active Flow check-in radius is 125 meters (about 410 feet) from the venue’s recorded location. GPS accuracy can affect the allowed distance.',
  },
  {
    question: 'Do I need to rate a place?',
    answer:
      'Yes, on your first check-in at a venue. Choose a rating from 1 to 5. Ratings are optional on later visits.',
  },
  {
    question: 'How do I earn XP?',
    answer:
      'Earn XP through qualifying activities such as completing Flow stops, finishing Flows, visiting new venues, and saving guides. Your Passport tracks your progress.',
  },
  {
    question: 'What is local reputation?',
    answer:
      'Reputation reflects your verified experience in different categories and cities. It is separate from Passport XP and does not depend on follower count.',
  },
  {
    question: 'What is a Collection?',
    answer:
      'A Collection is your own curated list of places, like favorite coffee shops or date-night spots. Keep it private or share it with others.',
  },
  {
    question: 'What are Editions?',
    answer:
      'Editions are visual stories featuring curated places, photography, and personal perspectives. Some include a Spotify playlist.',
  },
]

export default function HowItWorksPage() {
  return (
    <main className="min-h-screen overflow-x-clip bg-black text-white">
      {/* HERO */}

      <section className="relative px-5 pb-20 pt-28 sm:px-8 sm:pt-36">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_50%_0%,rgba(34,211,238,0.085),transparent_65%)]"
        />

        <div className="relative mx-auto max-w-5xl text-center">
          <div className="mx-auto mb-8 flex h-16 w-16 items-center justify-center rounded-[1.4rem] border border-white/10 bg-white/[0.035]">
            <img
              src="/favicon-new.ico"
              alt="Roam"
              className="h-11 w-11 rounded-xl"
            />
          </div>

          <Eyebrow>HOW ROAM WORKS</Eyebrow>

          <h1 className="mx-auto mt-5 max-w-4xl text-[clamp(3.25rem,9vw,6.75rem)] font-black leading-[0.96] tracking-[-0.07em]">
            Your city.
            <span className="block text-cyan-300">
              Your adventure.
            </span>
          </h1>

          <p className="mx-auto mt-7 max-w-xl text-base leading-8 text-zinc-400 sm:text-lg">
            Discover great places. Make plans worth
            leaving home for. Earn rewards for
            actually exploring.
          </p>

          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <PrimaryLink href="/explore">
              Start exploring
              <span aria-hidden="true">↗</span>
            </PrimaryLink>

            <SecondaryLink href="#the-basics">
              See how it works
              <span aria-hidden="true">↓</span>
            </SecondaryLink>
          </div>
        </div>
      </section>

      {/* FOUR STEPS */}

      <section
        id="the-basics"
        className="scroll-mt-24 border-t border-white/[0.07] px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="THE BASICS"
            title="Four steps. Endless possibilities."
            description="A better way to experience the city around you."
          />

          <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step) => (
              <div
                key={step.number}
                className="rounded-[1.5rem] border border-white/[0.085] bg-[#0d0d0f] p-6 transition-colors hover:border-cyan-300/20"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-cyan-300">
                    {step.number}
                  </span>

                  <span className="text-2xl text-zinc-400">
                    {step.icon}
                  </span>
                </div>

                <h3 className="mt-9 text-lg font-black tracking-tight">
                  {step.title}
                </h3>

                <p className="mt-2 text-sm leading-7 text-zinc-400">
                  {step.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FLOWS */}

      <section
        id="flows"
        className="px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="FLOWS"
            title="Less planning. More living."
            description="A Flow connects places into one outing. Start with somewhere you love or a mood you're in."
          />

          <div className="mt-9 grid gap-4 lg:grid-cols-2">
            <FeatureCard
              icon="⌖"
              label="START WITH A PLACE"
              title="Already know where you're going?"
              text="Find a venue, open its profile, and tap Build a Flow. Roam helps you plan what comes before and after."
              example="Pre-dinner drinks → Dinner reservation → Lounge"
            />

            <FeatureCard
              icon="✳"
              label="START WITH A VIBE"
              title="Not sure where to go?"
              text="Choose a theme, city, and time. Roam helps put together an outing that fits the mood."
              example="Date night · Brunch · Art · Nightlife"
            />
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {flowIdeas.map((idea) => (
              <div
                key={idea.title}
                className="rounded-[1.35rem] border border-white/[0.075] bg-white/[0.025] p-5"
              >
                <span className="text-2xl">
                  {idea.icon}
                </span>

                <h3 className="mt-4 text-base font-bold">
                  {idea.title}
                </h3>

                <p className="mt-2 text-xs leading-6 text-zinc-400">
                  {idea.stops}
                </p>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-sm text-zinc-500">
            Planning ahead? Choose a future date and
            time when supported.
          </p>
        </div>
      </section>

      {/* CHECK-IN */}

      <section
        id="check-in"
        className="border-y border-white/[0.07] bg-[#08090b] px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
          <div>
            <Eyebrow>CHECK IN</Eyebrow>

            <h2 className="mt-4 text-3xl font-black tracking-[-0.045em] sm:text-5xl">
              Showing up counts.
            </h2>

            <p className="mt-5 max-w-lg text-base leading-8 text-zinc-400">
              Visit a stop in your active Flow,
              enable location services, and check in
              while you're there.
            </p>

            <div className="mt-7 space-y-4">
              <SimpleStep
                number="1"
                text="Go to the venue."
              />
              <SimpleStep
                number="2"
                text="Open your active Flow and select Check In."
              />
              <SimpleStep
                number="3"
                text="Allow location access and verify your visit."
              />
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-cyan-300/[0.16] bg-black p-7 sm:p-9">
            <p className="text-xs font-black uppercase tracking-[0.17em] text-zinc-500">
              STANDARD CHECK-IN DISTANCE
            </p>

            <div className="mt-5 flex flex-wrap items-baseline gap-3">
              <span className="text-6xl font-black tracking-[-0.075em] text-cyan-300 sm:text-7xl">
                125
              </span>

              <span className="text-2xl font-bold">
                meters
              </span>
            </div>

            <p className="mt-2 text-sm text-zinc-400">
              About 410 feet from the venue's
              recorded location.
            </p>

            <div className="mt-7 border-t border-white/[0.09] pt-6">
              <p className="text-sm leading-7 text-zinc-300">
                For the best result, check in at
                the venue with location services
                enabled.
              </p>

              <p className="mt-3 text-xs leading-6 text-zinc-500">
                GPS accuracy can affect the permitted
                distance. Your first visit to a venue
                also requires a 1–5 rating.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* PASSPORT */}

      <section
        id="passport"
        className="px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="YOUR ROAM PASSPORT"
            title="Explore more. Level up."
            description="Your Passport tracks your adventures, XP, levels, and milestones."
          />

          <div className="mt-9 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="rounded-[1.75rem] border border-white/[0.085] bg-[#0c0d10] p-7 sm:p-8">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow>ROAM PASSPORT</Eyebrow>
                  <h3 className="mt-4 text-2xl font-black">
                    Level 1 Explorer
                  </h3>
                </div>

                <span className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm font-black">
                  0 XP
                </span>
              </div>

              <div className="mt-10 flex justify-between text-xs">
                <span className="text-zinc-500">
                  Next level
                </span>

                <span className="font-bold text-cyan-300">
                  0 / 100 XP
                </span>
              </div>

              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" />

              <p className="mt-4 text-xs text-zinc-500">
                Example starting Passport.
                Your real progress lives in your profile.
              </p>
            </div>

            <div className="rounded-[1.75rem] border border-white/[0.085] bg-[#0c0d10] p-7 sm:p-8">
              <h3 className="text-lg font-black">
                Ways to earn XP
              </h3>

              <div className="mt-5 divide-y divide-white/[0.075]">
                {xpActivities.map((activity) => (
                  <div
                    key={activity.label}
                    className="flex items-center justify-between gap-4 py-3.5 text-sm"
                  >
                    <span className="text-zinc-300">
                      {activity.label}
                    </span>

                    <span className="shrink-0 font-black text-cyan-300">
                      {activity.xp}
                    </span>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-xs leading-6 text-zinc-500">
                XP is awarded for qualifying activity.
                Not every action earns points.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* COLLECTIONS */}

      <section
        id="collections"
        className="border-y border-white/[0.07] bg-[#08090b] px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="COLLECTIONS"
            title="Good taste is worth sharing."
            description="Turn your favorite places into Collections that others can explore."
          />

          <div className="mt-9 grid gap-4 md:grid-cols-3">
            <CompactFeature
              number="01"
              title="Pick your theme"
              text="Favorite cafés, date spots, hidden gems—whatever you know best."
            />

            <CompactFeature
              number="02"
              title="Add your places"
              text="Curate destinations and add personal notes or supported media."
            />

            <CompactFeature
              number="03"
              title="Share your perspective"
              text="Keep it private or publish it for other Roamers to discover."
            />
          </div>

          <div className="mt-7 rounded-2xl border border-white/[0.075] bg-black p-5 sm:p-6">
            <p className="text-sm leading-7 text-zinc-300">
              <span className="font-bold text-cyan-300">
                Even better:
              </span>{' '}
              Your Collection can inspire someone else's
              Flow. Eligible verified activity may also
              contribute to creator attribution.
            </p>
          </div>
        </div>
      </section>

      {/* TASTEMAKERS */}

      <section
        id="tastemakers"
        className="px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="TASTEMAKERS"
            title="Discover people who know."
            description="The best recommendations often come from people who have actually been there."
          />

          <div className="mt-9 grid gap-4 lg:grid-cols-2">
            <FeatureCard
              icon="★"
              label="DISCOVER TASTEMAKERS"
              title="Find your kind of local."
              text="Explore creator profiles, favorite places, and Collections. Find people whose tastes match yours."
              example="Discover through people, not just search results."
            />

            <FeatureCard
              icon="◎"
              label="LOCAL REPUTATION"
              title="Credibility you can earn."
              text="Verified visits help build expertise in categories and cities. Eligible creators can earn public standings."
              example="Real activity matters more than follower count."
            />
          </div>

          <div className="mt-7 flex flex-col items-start gap-4 rounded-[1.5rem] border border-white/[0.075] bg-[#0c0d10] p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-black">
                Who knows your city best?
              </h3>

              <p className="mt-2 text-sm leading-6 text-zinc-400">
                Find Roamers and explore eligible
                creator rankings by city and category.
              </p>
            </div>

            <SecondaryLink href="/discover">
              Meet Roamers ↗
            </SecondaryLink>
          </div>

          <p className="mt-5 text-sm text-zinc-500">
            Passport XP tracks participation.
            Reputation reflects verified expertise.
            They're different.
          </p>
        </div>
      </section>

      {/* EDITIONS */}

      <section
        id="editions"
        className="border-y border-white/[0.07] bg-[#08090b] px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="ROAM EDITIONS"
            title="Discover the stories behind the places."
            description="A more personal way to explore the city, one story at a time."
          />

          <div className="mt-9 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-[1.75rem] border border-white/[0.085] bg-black p-7 sm:p-9">
              <div className="grid grid-cols-3 gap-3">
                <EditionPreview
                  number="01"
                  label="The story"
                  accent="cyan"
                />
                <EditionPreview
                  number="02"
                  label="The places"
                  accent="indigo"
                />
                <EditionPreview
                  number="03"
                  label="The mood"
                  accent="violet"
                />
              </div>

              <p className="mt-6 text-sm leading-7 text-zinc-400">
                Swipe through curated photography,
                featured venues, and personal stories.
                Open any featured place to learn more.
              </p>
            </div>

            <div className="flex flex-col justify-center rounded-[1.75rem] border border-white/[0.085] bg-black p-7 sm:p-9">
              <span className="text-3xl">♫</span>

              <h3 className="mt-5 text-xl font-black">
                More than a list.
              </h3>

              <p className="mt-3 text-sm leading-8 text-zinc-400">
                Collections help you find places.
                Editions help you experience the
                story behind them.
              </p>

              <p className="mt-3 text-sm leading-7 text-zinc-500">
                Selected Editions include creator
                perspectives and Spotify playlists.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* MORE TO EXPLORE */}

      <section className="px-5 py-20 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <SectionHeader
            eyebrow="BETTER TOGETHER"
            title="Make something happen."
            description="From everyday outings to special occasions, Roam helps connect the experience."
          />

          <div className="mt-9 grid gap-4 md:grid-cols-2">
            <FeatureCard
              icon="♫"
              label="EVENTS"
              title="Make a night of it."
              text="Going to a show or event? Discover places to visit before and afterward."
              example="Dinner → Concert → Drinks"
            />

            <FeatureCard
              icon="✳"
              label="HOSTING"
              title="Bring everyone along."
              text="Organize a hosted outing, invite friends, and explore together."
              example="Birthdays · Food crawls · Group adventures"
            />
          </div>

          <div className="mt-6">
            <SecondaryLink href="/events">
              Explore events ↗
            </SecondaryLink>
          </div>
        </div>
      </section>

      {/* FAQ */}

      <section
        id="faq"
        className="border-t border-white/[0.07] px-5 py-20 sm:px-8 sm:py-24"
      >
        <div className="mx-auto max-w-3xl">
          <SectionHeader
            eyebrow="GOOD TO KNOW"
            title="A few quick answers."
            description="Everything you need to get started."
          />

          <div className="mt-9 space-y-2.5">
            {faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-[1.15rem] border border-white/[0.085] bg-[#0c0d10] open:border-white/[0.16]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 text-sm font-bold leading-6 marker:hidden [&::-webkit-details-marker]:hidden">
                  <span>{faq.question}</span>

                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 text-lg text-cyan-300 transition group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>

                <p className="border-t border-white/[0.06] px-5 pb-5 pt-4 text-sm leading-7 text-zinc-400">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}

      <section className="px-5 pb-28 pt-12 sm:px-8">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] border border-white/[0.09] bg-[#0c0d10] px-6 py-16 text-center sm:px-10 sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.1),transparent_70%)]"
          />

          <div className="relative">
            <Eyebrow>YOUR CITY IS WAITING</Eyebrow>

            <h2 className="mx-auto mt-5 max-w-2xl text-4xl font-black leading-[1.06] tracking-[-0.055em] sm:text-6xl">
              Less scrolling.
              <span className="block text-cyan-300">
                More living.
              </span>
            </h2>

            <p className="mx-auto mt-5 max-w-md text-base leading-8 text-zinc-400">
              Find somewhere new. Make a Flow.
              Go make a memory.
            </p>

            <div className="mt-9">
              <PrimaryLink href="/explore">
                Start Roaming ↗
              </PrimaryLink>
            </div>

            <p className="mt-8 text-xs font-black uppercase tracking-[0.2em] text-zinc-500">
              PLAY YOUR CITY
            </p>
          </div>
        </div>
      </section>
    </main>
  )
}

/* =========================================================
 * SHARED PRESENTATION
 * ======================================================= */

function Eyebrow({
  children,
}: {
  children: ReactNode
}) {
  return (
    <p className="text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
      {children}
    </p>
  )
}

function SectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string
  title: string
  description: string
}) {
  return (
    <div className="max-w-2xl">
      <Eyebrow>{eyebrow}</Eyebrow>

      <h2 className="mt-4 text-3xl font-black leading-[1.1] tracking-[-0.045em] sm:text-4xl">
        {title}
      </h2>

      <p className="mt-4 text-sm leading-7 text-zinc-400 sm:text-base sm:leading-8">
        {description}
      </p>
    </div>
  )
}

function PrimaryLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400 px-7 py-3.5 text-sm font-black text-black transition duration-200 hover:-translate-y-0.5 hover:brightness-110"
    >
      {children}
    </Link>
  )
}

function SecondaryLink({
  href,
  children,
}: {
  href: string
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/[0.13] bg-white/[0.055] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.1]"
    >
      {children}
    </Link>
  )
}

function FeatureCard({
  icon,
  label,
  title,
  text,
  example,
}: {
  icon: string
  label: string
  title: string
  text: string
  example: string
}) {
  return (
    <div className="rounded-[1.65rem] border border-white/[0.085] bg-[#0d0d0f] p-7 sm:p-8">
      <span className="text-3xl text-cyan-300">
        {icon}
      </span>

      <p className="mt-6 text-[11px] font-black uppercase tracking-[0.17em] text-cyan-300">
        {label}
      </p>

      <h3 className="mt-3 text-xl font-black tracking-tight sm:text-2xl">
        {title}
      </h3>

      <p className="mt-3 max-w-md text-sm leading-8 text-zinc-400">
        {text}
      </p>

      <p className="mt-7 border-t border-white/[0.075] pt-5 text-xs font-medium leading-6 text-zinc-300">
        {example}
      </p>
    </div>
  )
}

function CompactFeature({
  number,
  title,
  text,
}: {
  number: string
  title: string
  text: string
}) {
  return (
    <div className="rounded-[1.5rem] border border-white/[0.085] bg-black p-6">
      <span className="text-xs font-black text-cyan-300">
        {number}
      </span>

      <h3 className="mt-5 text-lg font-black">
        {title}
      </h3>

      <p className="mt-3 text-sm leading-7 text-zinc-400">
        {text}
      </p>
    </div>
  )
}

function SimpleStep({
  number,
  text,
}: {
  number: string
  text: string
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-cyan-300/20 bg-cyan-300/[0.07] text-xs font-black text-cyan-300">
        {number}
      </span>

      <p className="pt-1 text-sm leading-7 text-zinc-300">
        {text}
      </p>
    </div>
  )
}

function EditionPreview({
  number,
  label,
  accent,
}: {
  number: string
  label: string
  accent: 'cyan' | 'indigo' | 'violet'
}) {
  const colors = {
    cyan:
      'from-cyan-300/[0.14] to-transparent',
    indigo:
      'from-indigo-300/[0.14] to-transparent',
    violet:
      'from-violet-300/[0.14] to-transparent',
  }

  return (
    <div
      className={`flex aspect-[3/4] min-w-0 flex-col justify-between rounded-xl border border-white/[0.09] bg-gradient-to-b ${colors[accent]} p-3 sm:p-5`}
    >
      <span className="text-[10px] font-bold text-white/60">
        {number}
      </span>

      <span className="text-xs font-black leading-tight sm:text-base">
        {label}
      </span>
    </div>
  )
}
