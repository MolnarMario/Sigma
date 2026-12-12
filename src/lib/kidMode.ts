// Modul copil: părintele îi dă telefonul copilului, care vede doar fișele lui.
// Starea e pe dispozitiv (localStorage), legată de profilul părintelui: pe alt telefon părintele
// rămâne în contul normal. Toate tab-urile deschise se blochează și se deblochează împreună.
// Ieșirea cere PIN-ul, verificat în baza de date (kid_mode_exit), niciodată în browser.
import { useMemo, useSyncExternalStore } from 'react'

const KEY = 'sigma.kidMode'
const CHANGE = 'sigma:kid-mode'

export interface KidMode {
  /** profilul părintelui care a pornit modul copil */
  profileId: string
  childId: string
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function write(value: string | null) {
  try {
    if (value === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, value)
  } catch {
    // fără localStorage (mod privat strict) modul copil ține doar până la refresh
    memory = value
  }
  window.dispatchEvent(new Event(CHANGE))
}

let memory: string | null = null
const snapshot = () => read() ?? memory

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange) // alte tab-uri
  window.addEventListener(CHANGE, onChange) // același tab
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE, onChange)
  }
}

/** Modul copil activ pentru acest părinte, sau null. */
export function useKidMode(profileId: string | undefined): KidMode | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  return useMemo(() => {
    if (!raw || !profileId) return null
    try {
      const mode = JSON.parse(raw) as Partial<KidMode>
      return mode.profileId === profileId && typeof mode.childId === 'string'
        ? { profileId, childId: mode.childId } : null
    } catch {
      return null
    }
  }, [raw, profileId])
}

export function startKidMode(mode: KidMode) {
  write(JSON.stringify(mode))
}

/** Apelat doar după ce baza de date a acceptat PIN-ul, la ieșirea din cont sau la un login cu parolă. */
export function clearKidMode() {
  memory = null
  write(null)
}
