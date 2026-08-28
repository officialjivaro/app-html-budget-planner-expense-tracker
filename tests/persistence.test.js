import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultState, createTransaction, isDateInput } from '../src/lib/model.js'
import {
  createBackup,
  loadState,
  mergeStates,
  parseBackup,
  sanitizeState,
  saveState,
} from '../src/lib/persistence.js'

function memoryStorage() {
  const values = new Map()
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null },
    setItem(key, value) { values.set(key, String(value)) },
    removeItem(key) { values.delete(key) },
  }
}

test('state can be saved and loaded from browser-like storage', () => {
  const storage = memoryStorage()
  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  state.settings.currency = 'JPY'
  saveState(state, storage)
  const loaded = loadState(storage, new Date('2026-08-01T00:00:00Z'))
  assert.equal(loaded.warning, '')
  assert.equal(loaded.state.settings.currency, 'JPY')
})

test('corrupted saved data falls back safely', () => {
  const storage = memoryStorage()
  storage.setItem('budget-planner-expense-tracker.state.v1', '{broken')
  const loaded = loadState(storage, new Date('2026-08-01T00:00:00Z'))
  assert.match(loaded.warning, /could not be read/i)
  assert.equal(loaded.state.settings.activePeriod, '2026-08')
})

test('sanitization preserves required Uncategorized and repairs category references', () => {
  const state = sanitizeState({
    version: 1,
    settings: { currency: 'USD', activePeriod: '2026-08' },
    categories: [{ id: 'cat-one', name: 'One', color: '#c9874a' }],
    months: { '2026-08': { plannedIncomeMinor: 0, budgets: {} } },
    transactions: [{
      id: 'txn-1',
      type: 'expense',
      date: '2026-08-01',
      description: 'Unknown category',
      amountMinor: 100,
      categoryId: 'missing',
    }],
  }, new Date('2026-08-01T00:00:00Z'))

  assert.ok(state.categories.some((category) => category.id === 'cat-uncategorized'))
  assert.equal(state.transactions[0].categoryId, 'cat-uncategorized')
})

test('JSON backup rejects unrelated files and restores valid data', () => {
  assert.throws(() => parseBackup('{"app":"something-else"}'), /not a Budget Planner/i)
  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  state.transactions.push(createTransaction({
    id: 'txn-1',
    type: 'income',
    date: '2026-08-01',
    description: 'Income',
    amountMinor: 1000,
  }))
  const restored = parseBackup(createBackup(state))
  assert.equal(restored.transactions.length, 1)
})

test('merge adds missing entities without overwriting an existing monthly plan', () => {
  const current = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  current.months['2026-08'].plannedIncomeMinor = 1000
  const incoming = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  incoming.months['2026-08'].plannedIncomeMinor = 9000
  incoming.months['2026-09'] = {
    plannedIncomeMinor: 5000,
    budgets: {},
    copiedFrom: null,
    rolloverFrom: null,
  }
  incoming.transactions.push(createTransaction({
    id: 'txn-new',
    type: 'income',
    date: '2026-09-01',
    description: 'New income',
    amountMinor: 5000,
  }))

  const merged = mergeStates(current, incoming)
  assert.equal(merged.months['2026-08'].plannedIncomeMinor, 1000)
  assert.equal(merged.months['2026-09'].plannedIncomeMinor, 5000)
  assert.equal(merged.transactions.length, 1)
})


test('date validation rejects impossible calendar dates and accepts leap days', () => {
  assert.equal(isDateInput('2026-02-29'), false)
  assert.equal(isDateInput('2024-02-29'), true)
  assert.equal(isDateInput('2026-04-31'), false)
})

test('sanitization drops transactions with impossible dates', () => {
  const state = sanitizeState({
    version: 1,
    settings: { currency: 'USD', activePeriod: '2026-08' },
    categories: [],
    months: { '2026-08': { plannedIncomeMinor: 0, budgets: {} } },
    transactions: [{
      id: 'txn-invalid-date',
      type: 'expense',
      date: '2026-02-29',
      description: 'Impossible date',
      amountMinor: 100,
      categoryId: 'cat-uncategorized',
    }],
  }, new Date('2026-08-01T00:00:00Z'))
  assert.equal(state.transactions.length, 0)
})
