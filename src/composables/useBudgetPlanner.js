import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  createCategory,
  createDefaultState,
  createRecurringItem,
  createSavingsGoal,
  createTransaction,
  dateForPeriod,
  ensureBudget,
  ensureMonth,
  makeId,
  normalizeCategoryOrder,
} from '../lib/model.js'
import {
  buildMonthlyTrend,
  getAllGoalSummaries,
  getCategorySummaries,
  getMonthSummary,
  getRecentTransactions,
  rebaseCurrencyAmounts,
  toMinorUnits,
  transactionsForPeriod,
} from '../lib/calculations.js'
import {
  copyMonthPlan,
  generateRecurringTransactions,
  previewRecurringTransactions,
  previousPeriod,
  shiftPeriod,
} from '../lib/periods.js'
import {
  clearState,
  loadState,
  mergeStates,
  sanitizeState,
  saveState,
} from '../lib/persistence.js'
import { commitImport, makeImportFingerprint, removeLastImport } from '../lib/imports.js'

function replaceReactiveObject(target, source) {
  Object.keys(target).forEach((key) => delete target[key])
  Object.assign(target, source)
}

export function useBudgetPlanner() {
  const loaded = loadState()
  const state = reactive(loaded.state)
  const notice = ref(loaded.warning)
  const saveStatus = ref(window.__NORTUNE_STORAGE_STATUS__?.localStorage === false ? 'error' : 'saved')
  let saveTimer = null

  function scheduleSave() {
    saveStatus.value = 'saving'
    window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      try {
        saveState(state)
        saveStatus.value = 'saved'
      } catch {
        saveStatus.value = 'error'
        notice.value = 'Changes are still open, but this browser could not save them locally.'
      }
    }, 350)
  }

  watch(state, scheduleSave, { deep: true, flush: 'post' })
  onBeforeUnmount(() => window.clearTimeout(saveTimer))

  const activePeriod = computed(() => state.settings.activePeriod)
  const activeMonth = computed(() => ensureMonth(state, activePeriod.value))
  const currency = computed(() => state.settings.currency)
  const orderedCategories = computed(() => normalizeCategoryOrder(state.categories))
  const activeCategories = computed(() => orderedCategories.value.filter((category) => !category.archived))
  const categorySummaries = computed(() => getCategorySummaries(state, activePeriod.value))
  const monthSummary = computed(() => getMonthSummary(state, activePeriod.value))
  const currentTransactions = computed(() => transactionsForPeriod(state.transactions, activePeriod.value)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)))
  const recentTransactions = computed(() => getRecentTransactions(state, activePeriod.value, 6))
  const trend = computed(() => buildMonthlyTrend(state, activePeriod.value, 12))
  const recurringPreview = computed(() => previewRecurringTransactions(state, activePeriod.value))
  const goalSummaries = computed(() => getAllGoalSummaries(state))
  const hasFinancialData = computed(() => (
    state.transactions.length > 0
    || Object.values(state.months).some((month) => (
      month.plannedIncomeMinor > 0
      || Object.values(month.budgets || {}).some((budget) => budget.plannedMinor > 0 || budget.rolloverMinor !== 0)
    ))
  ))

  function setNotice(message) {
    notice.value = String(message || '')
  }

  function clearNotice() {
    notice.value = ''
  }

  function setActivePeriod(period) {
    ensureMonth(state, period)
    state.settings.activePeriod = period
  }

  function movePeriod(delta) {
    setActivePeriod(shiftPeriod(activePeriod.value, delta))
  }

  function setCurrency(nextCurrency) {
    const previousCurrency = currency.value
    if (nextCurrency === previousCurrency) return
    rebaseCurrencyAmounts(state, previousCurrency, nextCurrency)

    const fingerprints = {}
    state.transactions.forEach((transaction) => {
      if (!transaction.importFingerprint) return
      if (!transaction.importFingerprint.startsWith('external:')) {
        transaction.importFingerprint = makeImportFingerprint({ ...transaction, externalId: '' })
      }
      fingerprints[transaction.importFingerprint] = transaction.id
    })
    state.importFingerprints = fingerprints
  }

  function setPlannedIncome(value) {
    activeMonth.value.plannedIncomeMinor = Math.max(0, toMinorUnits(value, currency.value))
  }

  function setCategoryBudget(categoryId, value) {
    const budget = ensureBudget(activeMonth.value, categoryId)
    budget.plannedMinor = Math.max(0, toMinorUnits(value, currency.value))
  }

  function copyPreviousMonth() {
    const source = previousPeriod(activePeriod.value)
    copyMonthPlan(state, source, activePeriod.value, { includeRollover: true })
    return source
  }

  function replaceCategories(nextCategories) {
    const normalized = nextCategories.map((category, order) => createCategory(category, order))
    const uncategorized = normalized.find((category) => category.id === 'cat-uncategorized')
    if (uncategorized) {
      uncategorized.name = 'Uncategorized'
      uncategorized.archived = false
    } else {
      normalized.push(createCategory({
        id: 'cat-uncategorized',
        name: 'Uncategorized',
        color: '#8a6259',
        archived: false,
      }, normalized.length))
    }
    state.categories = normalizeCategoryOrder(normalized)

    const validIds = new Set(state.categories.map((category) => category.id))
    state.transactions.forEach((transaction) => {
      if (transaction.type === 'expense' && !validIds.has(transaction.categoryId)) {
        transaction.categoryId = 'cat-uncategorized'
      }
    })
    state.recurringItems.forEach((item) => {
      if (item.type === 'expense' && !validIds.has(item.categoryId)) {
        item.categoryId = 'cat-uncategorized'
      }
    })
  }

  function addTransaction(input) {
    const transaction = createTransaction({
      ...input,
      id: makeId('txn'),
      date: input.date || dateForPeriod(activePeriod.value),
      amountMinor: toMinorUnits(input.amount, currency.value),
    })
    if (!transaction.description || transaction.amountMinor <= 0) {
      throw new Error('Description and an amount greater than zero are required.')
    }
    state.transactions.push(transaction)
    return transaction
  }

  function updateTransaction(id, input) {
    const index = state.transactions.findIndex((transaction) => transaction.id === id)
    if (index < 0) return null
    const existing = state.transactions[index]
    const transaction = createTransaction({
      ...existing,
      ...input,
      id,
      amountMinor: toMinorUnits(input.amount, currency.value),
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    })
    if (!transaction.description || transaction.amountMinor <= 0) {
      throw new Error('Description and an amount greater than zero are required.')
    }
    state.transactions[index] = transaction
    return transaction
  }

  function duplicateTransaction(id) {
    const source = state.transactions.find((transaction) => transaction.id === id)
    if (!source) return null
    const duplicate = createTransaction({
      ...source,
      id: makeId('txn'),
      description: `${source.description} copy`,
      recurringKey: null,
      importFingerprint: null,
      importBatchId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    state.transactions.push(duplicate)
    return duplicate
  }

  function deleteTransaction(id) {
    const transaction = state.transactions.find((item) => item.id === id)
    if (transaction?.importFingerprint) delete state.importFingerprints[transaction.importFingerprint]
    state.transactions = state.transactions.filter((item) => item.id !== id)
    if (state.lastImport?.transactionIds?.includes(id)) {
      state.lastImport.transactionIds = state.lastImport.transactionIds.filter((transactionId) => transactionId !== id)
      if (!state.lastImport.transactionIds.length) state.lastImport = null
    }
  }

  function addRecurringItem(input) {
    const item = createRecurringItem({
      ...input,
      id: makeId('rec'),
      amountMinor: toMinorUnits(input.amount, currency.value),
    })
    if (!item.description || item.amountMinor <= 0) {
      throw new Error('Description and an amount greater than zero are required.')
    }
    state.recurringItems.push(item)
    return item
  }

  function updateRecurringItem(id, input) {
    const index = state.recurringItems.findIndex((item) => item.id === id)
    if (index < 0) return null
    const item = createRecurringItem({
      ...state.recurringItems[index],
      ...input,
      id,
      amountMinor: toMinorUnits(input.amount, currency.value),
    })
    if (!item.description || item.amountMinor <= 0) {
      throw new Error('Description and an amount greater than zero are required.')
    }
    state.recurringItems[index] = item
    return item
  }

  function toggleRecurringItem(id, active) {
    const item = state.recurringItems.find((entry) => entry.id === id)
    if (item) item.active = Boolean(active)
  }

  function deleteRecurringItem(id) {
    state.recurringItems = state.recurringItems.filter((item) => item.id !== id)
  }

  function generateRecurring() {
    return generateRecurringTransactions(state, activePeriod.value)
  }

  function addSavingsGoal(input) {
    const goal = createSavingsGoal({
      ...input,
      id: makeId('goal'),
      targetMinor: toMinorUnits(input.target, currency.value),
      currentMinor: toMinorUnits(input.current, currency.value),
      monthlyContributionMinor: toMinorUnits(input.monthlyContribution, currency.value),
    })
    if (!goal.name || goal.targetMinor <= 0) throw new Error('A goal name and target greater than zero are required.')
    state.savingsGoals.push(goal)
    return goal
  }

  function updateSavingsGoal(id, input) {
    const index = state.savingsGoals.findIndex((goal) => goal.id === id)
    if (index < 0) return null
    const existing = state.savingsGoals[index]
    const goal = createSavingsGoal({
      ...existing,
      ...input,
      id,
      targetMinor: toMinorUnits(input.target, currency.value),
      currentMinor: toMinorUnits(input.current, currency.value),
      monthlyContributionMinor: toMinorUnits(input.monthlyContribution, currency.value),
      createdAt: existing.createdAt,
    })
    if (!goal.name || goal.targetMinor <= 0) throw new Error('A goal name and target greater than zero are required.')
    state.savingsGoals[index] = goal
    return goal
  }

  function addGoalContribution(id, amount) {
    const goal = state.savingsGoals.find((item) => item.id === id)
    if (!goal) return null
    goal.currentMinor = Math.max(0, goal.currentMinor + toMinorUnits(amount, currency.value))
    return goal
  }

  function deleteSavingsGoal(id) {
    state.savingsGoals = state.savingsGoals.filter((goal) => goal.id !== id)
  }

  function importTransactions(items, { filename = '', mappingProfile = null, profileKey = '' } = {}) {
    const result = commitImport(state, items, filename)
    if (mappingProfile && profileKey) state.mappingProfiles[profileKey] = mappingProfile
    return result
  }

  function undoLastImport() {
    return removeLastImport(state)
  }

  function restoreState(incoming, mode = 'replace') {
    const next = mode === 'merge' ? mergeStates(state, incoming) : sanitizeState(incoming)
    replaceReactiveObject(state, next)
  }

  function clearAllData() {
    clearState()
    replaceReactiveObject(state, createDefaultState())
    saveStatus.value = 'saved'
  }

  return {
    state,
    notice,
    saveStatus,
    activePeriod,
    activeMonth,
    currency,
    orderedCategories,
    activeCategories,
    categorySummaries,
    monthSummary,
    currentTransactions,
    recentTransactions,
    trend,
    recurringPreview,
    goalSummaries,
    hasFinancialData,
    setNotice,
    clearNotice,
    setActivePeriod,
    movePeriod,
    setCurrency,
    setPlannedIncome,
    setCategoryBudget,
    copyPreviousMonth,
    replaceCategories,
    addTransaction,
    updateTransaction,
    duplicateTransaction,
    deleteTransaction,
    addRecurringItem,
    updateRecurringItem,
    toggleRecurringItem,
    deleteRecurringItem,
    generateRecurring,
    addSavingsGoal,
    updateSavingsGoal,
    addGoalContribution,
    deleteSavingsGoal,
    importTransactions,
    undoLastImport,
    restoreState,
    clearAllData,
  }
}
