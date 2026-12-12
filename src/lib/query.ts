import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'

/** Ce întoarce orice interogare supabase-js: `{ data, error }`. */
type SupabaseResult<T> = { data: T | null; error: { message: string; code?: string } | null }

/** Erorile Postgres/PostgREST frecvente, în română. */
export function dbErrorRo(error: { message: string; code?: string }): string {
  const m = error.message
  switch (error.code) {
    case '23505':
      if (/profiles_phone_key/.test(m)) return 'Numărul de telefon e deja folosit la alt profil.'
      return 'Există deja o înregistrare cu aceste date.'
    case '23503':
      return 'Înregistrarea e folosită în altă parte și nu poate fi ștearsă sau modificată.'
    case '23502':
      return 'Lipsește un câmp obligatoriu.'
    case '23514':
      if (/profiles_phone_e164/.test(m)) return 'Telefonul trebuie scris cu prefixul țării, de ex. +40 722 123 456.'
      return 'Una dintre valori nu e permisă.'
    case '42501':
      return 'Nu ai drept să faci această operație.'
    case 'PGRST116':
      return 'Nu am găsit înregistrarea.'
  }
  if (/row-level security/i.test(m)) return 'Nu ai drept să faci această operație.'
  if (/failed to fetch|network/i.test(m)) return 'Nu ne putem conecta la server. Verifică conexiunea la internet.'
  if (/jwt expired/i.test(m)) return 'Sesiunea a expirat. Intră din nou în cont.'
  // Mesajele din triggerele noastre (raise exception) sunt deja în română.
  return m
}

export interface QueryState<T> {
  data: T | null
  error: string | null
  loading: boolean
  /** Re-rulează interogarea (ex. după o modificare). Datele vechi rămân afișate cât se încarcă. */
  refetch: () => Promise<void>
}

/**
 * Rulează o interogare Supabase la montare și când se schimbă `deps`.
 *
 *   const { data, loading, error, refetch } = useQuery(
 *     () => supabase.from('v_subscriptions').select('*').eq('child_id', id), [id])
 */
export function useQuery<T>(fn: () => PromiseLike<SupabaseResult<T>>, deps: DependencyList): QueryState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn // mereu ultima versiune, fără să re-rulăm interogarea la fiecare render
  })
  const runId = useRef(0)

  const run = useCallback(async () => {
    const id = ++runId.current
    setLoading(true)
    try {
      const res = await fnRef.current()
      if (id !== runId.current) return // a pornit între timp altă interogare
      setData(res.data)
      setError(res.error ? dbErrorRo(res.error) : null)
    } catch (e) {
      if (id !== runId.current) return
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (id === runId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- e chiar scopul hook-ului: sincronizare cu serverul
    void run()
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, loading, refetch: run }
}

export interface MutationState<A extends unknown[], T> {
  /** Întoarce `{ data, error }`; eroarea e deja tradusă. Nu aruncă excepții. */
  mutate: (...args: A) => Promise<{ data: T | null; error: string | null }>
  loading: boolean
  error: string | null
}

/**
 * O operație de scriere, cu stare de încărcare și eroare.
 *
 *   const save = useMutation((c: Partial<Child>) => supabase.from('children').insert(c).select().single())
 *   const { error } = await save.mutate({ full_name, grade })
 *   if (error) toast.error(error); else toast.success('Salvat')
 */
export function useMutation<A extends unknown[], T>(
  fn: (...args: A) => PromiseLike<SupabaseResult<T>>,
): MutationState<A, T> {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })

  const mutate = useCallback(async (...args: A) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fnRef.current(...args)
      const err = res.error ? dbErrorRo(res.error) : null
      setError(err)
      return { data: res.data, error: err }
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e)
      setError(err)
      return { data: null, error: err }
    } finally {
      setLoading(false)
    }
  }, [])

  return { mutate, loading, error }
}
