import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultState,
  createRecurringItem,
  createTransaction,
  ensureBudget,
  ensureMonth,
} from '../src/lib/model.js'
import {
  applyRolloverToMonth,
  copyMonthPlan,
  generateRecurringTransactions,
  getRecurringOccurrences,
  previewRecurringTransactions,
  shiftPeriod,
} from '../src/lib/periods.js'

test('period shifting crosses year boundaries', () => {
  assert.equal(shiftPeriod('2026-01', -1), '2025-12')
  assert.equal(shiftPeriod('2026-12', 1), '2027-01')
})

test('copying a month transfers plans and rollover but not transactions', () => {
  const state = createDefaultState(new Date('2026-07-01T00:00:00Z'))
  const july = ensureMonth(state, '2026-07')
  july.plannedIncomeMinor = 400_000
  ensureBudget(july, 'cat-groceries').plannedMinor = 60_000
  state.transactions.push(createTransaction({
    id: 'expense-1',
    type: 'expense',
    date: '2026-07-12',
    description: 'Food',
    amountMinor: 30_000,
    categoryId: 'cat-groceries',
  }))

  copyMonthPlan(state, '2026-07', '2026-08', { includeRollover: true })
  const august = ensureMonth(state, '2026-08')
  assert.equal(august.plannedIncomeMinor, 400_000)
  assert.equal(august.budgets['cat-groceries'].plannedMinor, 60_000)
  assert.equal(august.budgets['cat-groceries'].rolloverMinor, 30_000)
  assert.equal(state.transactions.length, 1)
})

test('rollover modes carry positive, carry all, or carry nothing without adding twice', () => {
  const state = createDefaultState(new Date('2026-07-01T00:00:00Z'))
  const july = ensureMonth(state, '2026-07')
  ensureBudget(july, 'cat-groceries').plannedMinor = 40_000
  ensureBudget(july, 'cat-entertainment').plannedMinor = 10_000
  state.categories.find((category) => category.id === 'cat-groceries').rolloverMode = 'all'
  state.categories.find((category) => category.id === 'cat-entertainment').rolloverMode = 'none'
  state.transactions.push(createTransaction({
    id: 'expense-1',
    type: 'expense',
    date: '2026-07-10',
    description: 'Groceries',
    amountMinor: 55_000,
    categoryId: 'cat-groceries',
  }))

  applyRolloverToMonth(state, '2026-07', '2026-08')
  applyRolloverToMonth(state, '2026-07', '2026-08')
  const august = ensureMonth(state, '2026-08')
  assert.equal(august.budgets['cat-groceries'].rolloverMinor, -15_000)
  assert.equal(august.budgets['cat-entertainment'].rolloverMinor, 0)
})

test('monthly, quarterly, and weekly recurrence dates are calculated inside the target month', () => {
  const monthly = createRecurringItem({
    id: 'monthly',
    description: 'Month end',
    amountMinor: 100,
    frequency: 'monthly',
    startDate: '2026-01-31',
  })
  const quarterly = createRecurringItem({
    id: 'quarterly',
    description: 'Quarterly',
    amountMinor: 100,
    frequency: 'quarterly',
    startDate: '2026-02-15',
  })
  const weekly = createRecurringItem({
    id: 'weekly',
    description: 'Weekly',
    amountMinor: 100,
    frequency: 'weekly',
    startDate: '2026-08-03',
  })

  assert.deepEqual(getRecurringOccurrences(monthly, '2026-02'), ['2026-02-28'])
  assert.deepEqual(getRecurringOccurrences(quarterly, '2026-05'), ['2026-05-15'])
  assert.deepEqual(getRecurringOccurrences(weekly, '2026-08'), [
    '2026-08-03',
    '2026-08-10',
    '2026-08-17',
    '2026-08-24',
    '2026-08-31',
  ])
})

test('recurring generation is idempotent', () => {
  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  state.recurringItems.push(createRecurringItem({
    id: 'rent',
    description: 'Rent',
    amountMinor: 100_000,
    categoryId: 'cat-housing',
    frequency: 'monthly',
    startDate: '2026-01-01',
  }))

  assert.equal(previewRecurringTransactions(state, '2026-08').length, 1)
  assert.equal(generateRecurringTransactions(state, '2026-08').count, 1)
  assert.equal(generateRecurringTransactions(state, '2026-08').count, 0)
  assert.equal(state.transactions.length, 1)
})
