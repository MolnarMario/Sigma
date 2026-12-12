import { useEffect, useState } from 'react'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, Modal, PageHeader } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { deleteEvent } from '../../lib/events'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { EventRsvp, SigmaEvent } from '../../lib/types'
import EventEditor from './EventEditor'
import { kinds } from './schedule'
import { useRoster, type Pupil } from './roster'

type Activity = SigmaEvent & {
  event_groups: { group_id: string }[]
  event_children: { child_id: string }[]
  event_rsvps: Pick<EventRsvp, 'child_id' | 'response'>[]
}

const zone = 'Europe/Bucharest'
const date = new Intl.DateTimeFormat('ro-RO', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const time = new Intl.DateTimeFormat('ro-RO', { timeZone: zone, timeStyle: 'short' })
const status = {
  particip: { label: 'Participă', tone: 'green' },
  nu_particip: { label: 'Nu participă', tone: 'red' },
  pending: { label: 'Fără răspuns', tone: 'gray' },
} as const

function guestList(activity: Activity, pupils: Pupil[]) {
  const groups = new Set(activity.event_groups.map(g => g.group_id))
  const invited = new Set(activity.event_children.map(c => c.child_id))
  const responses = new Map(activity.event_rsvps.map(r => [r.child_id, r.response]))
  return pupils.filter(c => invited.has(c.id) || c.groups.some(g => groups.has(g.id)))
    .map(child => ({ child, response: responses.get(child.id) ?? 'pending' as const }))
}

function when(activity: Activity) {
  const start = new Date(activity.starts_at)
  const end = activity.ends_at && new Date(activity.ends_at)
  const endLabel = end && (date.format(start) === date.format(end) ? time.format(end) : date.format(end) + ', ' + time.format(end))
  return date.format(start) + ' · ' + time.format(start) + (endLabel ? ' – ' + endLabel : '')
}

export default function TeacherEvents() {
  const { profile } = useAuth()
  const toast = useToast()
  const roster = useRoster()
  const events = useQuery(() => supabase.from('events').select(
    '*, event_groups(group_id), event_children(child_id), event_rsvps(child_id, response)',
  ).order('starts_at').overrideTypes<Activity[], { merge: false }>(), [profile!.id])
  const [dialog, setDialog] = useState<'new' | { mode: 'guests' | 'invite' | 'delete'; id: string } | null>(null)
  const [past, setPast] = useState(false)
  const remove = useMutation(deleteEvent)
  const [removing, setRemoving] = useState<string>()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  const failed = [roster, events].find(query => query.error)
  if (failed) return <ErrorBox message={failed.error!} onRetry={failed.refetch} />
  if (!roster.data || !events.data) return <Loading />

  const { pupils } = roster.data
  const visible = events.data.filter(e => (Date.parse(e.ends_at ?? e.starts_at) < now) === past)
  if (past) visible.reverse()
  const selected = dialog && dialog !== 'new' ? events.data.find(e => e.id === dialog.id) : undefined
  const guests = selected ? guestList(selected, pupils) : []
  const close = () => setDialog(null)
  async function onDelete(activity: Activity) {
    close()
    setRemoving(activity.id)
    const { error } = await remove.mutate(activity.id)
    setRemoving(undefined)
    if (error) toast.error(error)
    else toast.success('Evenimentul a fost șters.')
    await events.refetch()
  }

  return <>
    <PageHeader title="Evenimente" subtitle="Activitățile tale și invitațiile pentru grupele tale."
      actions={<Button onClick={() => setDialog('new')} disabled={!pupils.length}>+ Eveniment nou</Button>} />
    {!pupils.length && <p className="mb-4 text-slate-600">Poți invita copii după ce ai o grupă activă cu membri.</p>}
    <div className="mb-5 flex gap-2">
      {['În program', 'Încheiate'].map((label, index) =>
        <Button key={label} aria-pressed={past === !!index} variant={past === !!index ? 'secondary' : 'ghost'}
          onClick={() => setPast(!!index)}>{label}</Button>)}
    </div>
    {!visible.length && <EmptyState icon="★" title={past ? 'Niciun eveniment încheiat' : 'Niciun eveniment în program'} />}
    <div className="space-y-5">
      {visible.map(activity => {
        const mine = activity.created_by === profile!.id
        const rows = guestList(activity, pupils)
        const canInvite = mine && Date.parse(activity.starts_at) > now && rows.length < pupils.length
        return <Card key={activity.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{kinds[activity.kind]}</Badge>
            {mine && <Badge tone="blue">Organizat de tine</Badge>}
          </div>
          <h2 className="mt-3 text-lg font-semibold wrap-anywhere">{activity.title}</h2>
          <p className="mt-1 text-sm font-medium text-brand-700">{when(activity)}</p>
          {activity.location && <p className="mt-1 text-sm wrap-anywhere">{activity.location}</p>}
          {activity.description && <p className="mt-3 wrap-anywhere whitespace-pre-wrap text-slate-600">{activity.description}</p>}
          {activity.audience && <p className="mt-2 text-sm wrap-anywhere"><strong>Recomandat pentru</strong> {activity.audience}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap gap-2">
              {Object.entries(status).map(([key, info]) =>
                <Badge tone={info.tone} key={key}>{info.label} · {rows.filter(r => r.response === key).length}</Badge>)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => {
                setDialog({ mode: 'guests', id: activity.id })
                void events.refetch()
              }}>Invitați ({rows.length})</Button>
              {canInvite && <Button onClick={() => setDialog({ mode: 'invite', id: activity.id })}>+ Invită copii</Button>}
              {mine && <Button variant="ghost" className="text-red-700! hover:bg-red-50!" loading={removing === activity.id}
                disabled={!!removing} onClick={() => setDialog({ mode: 'delete', id: activity.id })}>Șterge</Button>}
            </div>
          </div>
        </Card>
      })}
    </div>
    {selected && dialog && dialog !== 'new' && dialog.mode === 'delete' &&
      <Modal open onClose={close} title="Ștergi evenimentul?" footer={<>
        <Button variant="secondary" onClick={close}>Anulează</Button>
        <Button variant="danger" onClick={() => void onDelete(selected)}>Șterge</Button>
      </>}>
        <p className="font-semibold wrap-anywhere">{selected.title}</p>
        <p className="mt-2 text-sm text-slate-600">Evenimentul, invitațiile și confirmările se vor șterge definitiv.</p>
      </Modal>}
    {selected && dialog && dialog !== 'new' && dialog.mode === 'guests' &&
      <Modal open onClose={close} title={'Invitați · ' + selected.title}>
        {events.loading ? <Loading /> : !guests.length ? <EmptyState title="Niciun invitat din grupele tale active" /> :
          <ul className="divide-y divide-slate-100">
            {guests.map(({ child, response }) =>
              <li key={child.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                <span className="wrap-anywhere">{child.full_name}</span>
                <Badge tone={status[response].tone}>{status[response].label}</Badge>
              </li>)}
          </ul>}
      </Modal>}
    {dialog && (dialog === 'new' || (dialog.mode === 'invite' && selected)) &&
      <EventEditor activity={selected} roster={roster.data} invited={guests.map(g => g.child.id)}
        close={close} saved={() => {
          toast.success(selected ? 'Lista invitaților a fost actualizată.' : 'Eveniment creat. Invitațiile sunt în așteptare.')
          setPast(false)
          close()
          void events.refetch()
        }} />}
  </>
}
