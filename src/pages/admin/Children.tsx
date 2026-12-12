import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, PageHeader, Select, Table } from '../../components/ui'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Child, Profile } from '../../lib/types'
import { gradeOptions, grades, linkStyle, matches } from './admin'
import { AccountCell, AccountDialog } from './Accounts'
import { ChildEditor, ProfileEditor } from './Forms'

type ChildRow = Child & { child_parents: { profiles: Pick<Profile, 'full_name'> }[] }
type ParentRow = Profile & { child_parents: { children: Pick<Child, 'id' | 'full_name'> }[] }

export default function Children() {
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'child' | 'parent' | Child | null>(null)
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const children = useQuery(() => supabase.from('children')
    .select('*, child_parents(profiles(full_name))').order('full_name')
    .overrideTypes<ChildRow[], { merge: false }>(), [])
  const parents = useQuery(() => supabase.from('profiles').select('*, child_parents(children(id, full_name))')
    .eq('role', 'parinte').order('full_name').overrideTypes<ParentRow[], { merge: false }>(), [])
  const [showParents, setShowParents] = useState(false)
  const [account, setAccount] = useState<ParentRow | null>(null)
  const close = () => setDialog(null)
  const rows = children.data?.filter(c => (!grade || String(c.grade) === grade) && matches(c.full_name, search)) ?? []
  const query = showParents ? parents : children

  return (
    <>
      <PageHeader title="Elevi și părinți" subtitle="Deschide fișa unui elev pentru a-i asocia părinții și grupele."
        actions={<>
          <Button variant="accent" onClick={() => setDialog('parent')}>+ Părinte nou</Button>
          <Button onClick={() => setDialog('child')}>+ Elev nou</Button>
        </>} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          {[false, true].map(parent => (
            <Button key={String(parent)} variant={showParents === parent ? 'primary' : 'ghost'}
              aria-pressed={showParents === parent} onClick={() => { setShowParents(parent); setSearch('') }}>
              {parent ? 'Părinți' : 'Elevi'}
            </Button>
          ))}
          <div className="min-w-40 flex-1 max-sm:basis-full">
            <Input type="search" aria-label="Caută" placeholder={showParents ? 'Caută după nume sau email' : 'Caută după nume'}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {!showParents && <Select aria-label="Clasă" value={grade} onChange={e => setGrade(e.target.value)}>
            <option value="">Toate clasele</option>
            {gradeOptions.map(g => <option key={g.grade} value={g.grade}>{g.name}</option>)}
          </Select>}
        </div>
        {query.error ? <ErrorBox message={query.error} onRetry={query.refetch} /> : !query.data ? <Loading /> :
          showParents ? (
            <Table stackOnNarrow rows={(parents.data ?? []).filter(p => matches(p.full_name + ' ' + p.email, search))}
              rowKey={p => p.id} empty={<EmptyState title="Niciun părinte găsit" />} columns={[
                { key: 'name', header: 'Părinte', render: p => <span className="flex items-center gap-2">
                  <Avatar name={p.full_name} kind="parinte" size="sm" />{p.full_name}
                </span> },
                { key: 'email', header: 'Email', render: p => p.email },
                { key: 'phone', header: 'WhatsApp', render: p => p.phone ?? '—' },
                { key: 'account', header: 'Cont', render: p => <AccountCell person={p} onManage={() => setAccount(p)} /> },
                { key: 'children', header: 'Elevi', render: p => p.child_parents.length ? p.child_parents.map(({ children: c }) =>
                  <Link key={c.id} className={linkStyle + ' block'} to={c.id}>{c.full_name}</Link>) : '—' },
              ]} />
          ) : (
            <Table stackOnNarrow rows={rows} rowKey={c => c.id} empty={<EmptyState title="Niciun elev găsit" />} columns={[
              { key: 'name', header: 'Elev', render: c => <span className="flex items-center gap-2">
                <Avatar name={c.full_name} kind="elev" size="sm" /><Link className={linkStyle} to={c.id}>{c.full_name}</Link>
              </span> },
              { key: 'grade', header: 'Clasă', render: c => grades[c.grade] },
              { key: 'parents', header: 'Părinți', render: c => c.child_parents.map(p => p.profiles.full_name).join(', ') || '—' },
              { key: 'active', header: 'Stare', render: c => c.active ? <Badge tone="green">Activ</Badge> : <Badge>Inactiv</Badge> },
              { key: 'edit', header: '', render: c => <Button variant="secondary" size="sm" onClick={() => setDialog(c)}>Editează</Button> },
            ]} />
          )}
      </Card>
      {dialog === 'parent' ? <ProfileEditor role="parinte" onClose={close} onSaved={() => {
        close()
        setShowParents(true)
        setSearch('')
        void parents.refetch()
      }} /> : dialog && <ChildEditor child={dialog === 'child' ? undefined : dialog} onClose={close} onSaved={id => {
        close()
        if (dialog === 'child') navigate('/admin/elevi/' + id)
        else { void children.refetch(); void parents.refetch() }
      }} />}
      {account && <AccountDialog person={account} onClose={() => setAccount(null)}
        onDone={() => { setAccount(null); void parents.refetch() }} />}
    </>
  )
}
