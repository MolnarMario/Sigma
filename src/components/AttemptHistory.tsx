import type { SubmissionView } from '../lib/types'

export function AttemptHistory({ sheet }: { sheet: SubmissionView }) {
  if (!sheet.allow_retry) return null
  const log = sheet.attempt_log
  if (!log.length) return <p className="text-xs text-slate-500">Se poate relua</p>
  return <div className="mt-1 w-full text-sm">
    {sheet.retry_in_progress && <p className="text-slate-600">Încercarea {log.length + 1} în lucru</p>}
    <details>
      <summary className="cursor-pointer font-medium text-brand-700">
        Istoric · {log.length} {log.length === 1 ? 'trimitere' : 'trimiteri'}
      </summary>
      <ol className="mt-1 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3">
        {log.map((entry, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
          <div>
            <p>Încercarea {i + 1}</p>
            <time className="text-xs text-slate-600" dateTime={entry.submitted_at}>
              {new Date(entry.submitted_at).toLocaleString('ro-RO')}
            </time>
          </div>
          <strong className="tabular-nums">{entry.score} / {entry.max_score} p</strong>
        </li>)}
      </ol>
    </details>
  </div>
}
