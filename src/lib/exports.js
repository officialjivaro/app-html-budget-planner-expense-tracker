import { rowsToCsv } from './csv.js'
import { createBackup } from './persistence.js'
import { getCategorySummaries, transactionsForPeriod } from './calculations.js'
import { fromMinorUnits } from './calculations.js'

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.hidden = true
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function downloadTextFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([content], { type: mimeType }), filename)
}

export function downloadTransactionsCsv(state, period) {
  const currency = state.settings.currency
  const categories = new Map(state.categories.map((category) => [category.id, category.name]))
  const rows = transactionsForPeriod(state.transactions, period)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description))
    .map((transaction) => [
      transaction.date,
      transaction.type,
      transaction.description,
      fromMinorUnits(transaction.amountMinor, currency),
      transaction.type === 'expense' ? categories.get(transaction.categoryId) || 'Uncategorized' : '',
      transaction.note,
    ])

  downloadTextFile(
    rowsToCsv(['Date', 'Type', 'Description', `Amount (${currency})`, 'Category', 'Note'], rows),
    `budget-transactions-${period}.csv`,
    'text/csv;charset=utf-8',
  )
}

export function downloadCategorySummaryCsv(state, period) {
  const currency = state.settings.currency
  const rows = getCategorySummaries(state, period).map((category) => [
    category.name,
    fromMinorUnits(category.plannedMinor, currency),
    fromMinorUnits(category.rolloverMinor, currency),
    fromMinorUnits(category.availableBudgetMinor, currency),
    fromMinorUnits(category.spentMinor, currency),
    fromMinorUnits(category.remainingMinor, currency),
    (category.percentUsed * 100).toFixed(1),
  ])

  downloadTextFile(
    rowsToCsv([
      'Category',
      `Planned (${currency})`,
      `Rollover (${currency})`,
      `Available Budget (${currency})`,
      `Actual (${currency})`,
      `Remaining (${currency})`,
      'Percent Used',
    ], rows),
    `budget-category-summary-${period}.csv`,
    'text/csv;charset=utf-8',
  )
}

export function downloadBackup(state) {
  const date = new Date().toISOString().slice(0, 10)
  downloadTextFile(createBackup(state), `budget-planner-backup-${date}.json`, 'application/json;charset=utf-8')
}
