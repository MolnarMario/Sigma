import { Link, useParams } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Child, Notification, RsvpResponse, SigmaEvent } from '../../lib/types'
import { eventKinds, linkStyle } from '../admin/admin'

type Guest = Pick<Child, 'id' | 'full_name'>
type Invitation = SigmaEvent & {
  event_children: { children: Guest | null }[]
  event_groups: { groups: { group_members: { children: Guest }[] } }[]
  event_rsvps: { child_id: string; response: RsvpResponse }[]
}

function when(value: string) {
  return new Date(value).toLocaleString('ro-RO', { dateStyle: 'long', timeStyle: 'short' })
}

export function Events() {
  const { id } = useParams()
  return <InvitationList key={id ?? 'list'} id={id} />
}

function InvitationList({ id }: { id?: string }) {
  const { data, error, refetch } = useQuery(() => {
    const query = supabase.from('events').select(`
      *, event_children(children(id, full_name)), event_groups(groups(group_members(children(id, full_name)))),
      event_rsvps(child_id, response)
    `).order('starts_at', { ascending: false })
    if (id) query.eq('id', id)
    return query.overrideTypes<Invitation[], { merge: false }>()
  }, [id])
  return <>
    <PageHeader title={id ? 'Invitație' : 'Evenimente'} actions={id &&
      <Link to="/parinte/evenimente" className={linkStyle}>Toate evenimentele</Link>} />
    {error ? <ErrorBox message={error} onRetry={refetch} /> : !data ? <Loading /> :
      !data.length ? <EmptyState title={id ? 'Invitația nu este disponibilă' : 'Nu ai invitații încă'} /> :
      <div className="grid gap-5">
        {data.map(event => {
          const guests = new Map<string, Guest>()
          // Copiii invitați individual de profesor, apoi cei din grupele invitate.
          for (const { children } of event.event_children) {
            if (children) guests.set(children.id, children)
          }
          for (const { groups } of event.event_groups) {
            for (const { children } of groups.group_members) {
              if (children) guests.set(children.id, children)
            }
          }
          return <Card key={event.id} title={event.title} actions={<Badge tone="brand">{eventKinds[event.kind]}</Badge>}>
            <p className="font-medium">{when(event.starts_at)}{event.ends_at && ' – ' + when(event.ends_at)}</p>
            <p className="text-slate-600">{event.location}</p>
            {id && <p className="mt-3 wrap-anywhere whitespace-pre-wrap">{event.description}</p>}
            {[...guests.values()].map(child => {
              const answer = event.event_rsvps.find(r => r.child_id === child.id)?.response
              return <div key={child.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{child.full_name}</strong>
                  <span aria-live="polite">{answer === 'particip' ? <Badge tone="green">Particip</Badge> :
                    answer === 'nu_particip' ? <Badge tone="red">Nu particip</Badge> : <Badge>Fără răspuns</Badge>}</span>
                </div>
                {id && <ResponseButtons eventId={event.id} child={child} answer={answer} refresh={refetch} />}
              </div>
            })}
            {!id && <Link className={'mt-4 inline-block ' + linkStyle} to={'/parinte/evenimente/' + event.id}>Detalii și răspuns →</Link>}
          </Card>
        })}
      </div>}
  </>
}

function ResponseButtons({ eventId, child, answer, refresh }: {
  eventId: string; child: Guest; answer?: RsvpResponse; refresh: () => Promise<void>
}) {
  const save = useMutation(async (response: RsvpResponse) => {
    const result = await supabase.from('event_rsvps').upsert(
      { event_id: eventId, child_id: child.id, response }, { onConflict: 'event_id,child_id' })
    if (!result.error) await refresh()
    return result
  })
  return <div role="group" aria-label={'Răspuns pentru ' + child.full_name} className="flex flex-wrap gap-2">
    <Button disabled={save.loading || answer === 'particip'} aria-pressed={answer === 'particip'}
      onClick={() => void save.mutate('particip')}>Particip</Button>
    <Button variant="secondary" disabled={save.loading || answer === 'nu_particip'} aria-pressed={answer === 'nu_particip'}
      onClick={() => void save.mutate('nu_particip')}>Nu particip</Button>
    {save.error && <ErrorBox message={save.error} />}
  </div>
}

export function Notifications() {
  const { data, error, refetch } = useQuery(() => supabase.from('notifications')
    .select('id, created_at, message, link').order('created_at', { ascending: false })
    .overrideTypes<Pick<Notification, 'id' | 'created_at' | 'message' | 'link'>[], { merge: false }>(), [])
  return <>
    <PageHeader title="Notificările mele" />
    {error ? <ErrorBox message={error} onRetry={refetch} /> : !data ? <Loading /> :
      !data.length ? <EmptyState title="Nu ai notificări încă" /> :
      <div className="grid gap-4">{data.map(n => <Card key={n.id}>
        <time className="text-sm text-slate-500" dateTime={n.created_at}>{when(n.created_at)}</time>
        <p className="my-2 wrap-anywhere whitespace-pre-wrap">{n.message}</p>
        {n.link && /^\/(parinte(\/evenimente\/[\w-]+)?|fisa\/[\w-]+)$/.test(n.link) &&
          <Link className={linkStyle} to={n.link}>{n.link.startsWith('/fisa/') ? 'Deschide fișa' : 'Vezi detalii'} →</Link>}
      </Card>)}</div>}
  </>
}
