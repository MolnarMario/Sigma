// Creează conturi de autentificare pentru toate profilurile din seed (admin, profesori, părinți),
// cu email confirmat și o parolă comună, ca să vă puteți loga imediat în demo.
// Trigger-ul din baza de date leagă automat fiecare cont de profilul cu același email.
//
//   npm run demo:users
//
// Necesită în .env.local: VITE_SUPABASE_URL și SUPABASE_SECRET_KEY (cheia secret / service_role).
// Rulați DOAR local; cheia secretă nu are ce căuta în browser sau în Vercel.
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const secret = process.env.SUPABASE_SECRET_KEY
const password = process.env.DEMO_PASSWORD || 'sigma2026'

if (!url || !secret) {
  console.error('Lipsesc VITE_SUPABASE_URL sau SUPABASE_SECRET_KEY din .env.local')
  process.exit(1)
}

const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

const { data: profiles, error } = await admin
  .from('profiles')
  .select('email, role, full_name, user_id')
  .order('role')
if (error) {
  console.error('Nu pot citi profilurile:', error.message)
  process.exit(1)
}

for (const p of profiles) {
  if (p.user_id) {
    console.log(`=  ${p.email.padEnd(32)} există deja`)
    continue
  }
  const { error: e } = await admin.auth.admin.createUser({
    email: p.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: p.full_name },
  })
  console.log(e ? `✗  ${p.email.padEnd(32)} ${e.message}` : `✓  ${p.email.padEnd(32)} ${p.role}`)
}

console.log(`\nParola pentru toate conturile: ${password}`)
