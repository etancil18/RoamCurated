import 'server-only'

import Link from 'next/link'
import { notFound } from 'next/navigation'

import { requireVenueAdmin } from '@/lib/admin/requireVenueAdmin'
import { supabaseAdmin } from '@/lib/supabase/admin'

import RoamEditionComposer, {
  type ComposerLibraryEdition,
} from '@/app/venue-admin/components/RoamEditionComposer'


export const dynamic = 'force-dynamic'


/* ============================================================
 * ROAM EDITORIAL COMPOSER
 *
 * Dedicated administration workspace for composable Editions.
 *
 * Existing legacy Editorial Studio remains independent.
 * ============================================================ */

export default async function EditorialComposerPage() {

  const auth = await requireVenueAdmin()

  if (!auth.ok) {
    notFound()
  }


  const { data, error } = await supabaseAdmin
    .from('roam_editorial_editions')
    .select(`
      id,
      title,
      city,
      status,
      is_public,
      working_revision_id,
      published_revision_id,
      updated_at
    `)
    .eq('composition_mode', 'composable')
    .order('updated_at', {
      ascending: false,
    })
    .order('id', {
      ascending: false,
    })
    .limit(100)


  if (error) {

    console.error(
      '[editorial-composer] Library retrieval failed:',

      error.code,
    )

    return (
      <main className="min-h-screen bg-[#0b1423] p-6 text-white">
        <p>Could not load the editorial composer.</p>

        <Link
          href="/venue-admin"
          className="mt-4 inline-block text-sm text-blue-300"
        >
          Return to venue administration
        </Link>
      </main>
    )

  }


  const editions =
    (data ?? []) as ComposerLibraryEdition[]


  return (
    <main className="min-h-screen bg-[#0b1423] text-white">

      <div className="mx-auto max-w-[1800px] space-y-6 p-4 sm:p-6">

        <Link
          href="/venue-admin"
          className="inline-block text-sm text-slate-400 transition hover:text-white"
        >
          ← Venue administration
        </Link>

        <RoamEditionComposer
          editions={editions}
        />

      </div>

    </main>
  )

}