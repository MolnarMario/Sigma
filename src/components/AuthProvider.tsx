import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { accountApi } from '../lib/accounts'
import { AuthContext, authErrorRo, type AuthState } from '../lib/auth'
import { clearKidMode } from '../lib/kidMode'
import { supabase, supabaseConfigured } from '../lib/supabase'
import type { Profile } from '../lib/types'
import { toE164 } from '../lib/whatsapp'

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle()
  if (error) console.error('[auth] profil:', error.message)
  return (data as Profile | null) ?? null
}

/**
 * Ține sesiunea Supabase și profilul utilizatorului logat.
 * Sesiunea e salvată de supabase-js în localStorage, deci rezistă la refresh.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(supabaseConfigured)

  useEffect(() => {
    if (!supabaseConfigured) return
    let cancelled = false
    let currentUser: string | null = null

    const apply = async (s: Session | null) => {
      const uid = s?.user.id ?? null
      if (uid !== null && uid === currentUser) {
        setSession(s) // doar token reîmprospătat, profilul e același
        return
      }
      currentUser = uid
      // sesiunea și profilul se schimbă împreună, ca să nu apară o clipă „cont neasociat”
      if (uid) setLoading(true)
      const p = uid ? await fetchProfile(uid) : null
      if (cancelled || currentUser !== uid) return
      setSession(s)
      setProfile(p)
      setLoading(false)
    }

    // Callback-ul nu trebuie să fie async și nu trebuie să cheme supabase direct (deadlock în supabase-js),
    // de aceea amânăm cu setTimeout.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setTimeout(() => void apply(s), 0)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  /** `login` e emailul sau telefonul din profil. Telefonul trece prin server (api/account.ts). */
  const signIn = useCallback(async (login: string, password: string) => {
    const id = login.trim()
    if (id.includes('@')) {
      const { error } = await supabase.auth.signInWithPassword({ email: id.toLowerCase(), password })
      if (error) return authErrorRo(error.message)
      clearKidMode() // parola dovedește că e părintele: un mod copil rămas de la o sesiune expirată se închide
      return null
    }
    // aceeași normalizare ca la salvarea profilului (E.164), ca „+40 0722…” să găsească „+40722…”
    let phone: string
    try {
      phone = toE164(id).slice(1)
    } catch (e) {
      return /\d/.test(id) ? (e as Error).message : 'Scrie un email sau un număr de telefon valid.'
    }
    if (!phone) return 'Scrie un email sau un număr de telefon valid.'
    const tokens = await accountApi<{ access_token: string; refresh_token: string }>({ action: 'login', phone, password })
    if (tokens.data === null) return tokens.error
    const { error } = await supabase.auth.setSession(tokens.data)
    if (error) return authErrorRo(error.message)
    clearKidMode()
    return null
  }, [])

  const signOut = useCallback(async () => {
    clearKidMode()
    await supabase.auth.signOut()
  }, [])

  const reloadProfile = useCallback(async () => {
    if (session) setProfile(await fetchProfile(session.user.id))
  }, [session])

  const value = useMemo<AuthState>(
    () => ({ loading, session, profile, signIn, signOut, reloadProfile }),
    [loading, session, profile, signIn, signOut, reloadProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
