// npm run test:unit — rezumatul scorurilor la fișe pentru profesor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupBy, scoreTone, summarize, summaryLabel } from '../src/pages/profesor/scores.ts'

const done = (percent) => ({ submitted_at: '2026-12-12T10:00:00Z', percent })
const open = { submitted_at: null, percent: null }

test('media ține cont doar de fișele predate', () => {
  assert.deepEqual(summarize([done(100), done(50), open]), { total: 3, submitted: 2, average: 75 })
  assert.deepEqual(summarize([open, open]), { total: 2, submitted: 0, average: null })
  assert.deepEqual(summarize([]), { total: 0, submitted: 0, average: null })
  // procentul vine din Postgres ca numeric; poate sosi ca text
  assert.equal(summarize([done('67'), done(66)]).average, 67)
})

test('o fișă predată fără punctaj (max 0) nu strică media', () => {
  assert.deepEqual(summarize([done(null), done(80)]), { total: 2, submitted: 2, average: 80 })
})

test('eticheta și culoarea', () => {
  assert.equal(summaryLabel({ total: 0, submitted: 0, average: null }), 'Nicio fișă atribuită')
  assert.equal(summaryLabel({ total: 3, submitted: 0, average: null }), '0 din 3 predate')
  assert.equal(summaryLabel({ total: 3, submitted: 2, average: 75 }), '2 din 3 predate · media 75%')
  assert.equal(scoreTone(null), 'gray')
  assert.equal(scoreTone(80), 'green')
  assert.equal(scoreTone(79), 'yellow')
  assert.equal(scoreTone(50), 'yellow')
  assert.equal(scoreTone(49), 'red')
})

test('gruparea păstrează ordinea primei apariții', () => {
  const rows = [{ c: 'b', n: 1 }, { c: 'a', n: 2 }, { c: 'b', n: 3 }]
  assert.deepEqual([...groupBy(rows, r => r.c).entries()],
    [['b', [rows[0], rows[2]]], ['a', [rows[1]]]])
})
