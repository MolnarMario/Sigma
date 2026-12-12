// npm run test:unit — motorul de șabloane pentru exercițiile cu valori generate.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, formatNumber, generate, TemplateError } from '../src/lib/template.ts'

const v = (name, min, max, step = 1) => ({ name, min, max, step })
const ev = (src, env = {}) => compile(src, new Set(Object.keys(env)))(env)

test('expresii: prioritate, funcții, comparații înlănțuite', () => {
  assert.equal(ev('2 + 3 * 4 ^ 2'), 50)
  assert.equal(ev('-2^2'), -4)
  assert.equal(ev('a : b', { a: 12, b: 4 }), 3)
  assert.equal(ev('17 mod 5'), 2)
  assert.equal(ev('-7 % 3'), 2)
  assert.equal(ev('cmmdc(12; 18) + cmmmc(4, 6)'), 18)
  assert.equal(ev('10 <= a < 20', { a: 10 }), 1)
  assert.equal(ev('10 <= a < 20', { a: 20 }), 0)
  assert.equal(ev('a ≠ 0 și b ≥ 2', { a: 1, b: 2 }), 1)
  assert.equal(ev('a = 0 sau nu b', { a: 1, b: 0 }), 1)
  assert.equal(ev('0.1 + 0.2 == 0.3'), 1)
  assert.equal(ev('prim(13) and !prim(15)'), 1)
})

test('expresii greșite dau mesaje clare, nu excepții de JS', () => {
  assert.throws(() => ev('2x', { x: 1 }), /operator/)
  assert.throws(() => ev('a + y', { a: 1 }), /„y” nu e definită/)
  assert.throws(() => ev('foo(1)'), /nu există/)
  assert.throws(() => ev('(1 + 2'), /Lipsește/)
  assert.throws(() => ev('alert("x")'), TemplateError)
})

test('numere în format românesc', () => {
  assert.equal(formatNumber(2.5), '2,5')
  assert.equal(formatNumber(2.5, true), '2{,}5')
  assert.equal(formatNumber(1 / 3), '0,333333')
  assert.equal(formatNumber(-0), '0')
})

test('clasa primară: a − b cu a ≥ b', () => {
  const variants = generate({ vars: [v('a', 10, 100), v('b', 10, 100)], derived: '', conditions: 'a >= b', answer: 'a - b' },
    { prompt: '[[a]] − [[b]] = ?', hint: null, solution: '[[a]] − [[b]] = [[a - b]]' })
  assert.equal(variants.length, 30)
  for (const x of variants) {
    assert.ok(x.values.a >= x.values.b && x.values.a >= 10 && x.values.b <= 100)
    assert.equal(x.answer.value, x.values.a - x.values.b)
    assert.equal(x.prompt, `${x.values.a} − ${x.values.b} = ?`)
    assert.equal(x.solution, `${x.values.a} − ${x.values.b} = ${x.answer.value}`)
  }
  assert.equal(new Set(variants.map(x => x.prompt)).size, variants.length)
})

test('gimnaziu: ax + b = c cu soluție întreagă', () => {
  const variants = generate({ vars: [v('a', -5, 9), v('x', -10, 10), v('b', 0, 20)], derived: 'c = a*x + b', conditions: 'a != 0', answer: 'x' },
    { prompt: 'Rezolvă ecuația $[[a]]x + [[b]] = [[c]]$.', hint: 'Scade [[b]] din ambii membri.', solution: null })
  for (const x of variants) {
    assert.notEqual(x.values.a, 0)
    assert.equal(x.values.a * x.answer.value + x.values.b, x.values.c)
    assert.match(x.hint, /^Scade \d+ din/)
  }
})

test('pas zecimal și răspuns cu virgulă', () => {
  const [x] = generate({ vars: [v('a', 0.5, 0.5, 0.5)], derived: '', conditions: '', answer: 'a * 3' },
    { prompt: 'Cât face $[[a]] \\cdot 3$? Adică [[a]] de trei ori.', hint: null, solution: null }, 0.01)
  assert.equal(x.prompt, 'Cât face $0{,}5 \\cdot 3$? Adică 0,5 de trei ori.')
  assert.deepEqual(x.answer, { value: 1.5, tolerance: 0.01 })
})

test('condiții imposibile, șabloane incomplete', () => {
  const t = { vars: [v('a', 1, 5)], derived: '', conditions: 'a > 10', answer: 'a' }
  assert.throws(() => generate(t, { prompt: '[[a]]', hint: null, solution: null }), /Nicio combinație/)
  assert.throws(() => generate({ ...t, conditions: '' }, { prompt: 'fără variabile', hint: null, solution: null }), /\[\[/)
  assert.throws(() => generate({ ...t, vars: [v('a', 5, 1)] }, { prompt: '[[a]]', hint: null, solution: null }), /minimul/)
  assert.throws(() => generate({ ...t, vars: [v('max', 1, 2)] }, { prompt: '[[max]]', hint: null, solution: null }), /rezervat/)
  assert.throws(() => generate({ ...t, derived: 'c = c + 1' }, { prompt: '[[a]]', hint: null, solution: null }), /„c” nu e definită/)
})

test('împărțirea la zero sare peste combinație', () => {
  const variants = generate({ vars: [v('a', 0, 3)], derived: '', conditions: '', answer: '12 / a' },
    { prompt: '12 : [[a]]', hint: null, solution: null })
  assert.ok(variants.every(x => x.values.a !== 0))
  assert.equal(variants.length, 3)
})
