import type { Session } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'
import type { Profile, Role } from './types'

export interface AuthState {
  /** true până aflăm dacă există o sesiune salvată (la refresh). */
  loading: boolean
  session: Session | null
  /** Profilul din `profiles` legat de cont. null = neautentificat SAU cont neasociat. */
  profile: Profile | null
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  /** Re-citește profilul (ex. după ce userul își schimbă numele). */
  reloadProfile: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth trebuie folosit în interiorul <AuthProvider>.')
  return ctx
}

/** Unde ajunge fiecare rol după login. */
export const ROLE_HOME: Record<Role, string> = {
  admin: '/admin',
  profesor: '/profesor',
  parinte: '/parinte',
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator',
  profesor: 'Profesor',
  parinte: 'Părinte',
}

/** Mesajele Supabase Auth, în română. */
export function authErrorRo(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Email sau parolă greșită.'
  if (m.includes('email not confirmed')) return 'Emailul nu a fost confirmat încă. Verifică-ți căsuța de email.'
  if (m.includes('user already registered') || m.includes('already been registered'))
    return 'Există deja un cont cu acest email. Intră în cont cu parola ta.'
  if (m.includes('password should be at least') || m.includes('weak password'))
    return 'Parola trebuie să aibă cel puțin 6 caractere.'
  if (m.includes('unable to validate email') || m.includes('invalid format') || m.includes('email address') && m.includes('invalid'))
    return 'Adresa de email nu este validă.'
  if (m.includes('rate limit') || m.includes('too many'))
    return 'Prea multe încercări. Așteaptă un minut și încearcă din nou.'
  if (m.includes('failed to fetch') || m.includes('network'))
    return 'Nu ne putem conecta la server. Verifică conexiunea la internet.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled'))
    return 'Crearea de conturi noi este dezactivată.'
  return `A apărut o eroare: ${message}`
}
