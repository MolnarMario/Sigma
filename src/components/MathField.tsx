import { useEffect, useRef, useState } from 'react'
import { MathfieldElement } from 'mathlive'
import 'mathlive/fonts.css'
import { Button, Input } from './ui'
import { Tex } from './Tex'

MathfieldElement.fontsDirectory = null
MathfieldElement.soundsDirectory = null

function Keyboard({ value, change }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<MathfieldElement | null>(null)
  useEffect(() => {
    const mf = new MathfieldElement()
    mf.setAttribute('aria-label', 'Răspuns matematic')
    mf.className = 'block w-full rounded-lg border border-slate-300 p-2 text-xl'
    host.current!.append(mf)
    field.current = mf
    mf.focus()
    window.mathVirtualKeyboard.show()
    return () => { mf.remove() }
  }, [])
  useEffect(() => {
    const mf = field.current!
    if (mf.value !== value) mf.setValue(value.replace(/^\$(.*)\$$/, '$1'), { silenceNotifications: true })
    const update = () => change(mf.value)
    mf.addEventListener('input', update)
    return () => mf.removeEventListener('input', update)
  }, [value, change])
  return <div ref={host} />
}

type Props = { value: string; change: (value: string) => void }

export default function MathField({ value, change }: Props) {
  const [visual, setVisual] = useState(false)
  return <div className="min-w-0 space-y-2">
    <Button size="sm" variant="secondary" onClick={() => setVisual(!visual)}>
      {visual ? 'Text / LaTeX' : '⌨ Tastatură matematică'}
    </Button>
    {visual ? <Keyboard value={value} change={change} /> :
      <Input aria-label="Text sau LaTeX" placeholder="Text sau LaTeX, de exemplu \frac{2}{3}" value={value}
        onChange={e => change(e.target.value)} />}
    {!visual && value && <div className="overflow-x-auto py-2 text-brand-700">
      <Tex>{value.includes('$') ? value : '$' + value + '$'}</Tex>
    </div>}
  </div>
}
