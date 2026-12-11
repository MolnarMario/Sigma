import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AuthContext, authErrorRo, type AuthState } from '../lib/auth'
import { supabase, supabaseConfigured } from '../lib/supabase'
import type { Profile } from '../lib/types'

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

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    return error ? authErrorRo(error.message) : null
  }, [])

  const signUp = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password })
    if (error) return authErrorRo(error.message)
    // Cu „Confirm email” activ, Supabase nu întoarce sesiune (și nici eroare pentru email deja folosit).
    if (!data.session) return 'Ți-am trimis un email de confirmare. După confirmare, intră în cont de aici.'
    return null
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const reloadProfile = useCallback(async () => {
    if (session) setProfile(await fetchProfile(session.user.id))
  }, [session])

  const value = useMemo<AuthState>(
    () => ({ loading, session, profile, signIn, signUp, signOut, reloadProfile }),
    [loading, session, profile, signIn, signUp, signOut, reloadProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
