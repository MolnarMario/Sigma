import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Button, Card, EmptyState, ErrorBox, Loading, PageHeader, Select, Table } from '../../components/ui'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Group, Profile } from '../../lib/types'
import { linkStyle, value } from './admin'
import { AccountCell, AccountDialog } from './Accounts'
import { Editor, ProfileEditor } from './Forms'

export default function Teachers() {
  const [dialog, setDialog] = useState<'new' | Profile | null>(null)
  const [account, setAccount] = useState<Profile | null>(null)
  const teachers = useQuery(() => supabase.from('profiles').select('*').eq('role', 'profesor')
    .order('full_name').overrideTypes<Profile[], { merge: false }>(), [])
  const groups = useQuery(() => supabase.from('groups').select('*').order('name')
    .overrideTypes<Group[], { merge: false }>(), [])
  const close = () => setDialog(null)
  const available = groups.data?.filter(g => !g.teacher_id) ?? []
  return (
    <>
      <PageHeader title="Profesori"
        subtitle="Contul se creează odată cu profilul; parola o trimiți tu pe WhatsApp. Profesorul unei grupe se schimbă din pagina Grupe."
        actions={<Button onClick={() => setDialog('new')}>+ Profesor nou</Button>} />
      <Card padded={false}>
        {teachers.error ? <ErrorBox message={teachers.error} onRetry={teachers.refetch} /> :
          groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> :
          !teachers.data || !groups.data ? <Loading /> :
          <Table stackOnNarrow rows={teachers.data} rowKey={p => p.id} empty={<EmptyState title="Niciun profesor încă" />} columns={[
            { key: 'name', header: 'Profesor', render: p => <div className="flex items-start gap-3">
              <Avatar name={p.full_name} kind="profesor" />
              <div className="min-w-0">
                <p className="font-semibold">{p.full_name}</p>
                <p className="text-slate-500">{p.email}</p>
                {p.phone}
              </div>
            </div> },
            { key: 'account', header: 'Cont', render: p => <AccountCell person={p} onManage={() => setAccount(p)} /> },
            { key: 'groups', header: 'Grupe atribuite', render: p => {
              const assigned = groups.data!.filter(g => g.teacher_id === p.id)
              return assigned.length ? assigned.map(g =>
                <Link className={linkStyle + ' block py-1'} key={g.id} to={'/admin/grupe#' + g.id}>{g.name}</Link>
              ) : '—'
            } },
            { key: 'assign', header: '', render: p => available.length > 0 &&
              <Button variant="secondary" size="sm" onClick={() => setDialog(p)}>Atribuie grupă</Button> },
          ]} />}
      </Card>
      {dialog === 'new' ? <ProfileEditor role="profesor" onClose={close}
        onSaved={() => { close(); void teachers.refetch(); void groups.refetch() }} /> : dialog &&
        <Editor title={'Atribuie grupă · ' + dialog.full_name} onClose={close} success="Grupă atribuită"
          onSaved={() => { close(); void groups.refetch() }}
          save={form => supabase.from('groups').update({ teacher_id: dialog.id })
            .eq('id', value(form, 'group')).is('teacher_id', null).select('id').single()}>
          <Select name="group" label="Grupe fără profesor" required>
            <option value="">Alege o grupă</option>
            {available.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </Editor>}
      {account && <AccountDialog person={account} onClose={() => setAccount(null)}
        onDone={() => { setAccount(null); void teachers.refetch() }} />}
    </>
  )
}
