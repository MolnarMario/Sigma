import { useAuth } from '../../lib/auth'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Child, Group } from '../../lib/types'
import { grades } from '../admin/admin'

export const rosterTitle = 'Elevii mei'

type GroupInfo = Pick<Group, 'id' | 'name'>
type Student = Pick<Child, 'id' | 'full_name' | 'grade' | 'birth_date' | 'active'>
type GroupRow = GroupInfo & { group_members: { children: Student | null }[] }
export type Pupil = Student & { groups: GroupInfo[] }
export type Roster = { pupils: Pupil[]; groups: GroupInfo[] }

export function useRoster() {
  const { profile } = useAuth()
  const teacher = profile!.id
  return useQuery(async () => {
    const { data, error } = await supabase.from('groups')
      .select('id, name, group_members(children(id, full_name, grade, birth_date, active))')
      .eq('teacher_id', teacher).eq('active', true).order('name')
      .overrideTypes<GroupRow[], { merge: false }>()
    if (error) return { data: null, error }

    const unique = new Map<string, Pupil>()
    const groups = data.map(({ id, name, group_members }) => {
      const group = { id, name }
      for (const { children: child } of group_members) {
        if (!child?.active) continue
        const pupil = unique.get(child.id)
        if (pupil) pupil.groups.push(group)
        else unique.set(child.id, { ...child, groups: [group] })
      }
      return group
    })
    const pupils = [...unique.values()].sort((a, b) => a.full_name.localeCompare(b.full_name, 'ro'))
    return { data: { pupils, groups }, error: null }
  }, [teacher])
}

export function gradeLabel(grade: number) {
  return 'Clasa ' + (grade <= 1 ? grades[grade] : 'a ' + grades[grade] + '-a')
}

export function ageLabel(birth: string | null, today: string) {
  if (!birth || birth > today) return 'Vârstă nespecificată'
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(today.slice(5) < birth.slice(5))
  return years === 1 ? '1 an' : years + ' ani'
}
