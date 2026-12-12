import { useId, type ReactNode } from 'react'
import { Button, ErrorBox, Input, Modal, Select } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child } from '../../lib/types'
import { normalizePhone } from '../../lib/whatsapp'
import { grades, today, value } from './admin'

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

export function GradeSelect({ grade, empty }: { grade?: number | null; empty?: string }) {
  return (
    <Select label="Clasă" name="grade" defaultValue={grade ?? ''} required={!empty}>
      <option value="">{empty ?? 'Alege clasa'}</option>
      {grades.map((g, i) => <option key={i} value={i}>{g}</option>)}
    </Select>
  )
}

export function ChildEditor({ child, ...props }: EditorProps & { child?: Child }) {
  return (
    <Editor {...props} title={child ? 'Editează copilul' : 'Copil nou'} success="Copil salvat" save={form => {
      const row = { full_name: value(form, 'name'), grade: Number(form.get('grade')), active: form.has('active'),
        birth_date: value(form, 'birth_date') || null }
      const table = supabase.from('children')
      return (child ? table.update(row).eq('id', child.id) : table.insert(row)).select('id').single()
    }}>
      <Input name="name" label="Nume complet" defaultValue={child?.full_name} required pattern=".*\S.*" />
      <GradeSelect grade={child?.grade} />
      <Input name="birth_date" type="date" label="Data nașterii (opțional)" max={today()} defaultValue={child?.birth_date ?? ''} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={child?.active ?? true} /> Copil activ
      </label>
    </Editor>
  )
}

export function ProfileEditor({ role, ...props }: EditorProps & { role: 'parinte' | 'profesor' }) {
  const parent = role === 'parinte'
  return (
    <Editor {...props} title={parent ? 'Părinte nou' : 'Profesor nou'} success="Profil creat" save={form => {
      const phone = normalizePhone(value(form, 'phone'))
      if ((phone || parent) && !/^[1-9]\d{7,14}$/.test(phone)) throw new Error('Verifică numărul de telefon.')
      return supabase.from('profiles').insert({
        role, full_name: value(form, 'name'), email: value(form, 'email').toLowerCase(), phone: phone ? '+' + phone : null,
      }).select('id').single()
    }}>
      <Input label="Nume complet" name="name" required pattern=".*\S.*" />
      <Input label="Email" name="email" type="email" required
        hint="Pentru acces, persoana își creează cont cu această adresă de email." />
      <Input label={parent ? 'Telefon WhatsApp' : 'Telefon (opțional)'} name="phone" type="tel"
        placeholder="07xx xxx xxx" pattern="[+0-9 .\(\)\-]+" required={parent} />
    </Editor>
  )
}
