export const APP_ID = 'budget-planner-expense-tracker'
export const SCHEMA_VERSION = 1
export const STORAGE_KEY = `${APP_ID}.state.v${SCHEMA_VERSION}`

export const CURRENCIES = [
  { code: 'USD', label: 'US Dollar' },
  { code: 'EUR', label: 'Euro' },
  { code: 'GBP', label: 'British Pound' },
  { code: 'JPY', label: 'Japanese Yen' },
  { code: 'AUD', label: 'Australian Dollar' },
  { code: 'CAD', label: 'Canadian Dollar' },
  { code: 'INR', label: 'Indian Rupee' },
]

export const CATEGORY_COLORS = [
  '#c9874a',
  '#d5a348',
  '#c96b61',
  '#5e8067',
  '#5f7384',
  '#8b6f91',
  '#7b8490',
  '#a76b33',
  '#697b5e',
  '#4f6d7a',
  '#8a6259',
]

const DEFAULT_CATEGORY_DEFINITIONS = [
  ['cat-housing', 'Housing', CATEGORY_COLORS[0], 'none'],
  ['cat-utilities', 'Utilities', CATEGORY_COLORS[1], 'positive'],
  ['cat-groceries', 'Groceries', CATEGORY_COLORS[2], 'positive'],
  ['cat-transportation', 'Transportation', CATEGORY_COLORS[3], 'positive'],
  ['cat-insurance', 'Insurance', CATEGORY_COLORS[4], 'positive'],
  ['cat-health', 'Health', CATEGORY_COLORS[5], 'positive'],
  ['cat-debt', 'Debt', CATEGORY_COLORS[6], 'none'],
  ['cat-savings', 'Savings', CATEGORY_COLORS[7], 'positive'],
  ['cat-entertainment', 'Entertainment', CATEGORY_COLORS[8], 'none'],
  ['cat-other', 'Other', CATEGORY_COLORS[9], 'positive'],
  ['cat-uncategorized', 'Uncategorized', CATEGORY_COLORS[10], 'positive'],
]

export function makeId(prefix = 'item') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function isPeriod(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value ?? ''))
}

export function isDateInput(value) {
  const match = String(value ?? '').match(/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

export function getCurrentPeriod(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function dateForPeriod(period, date = new Date()) {
  if (period === getCurrentPeriod(date)) {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
  }
  return `${period}-01`
}

export function createDefaultCategories() {
  return DEFAULT_CATEGORY_DEFINITIONS.map(([id, name, color, rolloverMode], order) => ({
    id,
    name,
    color,
    archived: false,
    order,
    rolloverMode,
    rolloverCapMinor: 0,
    sinkingTargetMinor: 0,
  }))
}

export function createCategory(input = {}, order = 0) {
  return {
    id: input.id || makeId('cat'),
    name: String(input.name || 'New category').trim() || 'New category',
    color: CATEGORY_COLORS.includes(input.color) ? input.color : CATEGORY_COLORS[order % CATEGORY_COLORS.length],
    archived: Boolean(input.archived),
    order: Number.isFinite(Number(input.order)) ? Number(input.order) : order,
    rolloverMode: ['none', 'positive', 'all'].includes(input.rolloverMode) ? input.rolloverMode : 'positive',
    rolloverCapMinor: Math.max(0, Math.round(Number(input.rolloverCapMinor) || 0)),
    sinkingTargetMinor: Math.max(0, Math.round(Number(input.sinkingTargetMinor) || 0)),
  }
}

export function createEmptyMonth() {
  return {
    plannedIncomeMinor: 0,
    budgets: {},
    copiedFrom: null,
    rolloverFrom: null,
  }
}

export function ensureMonth(state, period) {
  if (!isPeriod(period)) throw new TypeError('A valid YYYY-MM period is required.')
  if (!state.months[period]) state.months[period] = createEmptyMonth()
  if (!state.months[period].budgets || typeof state.months[period].budgets !== 'object') {
    state.months[period].budgets = {}
  }
  return state.months[period]
}

export function ensureBudget(month, categoryId) {
  if (!month.budgets[categoryId]) {
    month.budgets[categoryId] = {
      plannedMinor: 0,
      rolloverMinor: 0,
    }
  }
  return month.budgets[categoryId]
}

export function createTransaction(input = {}) {
  const type = input.type === 'income' ? 'income' : 'expense'
  return {
    id: input.id || makeId('txn'),
    type,
    date: isDateInput(input.date) ? input.date : dateForPeriod(getCurrentPeriod()),
    description: String(input.description || '').trim(),
    amountMinor: Math.max(0, Math.round(Number(input.amountMinor) || 0)),
    categoryId: type === 'expense' ? String(input.categoryId || 'cat-uncategorized') : null,
    note: String(input.note || '').trim(),
    recurringKey: input.recurringKey ? String(input.recurringKey) : null,
    importFingerprint: input.importFingerprint ? String(input.importFingerprint) : null,
    importBatchId: input.importBatchId ? String(input.importBatchId) : null,
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: input.updatedAt || new Date().toISOString(),
  }
}

export function createRecurringItem(input = {}) {
  return {
    id: input.id || makeId('rec'),
    type: input.type === 'income' ? 'income' : 'expense',
    description: String(input.description || '').trim(),
    amountMinor: Math.max(0, Math.round(Number(input.amountMinor) || 0)),
    categoryId: input.type === 'income' ? null : String(input.categoryId || 'cat-uncategorized'),
    frequency: ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'].includes(input.frequency)
      ? input.frequency
      : 'monthly',
    startDate: isDateInput(input.startDate) ? input.startDate : dateForPeriod(getCurrentPeriod()),
    endDate: isDateInput(input.endDate) ? input.endDate : '',
    active: input.active !== false,
    note: String(input.note || '').trim(),
  }
}

export function createSavingsGoal(input = {}) {
  return {
    id: input.id || makeId('goal'),
    name: String(input.name || '').trim(),
    targetMinor: Math.max(0, Math.round(Number(input.targetMinor) || 0)),
    currentMinor: Math.max(0, Math.round(Number(input.currentMinor) || 0)),
    targetDate: isDateInput(input.targetDate) ? input.targetDate : '',
    monthlyContributionMinor: Math.max(0, Math.round(Number(input.monthlyContributionMinor) || 0)),
    createdAt: input.createdAt || new Date().toISOString(),
  }
}

export function createDefaultState(date = new Date()) {
  const period = getCurrentPeriod(date)
  return {
    version: SCHEMA_VERSION,
    settings: {
      currency: 'USD',
      activePeriod: period,
    },
    categories: createDefaultCategories(),
    months: {
      [period]: createEmptyMonth(),
    },
    transactions: [],
    recurringItems: [],
    savingsGoals: [],
    mappingProfiles: {},
    importFingerprints: {},
    lastImport: null,
  }
}

export function normalizeCategoryOrder(categories) {
  return categories
    .slice()
    .sort((a, b) => Number(a.order) - Number(b.order) || a.name.localeCompare(b.name))
    .map((category, order) => ({ ...category, order }))
}

export function getUncategorizedCategory(state) {
  return state.categories.find((category) => category.id === 'cat-uncategorized')
    || state.categories.find((category) => category.name.toLowerCase() === 'uncategorized')
}
