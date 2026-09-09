import {
  APP_ID,
  CURRENCIES,
  SCHEMA_VERSION,
  STORAGE_KEY,
  createCategory,
  createDefaultState,
  createRecurringItem,
  createSavingsGoal,
  createTransaction,
  isDateInput,
  isPeriod,
  normalizeCategoryOrder,
} from './model.js'

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function clone(value) {
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value))
}

function sanitizeBudgets(candidate) {
  if (!isPlainObject(candidate)) return {}
  return Object.fromEntries(
    Object.entries(candidate)
      .filter(([categoryId]) => typeof categoryId === 'string' && categoryId)
      .map(([categoryId, budget]) => [
        categoryId,
        {
          plannedMinor: Math.max(0, Math.round(Number(budget?.plannedMinor) || 0)),
          rolloverMinor: Math.round(Number(budget?.rolloverMinor) || 0),
        },
      ]),
  )
}

function sanitizeMonths(candidate) {
  if (!isPlainObject(candidate)) return {}
  return Object.fromEntries(
    Object.entries(candidate)
      .filter(([period]) => isPeriod(period))
      .map(([period, month]) => [
        period,
        {
          plannedIncomeMinor: Math.max(0, Math.round(Number(month?.plannedIncomeMinor) || 0)),
          budgets: sanitizeBudgets(month?.budgets),
          copiedFrom: isPeriod(month?.copiedFrom) ? month.copiedFrom : null,
          rolloverFrom: isPeriod(month?.rolloverFrom) ? month.rolloverFrom : null,
        },
      ]),
  )
}

function sanitizeCategories(candidate) {
  const source = Array.isArray(candidate) ? candidate : []
  const seen = new Set()
  const categories = source
    .filter((category) => isPlainObject(category) && typeof category.id === 'string' && !seen.has(category.id))
    .map((category, order) => {
      seen.add(category.id)
      return createCategory(category, order)
    })
    .filter((category) => category.name)

  if (!categories.some((category) => category.id === 'cat-uncategorized')) {
    categories.push(createCategory({
      id: 'cat-uncategorized',
      name: 'Uncategorized',
      color: '#8a6259',
      archived: false,
      rolloverMode: 'positive',
    }, categories.length))
  }

  const uncategorized = categories.find((category) => category.id === 'cat-uncategorized')
  uncategorized.name = 'Uncategorized'
  uncategorized.archived = false
  return normalizeCategoryOrder(categories)
}

function sanitizeTransactions(candidate, categoryIds) {
  const source = Array.isArray(candidate) ? candidate : []
  const seen = new Set()
  return source
    .filter((transaction) => (
      isPlainObject(transaction)
      && typeof transaction.id === 'string'
      && !seen.has(transaction.id)
      && isDateInput(transaction.date)
      && Number(transaction.amountMinor) > 0
    ))
    .map((transaction) => {
      seen.add(transaction.id)
      const normalized = createTransaction(transaction)
      if (normalized.type === 'expense' && !categoryIds.has(normalized.categoryId)) {
        normalized.categoryId = 'cat-uncategorized'
      }
      return normalized
    })
}

function sanitizeRecurringItems(candidate, categoryIds) {
  const source = Array.isArray(candidate) ? candidate : []
  const seen = new Set()
  return source
    .filter((item) => (
      isPlainObject(item)
      && typeof item.id === 'string'
      && !seen.has(item.id)
      && isDateInput(item.startDate)
      && Number(item.amountMinor) > 0
    ))
    .map((item) => {
      seen.add(item.id)
      const normalized = createRecurringItem(item)
      if (normalized.type === 'expense' && !categoryIds.has(normalized.categoryId)) {
        normalized.categoryId = 'cat-uncategorized'
      }
      return normalized
    })
}

function sanitizeSavingsGoals(candidate) {
  const source = Array.isArray(candidate) ? candidate : []
  const seen = new Set()
  return source
    .filter((goal) => isPlainObject(goal) && typeof goal.id === 'string' && !seen.has(goal.id))
    .map((goal) => {
      seen.add(goal.id)
      return createSavingsGoal(goal)
    })
    .filter((goal) => goal.name && goal.targetMinor > 0)
}

function sanitizeProfiles(candidate) {
  if (!isPlainObject(candidate)) return {}
  return Object.fromEntries(
    Object.entries(candidate)
      .filter(([key, value]) => typeof key === 'string' && isPlainObject(value))
      .slice(0, 100)
      .map(([key, value]) => [key, clone(value)]),
  )
}

function sanitizeFingerprints(candidate) {
  if (!isPlainObject(candidate)) return {}
  return Object.fromEntries(
    Object.entries(candidate)
      .filter(([key, value]) => typeof key === 'string' && key && typeof value === 'string')
      .slice(-20_000),
  )
}

export function sanitizeState(candidate, date = new Date()) {
  const fallback = createDefaultState(date)
  if (!isPlainObject(candidate)) return fallback

  const categories = sanitizeCategories(candidate.categories)
  const categoryIds = new Set(categories.map((category) => category.id))
  const activePeriod = isPeriod(candidate.settings?.activePeriod)
    ? candidate.settings.activePeriod
    : fallback.settings.activePeriod
  const currency = CURRENCIES.some((item) => item.code === candidate.settings?.currency)
    ? candidate.settings.currency
    : fallback.settings.currency
  const months = sanitizeMonths(candidate.months)
  if (!months[activePeriod]) months[activePeriod] = fallback.months[fallback.settings.activePeriod]

  return {
    version: SCHEMA_VERSION,
    settings: {
      currency,
      activePeriod,
    },
    categories,
    months,
    transactions: sanitizeTransactions(candidate.transactions, categoryIds),
    recurringItems: sanitizeRecurringItems(candidate.recurringItems, categoryIds),
    savingsGoals: sanitizeSavingsGoals(candidate.savingsGoals),
    mappingProfiles: sanitizeProfiles(candidate.mappingProfiles),
    importFingerprints: sanitizeFingerprints(candidate.importFingerprints),
    lastImport: isPlainObject(candidate.lastImport) && Array.isArray(candidate.lastImport.transactionIds)
      ? {
          id: String(candidate.lastImport.id || ''),
          importedAt: String(candidate.lastImport.importedAt || ''),
          filename: String(candidate.lastImport.filename || ''),
          transactionIds: candidate.lastImport.transactionIds.map(String),
        }
      : null,
  }
}

export function saveState(state, storage = window.localStorage) {
  if (globalThis.window?.__NORTUNE_STORAGE_STATUS__?.localStorage === false) throw new Error('Persistent storage unavailable')
  storage.setItem(STORAGE_KEY, JSON.stringify({
    app: APP_ID,
    version: SCHEMA_VERSION,
    data: state,
  }))
}

export function loadState(storage = typeof window !== 'undefined' ? window.localStorage : null, date = new Date()) {
  const fallback = createDefaultState(date)
  if (!storage) return { state: fallback, warning: '' }

  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return { state: fallback, warning: '' }
    const payload = JSON.parse(raw)
    if (!isPlainObject(payload) || payload.app !== APP_ID || payload.version !== SCHEMA_VERSION) {
      return {
        state: fallback,
        warning: 'Saved data used an unsupported format, so a new local plan was opened.',
      }
    }
    return { state: sanitizeState(payload.data, date), warning: '' }
  } catch {
    return {
      state: fallback,
      warning: 'Saved data could not be read, so a new local plan was opened.',
    }
  }
}

export function clearState(storage = window.localStorage) {
  storage.removeItem(STORAGE_KEY)
}

export function createBackup(state) {
  return JSON.stringify({
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: state,
  }, null, 2)
}

export function parseBackup(text) {
  let payload
  try {
    payload = JSON.parse(String(text || ''))
  } catch {
    throw new Error('The selected file is not valid JSON.')
  }
  if (!isPlainObject(payload) || payload.app !== APP_ID) {
    throw new Error('This is not a Budget Planner & Expense Tracker backup.')
  }
  if (payload.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`This backup uses schema version ${payload.schemaVersion ?? 'unknown'}, but version ${SCHEMA_VERSION} is required.`)
  }
  return sanitizeState(payload.data)
}

function mergeById(currentItems, incomingItems) {
  const result = currentItems.map((item) => clone(item))
  const ids = new Set(result.map((item) => item.id))
  incomingItems.forEach((item) => {
    if (!ids.has(item.id)) {
      result.push(clone(item))
      ids.add(item.id)
    }
  })
  return result
}

export function mergeStates(currentState, incomingState) {
  const current = sanitizeState(currentState)
  const incoming = sanitizeState(incomingState)
  const merged = clone(current)

  merged.categories = normalizeCategoryOrder(mergeById(current.categories, incoming.categories))
  Object.entries(incoming.months).forEach(([period, month]) => {
    if (!merged.months[period]) merged.months[period] = clone(month)
  })
  merged.transactions = mergeById(current.transactions, incoming.transactions)
  merged.recurringItems = mergeById(current.recurringItems, incoming.recurringItems)
  merged.savingsGoals = mergeById(current.savingsGoals, incoming.savingsGoals)
  merged.mappingProfiles = { ...incoming.mappingProfiles, ...current.mappingProfiles }
  merged.importFingerprints = { ...incoming.importFingerprints, ...current.importFingerprints }
  merged.lastImport = current.lastImport

  return sanitizeState(merged)
}
