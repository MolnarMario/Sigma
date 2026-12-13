// node --experimental-strip-types --test tests/mathInput.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { incompleteFormula, numericValue, plainKey, previewAnswer } from '../src/components/mathInput.ts'
import { compile } from '../src/lib/template.ts'

test('tastele din formula răspunsului produc o expresie calculabilă', () => {
  const formula = ['a', '×', '3', '−', '4', 'a/b', '2', 'xⁿ', '2'].map(k => plainKey(k, false)).join('')
  assert.equal(formula, 'a×3−4/2^2')
  assert.equal(compile(formula, new Set(['a']))({ a: 5 }), 14)
  assert.equal(plainKey('−', true), '-')
  assert.equal(plainKey(',', true), '.')
})

test('detectează fracții incomplete cu grupuri imbricate', () => {
  for (const value of ['\\frac{x^{2}}{}', '\\frac{\\sqrt{4}}{ }', '\\frac{1}{\\frac{2}{}}', '\\dfrac{1}{']) {
    assert.equal(incompleteFormula(value), true, value)
  }
  for (const value of ['\\frac{x^{2}}{4}', '\\frac{\\sqrt{4}}{3}', '\\frac{1}{\\frac{2}{3}}', '\\frac23']) {
    assert.equal(incompleteFormula(value), false, value)
  }
})

test('normalizează numerele și păstrează textul în previzualizare', () => {
  assert.equal(numericValue('$2\\div 3$'), '2/3')
  assert.equal(numericValue('\\frac{2}{3}'), '2/3')
  assert.equal(previewAnswer('triunghi dreptunghic'), 'triunghi dreptunghic')
  assert.equal(previewAnswer('x^2'), '$x^2$')
  assert.equal(previewAnswer('aria $x^2$'), 'aria $x^2$')
})
