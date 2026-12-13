import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './ui'
import { insertMathKey } from './mathInput'

const keys = [
  '7','8','9','÷','a/b','⌫',
  '4','5','6','×','√','xⁿ',
  '1','2','3','−','(',')',
  '0',',','=','+','←','→',
]
const symbols = ['x','y','z','a','b','π','<','>','≤','≥','≠','±','°','%','∞','∈','∩','∪']

type Point = { x: number; y: number }
let lastPosition: Point | undefined

function place(panel: HTMLElement, { x, y }: Point) {
  const view = window.visualViewport
  const left = (view?.offsetLeft ?? 0) + 8
  const top = (view?.offsetTop ?? 0) + 8
  const height = view?.height ?? window.innerHeight
  const width = view?.width ?? window.innerWidth
  panel.style.maxHeight = Math.max(48, height - 16) + 'px'
  panel.style.width = Math.min(384, width - 16) + 'px'
  panel.style.left = Math.max(left, Math.min(x, left + width - panel.offsetWidth - 16)) + 'px'
  panel.style.top = Math.max(top, Math.min(y, top + height - panel.offsetHeight - 16)) + 'px'
}

function activeField() {
  const field = document.activeElement
  if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement &&
      ['text', 'search', 'tel', 'url', 'email', 'number', 'password'].includes(field.type))) {
    if (!field.readOnly && !field.matches(':disabled')) return field
  }
}

export default function MathKeyboard() {
  const [open, setOpen] = useState(false)
  const [extra, setExtra] = useState(false)
  const [active, setActive] = useState(activeField)
  const [host, setHost] = useState<HTMLElement>(document.body)
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<Point | null>(null)

  useEffect(() => {
    const sync = () => {
      setActive(activeField())
      // Native modal dialogs make everything outside them inert.
      setHost(document.activeElement?.closest<HTMLDialogElement>('dialog[open]') ?? document.body)
    }
    const escape = (e: KeyboardEvent) => {
      if (open && e.key === 'Escape' && !e.isComposing) {
        e.preventDefault()
        setOpen(false)
      }
    }
    sync()
    document.addEventListener('focusin', sync)
    document.addEventListener('close', sync, true)
    document.addEventListener('focusout', sync)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('focusin', sync)
      document.removeEventListener('close', sync, true)
      document.removeEventListener('focusout', sync)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    const box = panel.current!
    const fit = () => {
      place(box, lastPosition ?? { x: innerWidth - 400, y: innerHeight - box.offsetHeight - 16 })
      document.documentElement.style.setProperty('--math-space', box.offsetHeight + 32 + 'px')
    }
    fit()
    const reveal = () => {
      const input = activeField()
      if (!input || input.closest('dialog')) return
      const rect = input.getBoundingClientRect()
      const keyboard = box.getBoundingClientRect()
      if (rect.left >= keyboard.right || rect.right <= keyboard.left ||
          rect.bottom <= keyboard.top || rect.top >= keyboard.bottom) return
      const above = keyboard.top > rect.height + 80
      window.scrollBy(0, above ? rect.bottom - keyboard.top + 16 : rect.top - keyboard.bottom - 16)
    }
    reveal()
    document.addEventListener('focusin', reveal)
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    window.addEventListener('resize', fit)
    visualViewport?.addEventListener('resize', fit)
    visualViewport?.addEventListener('scroll', fit)
    return () => {
      observer.disconnect()
      document.removeEventListener('focusin', reveal)
      document.documentElement.style.removeProperty('--math-space')
      window.removeEventListener('resize', fit)
      visualViewport?.removeEventListener('resize', fit)
      visualViewport?.removeEventListener('scroll', fit)
    }
  }, [open, host])

  function press(key: string) {
    const input = activeField()
    if (input) insertMathKey(input, key)
  }

  if (!open) return createPortal(
    <Button className="fixed right-4 bottom-4 z-40 shadow-lg" aria-haspopup="dialog"
      onPointerDown={e => e.preventDefault()} onClick={() => setOpen(true)}>
      ∑ Tastatură matematică
    </Button>, host)

  return createPortal(<div data-math-panel ref={panel} role="dialog" aria-label="Tastatură matematică"
    className="fixed z-50 overflow-auto rounded-2xl border border-brand-100 bg-brand-50 px-2 pb-2 shadow-xl"
    onPointerDown={e => e.preventDefault()}>
    <div className="sticky top-0 z-10 mb-1 flex items-center bg-brand-50 text-brand-700">
      <div className="flex h-10 flex-1 cursor-grab touch-none items-center gap-2 px-2 text-sm font-semibold select-none active:cursor-grabbing"
        title="Trage pentru a muta tastatura"
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          e.preventDefault()
          const box = panel.current!
          drag.current = { x: e.clientX - box.offsetLeft, y: e.clientY - box.offsetTop }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          lastPosition = { x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }
          place(panel.current!, lastPosition)
        }}
        onLostPointerCapture={() => { drag.current = null }}>
        <span aria-hidden="true" className="text-xl tracking-tighter">⠿</span> Tastatură matematică
      </div>
      <Button size="sm" variant="ghost" aria-label="Închide tastatura" onClick={() => setOpen(false)}>✕</Button>
    </div>
    <p className="px-2 text-xs text-brand-700" role="status">
      {active ? 'Scrie cu tastatura fizică sau cu tastele de mai jos.' : 'Selectează un câmp pentru a scrie.'}
    </p>
    <div className="my-2 grid grid-cols-6 gap-1" role="group" aria-label="Taste matematice">
      {(extra ? symbols.concat(keys.slice(-6)) : keys).map(key =>
        <button key={key} type="button" disabled={!active ||
          (active.type === 'number' && !/^[0-9,−⌫]$/.test(key)) ||
          (active.type === 'email' && (key === '←' || key === '→'))} onClick={() => press(key)}
          className="h-10 disabled:opacity-60 rounded-lg bg-white text-lg font-medium text-brand-700 shadow-sm hover:bg-brand-100 focus-visible:outline-brand-500 active:bg-brand-600 active:text-white">
          {key}
        </button>)}
    </div>
    <Button size="sm" variant="ghost" aria-pressed={extra} onClick={() => setExtra(!extra)}>
      {extra ? '123 · Numere' : 'π ≤ · Litere și simboluri'}
    </Button>
  </div>, host)
}
