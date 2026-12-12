import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, EmptyState, ErrorBox, Input, Loading, PageHeader, Select, SubscriptionBadge, Table } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child, Group, SubscriptionView } from '../../lib/types'
import { byGrade, date, grades, linkStyle, money, remaining, today, value } from './admin'
import { Editor, type EditorProps } from './Forms'
import { category, perSession, planGroups, plans, validUntil } from './plans'

type Row = SubscriptionView & { children: { full_name: string }; groups: { name: string } | null }
type Member = Pick<Child, 'id' | 'full_name' | 'grade'> & { group_members: { group_id: string }[] }
type GroupOption = Pick<Group, 'id' | 'name' | 'grade'>

export default function Subscriptions() {
  return <SubscriptionList />
}

export function SubscriptionList({ childId }: { childId?: string }) {
  const [open, setOpen] = useState(false)
  const { data, error, refetch } = useQuery(() => {
    const query = supabase.from('v_subscriptions').select('*, children(full_name), groups(name)')
      .order('created_at', { ascending: false })
    if (childId) query.eq('child_id', childId)
    return query.overrideTypes<Row[], { merge: false }>()
  }, [childId])

  const actions = <Button size={childId ? 'sm' : 'md'} onClick={() => setOpen(true)}>+ Abonament nou</Button>
  return (
    <>
      {!childId && <PageHeader title="Abonamente" subtitle="Consumul se actualizează automat la înregistrarea prezenței." actions={actions} />}
      <Card padded={false} title={childId && 'Abonamente'} actions={childId && actions} className="min-w-0">
        {error ? <ErrorBox message={error} onRetry={refetch} /> : !data ? <Loading /> :
          <Table stackOnNarrow rows={data} rowKey={s => s.id} empty={<EmptyState title="Niciun abonament încă" />} columns={[
            { key: 'name', header: childId ? 'Grupă' : 'Elev / grupă', render: s => <>
              {!childId && <Link className={linkStyle} to={'/admin/elevi/' + s.child_id}>{s.children.full_name}</Link>}
              <p className="text-slate-500">{s.groups?.name ?? 'Orice grupă'}</p>
            </> },
            { key: 'kind', header: 'Abonament', render: s => <>
              <p>{s.kind === 'sedinte' ? <strong>{s.sessions_used} / {s.sessions_total} ședințe folosite</strong> : 'Pe perioadă'}</p>
              {s.notes && <p className="text-xs text-slate-600">{s.notes}</p>}
              <p className="text-xs text-slate-500">{date(s.start_date)}{s.end_date && ' – ' + date(s.end_date)}</p>
            </> },
            { key: 'status', header: 'Stare', render: s => <>
              <SubscriptionBadge status={s.status} paid={s.paid} />
              <p className="mt-1 text-xs text-slate-500">{remaining(s)}</p>
            </> },
            { key: 'price', header: 'Preț', render: s => <>
              <strong className="whitespace-nowrap">{money(s.price)}</strong>
              {s.paid && <p className="text-xs text-emerald-700">Achitat {s.paid_at && date(s.paid_at)}</p>}
            </> },
            { key: 'paid', header: 'Plată', render: s => <Payment subscription={s} refresh={refetch} /> },
          ]} />}
      </Card>
      {open && <SubscriptionEditor childId={childId} onClose={() => setOpen(false)}
        onSaved={() => { setOpen(false); void refetch() }} />}
    </>
  )
}

function payment(paid: boolean) {
  return { paid, paid_at: paid ? new Date().toISOString() : null }
}

function Payment({ subscription: s, refresh }: { subscription: Row; refresh: () => Promise<void> }) {
  const toast = useToast()
  const save = useMutation(async () => {
    const result = await supabase.from('subscriptions').update(payment(!s.paid))
      .eq('id', s.id).eq('paid', s.paid).select('id').single()
    await refresh()
    return result
  })
  return (
    <Button size="sm" className="whitespace-nowrap" variant={s.paid ? 'secondary' : 'primary'} loading={save.loading}
      onClick={async () => {
        const { error } = await save.mutate()
        if (error) toast.error(error)
        else toast.success(s.paid ? 'Marcat neachitat' : 'Plată înregistrată')
      }}>
      {s.paid ? 'Marchează neachitat' : 'Marchează achitat'}
    </Button>
  )
}

function SubscriptionEditor({ childId, ...props }: EditorProps & { childId?: string }) {
  const [child, setChild] = useState(childId ?? '')
  const [picked, setPicked] = useState<{ child: string; group: string } | null>(null)
  const [kind, setKind] = useState('sedinte')
  const [code, setCode] = useState('')
  const [start, setStart] = useState(today)
  const { data, error, refetch } = useQuery(() => {
    const query = supabase.from('children').select('id, full_name, grade, group_members(group_id)').order('full_name')
    if (childId) query.eq('id', childId)
    return query.overrideTypes<Member[], { merge: false }>()
  }, [childId])
  const groups = useQuery(() => supabase.from('groups').select('id, name, grade').eq('active', true)
    .overrideTypes<GroupOption[], { merge: false }>(), [])
  const member = data?.find(c => c.id === child)
  const inGroup = (id: string) => !!member?.group_members.some(m => m.group_id === id)
  // grupele elevului primele, apoi restul după cât de aproape e clasa lor de clasa elevului
  const sorted = member && groups.data ? byGrade(groups.data, member.grade) : []
  const own = sorted.filter(g => inGroup(g.id))
  const other = sorted.filter(g => !inGroup(g.id))
  const suggested = own[0]?.id ?? other.find(g => g.grade === member?.grade)?.id ?? ''
  const group = picked?.child === child ? picked.group : suggested
  const enroll = !!group && !inGroup(group)
  const plan = plans.find(p => p.code === code)
  // pachetele sunt toate pe număr de ședințe
  const type = plan ? 'sedinte' : kind
  return (
    <Editor {...props} title="Abonament nou" success="Abonament creat" save={async form => {
      if (!member) throw new Error('Alege un elev.')
      // ședințele se scad doar din grupele elevului, deci îl înscriem întâi în grupa aleasă
      // ignoreDuplicates întoarce doar rândurile inserate acum → știm dacă înscrierea e a noastră
      let created = false
      if (enroll) {
        const { data: rows, error } = await supabase.from('group_members')
          .upsert({ child_id: child, group_id: group }, { onConflict: 'group_id,child_id', ignoreDuplicates: true })
          .select('child_id')
        if (error) return { data: null, error }
        created = rows.length > 0
      }
      const result = await supabase.from('subscriptions').insert({
        child_id: child, group_id: group || null, kind: type, start_date: start,
        sessions_total: type === 'sedinte' ? Number(form.get('total')) : null,
        end_date: type === 'perioada' || plan ? value(form, 'end') || null : null,
        price: Number(form.get('price')), ...payment(form.has('paid')),
        notes: plan ? `${plan.code} · ${plan.name} · ${category(plan)}` : null,
      }).select('id').single()
      // abonamentul n-a fost creat → nu lăsăm elevul înscris într-o grupă pe care n-a ales-o nimeni
      if (result.error && created) await supabase.from('group_members').delete().match({ child_id: child, group_id: group })
      return result
    }}>
      {error ? <ErrorBox message={error} onRetry={refetch} /> :
        groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> :
        !data || !groups.data ? <Loading /> : <>
        <Select label="Elev" value={child} disabled={!!childId} required onChange={e => setChild(e.target.value)}>
          <option value="">Alege un elev</option>
          {data.map(c => <option key={c.id} value={c.id}>{c.full_name} · {grades[c.grade]}</option>)}
        </Select>
        <Select label="Grupă (opțional)" value={group} disabled={!member} onChange={e => setPicked({ child, group: e.target.value })}
          hint={enroll ? `${member!.full_name} va fi înscris(ă) și în această grupă.` : undefined}>
          <option value="">Orice grupă</option>
          {own.length > 0 && <optgroup label="Grupele elevului">
            {own.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </optgroup>}
          {other.length > 0 && <optgroup label={own.length ? 'Alte grupe' : 'Grupe după clasă'}>
            {other.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </optgroup>}
        </Select>
        <Select label="Pachet" value={code} onChange={e => setCode(e.target.value)}
          hint={plan && `${plan.sessions} ședințe × ${money(perSession(plan))} · ${plan.minutes} min · reducere ${plan.discount}% · `
            + (plan.validity === 'an' ? 'valabil sept.–iun.' : `valabil ${plan.validity} săptămâni`)}>
          <option value="">Personalizat (completez manual)</option>
          {planGroups(member?.grade).map(([label, list]) => <optgroup key={label} label={label}>
            {list.map(p => <option key={p.code} value={p.code}>{p.code} · {p.name} · {p.sessions} ședințe · {money(p.price)}</option>)}
          </optgroup>)}
        </Select>
        {!plan && <Select label="Tip abonament" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="sedinte">Număr de ședințe</option>
          <option value="perioada">Perioadă</option>
        </Select>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Input type="date" label="Data de început" value={start} onChange={e => setStart(e.target.value)} required />
          {type === 'sedinte'
            ? <Input key={'total-' + code} type="number" label="Număr de ședințe" name="total" min={1} max={2147483647}
                defaultValue={plan?.sessions ?? 8} required />
            : <Input key="end" type="date" label="Data de sfârșit" name="end" min={start} required />}
        </div>
        {plan && <Input key={`valid-${code}-${start}`} type="date" label="Valabil până la (opțional)" name="end" min={start}
          defaultValue={validUntil(plan, start)} hint="După această dată ședințele rămase nu se mai consumă." />}
        <Input key={'price-' + code} type="number" label="Preț (lei)" name="price" min={0} step="0.01" max="99999999.99"
          defaultValue={plan?.price} required />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="paid" /> Achitat</label>
      </>}
    </Editor>
  )
}
