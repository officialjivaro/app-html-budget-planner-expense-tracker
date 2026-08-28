import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultState, createTransaction, ensureBudget, ensureMonth } from '../src/lib/model.js'
import {
  buildMonthlyTrend,
  fromMinorUnits,
  getCategorySummaries,
  getGoalSummary,
  getMonthSummary,
  rebaseCurrencyAmounts,
  toMinorUnits,
} from '../src/lib/calculations.js'

test('money conversion uses integer minor units and supports JPY', () => {
  assert.equal(toMinorUnits('12.345', 'USD'), 1235)
  assert.equal(fromMinorUnits(1235, 'USD'), 12.35)
  assert.equal(toMinorUnits('1250.4', 'JPY'), 1250)
  assert.equal(fromMinorUnits(1250, 'JPY'), 1250)
})

test('month summary separates planned and actual income and spending', () => {
  const state = createDefaultState(new Date('2026-08-07T00:00:00Z'))
  const month = ensureMonth(state, '2026-08')
  month.plannedIncomeMinor = 500_000
  ensureBudget(month, 'cat-housing').plannedMinor = 150_000
  ensureBudget(month, 'cat-groceries').plannedMinor = 60_000
  ensureBudget(month, 'cat-groceries').rolloverMinor = 10_000
  state.transactions.push(
    createTransaction({
      id: 'income-1',
      type: 'income',
      date: '2026-08-01',
      description: 'Salary',
      amountMinor: 480_000,
    }),
    createTransaction({
      id: 'expense-1',
      type: 'expense',
      date: '2026-08-02',
      description: 'Rent',
      amountMinor: 150_000,
      categoryId: 'cat-housing',
    }),
    createTransaction({
      id: 'expense-2',
      type: 'expense',
      date: '2026-08-03',
      description: 'Market',
      amountMinor: 25_000,
      categoryId: 'cat-groceries',
    }),
  )

  const summary = getMonthSummary(state, '2026-08')
  assert.equal(summary.plannedIncomeMinor, 500_000)
  assert.equal(summary.actualIncomeMinor, 480_000)
  assert.equal(summary.plannedSpendingMinor, 210_000)
  assert.equal(summary.rolloverMinor, 10_000)
  assert.equal(summary.actualSpendingMinor, 175_000)
  assert.equal(summary.remainingBudgetMinor, 45_000)
  assert.equal(summary.estimatedSavingsMinor, 305_000)
  assert.equal(summary.savingsRate, 305_000 / 480_000)
  assert.equal(summary.health, 'watch')
})

test('category summaries include planned, rollover, spending, and remaining values', () => {
  const state = createDefaultState(new Date('2026-08-07T00:00:00Z'))
  const month = ensureMonth(state, '2026-08')
  ensureBudget(month, 'cat-groceries').plannedMinor = 40_000
  ensureBudget(month, 'cat-groceries').rolloverMinor = 5_000
  state.transactions.push(createTransaction({
    id: 'expense-1',
    type: 'expense',
    date: '2026-08-05',
    description: 'Food',
    amountMinor: 50_000,
    categoryId: 'cat-groceries',
  }))

  const groceries = getCategorySummaries(state, '2026-08').find((item) => item.id === 'cat-groceries')
  assert.equal(groceries.availableBudgetMinor, 45_000)
  assert.equal(groceries.spentMinor, 50_000)
  assert.equal(groceries.remainingMinor, -5_000)
  assert.equal(groceries.percentUsed, 50_000 / 45_000)
})

test('monthly trend returns an ordered fixed-length range', () => {
  const state = createDefaultState(new Date('2026-08-07T00:00:00Z'))
  const trend = buildMonthlyTrend(state, '2026-08', 3)
  assert.deepEqual(trend.map((row) => row.period), ['2026-06', '2026-07', '2026-08'])
})

test('goal summary calculates progress and a target-date contribution pace', () => {
  const summary = getGoalSummary({
    id: 'goal-1',
    name: 'Emergency fund',
    targetMinor: 120_000,
    currentMinor: 20_000,
    targetDate: '2026-12-31',
    monthlyContributionMinor: 0,
  }, new Date('2026-08-07T00:00:00Z'))

  assert.equal(summary.remainingMinor, 100_000)
  assert.equal(summary.progress, 1 / 6)
  assert.equal(summary.remainingMonths, 5)
  assert.equal(summary.suggestedMonthlyMinor, 20_000)
})


test('currency rebasing preserves displayed values when switching between decimal and zero-decimal currencies', () => {
  const state = createDefaultState(new Date('2026-08-07T00:00:00Z'))
  const month = ensureMonth(state, '2026-08')
  month.plannedIncomeMinor = 250_000
  ensureBudget(month, 'cat-groceries').plannedMinor = 50_000
  ensureBudget(month, 'cat-groceries').rolloverMinor = -2_500
  state.categories.find((category) => category.id === 'cat-groceries').rolloverCapMinor = 10_000
  state.transactions.push(createTransaction({
    id: 'expense-currency',
    type: 'expense',
    date: '2026-08-02',
    description: 'Groceries',
    amountMinor: 12_345,
    categoryId: 'cat-groceries',
  }))
  state.recurringItems.push({ id: 'rec-1', amountMinor: 9_999 })
  state.savingsGoals.push({ id: 'goal-1', targetMinor: 100_000, currentMinor: 20_000, monthlyContributionMinor: 5_000 })

  rebaseCurrencyAmounts(state, 'USD', 'JPY')
  assert.equal(state.settings.currency, 'JPY')
  assert.equal(month.plannedIncomeMinor, 2500)
  assert.equal(month.budgets['cat-groceries'].plannedMinor, 500)
  assert.equal(month.budgets['cat-groceries'].rolloverMinor, -25)
  assert.equal(state.transactions[0].amountMinor, 123)
  assert.equal(state.recurringItems[0].amountMinor, 100)
  assert.equal(state.savingsGoals[0].targetMinor, 1000)

  rebaseCurrencyAmounts(state, 'JPY', 'USD')
  assert.equal(month.plannedIncomeMinor, 250_000)
  assert.equal(month.budgets['cat-groceries'].rolloverMinor, -2_500)
  assert.equal(state.transactions[0].amountMinor, 12_300)
})
