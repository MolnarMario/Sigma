type Field = HTMLTextAreaElement | HTMLInputElement

const latex: Record<string, string> = {
  '÷': '\\div ', '×': '\\times ', '−': '-', 'π': '\\pi ', '≤': '\\le ', '≥': '\\ge ',
  '≠': '\\ne ', '±': '\\pm ', '°': '^{\\circ}', '%': '\\%', '∞': '\\infty ',
  '∈': '\\in ', '∩': '\\cap ', '∪': '\\cup ',
}

export function formulaAt(value: string, cursor: number) {
  for (const match of value.matchAll(/(?<!\\)(\$\$|\$)([\s\S]*?)(?<!\\)\1/g)) {
    const delimiter = match[1]
    const start = match.index + delimiter.length
    const end = start + match[2].length
    if (cursor >= start && cursor <= end) return { start, end, delimiter }
  }
}

function replace(input: Field, start: number, end: number, text: string, cursor: number) {
  input.setRangeText(text, start, end, 'end')
  input.setSelectionRange(cursor, cursor)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

// Operate on the native selection so physical and on-screen keys share one caret.
export function insertMathKey(input: Field, key: string) {
  const math = !!input.dataset.mathInput
  const arrow = key === '←' || key === '→'
  if (!math && !arrow) {
    const number = input.type === 'number'
    const text = plainKey(key, number)
    if (input.hasAttribute('data-expression') && key === '√') {
      const start = input.selectionStart!
      const selected = input.value.slice(start, input.selectionEnd!)
      const root = 'sqrt(' + selected + ')'
      replace(input, start, input.selectionEnd!, root, start + root.length - (selected ? 0 : 1))
      return
    }
    // Native editing preserves undo and handles number/email fields without selection APIs.
    if (key === '⌫' ? document.execCommand('delete') : document.execCommand('insertText', false, text)) return
    if (input.selectionStart == null) return
    if (key !== '⌫') {
      return replace(input, input.selectionStart, input.selectionEnd!, text, input.selectionStart + text.length)
    }
  }
  if (input.selectionStart == null) return
  const value = input.value
  let start = input.selectionStart!
  const end = input.selectionEnd!
  const formula = math ? formulaAt(value, start) : undefined
  if (arrow) {
    const left = key === '←'
    let pos = left ? start : end
    if (start === end) {
      // Jump between the numerator and denominator, or out of a template.
      if (left) pos -= math && value.slice(0, pos).endsWith('}{') ? 2 : 1
      else pos += math && value.startsWith('}{', pos) ? 2 : 1
    }
    pos = Math.max(0, Math.min(pos, value.length))
    input.setSelectionRange(pos, pos)
    return
  }
  if (key === '⌫') {
    if (start === end && start === 0) return
    if (start === end) start -= value.slice(0, start).match(/\\[a-z]+ $/)?.[0].length ?? 1
    if (formula && start === formula.start && end === formula.end) {
      const before = start - formula.delimiter.length
      return replace(input, before, end + formula.delimiter.length, '', before)
    }
    return replace(input, start, end, '', start)
  }

  const wrap = input.dataset.mathInput === 'mixed' && !formula ? '$' : ''
  const selected = value.slice(start, end)
  let text = latex[key] ?? key
  let back = 0
  if (key === 'a/b') {
    const before = value.slice(formula?.start ?? 0, start)
    const numerator = selected || before.match(/(?:\d+(?:[.,]\d+)?|(?<![a-zA-Z\\])[a-zA-Z])$/)?.[0] || ''
    if (!selected) start -= numerator.length
    text = '\\frac{' + numerator + '}{}'
    back = numerator ? 1 : 3
  } else if (key === '√') {
    text = '\\sqrt{' + selected + '}'
    back = selected ? 0 : 1
  } else if (key === 'xⁿ') {
    text = selected + '^{}'
    back = 1
  }
  replace(input, start, end, wrap + text + wrap, start + wrap.length + text.length - back)
}

export function plainKey(key: string, number: boolean) {
  if (key === 'a/b') return '/'
  if (key === 'xⁿ') return '^'
  if (number && key === '−') return '-'
  if (number && key === ',') return '.'
  return key
}

export function incompleteFormula(value: string) {
  if (/\\placeholder|\\sqrt\s*\{\s*\}|[\^_]\s*\{\s*\}/.test(value)) return true
  // Walk balanced groups so a nested numerator cannot hide an empty denominator.
  for (const match of value.matchAll(/\\[dt]?frac(?![a-zA-Z])\s*/g)) {
    let pos = match.index + match[0].length
    for (let arg = 0; arg < 2; arg++) {
      while (/\s/.test(value[pos] ?? '')) pos++
      if (value[pos] !== '{') {
        if (!value[pos] || /[}$]/.test(value[pos])) return true
        pos += value.slice(pos).match(/^\\[a-zA-Z]+/)?.[0].length ?? 1
        continue
      }
      const start = ++pos
      let depth = 1
      while (depth && pos < value.length) {
        const c = value[pos++]
        if (c === '\\') pos++
        else if (c === '{') depth++
        else if (c === '}') depth--
      }
      if (depth || !value.slice(start, pos - 1).trim()) return true
    }
  }
  return false
}

export function previewAnswer(line: string) {
  if (!line || line.includes('$') || /^[\p{L}\p{M}\s'-]+$/u.test(line)) return line
  return '$' + line + '$'
}

// Supabase parse_number accepts decimals and simple fractions.
export function numericValue(raw: string) {
  return raw.trim().replace(/^(\$\$?)([\s\S]+)\1$/, '$2').replace(/\\div(?![a-zA-Z])/g, '/')
    .replace(/\s/g, '').replaceAll('{,}', ',')
    .replace(/^(-?)\\[dt]?frac\{(-?\d+(?:[.,]\d+)?)\}\{(-?\d+(?:[.,]\d+)?)\}$/, '$1$2/$3')
}
