import { Link } from 'react-router-dom'
import { AttemptHistory } from '../../components/AttemptHistory'
import { Badge } from '../../components/ui'
import type { SubmissionView } from '../../lib/types'
import { linkStyle } from '../admin/admin'
import { scoreText, scoreTone, summarize, summaryLabel } from './scores'

/** O linie: „media X%” ca insignă colorată, plus câte fișe au fost predate. */
export function ScoreSummary({ rows, label = 'Rezultate' }: { rows: SubmissionView[]; label?: string }) {
  const summary = summarize(rows)
  return <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
    <span className="font-medium text-slate-800">{label}:</span>
    {summary.average != null && <Badge tone={scoreTone(summary.average)}>media {summary.average}%</Badge>}
    {summaryLabel({ ...summary, average: null })}
  </p>
}

/** Lista fișelor unui copil, cele mai noi primele, cu link spre fiecare fișă. */
export function SheetResults({ rows }: { rows: SubmissionView[] }) {
  return <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 text-sm">
    {rows.map(s => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <Link className={linkStyle + ' wrap-anywhere'} to={'/profesor/fise/' + s.worksheet_id}>{s.worksheet_title}</Link>
      <span className="flex items-center gap-2">
        {s.due_at && <span className="text-xs text-slate-500">termen {new Date(s.due_at).toLocaleDateString('ro-RO')}</span>}
        <Badge tone={s.submitted_at ? scoreTone(s.percent == null ? null : Number(s.percent)) : 'gray'}>{scoreText(s)}</Badge>
      </span>
      <AttemptHistory sheet={s} />
    </li>)}
  </ul>
}
