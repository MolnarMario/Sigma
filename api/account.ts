// Funcție Vercel (și middleware în `npm run dev`, vezi vite.config.ts) pentru conturile create de admin.
//
//   POST /api/account { action: 'set-password', profileId, password }   (doar admin, cu Bearer token)
//     → creează contul de autentificare al profilului (deja confirmat, fără email) sau îi schimbă parola.
//       Pentru un părinte generează și un PIN nou de 6 cifre pentru modul copil, întors o singură dată
//       ({ created, pin }) ca să ajungă pe WhatsApp odată cu parola; în baza de date rămâne doar hash-ul.
//       Dacă doar PIN-ul eșuează, răspunsul e tot 200, cu { created, pinError }.
//   POST /api/account { action: 'login', phone, password }               (public)
//     → login cu telefonul din profil; întoarce sesiunea doar dacă parola e corectă,
//       deci nimeni nu poate afla emailul cuiva pornind de la telefon.
//
// Are nevoie de SUPABASE_SECRET_KEY (doar pe server, niciodată cu prefix VITE_).
import { randomInt } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

type Body = Record<string, unknown>
type Clients = { admin: ReturnType<typeof createClient>; anon: () => ReturnType<typeof createClient> }

const MIN_PASSWORD = 8 // la fel ca în src/lib/accounts.ts
const WINDOW_MINUTES = 15 // limita: 5 încercări pe număr în 15 minute (în SQL: claim_login_attempt)
const json = (status: number, body: unknown) => Response.json(body, { status })

function clients(): Clients | null {
  const url = process.env.VITE_SUPABASE_URL
  const secret = process.env.SUPABASE_SECRET_KEY
  const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !secret || !publishable) return null
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  return { admin: createClient(url, secret, options), anon: () => createClient(url, publishable, options) }
}

/** Mesajele Supabase Auth care pot apărea aici, în română. */
function ro(message: string) {
  const m = message.toLowerCase()
  if (m.includes('already been registered') || m.includes('already registered'))
    return 'Există deja un cont cu acest email, dar nu e legat de profil. Verifică emailul profilului.'
  if (m.includes('password') && (m.includes('at least') || m.includes('weak')))
    return `Parola trebuie să aibă cel puțin ${MIN_PASSWORD} caractere.`
  if (m.includes('rate limit') || m.includes('too many')) return 'Prea multe încercări. Așteaptă un minut și încearcă din nou.'
  return message
}

// Formatul „web handler” al funcțiilor Vercel: un `fetch` exportat implicit.
export default { fetch: handle }

async function handle(request: Request) {
  if (request.method !== 'POST') return json(405, { error: 'Folosește POST.' })
  const c = clients()
  if (!c) return json(500, { error: 'Serverul nu e configurat: lipsește SUPABASE_SECRET_KEY.' })
  let body: Body
  try {
    body = await request.json() as Body
  } catch {
    return json(400, { error: 'Cerere invalidă.' })
  }
  if (body.action === 'login') return login(c, body)
  if (body.action === 'set-password') return setPassword(c, request, body)
  return json(400, { error: 'Acțiune necunoscută.' })
}

async function login(c: Clients, body: Body) {
  // clientul trimite deja numărul ca toE164 din src/lib/whatsapp.ts, fără „+”; păstrăm și „0722 …” → „40722…”
  const digits = (typeof body.phone === 'string' ? body.phone.replace(/\D/g, '') : '')
    .replace(/^00/, '').replace(/^0/, '40')
  const password = typeof body.password === 'string' ? body.password : ''
  if (!/^[1-9]\d{7,14}$/.test(digits) || !password) return json(400, { error: 'Completează telefonul și parola.' })
  const phone = '+' + digits

  // Supabase Auth vede doar IP-ul serverului, deci limităm noi încercările, pe număr de telefon.
  // Încercarea se rezervă atomic înainte de verificarea parolei și se șterge doar la succes.
  const claim = await c.admin.rpc('claim_login_attempt', { p_phone: phone } as never)
  if (claim.error) {
    // fără limită nu verificăm parole (ex. migrația login_attempts nu e aplicată); emailul merge în continuare
    console.error('[api/account] claim_login_attempt:', claim.error.message)
    return json(503, { error: 'Login-ul cu telefonul nu e disponibil acum. Intră cu emailul.' })
  }
  if (claim.data !== true)
    return json(429, { error: `Prea multe încercări greșite. Încearcă din nou peste ${WINDOW_MINUTES} minute sau intră cu emailul.` })

  // Migrația telefon_e164 face telefonul unic, deci găsim cel mult un cont; limita de 3 rămâne
  // doar ca plasă de siguranță pentru o bază în care migrația încă nu e aplicată.
  const { data: profiles, error } = await c.admin.from('profiles').select('user_id')
    .eq('phone', phone).not('user_id', 'is', null).limit(3)
  if (error) return json(500, { error: error.message })
  for (const { user_id } of profiles as { user_id: string }[]) {
    const { data: found } = await c.admin.auth.admin.getUserById(user_id)
    const email = found.user?.email
    if (!email) continue
    const { data, error: failed } = await c.anon().auth.signInWithPassword({ email, password })
    if (data.session) {
      await c.admin.from('login_attempts').delete().eq('phone', phone)
      return json(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token })
    }
    if (failed && !/invalid login credentials/i.test(failed.message)) return json(400, { error: ro(failed.message) })
  }
  // încercarea rezervată rămâne, inclusiv pentru numere fără cont (altfel s-ar afla care numere au cont)
  return json(401, { error: 'Telefon sau parolă greșită.' })
}

async function setPassword(c: Clients, request: Request, body: Body) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const { data: caller } = token ? await c.admin.auth.getUser(token) : { data: { user: null } }
  if (!caller.user) return json(401, { error: 'Sesiunea a expirat. Intră din nou în cont.' })
  const { data: me } = await c.admin.from('profiles').select('role').eq('user_id', caller.user.id).maybeSingle()
  if ((me as { role: string } | null)?.role !== 'admin') return json(403, { error: 'Doar adminul poate crea conturi.' })

  const password = typeof body.password === 'string' ? body.password : ''
  if (password.length < MIN_PASSWORD || password.length > 72)
    return json(400, { error: `Parola trebuie să aibă între ${MIN_PASSWORD} și 72 de caractere.` })
  if (typeof body.profileId !== 'string') return json(400, { error: 'Lipsește profilul.' })
  const { data, error } = await c.admin.from('profiles').select('id, email, role, full_name, user_id')
    .eq('id', body.profileId).maybeSingle()
  if (error) return json(500, { error: error.message })
  const target = data as { id: string; email: string; role: string; full_name: string; user_id: string | null } | null
  if (!target) return json(404, { error: 'Nu am găsit profilul.' })
  if (target.role === 'admin') return json(403, { error: 'Parola unui admin se schimbă din Supabase.' })

  // PIN-ul modului copil se schimbă doar după ce contul a reușit, ca un PIN nou să nu rămână activ
  // fără să ajungă la părinte. Dacă PIN-ul nu merge, contul e totuși gata și PIN-ul vechi rămâne valabil.
  const done = async (created: boolean) => {
    if (target.role !== 'parinte') return json(200, { created })
    const pin = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const { error: failed } = await c.admin.rpc('set_kid_pin', { p_profile: target.id, p_pin: pin } as never)
    if (!failed) return json(200, { created, pin })
    console.error('[api/account] set_kid_pin:', failed.message)
    return json(200, { created, pinError: 'PIN-ul pentru modul copil nu a putut fi generat (rămâne cel vechi, dacă există). ' +
      'Încearcă din nou „Resetează parola”.' })
  }

  if (target.user_id) {
    // email_confirm repară și conturile vechi rămase neconfirmate
    const { error: failed } = await c.admin.auth.admin.updateUserById(target.user_id, { password, email_confirm: true })
    return failed ? json(400, { error: ro(failed.message) }) : done(false)
  }
  const { data: created, error: failed } = await c.admin.auth.admin.createUser({
    email: target.email, password, email_confirm: true, user_metadata: { full_name: target.full_name },
  })
  if (failed || !created.user) return json(400, { error: ro(failed?.message ?? 'Contul nu a putut fi creat.') })
  // trigger-ul handle_new_auth_user leagă deja contul de profil; ne asigurăm, fără să suprascriem
  await c.admin.from('profiles').update({ user_id: created.user.id } as never).eq('id', target.id).is('user_id', null)
  return done(true)
}
