import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, Modal, PageHeader, Select, Table, Textarea } from '../../components/ui'
import { confirmDeleteEvent, deleteEvent } from '../../lib/events'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child, EventRsvp, SigmaEvent } from '../../lib/types'
import { eventKinds, linkStyle, value } from './admin'
import { Editor, type EditorProps } from './Forms'

type Guest = Pick<Child, 'id' | 'full_name' | 'active'>
type InvitedGroup = { id: string; name: string; group_members: { children: Guest }[] }
type EventRow = SigmaEvent & {
  event_children: { children: Guest }[]
  event_groups: { groups: InvitedGroup }[]
  event_rsvps: { response: EventRsvp['response']; children: Guest }[]
}

const responses = {
  particip: { label: 'Particip', tone: 'green' },
  nu_particip: { label: 'Nu particip', tone: 'red' },
  pending: { label: 'Fără răspuns', tone: 'gray' },
} as const

function guests(event: EventRow) {
  // Un elev poate fi în mai multe grupe. Păstrăm și răspunsurile primite înainte de mutarea din grupă.
  const list = new Map<string, { child: Guest; response: keyof typeof responses }>()
  for (const { children: child } of event.event_children) list.set(child.id, { child, response: 'pending' })
  for (const { groups } of event.event_groups) {
    for (const { children: child } of groups.group_members) {
      if (child.active) list.set(child.id, { child, response: 'pending' })
    }
  }
  for (const { children: child, response } of event.event_rsvps) list.set(child.id, { child, response })
  return [...list.values()].sort((a, b) => a.child.full_name.localeCompare(b.child.full_name, 'ro'))
}

export default function Events() {
  const [dialog, setDialog] = useState<'new' | SigmaEvent | null>(null)
  const [selected, setSelected] = useState<string>()
  const { data, error, refetch, loading } = useQuery(() => supabase.from('events').select(`
    *, event_children(children(id, full_name, active)), event_groups(groups(id, name, group_members(children(id, full_name, active)))),
    event_rsvps(response, children(id, full_name, active))
  `).order('starts_at', { ascending: false }).overrideTypes<EventRow[], { merge: false }>(), [])
  const event = data?.find(e => e.id === selected)
  const toast = useToast()
  const remove = useMutation(deleteEvent)
  const [removing, setRemoving] = useState<string>()
  async function onDelete(e: SigmaEvent) {
    if (!confirmDeleteEvent(e.title)) return
    setRemoving(e.id)
    const { error } = await remove.mutate(e.id)
    setRemoving(undefined)
    if (error) toast.error(error)
    else toast.success('Evenimentul a fost șters.')
    await refetch()
  }
  return (
    <>
      <PageHeader title="Evenimente" actions={<Button onClick={() => setDialog('new')}>+ Eveniment nou</Button>} />
      {error ? <ErrorBox message={error} onRetry={refetch} /> : !data ? <Loading /> :
        !data.length ? <EmptyState title="Niciun eveniment încă" /> :
        <div className="grid grid-cols-1 gap-5">
          {data.map(e => {
            const rows = guests(e)
            return (
              <Card key={e.id} title={e.title} actions={<div className="flex items-center gap-2">
                <Badge tone="brand">{eventKinds[e.kind]}</Badge>
                <Button size="sm" variant="ghost" className="text-red-700! hover:bg-red-50!" loading={removing === e.id}
                  disabled={!!removing} onClick={() => void onDelete(e)}>Șterge</Button>
              </div>}>
                <p className="font-medium">{new Date(e.starts_at).toLocaleString('ro-RO', { dateStyle: 'long', timeStyle: 'short' })}
                  {e.location && ' · ' + e.location}</p>
                {e.description && <p className="mt-1 text-sm wrap-anywhere whitespace-pre-wrap text-slate-600">{e.description}</p>}
                {e.audience && <p className="mt-1 text-sm wrap-anywhere">Recomandat pentru {e.audience}</p>}
                <div className="my-4 flex flex-wrap gap-2">
                  {e.event_groups.map(({ groups: g }) => <Badge key={g.id} className="whitespace-normal!">{g.name}</Badge>)}
                </div>
                {!e.event_groups.length && !e.event_children.length ? <Button variant="secondary" onClick={() => setDialog(e)}>Invită grupe</Button> :
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(responses).map(([key, r]) =>
                        <Badge key={key} tone={r.tone}>{r.label} · {rows.filter(row => row.response === key).length}</Badge>
                      )}
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => { setSelected(e.id); void refetch() }}>Vezi confirmările</Button>
                  </div>}
              </Card>
            )
          })}
        </div>}
      {event && <Modal open onClose={() => setSelected(undefined)} title={'Confirmări · ' + event.title}>
        {loading ? <Loading /> :
          <Table rows={guests(event)} rowKey={g => g.child.id} empty={<EmptyState title="Niciun elev invitat" />} columns={[
            { key: 'name', header: 'Elev', render: g => <Link className={linkStyle} to={'/admin/elevi/' + g.child.id}>{g.child.full_name}</Link> },
            { key: 'rsvp', header: 'Răspuns', render: g => <Badge tone={responses[g.response].tone}>{responses[g.response].label}</Badge> },
          ]} />}
      </Modal>}
      {dialog && <EventEditor event={dialog === 'new' ? undefined : dialog}
        onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void refetch() }}
        onInviteFailure={e => { setDialog(e); void refetch() }} />}
    </>
  )
}

function EventEditor({ event, onInviteFailure, ...props }: EditorProps & {
  event?: SigmaEvent
  onInviteFailure: (e: SigmaEvent) => void
}) {
  const groups = useQuery(() => supabase.from('groups').select('id, name').order('name')
    .overrideTypes<{ id: string; name: string }[], { merge: false }>(), [])
  return (
    <Editor {...props} title={event ? 'Invită grupe · ' + event.title : 'Eveniment nou'} success="Grupele au fost invitate"
      save={async form => {
        const ids = form.getAll('groups')
        if (!ids.length) throw new Error('Alege cel puțin o grupă.')
        let current = event
        if (!current) {
          const { data, error } = await supabase.from('events').insert({
            title: value(form, 'title'), kind: value(form, 'kind'), starts_at: new Date(value(form, 'start')).toISOString(),
            location: value(form, 'location') || null, description: value(form, 'description') || null,
          }).select('*').single<SigmaEvent>()
          if (error) return { data: null, error }
          current = data
        }
        const eventId = current.id
        const { error } = await supabase.from('event_groups').upsert(
          ids.map(group_id => ({ group_id, event_id: eventId })), { ignoreDuplicates: true },
        )
        // Dacă invitațiile eșuează, reîncercăm doar al doilea pas, inclusiv după reîncărcarea paginii.
        if (error && !event) onInviteFailure(current)
        return { data: { id: eventId }, error }
      }}>
      {!event && <>
        <Input label="Titlu" name="title" required pattern=".*\S.*" />
        <Select label="Tip" name="kind">
          {Object.entries(eventKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </Select>
        <Input label="Data și ora" type="datetime-local" name="start" required />
        <Input label="Locație" name="location" />
        <Textarea label="Descriere" name="description" />
      </>}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Grupe invitate</legend>
        {groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> : !groups.data ? <Loading /> :
          !groups.data.length ? <Link className={linkStyle} to="/admin/grupe">Creează întâi o grupă →</Link> :
          groups.data.map(g =>
            <label key={g.id} className="flex items-center gap-2 py-1.5 text-sm">
              <input type="checkbox" name="groups" value={g.id} /> {g.name}
            </label>
          )}
      </fieldset>
    </Editor>
  )
}
