import { useState } from 'react'
import { Badge, Button, Input, Modal } from '../../components/ui'
import { credentialsMessage, generatePassword, MIN_PASSWORD, setAccountPassword } from '../../lib/accounts'
import { useToast } from '../../lib/toast'
import type { Profile } from '../../lib/types'
import { waLink } from '../../lib/whatsapp'
import { Editor } from './Forms'

type Person = Pick<Profile, 'id' | 'full_name' | 'email' | 'phone' | 'user_id'>
export type Credentials = { name: string; email: string; phone?: string | null; password: string; pin?: string; pinError?: string }

/** Câmpul de parolă din formulare, precompletat cu o parolă generată. */
export function PasswordField({ label = 'Parolă' }: { label?: string }) {
  const [password, setPassword] = useState(generatePassword)
  return (
    <div className="space-y-1">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input label={label} name="password" required minLength={MIN_PASSWORD} maxLength={72} autoComplete="off"
            spellCheck={false} value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <Button variant="secondary" onClick={() => setPassword(generatePassword())}>Generează</Button>
      </div>
      <p className="text-xs text-slate-500">După salvare o poți trimite pe WhatsApp. Nu se trimite niciun email.</p>
    </div>
  )
}

/** Datele de intrare, afișate o singură dată, cu trimitere pe WhatsApp. */
export function CredentialsDialog({ credentials, onClose }: { credentials: Credentials; onClose: () => void }) {
  const toast = useToast()
  const message = credentialsMessage(credentials)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      toast.success('Copiat')
    } catch {
      toast.error('Nu am putut copia. Selectează textul manual.')
    }
  }
  return (
    <Modal open onClose={onClose} title={'Cont gata · ' + credentials.name} footer={<>
      <Button variant="secondary" onClick={copy}>Copiază</Button>
      {credentials.phone && <a className="inline-flex h-10 items-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
        href={waLink(credentials.phone, message)} target="_blank" rel="noreferrer">Trimite pe WhatsApp</a>}
      <Button variant="ghost" onClick={onClose}>Gata</Button>
    </>}>
      <p className="text-sm text-slate-600">
        {credentials.pin ? 'Parola și PIN-ul modului copil nu mai pot fi văzute după ce închizi fereastra. ' +
          'Dacă se pierd, „Resetează parola” generează o parolă și un PIN noi.'
          : 'Parola nu mai poate fi văzută după ce închizi fereastra. Dacă se pierde, setezi alta din „Resetează parola”.'}
      </p>
      {credentials.pinError && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        {credentials.pinError}</p>}
      <pre className="mt-3 rounded-lg bg-slate-50 p-3 font-sans text-sm wrap-anywhere whitespace-pre-wrap select-all">{message}</pre>
    </Modal>
  )
}

/** Creează contul unui profil fără cont, sau îi setează o parolă nouă. */
export function AccountDialog({ person, onClose, onDone }: { person: Person; onClose: () => void; onDone: () => void }) {
  const [credentials, setCredentials] = useState<Credentials | null>(null)
  if (credentials) return <CredentialsDialog credentials={credentials} onClose={onDone} />
  return (
    <Editor title={(person.user_id ? 'Resetează parola · ' : 'Creează cont · ') + person.full_name}
      success={person.user_id ? 'Parolă schimbată' : 'Cont creat'} onClose={onClose} onSaved={() => {}}
      save={async form => {
        const password = String(form.get('password') ?? '')
        const { data, error } = await setAccountPassword(person.id, password)
        if (error) throw new Error(error)
        setCredentials({ name: person.full_name, email: person.email, phone: person.phone, password, pin: data?.pin, pinError: data?.pinError })
        return { data: { id: person.id }, error: null }
      }}>
      <p className="text-sm text-slate-600">
        {person.user_id ? 'Parola veche nu va mai funcționa.' : 'Contul e activ imediat, fără confirmare pe email.'}
      </p>
      <PasswordField label={person.user_id ? 'Parolă nouă' : 'Parolă'} />
    </Editor>
  )
}

/** Coloana „Cont” din listele de profesori și părinți. */
export function AccountCell({ person, onManage }: { person: Person; onManage: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {person.user_id ? <Badge tone="green">Are cont</Badge> : <Badge tone="yellow">Fără cont</Badge>}
      <Button variant="ghost" size="sm" onClick={onManage}>{person.user_id ? 'Resetează parola' : 'Creează cont'}</Button>
    </div>
  )
}
