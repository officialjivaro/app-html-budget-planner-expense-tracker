import { fromMinorUnits, minorUnitFactor } from './calculations.js'

export function currencyFractionDigits(currency = 'USD') {
  return minorUnitFactor(currency) === 1 ? 0 : 2
}

export function formatCurrencyMinor(valueMinor, currency = 'USD', options = {}) {
  const value = fromMinorUnits(valueMinor, currency)
  const digits = currencyFractionDigits(currency)
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: options.minimumFractionDigits ?? digits,
      maximumFractionDigits: options.maximumFractionDigits ?? digits,
    }).format(value)
  } catch {
    return `${currency} ${value.toFixed(digits)}`
  }
}

export function formatCurrencyCompact(valueMinor, currency = 'USD') {
  const value = fromMinorUnits(valueMinor, currency)
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      notation: Math.abs(value) >= 10_000 ? 'compact' : 'standard',
      maximumFractionDigits: Math.abs(value) >= 10_000 ? 1 : currencyFractionDigits(currency),
    }).format(value)
  } catch {
    return formatCurrencyMinor(valueMinor, currency)
  }
}

export function formatPercent(value, digits = 1) {
  const number = Number(value)
  return Number.isFinite(number) ? `${(number * 100).toFixed(digits)}%` : '—'
}

export function formatPeriod(period) {
  const match = String(period || '').match(/^(\d{4})-(\d{2})$/)
  if (!match) return String(period || '')
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function formatDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return String(value || '')
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function humanFrequency(value) {
  return {
    weekly: 'Weekly',
    biweekly: 'Every two weeks',
    monthly: 'Monthly',
    quarterly: 'Quarterly',
    yearly: 'Yearly',
  }[value] || value
}

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, Number(value) || 0))
}
