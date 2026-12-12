import { useState } from 'react'
import { Button, ErrorBox, Input, Modal, Select, Textarea } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { SigmaEvent } from '../../lib/types'
import { matches, value } from '../admin/admin'
import { gradeLabel, type Roster } from './roster'
import { bucharestNow, kinds } from './schedule'

type Props = {
  activity?: SigmaEvent
  roster: Roster
  invited: string[]
  saved: () => void
  close: () => void
}

export default function EventEditor({ activity, roster, invited, saved, close }: Props) {
  const [chosen, setChosen] = useState(new Set<string>())
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const available = roster.pupils.filter(c => !invited.includes(c.id))
  const visible = available.filter(c => (!group || c.groups.some(g => g.id === group)) && matches(c.full_name, search))
  const allVisible = visible.length > 0 && visible.every(child => chosen.has(child.id))

  function toggle(ids: string[], checked: boolean) {
    setChosen(previous => {
      const next = new Set(previous)
      for (const id of ids) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const save = useMutation((form: FormData) => {
    const p_children = [...chosen]
    if (activity) return supabase.rpc('teacher_event', { p_event: activity.id, p_children })
    return supabase.rpc('teacher_event', {
      p_children, p_title: value(form, 'title'), p_kind: value(form, 'kind'),
      p_start: value(form, 'day') + 'T' + value(form, 'time'), p_minutes: Number(form.get('minutes')),
      p_location: value(form, 'location'), p_description: value(form, 'description'), p_audience: value(form, 'audience'),
    })
  })

  return <Modal open onClose={() => { if (!save.loading) close() }} size="lg"
    title={activity ? 'Invită copii · ' + activity.title : 'Eveniment nou'}
    footer={<div className="w-full space-y-3">
      {save.error && <ErrorBox message={save.error} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" disabled={save.loading} onClick={close}>Anulează</Button>
        <Button type="submit" form="teacher-event" loading={save.loading} disabled={!chosen.size}>
          {activity ? 'Adaugă invitați' : 'Creează eveniment'} ({chosen.size})
        </Button>
      </div>
    </div>}>
    <form id="teacher-event" onSubmit={async event => {
      event.preventDefault()
      if (save.loading || !chosen.size) return
      const result = await save.mutate(new FormData(event.currentTarget))
      if (!result.error) saved()
    }}>
      <fieldset disabled={save.loading} className="min-w-0 space-y-4">
        {!activity && <>
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <Input required label="Numele activității" name="title" pattern=".*\S.*" maxLength={140} placeholder="Atelier de geometrie prin origami" />
            <Select name="kind" label="Tipul activității">
              {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Input required name="day" type="date" label="Data" min={bucharestNow().day} />
            <Input required name="time" type="time" label="Ora (București)" />
            <Input required name="minutes" type="number" label="Durata în minute" min={1} max={1440} defaultValue={60} />
          </div>
          <Input name="location" label="Locul sau linkul întâlnirii" placeholder="Sala 2 sau întâlnire online" maxLength={500} />
          <Input name="audience" label="Cui i se recomandă?" placeholder="Elevilor din clasele V–VI pasionați de geometrie" maxLength={250} />
          <Textarea name="description" label="Descriere" rows={3} maxLength={2000}
            placeholder="Ce vor învăța copiii și ce materiale să aducă?" />
        </>}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <h3 className="font-semibold">Copii invitați</h3>
          <p className="text-sm text-slate-600">Alege copiii individual sau filtrează o grupă și selectează toată lista.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select aria-label="Grupa copiilor" value={group} onChange={event => setGroup(event.target.value)}>
              <option value="">Toate grupele</option>
              {roster.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
            <Input type="search" aria-label="Caută un copil" placeholder="Caută după nume"
              value={search} onChange={event => setSearch(event.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-brand-600" disabled={!visible.length}
                checked={allVisible} onChange={e => toggle(visible.map(c => c.id), e.target.checked)} />
              Selectează lista ({visible.length})
            </label>
            {!!chosen.size && <Button variant="ghost" size="sm" onClick={() => setChosen(new Set())}>Golește selecția</Button>}
          </div>
          <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg bg-white">
            {!visible.length && <p className="p-3 text-sm text-slate-500">Niciun copil disponibil pentru aceste filtre.</p>}
            {visible.map(child => <label key={child.id} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 text-sm has-checked:bg-brand-50">
              <input type="checkbox" className="size-4 shrink-0 accent-brand-600" checked={chosen.has(child.id)}
                onChange={e => toggle([child.id], e.target.checked)} />
              <span className="flex-1 wrap-anywhere">{child.full_name}</span>
              <span className="text-xs text-slate-500">{gradeLabel(child.grade)}</span>
            </label>)}
          </div>
          <p className="text-xs text-slate-500">Invitațiile pentru părinți vor apărea în lista de notificări în așteptare.</p>
        </div>
      </fieldset>
    </form>
  </Modal>
}
