import {
  createTransaction,
  ensureBudget,
  ensureMonth,
  isDateInput,
  isPeriod,
  makeId,
} from './model.js'
import { getCategorySummaries, shiftPeriodValue } from './calculations.js'

export function shiftPeriod(period, delta) {
  return shiftPeriodValue(period, delta)
}

export function previousPeriod(period) {
  return shiftPeriod(period, -1)
}

export function calculateCategoryRollover(state, fromPeriod, categoryId) {
  const category = state.categories.find((item) => item.id === categoryId)
  if (!category || category.rolloverMode === 'none') return 0

  const summary = getCategorySummaries(state, fromPeriod).find((item) => item.id === categoryId)
  if (!summary) return 0

  let rollover = category.rolloverMode === 'all'
    ? summary.remainingMinor
    : Math.max(0, summary.remainingMinor)

  if (rollover > 0 && category.rolloverCapMinor > 0) {
    rollover = Math.min(rollover, category.rolloverCapMinor)
  }
  return Math.round(rollover)
}

export function applyRolloverToMonth(state, fromPeriod, toPeriod) {
  if (!isPeriod(fromPeriod) || !isPeriod(toPeriod)) {
    throw new TypeError('Valid source and target periods are required.')
  }
  const target = ensureMonth(state, toPeriod)
  const categoryIds = new Set([
    ...state.categories.map((category) => category.id),
    ...Object.keys(ensureMonth(state, fromPeriod).budgets),
  ])

  for (const categoryId of categoryIds) {
    const budget = ensureBudget(target, categoryId)
    budget.rolloverMinor = calculateCategoryRollover(state, fromPeriod, categoryId)
  }
  target.rolloverFrom = fromPeriod
  return target
}

export function copyMonthPlan(state, fromPeriod, toPeriod, { includeRollover = true } = {}) {
  if (!isPeriod(fromPeriod) || !isPeriod(toPeriod)) {
    throw new TypeError('Valid source and target periods are required.')
  }
  const source = ensureMonth(state, fromPeriod)
  const target = ensureMonth(state, toPeriod)

  target.plannedIncomeMinor = source.plannedIncomeMinor
  target.budgets = Object.fromEntries(
    Object.entries(source.budgets).map(([categoryId, budget]) => [
      categoryId,
      {
        plannedMinor: Math.max(0, Math.round(Number(budget.plannedMinor) || 0)),
        rolloverMinor: 0,
      },
    ]),
  )
  target.copiedFrom = fromPeriod
  target.rolloverFrom = null

  if (includeRollover) applyRolloverToMonth(state, fromPeriod, toPeriod)
  return target
}

function parseUtcDate(value) {
  if (!isDateInput(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function formatUtcDate(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function daysInUtcMonth(year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

function periodBounds(period) {
  if (!isPeriod(period)) throw new TypeError('A valid YYYY-MM period is required.')
  const [year, month] = period.split('-').map(Number)
  const start = new Date(Date.UTC(year, month - 1, 1))
  const end = new Date(Date.UTC(year, month, 0))
  return { start, end, year, monthIndex: month - 1 }
}

function withinItemRange(date, item) {
  const start = parseUtcDate(item.startDate)
  const end = item.endDate ? parseUtcDate(item.endDate) : null
  return Boolean(start && date >= start && (!end || date <= end))
}

function monthlyOccurrence(item, period, intervalMonths) {
  const start = parseUtcDate(item.startDate)
  if (!start) return []
  const { year, monthIndex } = periodBounds(period)
  const monthDifference = (year - start.getUTCFullYear()) * 12 + (monthIndex - start.getUTCMonth())
  if (monthDifference < 0 || monthDifference % intervalMonths !== 0) return []
  const day = Math.min(start.getUTCDate(), daysInUtcMonth(year, monthIndex))
  const candidate = new Date(Date.UTC(year, monthIndex, day))
  return withinItemRange(candidate, item) ? [formatUtcDate(candidate)] : []
}

function yearlyOccurrence(item, period) {
  const start = parseUtcDate(item.startDate)
  if (!start) return []
  const { year, monthIndex } = periodBounds(period)
  if (monthIndex !== start.getUTCMonth() || year < start.getUTCFullYear()) return []
  const day = Math.min(start.getUTCDate(), daysInUtcMonth(year, monthIndex))
  const candidate = new Date(Date.UTC(year, monthIndex, day))
  return withinItemRange(candidate, item) ? [formatUtcDate(candidate)] : []
}

function weeklyOccurrences(item, period, stepDays) {
  const start = parseUtcDate(item.startDate)
  if (!start) return []
  const { start: periodStart, end: periodEnd } = periodBounds(period)
  const dayMs = 86_400_000
  const elapsedDays = Math.floor((periodStart - start) / dayMs)
  const stepsToStart = elapsedDays <= 0 ? 0 : Math.ceil(elapsedDays / stepDays)
  const candidate = new Date(start.getTime() + stepsToStart * stepDays * dayMs)
  const results = []

  while (candidate <= periodEnd) {
    if (candidate >= periodStart && withinItemRange(candidate, item)) results.push(formatUtcDate(candidate))
    candidate.setUTCDate(candidate.getUTCDate() + stepDays)
  }
  return results
}

export function getRecurringOccurrences(item, period) {
  if (!item?.active || !isDateInput(item.startDate)) return []
  if (item.endDate && item.endDate < item.startDate) return []

  if (item.frequency === 'weekly') return weeklyOccurrences(item, period, 7)
  if (item.frequency === 'biweekly') return weeklyOccurrences(item, period, 14)
  if (item.frequency === 'quarterly') return monthlyOccurrence(item, period, 3)
  if (item.frequency === 'yearly') return yearlyOccurrence(item, period)
  return monthlyOccurrence(item, period, 1)
}

export function previewRecurringTransactions(state, period) {
  const existingKeys = new Set(
    state.transactions
      .filter((transaction) => transaction.recurringKey)
      .map((transaction) => transaction.recurringKey),
  )
  const preview = []

  state.recurringItems
    .filter((item) => item.active)
    .forEach((item) => {
      getRecurringOccurrences(item, period).forEach((date) => {
        const recurringKey = `${item.id}:${date}`
        if (existingKeys.has(recurringKey)) return
        preview.push({
          recurringItemId: item.id,
          recurringKey,
          date,
          type: item.type,
          description: item.description,
          amountMinor: item.amountMinor,
          categoryId: item.type === 'expense' ? item.categoryId : null,
          note: item.note,
        })
      })
    })

  return preview.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description))
}

export function generateRecurringTransactions(state, period) {
  const preview = previewRecurringTransactions(state, period)
  const transactionIds = []

  preview.forEach((item) => {
    const transaction = createTransaction({
      ...item,
      id: makeId('txn'),
    })
    state.transactions.push(transaction)
    transactionIds.push(transaction.id)
  })

  return {
    count: transactionIds.length,
    transactionIds,
  }
}
