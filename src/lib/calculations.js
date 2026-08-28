import { isPeriod } from './model.js'

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY'])

export function minorUnitFactor(currency = 'USD') {
  return ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100
}

export function toMinorUnits(value, currency = 'USD') {
  const number = typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.round(number * minorUnitFactor(currency))
}

export function fromMinorUnits(value, currency = 'USD') {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return number / minorUnitFactor(currency)
}

export function rebaseCurrencyAmounts(state, fromCurrency, toCurrency) {
  if (!state || fromCurrency === toCurrency) return state
  const convert = (value) => Math.round(fromMinorUnits(value, fromCurrency) * minorUnitFactor(toCurrency))

  state.categories.forEach((category) => {
    category.rolloverCapMinor = Math.max(0, convert(category.rolloverCapMinor))
    category.sinkingTargetMinor = Math.max(0, convert(category.sinkingTargetMinor))
  })
  Object.values(state.months).forEach((month) => {
    month.plannedIncomeMinor = Math.max(0, convert(month.plannedIncomeMinor))
    Object.values(month.budgets || {}).forEach((budget) => {
      budget.plannedMinor = Math.max(0, convert(budget.plannedMinor))
      budget.rolloverMinor = convert(budget.rolloverMinor)
    })
  })
  state.transactions.forEach((transaction) => {
    transaction.amountMinor = Math.max(0, convert(transaction.amountMinor))
  })
  state.recurringItems.forEach((item) => {
    item.amountMinor = Math.max(0, convert(item.amountMinor))
  })
  state.savingsGoals.forEach((goal) => {
    goal.targetMinor = Math.max(0, convert(goal.targetMinor))
    goal.currentMinor = Math.max(0, convert(goal.currentMinor))
    goal.monthlyContributionMinor = Math.max(0, convert(goal.monthlyContributionMinor))
  })
  state.settings.currency = toCurrency
  return state
}

export function periodForDate(date) {
  return String(date || '').slice(0, 7)
}

export function transactionsForPeriod(transactions, period) {
  if (!isPeriod(period)) return []
  return transactions.filter((transaction) => periodForDate(transaction.date) === period)
}

export function getCategorySummaries(state, period) {
  const month = state.months[period] || { plannedIncomeMinor: 0, budgets: {} }
  const periodTransactions = transactionsForPeriod(state.transactions, period)
  const categoryMap = new Map(state.categories.map((category) => [category.id, category]))
  const categoryIds = new Set(state.categories.filter((category) => !category.archived).map((category) => category.id))

  Object.keys(month.budgets).forEach((categoryId) => categoryIds.add(categoryId))
  periodTransactions.forEach((transaction) => {
    if (transaction.type === 'expense' && transaction.categoryId) categoryIds.add(transaction.categoryId)
  })

  return Array.from(categoryIds)
    .map((categoryId) => {
      const category = categoryMap.get(categoryId) || {
        id: categoryId,
        name: 'Archived category',
        color: '#7b8490',
        archived: true,
        order: Number.MAX_SAFE_INTEGER,
        rolloverMode: 'none',
        rolloverCapMinor: 0,
        sinkingTargetMinor: 0,
      }
      const budget = month.budgets[categoryId] || { plannedMinor: 0, rolloverMinor: 0 }
      const spentMinor = periodTransactions
        .filter((transaction) => transaction.type === 'expense' && transaction.categoryId === categoryId)
        .reduce((total, transaction) => total + transaction.amountMinor, 0)
      const availableBudgetMinor = budget.plannedMinor + budget.rolloverMinor
      const remainingMinor = availableBudgetMinor - spentMinor
      const percentUsed = availableBudgetMinor > 0 ? spentMinor / availableBudgetMinor : 0
      const sinkingProgress = category.sinkingTargetMinor > 0
        ? Math.max(0, Math.min(1, availableBudgetMinor / category.sinkingTargetMinor))
        : null

      return {
        ...category,
        plannedMinor: budget.plannedMinor,
        rolloverMinor: budget.rolloverMinor,
        availableBudgetMinor,
        spentMinor,
        remainingMinor,
        percentUsed,
        sinkingProgress,
      }
    })
    .sort((a, b) => Number(a.order) - Number(b.order) || a.name.localeCompare(b.name))
}

export function getMonthSummary(state, period) {
  const month = state.months[period] || { plannedIncomeMinor: 0, budgets: {} }
  const periodTransactions = transactionsForPeriod(state.transactions, period)
  const categories = getCategorySummaries(state, period)
  const plannedSpendingMinor = categories.reduce((total, category) => total + category.plannedMinor, 0)
  const rolloverMinor = categories.reduce((total, category) => total + category.rolloverMinor, 0)
  const actualSpendingMinor = periodTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((total, transaction) => total + transaction.amountMinor, 0)
  const actualIncomeMinor = periodTransactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((total, transaction) => total + transaction.amountMinor, 0)
  const incomeBasisMinor = actualIncomeMinor > 0 ? actualIncomeMinor : month.plannedIncomeMinor
  const availableBudgetMinor = plannedSpendingMinor + rolloverMinor
  const remainingBudgetMinor = availableBudgetMinor - actualSpendingMinor
  const estimatedSavingsMinor = incomeBasisMinor - actualSpendingMinor
  const plannedSavingsMinor = month.plannedIncomeMinor - plannedSpendingMinor
  const savingsRate = incomeBasisMinor > 0 ? estimatedSavingsMinor / incomeBasisMinor : 0
  const budgetUsage = availableBudgetMinor > 0 ? actualSpendingMinor / availableBudgetMinor : 0

  let health = 'not-started'
  let healthLabel = 'Add category budgets to start tracking.'
  if (availableBudgetMinor > 0 && budgetUsage < 0.75) {
    health = 'on-track'
    healthLabel = 'Spending is comfortably within the available budget.'
  } else if (availableBudgetMinor > 0 && budgetUsage <= 1) {
    health = 'watch'
    healthLabel = 'Spending is close to the available budget.'
  } else if (availableBudgetMinor > 0 && budgetUsage > 1) {
    health = 'over'
    healthLabel = 'Spending is over the available budget.'
  }

  return {
    period,
    plannedIncomeMinor: month.plannedIncomeMinor,
    actualIncomeMinor,
    incomeBasisMinor,
    plannedSpendingMinor,
    rolloverMinor,
    availableBudgetMinor,
    actualSpendingMinor,
    remainingBudgetMinor,
    plannedSavingsMinor,
    estimatedSavingsMinor,
    savingsRate,
    budgetUsage,
    health,
    healthLabel,
    transactionCount: periodTransactions.length,
    categories,
  }
}

export function getRecentTransactions(state, period, limit = 5) {
  return transactionsForPeriod(state.transactions, period)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
}

export function shiftPeriodValue(period, delta) {
  if (!isPeriod(period)) throw new TypeError('A valid YYYY-MM period is required.')
  const [year, month] = period.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function buildMonthlyTrend(state, endPeriod, count = 12) {
  const safeCount = Math.max(1, Math.min(60, Math.round(Number(count) || 12)))
  return Array.from({ length: safeCount }, (_, index) => {
    const period = shiftPeriodValue(endPeriod, index - safeCount + 1)
    const summary = getMonthSummary(state, period)
    return {
      period,
      incomeMinor: summary.incomeBasisMinor,
      plannedIncomeMinor: summary.plannedIncomeMinor,
      spendingMinor: summary.actualSpendingMinor,
      budgetMinor: summary.availableBudgetMinor,
      savingsMinor: summary.estimatedSavingsMinor,
      savingsRate: summary.savingsRate,
      transactionCount: summary.transactionCount,
    }
  })
}

export function monthsUntil(targetDate, fromDate = new Date()) {
  if (!targetDate) return null
  const match = String(targetDate).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const targetYear = Number(match[1])
  const targetMonth = Number(match[2]) - 1
  const targetDay = Number(match[3])
  const monthDifference = (targetYear - fromDate.getFullYear()) * 12 + (targetMonth - fromDate.getMonth())
  if (monthDifference < 0) return 0
  if (monthDifference === 0 && targetDay < fromDate.getDate()) return 0
  return Math.max(1, monthDifference + 1)
}

export function getGoalSummary(goal, fromDate = new Date()) {
  const remainingMinor = Math.max(0, goal.targetMinor - goal.currentMinor)
  const progress = goal.targetMinor > 0 ? Math.min(1, goal.currentMinor / goal.targetMinor) : 0
  const remainingMonths = monthsUntil(goal.targetDate, fromDate)
  const suggestedMonthlyMinor = remainingMonths && remainingMonths > 0
    ? Math.ceil(remainingMinor / remainingMonths)
    : 0

  return {
    ...goal,
    remainingMinor,
    progress,
    remainingMonths,
    suggestedMonthlyMinor,
    complete: goal.targetMinor > 0 && goal.currentMinor >= goal.targetMinor,
  }
}

export function getAllGoalSummaries(state, fromDate = new Date()) {
  return state.savingsGoals.map((goal) => getGoalSummary(goal, fromDate))
}
