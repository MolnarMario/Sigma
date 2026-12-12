import { useState, type ReactNode } from 'react'
import { Button, ErrorBox, Select } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'

type Relation =
  | { table: 'child_parents'; child_id: string }
  | { table: 'group_members'; child_id: string }
  | { table: 'group_members'; group_id: string }

export default function Relations({ relation, label, options, linked, refresh }: {
  relation: Relation
  label: string
  options: { id: string; name: string }[]
  linked: { id: string; content: ReactNode }[]
  refresh: () => Promise<void>
}) {
  const [choice, setChoice] = useState('')
  const toast = useToast()
  const save = useMutation((id: string, add: boolean) => {
    const row = relation.table === 'child_parents'
      ? { child_id: relation.child_id, parent_id: id }
      : 'child_id' in relation
        ? { child_id: relation.child_id, group_id: id }
        : { group_id: relation.group_id, child_id: id }
    const table = supabase.from(relation.table)
    return add ? table.insert<typeof row>(row) : table.delete().match(row)
  })
  async function change(id: string, add: boolean) {
    const { error } = await save.mutate(id, add)
    if (error) return
    setChoice('')
    toast.success(add ? 'Asociere salvată' : 'Asociere eliminată')
    await refresh()
  }
  const available = options.filter(o => !linked.some(l => l.id === o.id))
  return (
    <div className="space-y-3 text-sm">
      {linked.length === 0 && <p className="text-slate-500">Nicio asociere încă.</p>}
      {linked.map(item =>
        <div key={item.id} className="flex items-center justify-between gap-2">
          <div className="min-w-0 wrap-anywhere">{item.content}</div>
          <Button size="sm" variant="ghost" disabled={save.loading} onClick={() => change(item.id, false)}>Elimină</Button>
        </div>
      )}
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <Select aria-label={label} value={choice} onChange={e => setChoice(e.target.value)} disabled={!available.length}>
            <option value="">{available.length ? label : 'Nicio opțiune disponibilă'}</option>
            {available.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </div>
        <Button variant="secondary" disabled={!choice || save.loading} onClick={() => change(choice, true)}>Adaugă</Button>
      </div>
      {save.error && <ErrorBox message={save.error} />}
    </div>
  )
}
