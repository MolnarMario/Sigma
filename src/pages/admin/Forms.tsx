import { useId, useState, type ReactNode } from 'react'
import { Button, ErrorBox, Input, Modal, Select } from '../../components/ui'
import { setAccountPassword } from '../../lib/accounts'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child, Group } from '../../lib/types'
import { toE164 } from '../../lib/whatsapp'
import { CredentialsDialog, PasswordField, type Credentials } from './Accounts'
import { byGrade, gradeOptions, groupGradeOptions, today, value } from './admin'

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

export function GradeSelect({ grade, empty, forGroup, onChange }: {
  grade?: number | null
  empty?: string
  /** grupele se fac doar pentru clasele 0–VI */
  forGroup?: boolean
  onChange?: (grade: string) => void
}) {
  return (
    <Select label="Clasă" name="grade" defaultValue={grade ?? ''} required={!empty}
      hint={forGroup ? 'Clasele VII și VIII nu au grupe deocamdată.' : undefined}
      onChange={onChange && (e => onChange(e.target.value))}>
      <option value="">{empty ?? 'Alege clasa'}</option>
      {(forGroup ? groupGradeOptions : gradeOptions).map(g => <option key={g.grade} value={g.grade}>{g.name}</option>)}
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
      const row = { full_name: value(form, 'name'), grade: Number(form.get('grade')), active: form.has('active'),
        birth_date: value(form, 'birth_date') || null }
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
      <Input name="birth_date" type="date" label="Data nașterii (opțional)" max={today()} defaultValue={child?.birth_date ?? ''} />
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

export function ProfileEditor({ role, onSaved, ...props }: EditorProps & { role: 'parinte' | 'profesor' }) {
  const parent = role === 'parinte'
  const groups = useGroupOptions(!parent, true)
  const [done, setDone] = useState<{ id: string; credentials: Credentials } | null>(null)
  if (done) return <CredentialsDialog credentials={done.credentials} onClose={() => onSaved(done.id)} />
  return (
    <Editor {...props} onSaved={() => {}} title={parent ? 'Părinte nou' : 'Profesor nou'} success="Cont creat" save={async form => {
      const phone = toE164(value(form, 'phone'))
      if (parent && !phone) throw new Error('Verifică numărul de telefon.')
      const row = { role, full_name: value(form, 'name'), email: value(form, 'email').toLowerCase(), phone: phone || null }
      const created = await supabase.from('profiles').insert(row).select('id').single()
      if (created.error || !created.data) return created
      // Orice pas care eșuează după crearea profilului îl anulează (grupele lui revin la „fără profesor”),
      // ca o nouă încercare să nu dea „email deja folosit”.
      const undo = () => supabase.from('profiles').delete().eq('id', created.data.id)
      const chosen = form.getAll('groups').map(String)
      if (chosen.length) {
        const assigned = await supabase.from('groups').update({ teacher_id: created.data.id })
          .in('id', chosen).is('teacher_id', null).select('id')
        if (assigned.error || assigned.data.length !== chosen.length) {
          await undo()
          if (assigned.error) return { data: null, error: assigned.error }
          void groups.refetch()
          throw new Error('Între timp, unele grupe au primit alt profesor. Am reîncărcat lista; alege din nou.')
        }
      }
      const password = String(form.get('password') ?? '')
      const account = await setAccountPassword(created.data.id, password)
      if (account.error) {
        await undo()
        throw new Error(account.error)
      }
      setDone({ id: created.data.id, credentials: { name: row.full_name, email: row.email, phone: row.phone, password, pin: account.data?.pin, pinError: account.data?.pinError } })
      return created
    }}>
      <Input label="Nume complet" name="name" required pattern=".*\S.*" />
      <Input label="Email" name="email" type="email" required
        hint="Cu emailul sau cu telefonul și parola de mai jos se intră în cont." />
      <Input label={parent ? 'Telefon WhatsApp' : 'Telefon (opțional)'} name="phone" type="tel"
        placeholder="07xx xxx xxx sau +39 347 …" pattern="[+0-9 .\(\)\-]+" required={parent}
        hint="Număr din România: 07xx xxx xxx. Din străinătate: cu prefixul țării, de ex. +39 sau +44." />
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
      <PasswordField />
    </Editor>
  )
}
