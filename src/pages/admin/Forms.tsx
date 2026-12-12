import { useId, useState, type ReactNode } from 'react'
import { Button, ErrorBox, Input, Modal, Select } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child, Group } from '../../lib/types'
import { normalizePhone } from '../../lib/whatsapp'
import { byGrade, gradeOptions, value } from './admin'

export type EditorProps = {
  onClose: () => void
  onSaved: (id: string) => void
}

type SaveResult = { data: { id: string } | null; error: { message: string; code?: string } | null }

export function Editor({ title, children, save, onClose, onSaved, success }: EditorProps & {
  title: string
  children: ReactNode
  save: (form: FormData) => PromiseLike<SaveResult>
  success: string
}) {
  const id = useId()
  const toast = useToast()
  const { mutate, error, loading } = useMutation(save)
  return (
    <Modal open onClose={onClose} title={title} footer={<>
      <Button variant="ghost" onClick={onClose} disabled={loading}>Anulează</Button>
      <Button type="submit" form={id} loading={loading}>Salvează</Button>
    </>}>
      <form id={id} className="space-y-4" onSubmit={async e => {
        e.preventDefault()
        if (loading) return
        const result = await mutate(new FormData(e.currentTarget))
        if (result.data && !result.error) {
          toast.success(success)
          onSaved(result.data.id)
        }
      }}>
        {children}
        {error && <ErrorBox message={error} />}
      </form>
    </Modal>
  )
}

export function GradeSelect({ grade, empty, onChange }: {
  grade?: number | null
  empty?: string
  onChange?: (grade: string) => void
}) {
  return (
    <Select label="Clasă" name="grade" defaultValue={grade ?? ''} required={!empty}
      onChange={onChange && (e => onChange(e.target.value))}>
      <option value="">{empty ?? 'Alege clasa'}</option>
      {gradeOptions.map(g => <option key={g.grade} value={g.grade}>{g.name}</option>)}
    </Select>
  )
}

type GroupOption = Pick<Group, 'id' | 'name' | 'grade'>

/** Grupele active, pentru atribuirea directă din formularele de creare. */
function useGroupOptions(enabled: boolean, onlyWithoutTeacher = false) {
  return useQuery(() => {
    if (!enabled) return Promise.resolve({ data: [] as GroupOption[], error: null })
    let query = supabase.from('groups').select('id, name, grade').eq('active', true)
    if (onlyWithoutTeacher) query = query.is('teacher_id', null)
    return query.order('name').overrideTypes<GroupOption[], { merge: false }>()
  }, [enabled, onlyWithoutTeacher])
}

export function ChildEditor({ child, ...props }: EditorProps & { child?: Child }) {
  const [grade, setGrade] = useState(child ? String(child.grade) : '')
  const groups = useGroupOptions(!child)
  const sorted = grade === '' ? groups.data ?? [] : byGrade(groups.data ?? [], Number(grade))
  return (
    <Editor {...props} title={child ? 'Editează elevul' : 'Elev nou'} success="Elev salvat" save={async form => {
      const row = { full_name: value(form, 'name'), grade: Number(form.get('grade')), active: form.has('active') }
      const table = supabase.from('children')
      if (child) return table.update(row).eq('id', child.id).select('id').single()
      const created = await table.insert(row).select('id').single()
      const group = value(form, 'group')
      if (created.error || !created.data || !group) return created
      const { error } = await supabase.from('group_members').insert({ child_id: created.data.id, group_id: group })
      if (!error) return created
      // fără înscriere în grupă nu păstrăm nici elevul, ca o nouă încercare să nu creeze un duplicat
      await supabase.from('children').delete().eq('id', created.data.id)
      return { data: null, error }
    }}>
      <Input name="name" label="Nume complet" defaultValue={child?.full_name} required pattern=".*\S.*" />
      <GradeSelect grade={child?.grade} onChange={setGrade} />
      {!child && (groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> :
        <Select name="group" label="Grupă (opțional)" disabled={!groups.data}
          hint="Grupele cu clasa cea mai apropiată apar primele. Poți adăuga și alte grupe din fișa elevului.">
          <option value="">{groups.data ? 'Fără grupă deocamdată' : 'Se încarcă grupele…'}</option>
          {sorted.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </Select>)}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={child?.active ?? true} /> Elev activ
      </label>
    </Editor>
  )
}

export function ProfileEditor({ role, ...props }: EditorProps & { role: 'parinte' | 'profesor' }) {
  const parent = role === 'parinte'
  const groups = useGroupOptions(!parent, true)
  return (
    <Editor {...props} title={parent ? 'Părinte nou' : 'Profesor nou'} success="Profil creat" save={async form => {
      const phone = normalizePhone(value(form, 'phone'))
      if ((phone || parent) && !/^[1-9]\d{7,14}$/.test(phone)) throw new Error('Verifică numărul de telefon.')
      const created = await supabase.from('profiles').insert({
        role, full_name: value(form, 'name'), email: value(form, 'email').toLowerCase(), phone: phone ? '+' + phone : null,
      }).select('id').single()
      const chosen = form.getAll('groups').map(String)
      if (created.error || !created.data || !chosen.length) return created
      const assigned = await supabase.from('groups').update({ teacher_id: created.data.id })
        .in('id', chosen).is('teacher_id', null).select('id')
      if (!assigned.error && assigned.data?.length === chosen.length) return created
      // fără toate grupele nu păstrăm nici profilul (grupele lui revin la „fără profesor”),
      // ca o nouă încercare să nu dea „email deja folosit”
      await supabase.from('profiles').delete().eq('id', created.data.id)
      if (assigned.error) return { data: null, error: assigned.error }
      void groups.refetch()
      throw new Error('Între timp, unele grupe au primit alt profesor. Am reîncărcat lista; alege din nou.')
    }}>
      <Input label="Nume complet" name="name" required pattern=".*\S.*" />
      <Input label="Email" name="email" type="email" required
        hint="Pentru acces, persoana își creează cont cu această adresă de email (contul se leagă automat de profil)." />
      <Input label={parent ? 'Telefon WhatsApp' : 'Telefon (opțional)'} name="phone" type="tel"
        placeholder="07xx xxx xxx" pattern="[+0-9 .\(\)\-]+" required={parent} />
      {!parent && (groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Grupe atribuite (opțional)</legend>
          {!groups.data ? <p className="text-sm text-slate-500">Se încarcă grupele…</p> :
            groups.data.length === 0 ? <p className="text-sm text-slate-500">Toate grupele active au deja profesor.</p> :
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {groups.data.map(g => (
                <label key={g.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="groups" value={g.id} /> {g.name}
                </label>
              ))}
            </div>}
        </fieldset>
      ))}
    </Editor>
  )
}
