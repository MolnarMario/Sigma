// npm run test:unit — orarul grupelor: ore comune sau ore diferite în fiecare zi.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayTime, schedule, variesByDay } from '../src/pages/admin/admin.ts'

const shared = { weekdays: [1, 3, 5], start_time: '16:00:00', end_time: '17:30:00', day_times: {} }
const split = { ...shared, day_times: { 3: { start: '15:00', end: '16:00' } } }

test('zilele fără ore proprii folosesc orele comune', () => {
  assert.deepEqual(dayTime(split, 1), { start: '16:00', end: '17:30' })
  assert.deepEqual(dayTime(split, 3), { start: '15:00', end: '16:00' })
  // înainte de migrare rândul nu are day_times
  assert.deepEqual(dayTime({ start_time: '10:00:00', end_time: null }, 6), { start: '10:00', end: null })
})

test('orarul comun se afișează o singură dată', () => {
  assert.equal(variesByDay(shared), false)
  assert.equal(schedule(shared), 'Luni, Miercuri, Vineri · 16:00–17:30')
  // ore proprii identice pe toate zilele = tot orar comun
  const same = { ...shared, day_times: { 1: { start: '16:00', end: '17:30' }, 3: { start: '16:00', end: '17:30' } } }
  assert.equal(schedule(same), 'Luni, Miercuri, Vineri · 16:00–17:30')
})

test('orele diferite apar lângă fiecare zi', () => {
  assert.equal(variesByDay(split), true)
  assert.equal(schedule(split), 'Luni 16:00–17:30, Miercuri 15:00–16:00, Vineri 16:00–17:30')
})

test('grupa fără zile și ore are orar nestabilit', () => {
  assert.equal(schedule({ weekdays: [], start_time: null, end_time: null, day_times: {} }), 'Orar nestabilit')
})
