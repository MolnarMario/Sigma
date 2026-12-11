import { Link } from 'react-router-dom'

export default function Placeholder({ title, phase }: { title: string; phase?: number }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
      <p className="mt-2 text-slate-500">
        {phase ? `Se construiește în faza ${phase}.` : 'Nu am găsit ce căutai.'}
      </p>
      <Link to="/" className="mt-6 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">
        ← Înapoi la pagina principală
      </Link>
    </div>
  )
}
