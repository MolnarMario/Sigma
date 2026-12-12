import { useEffect, useRef, useState } from 'react'
import { MathfieldElement } from 'mathlive'
import 'mathlive/fonts.css'
import { Button, Input } from './ui'
import { Tex } from './Tex'

MathfieldElement.fontsDirectory = null
MathfieldElement.soundsDirectory = null

type Props = { value: string; change: (value: string) => void }
const keys = [
  '7','8','9','÷','a/b','⌫',
  '4','5','6','×','√','xⁿ',
  '1','2','3','−','(',')',
  '0',',','=','+','←','→',
]
const symbols = ['x','y','z','a','b','π','<','>','≤','≥','≠','±','°','%','∞','∈','∩','∪']
const latex: Record<string, string> = {
  '÷': '\\div', '×': '\\times', '−': '-', 'a/b': '\\frac{#@}{#?}', '√': '\\sqrt{#0}',
  'xⁿ': '^{#?}', 'π': '\\pi', '≤': '\\le', '≥': '\\ge', '≠': '\\ne', '±': '\\pm',
  '°': '^\\circ', '%': '\\%', '∞': '\\infty', '∈': '\\in', '∩': '\\cap', '∪': '\\cup',
}
const commands = { '←': 'moveToPreviousChar', '→': 'moveToNextChar', '⌫': 'deleteBackward' } as const

// MathLive may omit braces for single digits. Keep fractions compatible with the answer checker.
function formulaValue(mf: MathfieldElement) {
  return mf.value.replace(/\\frac\s*(\{[-\w]+\}|[a-zA-Z0-9])\s*(\{[-\w]+\}|[a-zA-Z0-9])/g,
    (_, top: string, bottom: string) => '\\frac{' + top.replace(/[{}]/g, '') + '}{' + bottom.replace(/[{}]/g, '') + '}')
}

export function Keyboard({ value, change }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<MathfieldElement | null>(null)
  const [extra, setExtra] = useState(false)
  useEffect(() => {
    const mf = new MathfieldElement()
    mf.mathVirtualKeyboardPolicy = 'manual'
    mf.setAttribute('aria-label', 'Formulă matematică')
    mf.className = 'sigma-formula block w-full rounded-lg border border-brand-100 bg-white p-2 text-xl'
    host.current!.append(mf)
    field.current = mf
    mf.focus()
    return () => { mf.remove() }
  }, [])
  useEffect(() => {
    const mf = field.current!
    const source = value.replace(/^(\${1,2})(.*)\1$/, '$2')
    if (formulaValue(mf) !== source) mf.setValue(source, { silenceNotifications: true })
    const update = () => change(formulaValue(mf))
    mf.addEventListener('input', update)
    return () => mf.removeEventListener('input', update)
  }, [value, change])

  function press(key: string) {
    const mf = field.current!
    mf.focus()
    if (key in commands) mf.executeCommand(commands[key as keyof typeof commands])
    else mf.insert(latex[key] ?? key, { format: 'latex' })
  }

  return <div className="w-full max-w-sm space-y-2 rounded-xl border border-brand-100 bg-brand-50 p-2">
    <div ref={host} />
    <div className="grid grid-cols-6 gap-1" role="group" aria-label="Taste matematice">
      {(extra ? symbols.concat(keys.slice(-6)) : keys).map(key =>
        <button key={key} type="button" onMouseDown={e => e.preventDefault()} onClick={() => press(key)}
          className="h-10 rounded-lg bg-white text-lg font-medium text-brand-700 shadow-sm hover:bg-brand-100 focus-visible:outline-brand-500 active:bg-brand-600 active:text-white">
          {key}
        </button>)}
    </div>
    <Button size="sm" variant="ghost" aria-pressed={extra} onClick={() => setExtra(!extra)}>
      {extra ? '123 · Numere' : 'π ≤ · Litere și simboluri'}
    </Button>
  </div>
}

export default function MathField({ value, change }: Props) {
  const [visual, setVisual] = useState(false)
  return <div className="min-w-0 space-y-2">
    <Button size="sm" variant="secondary" aria-expanded={visual} onClick={() => setVisual(!visual)}>
      {visual ? 'Text / LaTeX' : '∑ Tastatură matematică'}
    </Button>
    {visual ? <Keyboard value={value} change={change} /> :
      <Input aria-label="Text sau LaTeX" placeholder="Text sau LaTeX, de exemplu \frac{2}{3}" value={value}
        onChange={e => change(e.target.value)} />}
    {!visual && value && <div className="overflow-x-auto py-2 text-brand-700">
      <Tex>{value.includes('$') ? value : '$' + value + '$'}</Tex>
    </div>}
  </div>
}
