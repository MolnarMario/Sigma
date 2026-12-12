import { useEffect, useRef, useState, type CSSProperties } from 'react'

const symbols = [
  'M4 10Q6 6 13 7H32M13 7Q14 17 10 29M24 7Q20 33 31 26',
  'M6 4L30 4V9M6 4L19 18L6 32H30V27',
  'M3 19L8 16L13 30L20 6H33',
  'M5 18H31M18 5V31',
  'M6 6L30 30M6 30L30 6',
  'M3 18C3 8 11 8 18 18S33 28 33 18S25 8 18 18S3 28 3 18Z',
  'M4 18H32M18 5V7M18 29V31',
  'M5 12H31M5 24H31M25 4L11 32',
  'M5 11Q12 4 18 11T31 11M5 24Q12 17 18 24T31 24',
  'M4 30V6L32 30ZM4 23H11V30',
  'M6 29L30 7M14 9A5 5 0 1 1 4 9A5 5 0 1 1 14 9M32 27A5 5 0 1 1 22 27A5 5 0 1 1 32 27',
  'M8 11Q11 2 21 5T22 20L8 31H29',
  'M8 9Q13 1 23 5T17 17C35 17 27 38 8 28',
  'M18 4L31 11V25L18 32L5 25V11ZM5 11L18 18L31 11M18 18V32',
  'M5 14Q10 10 15 21T23 27M5 28Q10 27 21 13M23 7C26 1 34 6 30 10L23 15H32',
  'M18 4A14 14 0 1 1 17.99 4M18 4V18L30 11',
  'M5 13H31M5 23H31',
  'M9 5H28Q16 18 13 31M10 19H23',
  'M3 30H33M18 4V32M4 6Q18 45 32 6',
]

// O poziție stabilă pentru fiecare simbol, cu variații discrete între rânduri.
function arrange(cols: number, rows: number) {
  let seed = 2244
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  return Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols)
    const col = i % cols
    const left = (col + 0.5 + (row % 2 ? 0.11 : -0.11) + (random() - 0.5) * 0.32) * 100 / cols
    const top = (row + 0.5 + (random() - 0.5) * 0.49) * 100 / rows
    const style = {
      left: left + '%',
      top: top + '%',
      '--angle': (random() * 34 - 17) + 'deg',
      // Mai puțin contrast în zona titlului.
      opacity: (0.13 + random() * 0.12) * (top < 17 && left < 49 ? 0.37 : 1),
    } as CSSProperties
    return { path: symbols[(row * 7 + col * 5 + Math.floor(row / 3)) % symbols.length], style }
  })
}

export function MathBackground() {
  const paper = useRef<HTMLDivElement>(null)
  const [shapes, setShapes] = useState<ReturnType<typeof arrange>>([])
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const cols = Math.max(3, Math.round(width / (width < 640 ? 118 : 156)))
      const rows = Math.max(4, Math.round(height / 134))
      setShapes(arrange(cols, rows))
    })
    observer.observe(paper.current!)
    return () => observer.disconnect()
  }, [])

  return <div ref={paper} className="sigma-paper" aria-hidden="true">
    <svg className="sigma-edges" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none">
      <path d="M845 -45C1151 57 1122 239 1480 249V-45Z" fill="currentColor" opacity=".14"/>
      <path d="M778 -48C1119 72 1124 259 1492 268" stroke="currentColor" strokeWidth="2" opacity=".57"/>
      <path d="M-50 588C260 546 201 912 640 940H-50ZM810 953C1110 691 1300 864 1500 604V953Z" fill="currentColor" opacity=".21"/>
      <g stroke="currentColor" strokeWidth="1.7" opacity=".75">
        <path d="M-60 553C276 526 208 893 737 936"/>
        <path d="M-60 612C207 584 230 943 587 924" strokeDasharray="4 10"/>
        <path d="M750 952C1058 689 1346 828 1499 559"/>
        <path d="M870 956C1151 726 1326 883 1500 630" strokeDasharray="4 10"/>
      </g>
    </svg>
    {shapes.map(({ path, style }, i) => <svg key={i} style={style} className="sigma-symbol" viewBox="0 0 36 36"
       stroke="currentColor" fill="none" strokeWidth="2.45" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>)}
  </div>
}
