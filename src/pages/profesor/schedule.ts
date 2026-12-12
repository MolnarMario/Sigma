import type { EventKind, Group } from '../../lib/types'

export const kinds: Record<EventKind, string> = {
  atelier: 'Atelier', concurs: 'Concurs', serbare: 'Serbare', altul: 'Altă activitate',
}

export function bucharestNow(now = new Date()) {
  const local = now.toLocaleString('sv-SE', { timeZone: 'Europe/Bucharest' })
  return { day: local.slice(0, 10), time: local.slice(11, 16) }
}

export function formatDay(day: string | null | undefined) {
  // Supabase trimite YYYY-MM-DD, iar previzualizarea poate include și ora ISO.
  const calendarDay = day?.split('T')[0]
  if (!calendarDay) return 'Dată indisponibilă'
  const date = new Date(calendarDay + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== calendarDay) return 'Dată indisponibilă'
  return date.toLocaleDateString('ro-RO', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

export function nextLesson(group: Pick<Group, 'weekdays' | 'start_time' | 'end_time'>, now: ReturnType<typeof bucharestNow>) {
  const date = new Date(now.day + 'T00:00:00Z')
  const start = group.start_time?.slice(0, 5)
  const end = group.end_time?.slice(0, 5)
  for (let offset = 0; offset <= 7; offset++, date.setUTCDate(date.getUTCDate() + 1)) {
    if (!group.weekdays.includes(date.getUTCDay() || 7)) continue
    if (!offset && (end ? now.time >= end : start && now.time > start)) continue
    const day = date.toISOString().slice(0, 10)
    const label = offset === 0 ? 'Azi' : offset === 1 ? 'Mâine' : formatDay(day)
    return {
      sort: day + (start ?? '24:00'),
      label: label + (start ? ' · ' + start + (end ? '–' + end : '') : ''),
      today: offset === 0,
    }
  }
  return null
}
