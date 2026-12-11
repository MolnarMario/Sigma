import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useMemo } from 'react'

/**
 * Randează text cu formule: „Calculează $\dfrac{1}{2}+\dfrac{1}{3}$.”
 * $...$ = formulă în rând, $$...$$ = formulă pe rând separat. Pentru un „$” obișnuit scrieți \$.
 */
export function Tex({ children, className }: { children: string; className?: string }) {
  const html = useMemo(() => renderMixed(children), [children])
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function renderMixed(src: string): string {
  // împarte în bucăți text / $$bloc$$ / $inline$, ignorând \$
  const parts = src.split(/(\$\$[\s\S]+?\$\$|(?<!\\)\$[^$]+?(?<!\\)\$)/g)
  return parts
    .map((part) => {
      const display = part.startsWith('$$') && part.endsWith('$$') && part.length > 4
      const inline = !display && part.startsWith('$') && part.endsWith('$') && part.length > 2
      if (!display && !inline) return escapeHtml(part.replace(/\\\$/g, '$'))
      const tex = display ? part.slice(2, -2) : part.slice(1, -1)
      return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' })
    })
    .join('')
}
