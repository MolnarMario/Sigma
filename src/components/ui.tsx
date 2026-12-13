// Componente comune pentru toate modulele. Țineți stilul aici, ca aplicația să arate unitar.
import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type ComponentPropsWithRef,
} from 'react'
import { isOwed } from '../lib/attendance'
import type { Attendance, SubscriptionStatus } from '../lib/types'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ── Button ──────────────────────────────────────────────────────────
type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm',
  accent: 'bg-accent-600 text-white hover:bg-accent-700 shadow-sm',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
}
const BTN_SIZE: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-base gap-2',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        'disabled:cursor-not-allowed disabled:opacity-60',
        BTN_VARIANT[variant],
        BTN_SIZE[size],
        className,
      )}
      {...rest}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}

// ── Card ────────────────────────────────────────────────────────────
export function Card({
  title,
  actions,
  children,
  className,
  padded = true,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** false pentru tabele care merg până la margine */
  padded?: boolean
}) {
  return (
    <section className={cx('rounded-2xl border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          {title && <h2 className="font-semibold text-slate-800">{title}</h2>}
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={padded ? 'p-5' : undefined}>{children}</div>
    </section>
  )
}

/** Card mic cu o cifră mare, pentru dashboard-uri. */
export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  className,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'default' | 'warning' | 'danger' | 'success'
  className?: string
}) {
  const color = {
    default: 'text-slate-900',
    warning: 'text-amber-600',
    danger: 'text-red-600',
    success: 'text-emerald-600',
  }[tone]
  return (
    <div className={cx('rounded-2xl border border-slate-200 bg-white p-4 shadow-sm', className)}>
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cx('mt-1 text-3xl font-bold tabular-nums', color)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

// ── Page header ─────────────────────────────────────────────────────
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="sigma-page-header mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ── Table ───────────────────────────────────────────────────────────
export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  className?: string
}

/**
 * <Table rows={elevi} rowKey={(c) => c.id} columns={[
 *   { key: 'nume', header: 'Nume', render: (c) => c.full_name },
 *   { key: 'clasa', header: 'Clasa', render: (c) => c.grade, className: 'text-right' },
 * ]} empty={<EmptyState title="Niciun elev" />} />
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  empty,
  stackOnNarrow,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  onRowClick?: (row: T) => void
  empty?: ReactNode
  /** Afișează etichetele lângă valori când cardul este prea îngust pentru tabel. */
  stackOnNarrow?: boolean
}) {
  if (rows.length === 0 && empty) return <>{empty}</>
  return (
    <div className={cx('overflow-x-auto', stackOnNarrow && '@container/table')}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase @max-2xl/table:sr-only">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx('px-4 py-2.5 whitespace-nowrap', c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 @max-2xl/table:block">
          {rows.map((r) => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx('@max-2xl/table:block @max-2xl/table:py-3', onRowClick && 'cursor-pointer hover:bg-brand-50/60')}
            >
              {columns.map((c) => (
                <td key={c.key} className={cx('px-4 py-3 @max-2xl/table:flex @max-2xl/table:items-baseline @max-2xl/table:justify-between @max-2xl/table:gap-4 @max-2xl/table:py-1', c.className)}>
                  {stackOnNarrow ? <>
                    <span className="hidden shrink-0 text-xs text-slate-500 @max-2xl/table:block" aria-hidden="true">{c.header}</span>
                    <div className="@max-2xl/table:text-right @max-2xl/table:wrap-anywhere">{c.render(r)}</div>
                  </> : c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Modal ───────────────────────────────────────────────────────────
/** Fereastră modală (dialog nativ: Esc închide, focusul rămâne înăuntru). */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' }[size]
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // click pe fundal
      className={cx(
        'm-auto w-[calc(100%-2rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl',
        'backdrop:bg-slate-900/40 backdrop:backdrop-blur-[1px]',
        width,
      )}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={onClose} className="-m-1 rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Închide">
              ✕
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

// ── Badge ───────────────────────────────────────────────────────────
type BadgeTone = 'gray' | 'green' | 'yellow' | 'red' | 'blue' | 'brand'
const BADGE_TONE: Record<BadgeTone, string> = {
  gray: 'bg-slate-100 text-slate-700 ring-slate-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  yellow: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
}

export function Badge({ tone = 'gray', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        BADGE_TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

const SUB_STATUS: Record<SubscriptionStatus, { tone: BadgeTone; label: string }> = {
  activ: { tone: 'green', label: 'Activ' },
  expira_curand: { tone: 'yellow', label: 'Expiră curând' },
  expirat: { tone: 'red', label: 'Expirat' },
  viitor: { tone: 'blue', label: 'Începe curând' },
}

/** Starea unui abonament (din v_subscriptions.status), opțional cu „neachitat”. */
export function SubscriptionBadge({ status, paid }: { status: SubscriptionStatus; paid?: boolean }) {
  const s = SUB_STATUS[status]
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={s.tone}>{s.label}</Badge>
      {paid === false && <Badge tone="red">Neachitat</Badge>}
    </span>
  )
}

/** Prezent, prezent cu plată restantă sau absent. */
export function AttendanceBadge({ mark }: { mark: Pick<Attendance, 'status' | 'subscription_id'> }) {
  if (mark.status === 'absent') return <Badge tone="red">Absent</Badge>
  if (isOwed(mark)) return <Badge tone="yellow">Prezent · ședință restantă</Badge>
  return <Badge tone="green">Prezent</Badge>
}

// ── Stări: încărcare, gol, eroare ───────────────────────────────────
export function Spinner({ className = 'size-6' }: { className?: string }) {
  return (
    <svg className={cx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.2" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

/** Spinner centrat, pentru o pagină sau un card care se încarcă. */
export function Loading({ label = 'Se încarcă…' }: { label?: string }) {
  return (
    <div role="status" className="sigma-page-state flex items-center justify-center gap-3 py-12 text-slate-500">
      <Spinner className="size-5 text-brand-600" />
      <span className="text-sm">{label}</span>
    </div>
  )
}

export function EmptyState({
  icon = '∅',
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="sigma-page-state flex flex-col items-center px-4 py-10 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-brand-50 text-xl text-brand-600">{icon}</div>
      <p className="mt-3 font-medium text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span>{message}</span>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Încearcă din nou
        </Button>
      )}
    </div>
  )
}

// ── Formulare ───────────────────────────────────────────────────────
const INPUT =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ' +
  'placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none ' +
  'disabled:bg-slate-50 disabled:text-slate-500'

/** Etichetă + control + eroare/indiciu. Copilul primește automat `id`-ul pentru <label>. */
function Field({ label, hint, error, id, children }: { label?: ReactNode; hint?: ReactNode; error?: string | null; id: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      {children}
      {error ? <p className="text-xs text-red-600">{error}</p> : hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
    </div>
  )
}

type FieldProps = { label?: ReactNode; hint?: ReactNode; error?: string | null }

export function Input({ label, hint, error, className, id, ...rest }: InputHTMLAttributes<HTMLInputElement> & FieldProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <input id={fid} aria-invalid={!!error} className={cx(INPUT, error && 'border-red-400', className)} {...rest} />
    </Field>
  )
}

export function Select({ label, hint, error, className, id, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & FieldProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <div className="relative">
        <select
          id={fid}
          aria-invalid={!!error}
          className={cx(INPUT, 'cursor-pointer appearance-none pr-10', error && 'border-red-400', className)}
          {...rest}
        >
          {children}
        </select>
        {/* Săgeată proprie: cea nativă stă lipită de marginea din dreapta și nu poate fi mutată. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </div>
    </Field>
  )
}

export function Textarea({ label, hint, error, className, id, ...rest }: ComponentPropsWithRef<'textarea'> & FieldProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <Field label={label} hint={hint} error={error} id={fid}>
      <textarea id={fid} rows={3} aria-invalid={!!error} className={cx(INPUT, error && 'border-red-400', className)} {...rest} />
    </Field>
  )
}
