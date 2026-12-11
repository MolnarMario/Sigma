import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** false până când .env.local (sau variabilele din Vercel) sunt completate. */
export const supabaseConfigured = Boolean(url && key)

// Cheia publishable/anon e făcută să stea în browser: securitatea vine din RLS (supabase/migrations/0003).
// NU puneți niciodată cheia secret/service_role într-o variabilă VITE_*.
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key')
