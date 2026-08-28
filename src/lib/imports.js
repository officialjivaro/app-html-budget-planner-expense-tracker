import { createTransaction, makeId } from './model.js'
import { toMinorUnits } from './calculations.js'

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ')
}

export function parseNumberValue(value) {
  let text = String(value ?? '').trim()
  if (!text) return 0
  const isParenthesized = /^\(.*\)$/.test(text)
  text = text.replace(/[()\s]/g, '').replace(/[^0-9.,+\-]/g, '')

  const comma = text.lastIndexOf(',')
  const dot = text.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) {
    if (comma > dot) text = text.replace(/\./g, '').replace(',', '.')
    else text = text.replace(/,/g, '')
  } else if (comma >= 0) {
    const groupedThousands = /^[+-]?\d{1,3}(,\d{3})+$/.test(text)
    const decimalComma = /^[+-]?\d+,\d{1,2}$/.test(text)
    if (groupedThousands) text = text.replace(/,/g, '')
    else if (decimalComma) text = text.replace(',', '.')
    else text = text.replace(/,/g, '')
  }

  const number = Number(text)
  if (!Number.isFinite(number)) return 0
  return isParenthesized ? -Math.abs(number) : number
}

function validDateParts(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function parseImportedDate(value, order = 'auto') {
  const text = normalizeText(value)
  if (!text) return ''

  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (iso) {
    const [year, month, day] = iso.slice(1).map(Number)
    return validDateParts(year, month, day)
      ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      : ''
  }

  const parts = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s.*)?$/)
  if (!parts) return ''
  let first = Number(parts[1])
  let second = Number(parts[2])
  let year = Number(parts[3])
  if (year < 100) year += year >= 70 ? 1900 : 2000

  let month
  let day
  if (order === 'dmy' || (order === 'auto' && first > 12)) {
    day = first
    month = second
  } else {
    month = first
    day = second
  }
  return validDateParts(year, month, day)
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : ''
}

function categoryForName(categories, value) {
  const name = normalizeText(value).toLowerCase()
  if (!name) return 'cat-uncategorized'
  return categories.find((category) => category.name.toLowerCase() === name)?.id || 'cat-uncategorized'
}

function typeFromValue(value) {
  const type = normalizeText(value).toLowerCase()
  if (/(income|credit|deposit|refund|salary|payroll)/.test(type)) return 'income'
  if (/(expense|debit|withdrawal|purchase|payment|fee)/.test(type)) return 'expense'
  return ''
}

export function makeImportFingerprint(item) {
  const externalId = normalizeText(item.externalId).toLowerCase()
  if (externalId) return `external:${externalId}`
  return [
    'generated',
    item.date,
    normalizeText(item.description).toLowerCase(),
    item.type,
    Math.round(item.amountMinor),
  ].join('|')
}

export function normalizeCsvRows({ headers, rows }, mapping, { categories, currency, activePeriod }) {
  const items = []
  const errors = []
  const skipped = []
  const hasDebitCredit = mapping.debitIndex >= 0 || mapping.creditIndex >= 0

  rows.forEach((row, rowIndex) => {
    const sourceRow = rowIndex + 2
    const rawDate = mapping.dateIndex >= 0 ? row[mapping.dateIndex] : `${activePeriod}-01`
    const date = parseImportedDate(rawDate, mapping.dateOrder)
    if (!date) {
      skipped.push({ row: sourceRow, reason: 'Invalid or missing date' })
      return
    }

    const description = normalizeText(mapping.descriptionIndex >= 0 ? row[mapping.descriptionIndex] : '') || 'Imported transaction'
    const explicitType = mapping.typeIndex >= 0 ? typeFromValue(row[mapping.typeIndex]) : ''
    let type = explicitType
    let amount = 0

    if (hasDebitCredit) {
      const debit = mapping.debitIndex >= 0 ? Math.abs(parseNumberValue(row[mapping.debitIndex])) : 0
      const credit = mapping.creditIndex >= 0 ? Math.abs(parseNumberValue(row[mapping.creditIndex])) : 0
      if (debit > 0 && credit > 0) {
        skipped.push({ row: sourceRow, reason: 'Both debit and credit contain values' })
        return
      }
      if (debit > 0) {
        amount = debit
        type ||= 'expense'
      } else if (credit > 0) {
        amount = credit
        type ||= 'income'
      }
    } else if (mapping.amountIndex >= 0) {
      const signedAmount = parseNumberValue(row[mapping.amountIndex])
      amount = Math.abs(signedAmount)
      if (!type) {
        if (mapping.signMode === 'positive-expense') type = signedAmount >= 0 ? 'expense' : 'income'
        else type = signedAmount < 0 ? 'expense' : 'income'
      }
    }

    if (!(amount > 0) || !type) {
      skipped.push({ row: sourceRow, reason: 'No usable transaction amount' })
      return
    }

    const amountMinor = toMinorUnits(amount, currency)
    if (!(amountMinor > 0)) {
      skipped.push({ row: sourceRow, reason: 'Amount rounds to zero' })
      return
    }

    const categoryId = type === 'expense'
      ? categoryForName(categories, mapping.categoryIndex >= 0 ? row[mapping.categoryIndex] : '')
      : null
    const item = {
      date,
      description,
      type,
      amountMinor,
      categoryId,
      note: 'Imported from CSV',
      externalId: '',
    }
    item.importFingerprint = makeImportFingerprint(item)
    items.push(item)
  })

  if (!items.length && skipped.length) errors.push('No rows are ready to import. Check the column mapping and date format.')
  if (!headers.length) errors.push('The CSV header row is empty.')
  return { items, errors, skipped }
}

export function normalizeOfxRows(records, { categories, currency }) {
  const uncategorized = categoryForName(categories, 'Uncategorized')
  const items = records.map((record) => {
    const type = record.amount < 0 ? 'expense' : 'income'
    const item = {
      date: record.date,
      description: normalizeText(record.description) || 'Imported transaction',
      type,
      amountMinor: toMinorUnits(Math.abs(record.amount), currency),
      categoryId: type === 'expense' ? uncategorized : null,
      note: 'Imported from OFX/QFX',
      externalId: record.externalId || '',
    }
    item.importFingerprint = makeImportFingerprint(item)
    return item
  }).filter((item) => item.amountMinor > 0)
  return { items, errors: [], skipped: [] }
}

export function dedupeImport(state, items) {
  const existingFingerprints = new Set([
    ...Object.keys(state.importFingerprints || {}),
    ...state.transactions.map((transaction) => (
      transaction.importFingerprint || makeImportFingerprint({ ...transaction, externalId: '' })
    )),
  ])
  const ready = []
  const duplicates = []
  const withinFile = new Set()

  items.forEach((item) => {
    if (existingFingerprints.has(item.importFingerprint) || withinFile.has(item.importFingerprint)) {
      duplicates.push(item)
    } else {
      ready.push(item)
      withinFile.add(item.importFingerprint)
    }
  })
  return { ready, duplicates }
}

export function commitImport(state, items, filename = '') {
  const { ready, duplicates } = dedupeImport(state, items)
  const batchId = makeId('import')
  const transactionIds = []

  ready.forEach((item) => {
    const transaction = createTransaction({
      ...item,
      id: makeId('txn'),
      importBatchId: batchId,
    })
    state.transactions.push(transaction)
    state.importFingerprints[item.importFingerprint] = transaction.id
    transactionIds.push(transaction.id)
  })

  state.lastImport = transactionIds.length
    ? {
        id: batchId,
        importedAt: new Date().toISOString(),
        filename: String(filename || ''),
        transactionIds,
      }
    : state.lastImport

  return {
    added: transactionIds.length,
    duplicates: duplicates.length,
    transactionIds,
  }
}

export function removeLastImport(state) {
  if (!state.lastImport?.transactionIds?.length) return 0
  const ids = new Set(state.lastImport.transactionIds)
  const removed = state.transactions.filter((transaction) => ids.has(transaction.id))
  state.transactions = state.transactions.filter((transaction) => !ids.has(transaction.id))
  removed.forEach((transaction) => {
    if (transaction.importFingerprint) delete state.importFingerprints[transaction.importFingerprint]
  })
  state.lastImport = null
  return removed.length
}
