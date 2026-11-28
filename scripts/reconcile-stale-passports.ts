import { loadEnvConfig } from '@next/env'

const USERS = [
  {
    username: 'jono',
    userId:
      '645f3d15-1ca7-4972-9f55-01f28a5c0160',
  },
  {
    username: 'indynation',
    userId:
      'e445970d-edb9-48c0-af97-9764020f7f8e',
  },
  {
    username: 'bigbills',
    userId:
      'cb96804f-e7b5-4556-9add-fec7cdb9de30',
  },
] as const

async function main(): Promise<void> {
  loadEnvConfig(process.cwd())

  const {
    rebuildPublicPassportStats,
  } = await import(
    '@/lib/passport/rebuildPublicPassportStats'
  )

  let succeeded = 0
  let failed = 0

  for (const {
    username,
    userId,
  } of USERS) {
    console.info(
      `[passport-reconcile] Rebuilding ${username}...`
    )

    try {
      const result =
        await rebuildPublicPassportStats(
          userId
        )

      succeeded += 1

      console.info(
        `[passport-reconcile] ✓ ${username}`,
        {
          userId,
          venueVisits:
            result.stats
              .venueVisits,
          passportXp:
            result.snapshot.xp,
          passportLevel:
            result.snapshot.level,
          progressToNextLevel:
            result.snapshot
              .progressToNextLevel,
          progressPercent:
            result.snapshot
              .progressPercent,
          updatedAt:
            result.updatedAt,
        }
      )
    } catch (error) {
      failed += 1

      console.error(
        `[passport-reconcile] ✕ ${username}`,
        {
          userId,
          error:
            error instanceof Error
              ? error.message
              : String(error),
        }
      )
    }
  }

  console.info(
    '[passport-reconcile] Complete.',
    {
      processed: USERS.length,
      succeeded,
      failed,
    }
  )

  if (failed > 0) {
    process.exitCode = 1
  }
}

void main().catch(
  (error: unknown) => {
    console.error(
      '[passport-reconcile] Fatal failure:',
      error instanceof Error
        ? error.message
        : String(error)
    )

    process.exitCode = 1
  }
)