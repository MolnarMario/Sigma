import { Link } from 'react-router-dom'
import { Button } from '../../components/ui'
import { useToast } from '../../lib/toast'
import { linkStyle } from '../admin/admin'

/**
 * Link-ul unic al fișei unui copil, ca părintele să i-l trimită oriunde ar fi.
 * Fiecare elev are propria copie a fișei (un rând în `submissions`, cu token unic): copilul deschide
 * link-ul fără cont, rezolvă și trimite, iar totul se salvează pe platformă.
 */
export function SheetLink({ token, title, childName, submitted }: {
  token: string; title: string; childName: string; submitted: boolean
}) {
  const toast = useToast()
  const path = '/fisa/' + encodeURIComponent(token)
  if (submitted) return <Link className={linkStyle} to={path}>Vezi rezolvarea</Link>

  const url = new URL(path, window.location.origin).href
  const message = [
    `Bună, ${childName.split(' ')[0]}! Ai de rezolvat fișa „${title}”.`,
    'Deschide link-ul, rezolvă exercițiile și apasă „Trimite fișa” la final:',
    url,
  ].join('\n')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copiat. Trimite-l copilului.')
    } catch {
      toast.error('Nu am putut copia. Deschide fișa și copiază adresa din browser.')
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" size="sm" onClick={copy}>Copiază link-ul</Button>
    {/* fără număr: WhatsApp întreabă cui să trimită (copilului sau pe grupul familiei) */}
    <a className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700"
      href={'https://wa.me/?text=' + encodeURIComponent(message)} target="_blank" rel="noreferrer">Trimite pe WhatsApp</a>
    <Link className={linkStyle + ' text-sm'} to={path}>Deschide</Link>
  </div>
}
