<script setup>
import { computed, ref } from 'vue'
import BudgetCharts from './BudgetCharts.vue'
import { formatCurrencyMinor, formatPercent, formatPeriod } from '../lib/format.js'

const props = defineProps({
  trend: { type: Array, required: true },
  categorySummaries: { type: Array, required: true },
  summary: { type: Object, required: true },
  currency: { type: String, required: true },
})

const emit = defineEmits(['export-transactions', 'export-categories', 'print'])
const range = ref('6')

const visibleTrend = computed(() => props.trend.slice(-Number(range.value)))
const periodTotals = computed(() => visibleTrend.value.reduce((totals, row) => ({
  incomeMinor: totals.incomeMinor + row.incomeMinor,
  spendingMinor: totals.spendingMinor + row.spendingMinor,
  savingsMinor: totals.savingsMinor + row.savingsMinor,
}), { incomeMinor: 0, spendingMinor: 0, savingsMinor: 0 }))
</script>

<template>
  <!-- Reports | Printable monthly and multi-month summaries -->
  <section class="view-stack report-view" aria-labelledby="reports-heading">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Reports</p>
        <h2 id="reports-heading">Review the plan from more than one angle</h2>
        <p>Charts use the same ledger and category totals shown elsewhere in the app. Income basis means actual income when recorded, otherwise planned income.</p>
      </div>
      <div class="section-heading__actions no-print">
        <label class="field field--compact">
          <span>Trend period</span>
          <select v-model="range">
            <option value="6">Last 6 months</option>
            <option value="12">Last 12 months</option>
          </select>
        </label>
        <button class="button button--secondary" type="button" @click="emit('export-transactions')">Transaction CSV</button>
        <button class="button button--secondary" type="button" @click="emit('export-categories')">Category CSV</button>
        <button class="button button--primary" type="button" @click="emit('print')">Print report</button>
      </div>
    </div>

    <div class="report-summary">
      <article class="metric-card">
        <p>Income basis</p>
        <strong>{{ formatCurrencyMinor(periodTotals.incomeMinor, props.currency) }}</strong>
        <span>Actual where recorded; otherwise planned</span>
      </article>
      <article class="metric-card">
        <p>Period spending</p>
        <strong>{{ formatCurrencyMinor(periodTotals.spendingMinor, props.currency) }}</strong>
        <span>Expense transactions recorded</span>
      </article>
      <article class="metric-card" :class="periodTotals.savingsMinor < 0 ? 'metric-card--danger' : 'metric-card--success'">
        <p>Estimated savings</p>
        <strong>{{ formatCurrencyMinor(periodTotals.savingsMinor, props.currency) }}</strong>
        <span>Income basis minus spending</span>
      </article>
      <article class="metric-card">
        <p>Current savings rate</p>
        <strong>{{ formatPercent(props.summary.savingsRate) }}</strong>
        <span>{{ formatPeriod(props.summary.period) }}</span>
      </article>
    </div>

    <BudgetCharts
      :category-summaries="props.categorySummaries"
      :trend="visibleTrend"
      :currency="props.currency"
      show-trend
    />

    <article class="panel panel--padded report-table-wrap">
      <div class="panel__heading">
        <div>
          <p class="eyebrow">Monthly detail</p>
          <h3>Selected range</h3>
        </div>
      </div>
      <div class="report-table" role="table" aria-label="Monthly report detail">
        <div class="report-table__header" role="row">
          <span role="columnheader">Month</span>
          <span role="columnheader">Income basis</span>
          <span role="columnheader">Budget</span>
          <span role="columnheader">Spending</span>
          <span role="columnheader">Savings</span>
          <span role="columnheader">Savings rate</span>
        </div>
        <div v-for="row in visibleTrend" :key="row.period" class="report-row" role="row">
          <strong role="cell" data-label="Month">{{ formatPeriod(row.period) }}</strong>
          <span role="cell" data-label="Income basis">{{ formatCurrencyMinor(row.incomeMinor, props.currency) }}</span>
          <span role="cell" data-label="Budget">{{ formatCurrencyMinor(row.budgetMinor, props.currency) }}</span>
          <span role="cell" data-label="Spending">{{ formatCurrencyMinor(row.spendingMinor, props.currency) }}</span>
          <span role="cell" data-label="Savings" :class="row.savingsMinor < 0 ? 'amount-negative' : ''">{{ formatCurrencyMinor(row.savingsMinor, props.currency) }}</span>
          <span role="cell" data-label="Savings rate">{{ formatPercent(row.savingsRate) }}</span>
        </div>
      </div>
    </article>
  </section>
</template>
