// Conturi create de admin: fără înregistrare liberă și fără emailuri de confirmare.
// Adminul alege (sau generează) o parolă, iar serverul (api/account.ts) creează contul deja confirmat.
import { supabase } from './supabase'

export const MIN_PASSWORD = 8 // la fel ca în api/account.ts

type ApiResult<T> = { data: T; error: null } | { data: null; error: string }

/** Apelează /api/account; întoarce mereu un mesaj în română la eroare. */
export async function accountApi<T>(body: Record<string, unknown>, token?: string): Promise<ApiResult<T>> {
  try {
    const response = await fetch('/api/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => null) as (T & { error?: string }) | null
    if (response.ok && payload) return { data: payload, error: null }
    return { data: null, error: payload?.error ?? `Serverul de conturi nu răspunde (${response.status}).` }
  } catch {
    return { data: null, error: 'Nu ne putem conecta la server. Verifică conexiunea la internet.' }
  }
}

/**
 * Creează contul profilului (dacă nu are) sau îi setează o parolă nouă. Doar pentru admin.
 * Pentru un părinte, serverul generează și un PIN nou pentru modul copil (`pin`), arătat o singură dată.
 */
export async function setAccountPassword(profileId: string, password: string) {
  const { data } = await supabase.auth.getSession()
  return accountApi<{ created: boolean; pin?: string; pinError?: string }>({ action: 'set-password', profileId, password }, data.session?.access_token)
}

const WORDS = [
  'soare', 'luna', 'stea', 'nor', 'ploaie', 'vant', 'munte', 'deal', 'lac', 'mare', 'rau', 'izvor',
  'brad', 'stejar', 'tei', 'pom', 'floare', 'lalea', 'mac', 'frunza', 'iarba', 'mar', 'para', 'prun',
  'cires', 'nuca', 'vulpe', 'lup', 'urs', 'iepure', 'arici', 'veverita', 'cerb', 'bufnita', 'vultur', 'barza',
  'pisica', 'catel', 'cal', 'albina', 'fluture', 'melc', 'carte', 'caiet', 'creion', 'riglă', 'compas', 'cerc',
  'patrat', 'romb', 'cub', 'sfera', 'cifra', 'suma', 'unghi', 'punct', 'drum', 'pod', 'casa', 'turn',
  'tren', 'barca', 'zmeu', 'minge',
].map(w => w.normalize('NFD').replace(/\p{M}/gu, ''))

/** Parolă ușor de citit și de dictat, de tipul „vulpe-cerc-stea-47” (~24 de biți; destul pentru o parolă temporară). */
export function generatePassword() {
  const random = new Uint32Array(4)
  crypto.getRandomValues(random)
  const words = [...random.slice(0, 3)].map(n => WORDS[n % WORDS.length])
  return [...words, String(10 + random[3]! % 90)].join('-')
}

/** Mesajul cu datele de intrare, gata de trimis pe WhatsApp sau de copiat. */
export function credentialsMessage({ name, email, phone, password, pin }: {
  name: string; email: string; phone?: string | null; password: string; pin?: string
}) {
  const login = new URL('/login', window.location.origin).href
  return [
    `Bună, ${name}! Contul tău Sigma e gata.`,
    `Intră pe ${login}`,
    `cu emailul ${email}${phone ? ` sau cu telefonul ${phone}` : ''}`,
    `și parola: ${password}`,
    ...(pin ? ['', `PIN pentru ieșirea din Modul copil: ${pin}`,
      'Păstrează-l doar pentru tine: cu el copilul ar putea ieși din modul copil.'] : []),
  ].join('\n')
}
