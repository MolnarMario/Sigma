import { formulaAt, previewAnswer } from './mathInput'
import { Textarea } from './ui'
import { Tex } from './Tex'

type Props = {
  value: string
  change: (value: string) => void
  label?: string
  name?: string
  placeholder?: string
}

export default function MathField({ value, change, label, name, placeholder }: Props) {
  const mixed = !!name
  return <div data-math-field className="min-w-0 space-y-2">
    <Textarea data-math-input={mixed ? 'mixed' : 'formula'} label={label} aria-label={label || 'Text sau LaTeX'} name={name}
      rows={mixed ? 2 : 1} required={mixed && name !== 'hint'} value={value}
      className="field-sizing-content max-h-56"
      placeholder={placeholder ?? (mixed ? 'Text și formule între $ și $' : 'Text sau LaTeX, de exemplu \\frac{2}{3}')}
      onChange={e => change(e.target.value)}
      onKeyDown={e => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
        const input = e.currentTarget
        if (!e.shiftKey) {
          e.preventDefault()
          input.blur()
        } else if (mixed && input.selectionStart === input.selectionEnd) {
          // Keep the closing math delimiters on the previous line.
          const end = input.selectionEnd
          const formula = formulaAt(input.value, end)
          if (formula && /^}*$/.test(input.value.slice(end, formula.end))) {
            const after = formula.end + formula.delimiter.length
            input.setSelectionRange(after, after)
          }
        }
      }} />
    {value && <div className="overflow-x-auto whitespace-pre-wrap py-1 text-brand-700">
      {mixed ? <Tex>{value}</Tex> : value.split('\n').map((line, i) =>
        <div key={i}><Tex>{previewAnswer(line)}</Tex></div>)}
    </div>}
  </div>
}
