import { Link } from 'react-router-dom'

/** Pagină încă neconstruită; `phase` spune în ce fază din docs/FAZE.md se face. */
export default function Placeholder({ title, phase, backTo = '/' }: { title: string; phase?: number; backTo?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
      <p className="mt-2 text-slate-500">
        {phase ? `Se construiește în faza ${phase}.` : 'Nu am găsit ce căutai.'}
      </p>
      {!phase && (
        <Link to={backTo} className="mt-6 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">
          ← Înapoi
        </Link>
      )}
    </div>
  )
}
