// Șabloane de exerciții cu valori generate aleatoriu.
//
// Profesorul scrie enunțul cu expresii între [[ și ]] (ex. „[[a]] − [[b]] = ?” sau „$[[a]]x + [[b]] = [[c]]$”),
// alege intervalele variabilelor, valori calculate („c = a*x + b”), condiții („a >= b”) și formula răspunsului.
// Variantele se generează aici, în browserul profesorului, apoi se salvează în baza de date (item_variants),
// de unde fiecare elev primește una. Nu folosim eval: expresiile au un parser propriu, mic.

export interface TemplateVar { name: string; min: number; max: number; step: number }
export interface Template { vars: TemplateVar[]; derived: string; conditions: string; answer: string }
export interface Texts { prompt: string; hint: string | null; solution: string | null }
export interface Variant {
  prompt: string
  hint: string | null
  solution: string | null
  answer: { value: number; tolerance: number }
  values: Record<string, number>
}

export class TemplateError extends Error {}

type Env = Record<string, number>
type Expr = (env: Env) => number

const EPS = 1e-9
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b))
  while (b) [a, b] = [b, a % b]
  return a
}
function prime(n: number) {
  if (!Number.isInteger(n) || n < 2) return false
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false
  return true
}
const round = (x: number, digits = 0) => { const f = 10 ** digits; return Math.round(x * f) / f }

const FUNCTIONS: Record<string, { args: [number, number]; fn: (...a: number[]) => number }> = {
  abs: { args: [1, 1], fn: Math.abs },
  min: { args: [1, 9], fn: Math.min },
  max: { args: [1, 9], fn: Math.max },
  round: { args: [1, 2], fn: round },
  rotunjit: { args: [1, 2], fn: round },
  floor: { args: [1, 1], fn: Math.floor },
  ceil: { args: [1, 1], fn: Math.ceil },
  sqrt: { args: [1, 1], fn: Math.sqrt },
  radical: { args: [1, 1], fn: Math.sqrt },
  gcd: { args: [2, 2], fn: gcd },
  cmmdc: { args: [2, 2], fn: gcd },
  lcm: { args: [2, 2], fn: (a, b) => Math.abs(Math.round(a) * Math.round(b)) / (gcd(a, b) || 1) },
  cmmmc: { args: [2, 2], fn: (a, b) => Math.abs(Math.round(a) * Math.round(b)) / (gcd(a, b) || 1) },
  prim: { args: [1, 1], fn: n => Number(prime(n)) },
}

// ── Tokenizer ────────────────────────────────────────────────────────
type Token = { type: 'num'; value: number } | { type: 'id'; value: string } | { type: 'op'; value: string }

const WORD_OPS: Record<string, string> = { si: '&&', și: '&&', and: '&&', sau: '||', or: '||', nu: '!', not: '!', mod: '%' }
const SYMBOLS: Record<string, string> = { '−': '-', '–': '-', '·': '*', '×': '*', ':': '/', '÷': '/', '≤': '<=', '≥': '>=', '≠': '!=', '==': '=' }

function tokenize(src: string): Token[] {
  const tokens: Token[] = []
  const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_ăâîșțşţ][A-Za-z0-9_ăâîșțşţ]*)|(<=|>=|!=|==|&&|\|\||[-+*/^%(),;<>=!:−–·×÷≤≥≠]))/y
  let pos = 0
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break
    re.lastIndex = pos
    const m = re.exec(src)
    if (!m) throw new TemplateError(`Nu înțeleg „${src.slice(pos).trim().slice(0, 12)}” în „${src.trim()}”.`)
    pos = re.lastIndex
    if (m[1]) tokens.push({ type: 'num', value: Number(m[1]) })
    else if (m[2]) {
      const word = m[2].toLowerCase()
      if (word in WORD_OPS) tokens.push({ type: 'op', value: WORD_OPS[word] })
      else tokens.push({ type: 'id', value: m[2] })
    } else tokens.push({ type: 'op', value: SYMBOLS[m[3]] ?? m[3] })
  }
  return tokens
}

// ── Parser → funcții compilate ───────────────────────────────────────
const truthy = (x: number) => Number.isFinite(x) && Math.abs(x) > EPS
const COMPARE: Record<string, (a: number, b: number) => boolean> = {
  '<': (a, b) => a < b - EPS,
  '<=': (a, b) => a <= b + EPS,
  '>': (a, b) => a > b + EPS,
  '>=': (a, b) => a >= b - EPS,
  '=': (a, b) => Math.abs(a - b) <= EPS,
  '!=': (a, b) => Math.abs(a - b) > EPS,
}

/** Compilează o expresie. `known` = numele de variabile permise. */
export function compile(src: string, known: Set<string>): Expr {
  const tokens = tokenize(src)
  let i = 0
  const peek = () => tokens[i]
  const isOp = (...ops: string[]) => peek()?.type === 'op' && ops.includes(peek()!.value as string)
  const expect = (op: string) => {
    if (!isOp(op)) throw new TemplateError(`Lipsește „${op}” în „${src.trim()}”.`)
    i++
  }

  function or(): Expr {
    let left = and()
    while (isOp('||')) { i++; const l = left, r = and(); left = env => Number(truthy(l(env)) || truthy(r(env))) }
    return left
  }
  function and(): Expr {
    let left = cmp()
    while (isOp('&&')) { i++; const l = left, r = cmp(); left = env => Number(truthy(l(env)) && truthy(r(env))) }
    return left
  }
  // Comparațiile se pot înlănțui: „10 <= a < b”.
  function cmp(): Expr {
    const first = add()
    const parts: [(a: number, b: number) => boolean, Expr][] = []
    while (isOp(...Object.keys(COMPARE))) { const op = COMPARE[peek()!.value as string]; i++; parts.push([op, add()]) }
    if (!parts.length) return first
    return env => {
      let a = first(env)
      for (const [op, next] of parts) { const b = next(env); if (!op(a, b)) return 0; a = b }
      return 1
    }
  }
  function add(): Expr {
    let left = mul()
    while (isOp('+', '-')) {
      const op = peek()!.value; i++
      const l = left, r = mul()
      left = op === '+' ? env => l(env) + r(env) : env => l(env) - r(env)
    }
    return left
  }
  function mul(): Expr {
    let left = unary()
    while (isOp('*', '/', '%')) {
      const op = peek()!.value; i++
      const l = left, r = unary()
      left = op === '*' ? env => l(env) * r(env)
        : op === '/' ? env => l(env) / r(env)
        : env => { const a = l(env), b = r(env); return ((a % b) + b) % b }
    }
    return left
  }
  function unary(): Expr {
    if (isOp('-')) { i++; const e = unary(); return env => -e(env) }
    if (isOp('+')) { i++; return unary() }
    if (isOp('!')) { i++; const e = unary(); return env => Number(!truthy(e(env))) }
    return power()
  }
  function power(): Expr {
    const base = primary()
    if (!isOp('^')) return base
    i++
    const exp = unary()
    return env => base(env) ** exp(env)
  }
  function primary(): Expr {
    const t = peek()
    if (!t) throw new TemplateError(`Expresia „${src.trim()}” e incompletă.`)
    i++
    if (t.type === 'num') { const v = t.value; return () => v }
    if (t.type === 'id') {
      const name = t.value
      if (isOp('(')) {
        const f = FUNCTIONS[name.toLowerCase()]
        if (!f) throw new TemplateError(`Funcția „${name}” nu există.`)
        i++
        const args: Expr[] = []
        if (!isOp(')')) {
          args.push(or())
          while (isOp(',', ';')) { i++; args.push(or()) }
        }
        expect(')')
        if (args.length < f.args[0] || args.length > f.args[1]) throw new TemplateError(`Funcția „${name}” primește alt număr de valori.`)
        return env => f.fn(...args.map(a => a(env)))
      }
      if (!known.has(name)) throw new TemplateError(`Variabila „${name}” nu e definită.`)
      return env => env[name]
    }
    if (t.value === '(') { const e = or(); expect(')'); return e }
    throw new TemplateError(`Nu mă așteptam la „${t.value}” în „${src.trim()}”.`)
  }

  if (!tokens.length) throw new TemplateError('Expresie goală.')
  const expr = or()
  if (i < tokens.length) {
    const t = tokens[i]
    throw new TemplateError(t.type === 'id' || t.type === 'num'
      ? `Pune un operator între valori în „${src.trim()}” (ex. 2*x, nu 2x).`
      : `Nu mă așteptam la „${t.value}” în „${src.trim()}”.`)
  }
  return expr
}

// ── Formatare și înlocuire în text ───────────────────────────────────
/** Număr scris românește: 2,5 (în formulă: 2{,}5, ca să nu apară spațiu după virgulă). */
export function formatNumber(x: number, math = false) {
  const r = Math.round(x * 1e6) / 1e6
  const text = String(Object.is(r, -0) ? 0 : r)
  return text.includes('e') ? text : text.replace('.', math ? '{,}' : ',')
}

const PLACEHOLDER = /\[\[([\s\S]+?)\]\]/g

/** Compilează toate [[expresiile]] dintr-un text; întoarce o funcție care le înlocuiește. */
function compileText(text: string, known: Set<string>): (env: Env) => string {
  const parts: (string | { expr: Expr; math: boolean })[] = []
  let last = 0
  for (const m of text.matchAll(PLACEHOLDER)) {
    parts.push(text.slice(last, m.index))
    parts.push({ expr: compile(m[1], known), math: inMath(text, m.index) })
    last = m.index + m[0].length
  }
  parts.push(text.slice(last))
  return env => parts.map(p => typeof p === 'string' ? p : formatNumber(p.expr(env), p.math)).join('')
}

function inMath(text: string, end: number) {
  let math = false
  for (let i = 0; i < end; i++) {
    if (text[i] === '\\') { i++; continue }
    if (text[i] === '$') { math = !math; if (text[i + 1] === '$') i++ }
  }
  return math
}

export const hasPlaceholders = (text: string) => /\[\[[\s\S]+?\]\]/.test(text)

// ── Generare ─────────────────────────────────────────────────────────
const lines = (text: string) => text.split(/[\n;]/).map(l => l.trim()).filter(Boolean)

interface Compiled {
  vars: TemplateVar[]
  derived: [string, Expr][]
  conditions: Expr[]
  answer: Expr
  texts: { prompt: (env: Env) => string; hint: ((env: Env) => string) | null; solution: ((env: Env) => string) | null }
}

function prepare(t: Template, texts: Texts): Compiled {
  if (!t.vars.length) throw new TemplateError('Adaugă cel puțin o variabilă.')
  if (t.vars.length > 10) throw new TemplateError('Cel mult 10 variabile.')
  const known = new Set<string>()
  const define = (name: string) => {
    if (!NAME.test(name)) throw new TemplateError(`„${name}” nu e un nume bun de variabilă. Folosește litere, ex. a, b, x.`)
    if (name.toLowerCase() in FUNCTIONS || name.toLowerCase() in WORD_OPS) throw new TemplateError(`„${name}” e un cuvânt rezervat.`)
    if (known.has(name)) throw new TemplateError(`Variabila „${name}” e definită de două ori.`)
    known.add(name)
  }
  for (const v of t.vars) {
    define(v.name)
    if (![v.min, v.max, v.step].every(Number.isFinite)) throw new TemplateError(`Completează intervalul pentru „${v.name}”.`)
    if (v.min > v.max) throw new TemplateError(`La „${v.name}”, minimul e mai mare decât maximul.`)
    if (v.step <= 0) throw new TemplateError(`La „${v.name}”, pasul trebuie să fie pozitiv.`)
  }
  const derived: [string, Expr][] = lines(t.derived).map(line => {
    const m = /^([^=<>!]+)=(?!=)([\s\S]+)$/.exec(line)
    if (!m) throw new TemplateError(`Scrie valorile calculate ca „c = a*x + b” (rândul „${line}”).`)
    const expr = compile(m[2], known)   // întâi expresia: „c = c + 1” nu are voie
    define(m[1].trim())
    return [m[1].trim(), expr]
  })
  if (!t.answer.trim()) throw new TemplateError('Scrie formula răspunsului corect.')
  if (!hasPlaceholders(texts.prompt)) throw new TemplateError('Pune variabilele în enunț între [[ și ]], ex. [[a]] − [[b]] = ?')
  return {
    vars: t.vars,
    derived,
    conditions: lines(t.conditions).map(c => compile(c, known)),
    answer: compile(t.answer, known),
    texts: {
      prompt: compileText(texts.prompt, known),
      hint: texts.hint ? compileText(texts.hint, known) : null,
      solution: texts.solution ? compileText(texts.solution, known) : null,
    },
  }
}

function sample(v: TemplateVar, random: () => number) {
  const steps = Math.floor((v.max - v.min) / v.step + EPS)
  return Math.round((v.min + Math.floor(random() * (steps + 1)) * v.step) * 1e9) / 1e9
}

/**
 * Generează până la `count` variante diferite care respectă condițiile.
 * Aruncă TemplateError dacă șablonul e greșit sau nicio combinație nu merge.
 */
export function generate(t: Template, texts: Texts, tolerance = 0,
  { count = 30, tries = 5000, random = Math.random }: { count?: number; tries?: number; random?: () => number } = {}): Variant[] {
  const c = prepare(t, texts)
  const seen = new Set<string>()
  const out: Variant[] = []
  for (let n = 0; n < tries && out.length < count; n++) {
    const env: Env = {}
    for (const v of c.vars) env[v.name] = sample(v, random)
    let ok = true
    for (const [name, expr] of c.derived) {
      const value = expr(env)
      if (!Number.isFinite(value)) { ok = false; break }
      env[name] = value
    }
    if (!ok || !c.conditions.every(cond => truthy(cond(env)))) continue
    const answer = c.answer(env)
    if (!Number.isFinite(answer)) continue
    const prompt = c.texts.prompt(env)
    if (seen.has(prompt)) continue
    seen.add(prompt)
    out.push({
      prompt,
      hint: c.texts.hint?.(env) ?? null,
      solution: c.texts.solution?.(env) ?? null,
      answer: { value: Math.round(answer * 1e9) / 1e9, tolerance },
      values: { ...env },
    })
  }
  if (!out.length) throw new TemplateError('Nicio combinație de valori nu respectă condițiile. Lărgește intervalele sau verifică condițiile.')
  return out
}
