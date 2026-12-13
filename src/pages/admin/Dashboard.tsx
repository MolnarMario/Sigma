import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader, StatCard, SubscriptionBadge } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { AdminDashboard, SubscriptionView } from '../../lib/types'
import { date, linkStyle, money, remaining } from './admin'
import { downloadAdminReport } from './export'

type Alert = SubscriptionView & { children: { full_name: string }; groups: { name: string } | null }

export default function Dashboard() {
  const dashboard = useQuery(() => supabase.from('v_admin_dashboard').select('*').single<AdminDashboard>(), [])
  const alerts = useQuery(() => supabase.from('v_subscriptions').select('*, children(full_name), groups(name)')
    .or('status.eq.expira_curand,paid.eq.false').order('start_date')
    .overrideTypes<Alert[], { merge: false }>(), [])
  const stats = dashboard.data
  return (
    <>
      <PageHeader title="Panou admin" subtitle="Situația abonamentelor" actions={<>
        <ExportButton />
        <Link className={linkStyle + ' text-sm'} to="/admin/abonamente">Toate abonamentele →</Link>
      </>} />
      {dashboard.error ? <ErrorBox message={dashboard.error} onRetry={dashboard.refetch} /> : !stats ? <Loading /> :
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Elevi activi" value={stats.active_children} tone="success" />
          <StatCard label="Expiră curând" value={stats.expiring_soon} tone="warning" hint="Cel mult 2 ședințe sau 7 zile" />
          <StatCard label="Expirate" value={stats.expired} tone="danger" />
          <StatCard label="Neachitate" value={stats.unpaid} hint={<strong>{money(stats.unpaid_amount)} de încasat</strong>} />
          <StatCard label="Ședințe restante" value={stats.uncovered_attendance} tone={stats.uncovered_attendance ? 'warning' : 'default'}
            hint="Prezențe fără abonament activ" className="col-span-2 lg:col-span-1" />
        </div>}
      <div className="mt-6">
        {alerts.error ? <ErrorBox message={alerts.error} onRetry={alerts.refetch} /> : !alerts.data ? <Loading /> :
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <AlertList rows={alerts.data.filter(s => s.status === 'expira_curand')} />
            <AlertList unpaid rows={alerts.data.filter(s => !s.paid)} />
          </div>}
      </div>
    </>
  )
}

function AlertList({ rows, unpaid }: { rows: Alert[]; unpaid?: boolean }) {
  return (
    <Card title={unpaid ? 'Neachitate' : 'Expiră curând'} padded={false}
      actions={<Badge tone={unpaid ? 'red' : 'yellow'}>{rows.length}</Badge>}>
      {!rows.length && <EmptyState icon="✓" title={unpaid ? 'Toate abonamentele sunt achitate' : 'Niciun abonament nu expiră curând'} />}
      <ul className="divide-y divide-slate-100">
        {rows.map(s =>
          <li key={s.id} className="space-y-2 px-5 py-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Link className={linkStyle + ' text-base'} to={'/admin/elevi/' + s.child_id}>{s.children.full_name}</Link>
                <p className="text-xs text-slate-500">{s.groups?.name ?? 'Orice grupă'} · din {date(s.start_date)}</p>
              </div>
              <strong className="shrink-0">{money(s.price)}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SubscriptionBadge status={s.status} paid={s.paid} />
              <span className="text-slate-600">{remaining(s)}</span>
            </div>
            <Reminder subscription={s} unpaid={unpaid} />
          </li>
        )}
      </ul>
    </Card>
  )
}

type Details = SubscriptionView & {
  children: { full_name: string; child_parents: { profiles: { id: string; phone: string | null } }[] }
}

/** Ce scrie reminderul de reînnoire: câte ședințe mai are abonamentul sau când se încheie. */
function renewalText(name: string, s: Pick<SubscriptionView, 'sessions_left' | 'days_left' | 'end_date'>) {
  const left = s.sessions_left != null
    ? 'mai are ' + (s.sessions_left === 1 ? 'o ședință' : s.sessions_left + ' ședințe')
    : s.days_left === 0 ? 'se încheie azi' : 'se încheie pe ' + date(s.end_date!)
  return 'Bună ziua! Abonamentul lui ' + name + ' ' + left + '. Vă rugăm să-l reînnoiți la timp. — Sigma'
}

/**
 * Adaugă manual un reminder în lista de notificări (adminul îl trimite apoi pe WhatsApp):
 * de plată pentru abonamentele neachitate, de reînnoire pentru cele care expiră curând.
 */
function Reminder({ subscription: s, unpaid }: { subscription: Alert; unpaid?: boolean }) {
  const toast = useToast()
  const [queued, setQueued] = useState(false)
  const send = useMutation(async () => {
    // Reconfirmăm situația și destinatarii la apăsare, inclusiv după o modificare în alt tab.
    const { data, error } = await supabase.from('v_subscriptions')
      .select('*, children(full_name, child_parents(profiles(id, phone)))')
      .eq('id', s.id).eq('child_id', s.child_id).single<Details>()
    if (error) return { data: null, error }
    if (unpaid ? data.paid || data.price !== s.price : data.status !== 'expira_curand')
      throw new Error('Abonamentul s-a modificat. Reîncarcă panoul.')
    const parents = data.children.child_parents
    if (!parents.length) throw new Error('Asociază mai întâi un părinte în fișa elevului.')
    const message = unpaid
      ? 'Bună ziua! Vă reamintim că abonamentul pentru ' + data.children.full_name +
        ' din ' + date(s.start_date) + ' (' + money(s.price) + ') este neachitat. Vă mulțumim! — Sigma'
      : renewalText(data.children.full_name, data)
    return supabase.from('notifications').insert(parents.map(({ profiles: p }) => ({
      kind: unpaid ? 'reminder_plata' : 'abonament_expira',
      recipient_id: p.id, phone: p.phone, child_id: s.child_id, message, link: '/parinte',
    })))
  })
  if (queued) return <div className="flex flex-wrap items-center gap-2">
    <Badge tone="green">Reminder în așteptare</Badge>
    <Link className={linkStyle} to="/admin/notificari">Trimite-l pe WhatsApp →</Link>
  </div>
  return (
    <Button size="sm" variant="secondary" loading={send.loading} onClick={async () => {
      const { error } = await send.mutate()
      if (error) toast.error(error)
      else {
        setQueued(true)
        toast.success('Reminder adăugat în lista de notificări')
      }
    }}>{unpaid ? 'Trimite reminder de plată' : 'Trimite reminder de reînnoire'}</Button>
  )
}

function ExportButton() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return <Button variant="secondary" size="sm" loading={busy} title="Toate prezențele și toate abonamentele, pe două foi"
    onClick={async () => {
      setBusy(true)
      try {
        await downloadAdminReport()
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Nu am putut genera fișierul Excel.')
      } finally {
        setBusy(false)
      }
    }}>Export Excel: prezențe și plăți</Button>
}
