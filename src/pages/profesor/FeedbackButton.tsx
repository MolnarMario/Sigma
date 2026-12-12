import { useState } from 'react'
import { Button, ErrorBox, Loading, Modal, Select, Textarea } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child, Feedback } from '../../lib/types'
import { bucharestNow } from './schedule'

type Props = { child: Pick<Child, 'id' | 'full_name'>; groupId: string | null }
type Message = Pick<Feedback, 'id' | 'body' | 'created_at'>
const dateLabel = new Intl.DateTimeFormat('ro-RO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest',
})

export default function FeedbackButton({ child, groupId, disabled }: Props & { disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [lastEdited, setLastEdited] = useState<string>()
  return <>
    <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
      aria-label={'Scrie sau editează feedback pentru ' + child.full_name}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-700 hover:border-blue-300 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60">
      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m15 5 4 4M4 20l5-1L21 7a2.83 2.83 0 0 0-4-4L5 15z" />
      </svg>
      {lastEdited ? 'Editează feedback' : 'Feedback'}
    </button>
    {open && <FeedbackDialog child={child} groupId={groupId} lastEdited={lastEdited}
      onSaved={setLastEdited} close={() => setOpen(false)} />}
  </>
}

function FeedbackDialog({ child, groupId, close, lastEdited, onSaved }: Props & {
  close: () => void
  lastEdited?: string
  onSaved: (id: string) => void
}) {
  const { profile } = useAuth()
  const author = profile!.id
  const toast = useToast()
  const [selectedId, setSelectedId] = useState<string>()
  const [draft, setDraft] = useState<string>()
  const history = useQuery(() => {
    const query = supabase.from('feedback').select('id, body, created_at')
      .eq('author_id', author).eq('child_id', child.id)
    return (groupId ? query.eq('group_id', groupId) : query.is('group_id', null))
      .order('created_at', { ascending: false }).overrideTypes<Message[], { merge: false }>()
  }, [author, child.id, groupId])

  const messages = history.data ?? []
  const [today] = useState(() => bucharestNow().day)
  const latest = messages[0]
  const todayId = latest && bucharestNow(new Date(latest.created_at)).day === today ? latest.id : ''
  const initialId = messages.find(message => message.id === lastEdited)?.id ?? todayId
  const current = messages.find(message => message.id === (selectedId ?? initialId))
  const body = draft ?? current?.body ?? ''
  const save = useMutation(() => {
    const table = supabase.from('feedback')
    const query = current
      ? table.update({ body: body.trim() }).eq('id', current.id).eq('author_id', author)
          .eq('child_id', child.id)
      : table.insert({ child_id: child.id, group_id: groupId, body: body.trim() })
    return query.select('id').single<{ id: string }>()
  })

  async function submit() {
    const { data, error } = await save.mutate()
    if (error || !data) return
    onSaved(data.id)
    toast.success((current ? 'Feedback actualizat pentru ' : 'Feedback salvat pentru ') + child.full_name + '.')
    close()
  }

  const changed = draft !== undefined && body.trim() !== (current?.body.trim() ?? '')
  return <Modal open onClose={() => { if (!save.loading) close() }}
    title={(groupId ? 'Feedback pentru ' : 'Feedback individual pentru ') + child.full_name}
    footer={<>
      <Button variant="ghost" disabled={save.loading} onClick={close}>Anulează</Button>
      <Button disabled={!changed || !body.trim() || !history.data} loading={save.loading} onClick={submit}>
        {current ? 'Salvează modificările' : 'Salvează feedback'}
      </Button>
    </>}>
    {history.error ? <ErrorBox message={history.error} onRetry={history.refetch} />
      : !history.data ? <Loading label="Se încarcă feedbackul…" />
      : <div className="space-y-4">
        {messages.length > 0 && <Select label="Feedbackul tău" value={current?.id ?? ''}
          disabled={save.loading || changed} onChange={event => {
            setSelectedId(event.target.value)
            setDraft(undefined)
          }}>
          {!todayId && <option value="">Mesaj nou pentru azi</option>}
          {messages.map(message => <option key={message.id} value={message.id}>
            {message.id === todayId ? 'Azi' : dateLabel.format(new Date(message.created_at))} · {message.body.slice(0, 40)}
          </option>)}
        </Select>}
        <Textarea label={current ? 'Editează mesajul pentru părinți' : 'Mesaj pentru părinți'}
          rows={5} maxLength={500} value={body} disabled={save.loading}
          className="border-blue-300! focus:border-blue-600! focus:ring-blue-100!"
          placeholder="Scrie ce a mers bine și ce mai poate exersa copilul."
          onChange={event => setDraft(event.target.value)} hint={body.length + '/500 caractere'} error={save.error} />
      </div>}
  </Modal>
}
