// Rezumatul scorurilor la fișe, pentru profesor: pe o grupă, pe un copil sau pe o fișă.
import type { SubmissionView } from '../../lib/types'

type Result = Pick<SubmissionView, 'submitted_at' | 'percent'>

/** Scorul unei fișe: „8 / 10 (80%)”, „În lucru” sau „Netrimisă”. */
export function scoreText(s: Pick<SubmissionView, 'score' | 'max_score' | 'percent' | 'started_at' | 'submitted_at'>) {
  if (s.submitted_at) return `${s.score} / ${s.max_score}` + (s.percent == null ? '' : ` (${s.percent}%)`)
  return s.started_at ? 'În lucru' : 'Netrimisă'
}

export interface Summary {
  /** câte fișe au fost atribuite */
  total: number
  /** câte au fost predate (cel puțin o dată) */
  submitted: number
  /** media procentelor fișelor predate, rotunjită; null dacă nu e nicio fișă predată */
  average: number | null
}

export function summarize(rows: Result[]): Summary {
  const percents = rows.filter(r => r.submitted_at && r.percent != null).map(r => Number(r.percent))
  return {
    total: rows.length,
    submitted: rows.filter(r => r.submitted_at).length,
    average: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : null,
  }
}

export function summaryLabel({ total, submitted, average }: Summary) {
  if (!total) return 'Nicio fișă atribuită'
  return `${submitted} din ${total} predate` + (average == null ? '' : ` · media ${average}%`)
}

/** Culoarea insignei pentru o medie: verde de la 80%, galben de la 50%, roșu sub. */
export function scoreTone(average: number | null): 'green' | 'yellow' | 'red' | 'gray' {
  if (average == null) return 'gray'
  return average >= 80 ? 'green' : average >= 50 ? 'yellow' : 'red'
}

/** Rândurile grupate după o cheie (ex. copilul), păstrând ordinea primei apariții. */
export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const list = groups.get(k)
    if (list) list.push(row)
    else groups.set(k, [row])
  }
  return groups
}
