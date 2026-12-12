import { supabase } from '../../lib/supabase'
import type { SubmissionView } from '../../lib/types'

/** Fișele primite de un elev, cu link-ul de rezolvare (folosit și de modul copil). */
export async function childSheets(id: string) {
  const [results, links] = await Promise.all([
    supabase.from('v_submissions').select('*').eq('child_id', id).order('due_at')
      .overrideTypes<SubmissionView[], { merge: false }>(),
    supabase.from('submissions').select('id, token').eq('child_id', id)
      .overrideTypes<{ id: string; token: string }[], { merge: false }>(),
  ])
  const tokens = new Map(links.data?.map(s => [s.id, s.token]))
  return { data: results.data?.map(s => ({ ...s, token: tokens.get(s.id) })) ?? null, error: results.error ?? links.error }
}
