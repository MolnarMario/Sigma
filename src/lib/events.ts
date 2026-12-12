import { supabase } from './supabase'

/**
 * Șterge un eveniment (adminul: orice eveniment; profesorul: doar pe cele organizate de el).
 * RLS ascunde rândurile interzise fără eroare, așa că verificăm că s-a șters ceva.
 */
export async function deleteEvent(id: string) {
  const { data, error } = await supabase.from('events').delete().eq('id', id).select('id')
  if (!error && !data.length) {
    return { data: null, error: { message: 'Evenimentul nu mai există sau nu ai drept să-l ștergi.' } }
  }
  return { data, error }
}

export function confirmDeleteEvent(title: string) {
  return window.confirm(`Ștergi evenimentul „${title}”? Invitațiile și confirmările lui se pierd definitiv.`)
}
