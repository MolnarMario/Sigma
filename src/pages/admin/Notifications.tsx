// Outbox-ul de notificări: triggerele scriu în `notifications`, adminul le trimite manual pe WhatsApp
// printr-un link wa.me (mesajul e deja scris, el doar apasă „Trimite” în WhatsApp). Fără API, deci
// aplicația nu poate ști dacă mesajul a plecat: marcăm „trimisă” la deschidere, cu „Mută înapoi”.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, Modal, PageHeader, Select } from '../../components/ui'
import { dbErrorRo, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Notification, NotificationKind, NotificationStatus, Role } from '../../lib/types'
import { waLink, waText } from '../../lib/whatsapp'
import { linkStyle, matches } from './admin'

type Row = Notification & {
  profiles: { full_name: string; phone: string | null; role: Role } | null
  children: { full_name: string } | null
  /** Doar pentru invitațiile în așteptare: când începe evenimentul, `null` dacă a fost șters (anulat). */
  eventStart?: string | null
}

type Tab = 'pending' | 'sent' | 'all'
const TABS: { tab: Tab; label: string }[] = [
  { tab: 'pending', label: 'De trimis' },
  { tab: 'sent', label: 'Trimise' },
  { tab: 'all', label: 'Toate' },
]
const LIMIT = 500

const KIND_LABEL: Record<NotificationKind, string> = {
  abonament_expira: 'Abonament pe terminate',
  abonament_expirat: 'Abonament expirat',
  reminder_plata: 'Reminder de plată',
  eveniment_nou: 'Eveniment nou',
  fisa_noua: 'Fișă nouă',
  rezultat_fisa: 'Rezultat fișă',
  absenta: 'Absență',
  feedback_nou: 'Feedback',
  prezenta_restanta: 'Prezență restantă',
}

const STATUS: Record<NotificationStatus, { tone: 'yellow' | 'green' | 'gray' | 'red'; label: string }> = {
  in_asteptare: { tone: 'yellow', label: 'De trimis' },
  trimis: { tone: 'green', label: 'Trimisă' },
  simulat: { tone: 'gray', label: 'Simulată' },
  esuat: { tone: 'red', label: 'Eșuată' },
}

/** Invitațiile la evenimente trimit spre `/parinte/evenimente/<id>`; de aici aflăm evenimentul. */
const EVENT_LINK = /^\/parinte\/evenimente\/([0-9a-f-]{36})$/i
const eventIdOf = (n: Pick<Row, 'kind' | 'link'>) => n.kind === 'eveniment_nou' ? n.link?.match(EVENT_LINK)?.[1] ?? null : null

/**
 * O invitație se mai trimite doar cât evenimentul e încă în viitor: după ce a început sau dacă a fost
 * anulat (șters), mesajul nu mai are rost. Întoarce motivul, sau `null` dacă se poate trimite.
 */
function staleEvent(n: Row): string | null {
  if (n.status !== 'in_asteptare' || n.eventStart === undefined) return null
  if (n.eventStart === null) return 'Eveniment anulat'
  return new Date(n.eventStart).getTime() <= Date.now() ? 'Eveniment trecut' : null
}

/** Adaugă la invitațiile în așteptare data de început a evenimentului (pe bucăți, ca URL-ul să rămână scurt). */
async function withEventStart(rows: Row[]) {
  const ids = [...new Set(rows.filter(n => n.status === 'in_asteptare').map(eventIdOf).filter(id => id !== null))]
  const starts = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('events').select('id, starts_at').in('id', ids.slice(i, i + 100))
    if (error) return { data: null, error }
    for (const e of data) starts.set(e.id, e.starts_at)
  }
  return {
    data: rows.map(n => {
      const id = n.status === 'in_asteptare' ? eventIdOf(n) : null
      return id ? { ...n, eventStart: starts.get(id) ?? null } : n
    }),
    error: null,
  }
}

/** Telefonul actual al părintelui; cel copiat în notificare la creare e doar rezervă. */
const phoneOf = (n: Row) => n.profiles?.phone ?? n.phone

function when(value: string) {
  return new Date(value).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' })
}

/** Marchează notificarea trimisă. Condiția pe stare evită suprascrierea dacă altcineva a schimbat-o între timp. */
async function markSent(id: string) {
  return supabase.from('notifications').update({ status: 'trimis', sent_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'in_asteptare')
}

export default function Notifications() {
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('pending')
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [queue, setQueue] = useState<Row[] | null>(null)
  const list = useQuery(async () => {
    let q = supabase.from('notifications').select('*, profiles(full_name, phone, role), children(full_name)')
    if (tab === 'pending') q = q.eq('status', 'in_asteptare')
    if (tab === 'sent') q = q.in('status', ['trimis', 'simulat'])
    // În așteptare: cele mai vechi primele, ca o coadă. În rest: cele mai noi primele.
    const { data, error } = await q.order('created_at', { ascending: tab === 'pending' }).limit(LIMIT)
      .overrideTypes<Row[], { merge: false }>()
    return error ? { data: null, error } : withEventStart(data)
  }, [tab])
  const pending = useQuery(async () => {
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
      .eq('status', 'in_asteptare')
    return { data: count, error }
  }, [])
  const refresh = () => Promise.all([list.refetch(), pending.refetch()])

  const rows = (list.data ?? []).filter(n => (!kind || n.kind === kind) &&
    matches([n.profiles?.full_name, n.children?.full_name, phoneOf(n), n.message].join(' '), search))
  const sendable = rows.filter(n => n.status === 'in_asteptare' && phoneOf(n) && !staleEvent(n))

  const setStatus = async (n: Row, status: NotificationStatus) => {
    const { error } = status === 'trimis' ? await markSent(n.id)
      : await supabase.from('notifications').update({ status, sent_at: null }).eq('id', n.id)
    if (error) toast.error(dbErrorRo(error))
    void refresh()
  }

  const remove = async (n: Row) => {
    const { error } = await supabase.from('notifications').delete().eq('id', n.id).eq('status', 'in_asteptare')
    if (error) toast.error(dbErrorRo(error))
    void refresh()
  }

  return (
    <>
      <PageHeader title="Notificări WhatsApp"
        subtitle="Mesajele generate de aplicație. Le trimiți tu, din WhatsApp-ul tău, cu textul deja scris."
        actions={tab === 'pending' && sendable.length > 0 &&
          <Button onClick={() => setQueue(sendable)}>Trimite pe rând ({sendable.length})</Button>} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          {TABS.map(t => (
            <Button key={t.tab} variant={tab === t.tab ? 'primary' : 'ghost'} aria-pressed={tab === t.tab}
              onClick={() => setTab(t.tab)}>
              {t.label}
              {t.tab === 'pending' && !!pending.data &&
                <Badge tone={tab === t.tab ? 'brand' : 'yellow'}>{pending.data}</Badge>}
            </Button>
          ))}
          <div className="min-w-40 flex-1 max-sm:basis-full">
            <Input type="search" aria-label="Caută" placeholder="Caută după părinte, elev, telefon sau text"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select aria-label="Tip" value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">Toate tipurile</option>
            {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </div>
        {list.error ? <div className="px-4 pb-4"><ErrorBox message={list.error} onRetry={list.refetch} /></div>
          : !list.data ? <Loading />
          : !rows.length ? <EmptyState icon="✓" title={tab === 'pending' && !search && !kind
              ? 'Nicio notificare de trimis' : 'Nicio notificare găsită'}
              description={tab === 'pending' && !search && !kind
                ? 'Absențele, feedbackul, evenimentele, fișele și abonamentele pe terminate apar aici automat.' : undefined} />
          : <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {rows.map(n => <NotificationItem key={n.id} n={n} onStatus={s => void setStatus(n, s)}
                onRemove={() => void remove(n)} />)}
            </ul>}
        {list.data?.length === LIMIT &&
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Sunt afișate doar ultimele {LIMIT}.</p>}
      </Card>
      {queue && <SendQueue queue={queue} onClose={() => { setQueue(null); void refresh() }} />}
    </>
  )
}

function NotificationItem({ n, onStatus, onRemove }: {
  n: Row; onStatus: (s: NotificationStatus) => void; onRemove: () => void
}) {
  const phone = phoneOf(n)
  const status = STATUS[n.status]
  const stale = staleEvent(n)
  return (
    <li className="space-y-3 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <Avatar name={n.profiles?.full_name ?? ''} kind={n.profiles?.role ?? null} />
          <div className="min-w-0">
            <p className="font-medium text-slate-900">
              {n.profiles?.full_name ?? 'Destinatar șters'}
              {phone ? <span className="ml-2 text-sm font-normal text-slate-500 tabular-nums">{phone}</span>
                : <Badge tone="red" className="ml-2">Fără telefon</Badge>}
            </p>
            <p className="text-xs text-slate-500">
              {n.children && n.child_id && <><Link className={linkStyle} to={'/admin/elevi/' + n.child_id}>{n.children.full_name}</Link> · </>}
              <time dateTime={n.created_at}>{when(n.created_at)}</time>
              {n.sent_at && n.status !== 'in_asteptare' && <> · trimisă {when(n.sent_at)}</>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge tone="blue">{KIND_LABEL[n.kind]}</Badge>
          <Badge tone={status.tone}>{status.label}</Badge>
          {stale && <Badge tone="gray">{stale}</Badge>}
        </div>
      </div>
      <Bubble n={n} />
      {stale ? <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-500">Invitația nu se mai trimite: evenimentul {stale === 'Eveniment anulat'
          ? 'a fost anulat' : 'a început deja'}.</p>
        <Button size="sm" variant="ghost" onClick={onRemove}>Șterge</Button>
      </div> : <div className="flex flex-wrap items-center gap-2">
        {phone && <WhatsAppButton phone={phone} n={n} secondary={n.status !== 'in_asteptare'}
          onOpen={() => n.status === 'in_asteptare' && onStatus('trimis')} />}
        {!phone && n.child_id && <Link className={linkStyle + ' text-sm'} to={'/admin/elevi/' + n.child_id}>
          Adaugă telefonul părintelui din fișa elevului →</Link>}
        {n.status === 'in_asteptare'
          ? <Button size="sm" variant="ghost" onClick={() => onStatus('trimis')}>Marchează trimisă</Button>
          : <Button size="sm" variant="ghost" onClick={() => onStatus('in_asteptare')}>Mută înapoi la „De trimis”</Button>}
      </div>}
    </li>
  )
}

/** Previzualizare: exact textul care se deschide în WhatsApp. */
function Bubble({ n }: { n: Pick<Row, 'message' | 'link'> }) {
  return <p className="max-w-prose rounded-xl rounded-tl-sm bg-emerald-50 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap text-slate-800 ring-1 ring-emerald-100">
    {waText(n.message, n.link)}
  </p>
}

/**
 * Link `<a>`, nu `window.open`: e un click real al utilizatorului, deci nu îl oprește blocarea de pop-up-uri,
 * iar pe telefon deschide direct aplicația WhatsApp.
 */
function WhatsAppButton({ phone, n, onOpen, secondary, size = 'sm' }: {
  phone: string; n: Pick<Row, 'message' | 'link'>; onOpen: () => void; secondary?: boolean; size?: 'sm' | 'lg'
}) {
  return <a href={waLink(phone, n.message, n.link)} target="_blank" rel="noreferrer" onClick={onOpen}
    className={'inline-flex items-center justify-center gap-2 rounded-lg font-medium shadow-sm transition-colors ' +
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ' +
      (size === 'lg' ? 'h-12 px-5 text-base ' : 'h-8 px-3 text-sm ') +
      (secondary ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        : 'bg-emerald-600 text-white hover:bg-emerald-700')}>
    {secondary ? 'Deschide din nou în WhatsApp' : 'Trimite pe WhatsApp'}
  </a>
}

/**
 * „Trimite pe rând”: browserul permite o singură fereastră nouă per click, deci nu putem deschide
 * toate conversațiile odată. Adminul apasă câte un buton pentru fiecare mesaj, în ordine.
 */
function SendQueue({ queue, onClose }: { queue: Row[]; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [sent, setSent] = useState(0)
  const [failed, setFailed] = useState<string[]>([])
  const n = queue[index]
  const done = !n

  const open = () => {
    const current = n
    // Avansăm după ce browserul a urmat link-ul: o randare sincronă ar schimba `href`-ul înainte de navigare.
    setTimeout(() => {
      setIndex(i => i + 1)
      setSent(s => s + 1)
    }, 0)
    void markSent(current.id).then(({ error }) => {
      if (error) setFailed(f => [...f, current.profiles?.full_name ?? current.id])
    })
  }

  return (
    <Modal open onClose={onClose} title={done ? 'Gata' : `Mesajul ${index + 1} din ${queue.length}`}
      footer={done ? <Button onClick={onClose}>Închide</Button> : <>
        <Button variant="ghost" onClick={onClose}>Oprește</Button>
        <Button variant="secondary" onClick={() => setIndex(i => i + 1)}>Sari peste</Button>
      </>}>
      {done ? <div className="space-y-2 text-sm">
        <p>Ai deschis <strong>{sent}</strong> {sent === 1 ? 'conversație' : 'conversații'} în WhatsApp
          {queue.length - sent > 0 && <>; <strong>{queue.length - sent}</strong> {queue.length - sent === 1 ? 'a rămas' : 'au rămas'} la „De trimis”</>}.</p>
        {failed.length > 0 && <ErrorBox message={'Nu am putut marca drept trimise: ' + failed.join(', ') + '. Verifică lista.'} />}
      </div> : <div className="space-y-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(index / queue.length) * 100}%` }} />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 font-medium">
            <Avatar name={n.profiles?.full_name ?? ''} kind={n.profiles?.role ?? null} size="sm" />
            {n.profiles?.full_name ?? 'Destinatar'}
            <span className="text-sm font-normal text-slate-500 tabular-nums">{phoneOf(n)}</span></p>
          <Badge tone="blue">{KIND_LABEL[n.kind]}</Badge>
        </div>
        {n.children && <p className="text-sm text-slate-500">Elev: {n.children.full_name}</p>}
        <Bubble n={n} />
        <p className="text-xs text-slate-500">Se deschide WhatsApp cu mesajul scris. Apasă „Trimite” acolo, apoi revino aici pentru următorul.</p>
        <WhatsAppButton size="lg" phone={phoneOf(n)!} n={n} onOpen={open} />
      </div>}
    </Modal>
  )
}
