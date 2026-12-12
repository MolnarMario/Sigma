import type { Role } from '../lib/types'

/** Cine e persoana din avatar: un rol de cont sau un elev (elevii n-au cont). */
export type AvatarKind = Role | 'elev'

/**
 * Culorile pe rol — aceleași peste tot, ca să recunoști dintr-o privire cine e cine:
 * profesor = violet, părinte = chihlimbar, elev = albastru-cer, admin = verdele Sigma.
 * Clasele sunt scrise întregi (nu compuse) ca Tailwind să le găsească la build.
 */
const KIND_STYLE: Record<AvatarKind, string> = {
  admin: 'bg-brand-600 text-white ring-brand-700/20',
  profesor: 'bg-violet-100 text-violet-800 ring-violet-300',
  parinte: 'bg-amber-100 text-amber-800 ring-amber-300',
  elev: 'bg-sky-100 text-sky-800 ring-sky-300',
}

const AVATAR_LABEL: Record<AvatarKind, string> = {
  admin: 'Administrator',
  profesor: 'Profesor',
  parinte: 'Părinte',
  elev: 'Elev',
}

const SIZE: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'size-7 text-[11px]',
  md: 'size-9 text-sm',
  lg: 'size-11 text-base',
}

/** Primele litere din primele două cuvinte; sare peste titluri ca „Prof.” sau „Dr.”. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w && !w.endsWith('.'))
    .slice(0, 2)
    .map((w) => Array.from(w)[0]!.toLocaleUpperCase('ro'))
    .join('')
}

/**
 * Cerculeț cu inițialele, colorat după rol. E decorativ (numele apare oricum lângă el),
 * dar `title` spune rolul la hover.
 */
export function Avatar({
  name,
  kind,
  size = 'md',
  className = '',
}: {
  name: string
  kind: AvatarKind
  size?: keyof typeof SIZE
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      title={AVATAR_LABEL[kind]}
      className={`grid shrink-0 place-items-center rounded-full font-semibold ring-1 select-none ${SIZE[size]} ${KIND_STYLE[kind]} ${className}`}
    >
      {initialsOf(name) || '?'}
    </span>
  )
}
