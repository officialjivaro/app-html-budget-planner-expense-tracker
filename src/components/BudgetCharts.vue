<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Chart from 'chart.js/auto'
import { formatCurrencyMinor, formatPeriod } from '../lib/format.js'
import { toMinorUnits, fromMinorUnits } from '../lib/calculations.js'

const props = defineProps({
  categorySummaries: { type: Array, required: true },
  trend: { type: Array, default: () => [] },
  currency: { type: String, required: true },
  showTrend: { type: Boolean, default: false },
})

const spendingCanvas = ref(null)
const categoryCanvas = ref(null)
const trendCanvas = ref(null)
let spendingChart = null
let categoryChart = null
let trendChart = null

const categoryData = computed(() => props.categorySummaries.filter((category) => category.spentMinor > 0))
const budgetData = computed(() => props.categorySummaries.filter((category) => category.availableBudgetMinor > 0 || category.spentMinor > 0))
const hasTrendData = computed(() => props.trend.some((row) => row.incomeMinor || row.spendingMinor || row.budgetMinor))

function moneyTick(value) {
  return formatCurrencyMinor(toMinorUnits(value, props.currency), props.currency, { maximumFractionDigits: 0 })
}

function destroyCharts() {
  spendingChart?.destroy()
  categoryChart?.destroy()
  trendChart?.destroy()
  spendingChart = null
  categoryChart = null
  trendChart = null
}

function sharedOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : undefined,
    plugins: {
      legend: {
        labels: {
          color: '#2b3744',
          boxWidth: 12,
          boxHeight: 12,
          usePointStyle: true,
        },
      },
      tooltip: {
        callbacks: {
          label(context) {
            const label = context.dataset.label ? `${context.dataset.label}: ` : ''
            return `${label}${moneyTick(context.parsed.y ?? context.parsed ?? 0)}`
          },
        },
      },
    },
  }
}

async function renderCharts() {
  await nextTick()
  destroyCharts()

  if (spendingCanvas.value && categoryData.value.length) {
    spendingChart = new Chart(spendingCanvas.value, {
      type: 'doughnut',
      data: {
        labels: categoryData.value.map((category) => category.name),
        datasets: [{
          data: categoryData.value.map((category) => fromMinorUnits(category.spentMinor, props.currency)),
          backgroundColor: categoryData.value.map((category) => category.color),
          borderColor: '#fffefb',
          borderWidth: 3,
          hoverOffset: 6,
        }],
      },
      options: {
        ...sharedOptions(),
        cutout: '66%',
        plugins: {
          ...sharedOptions().plugins,
          legend: {
            ...sharedOptions().plugins.legend,
            position: 'bottom',
          },
          tooltip: {
            callbacks: {
              label(context) {
                return `${context.label}: ${moneyTick(context.parsed)}`
              },
            },
          },
        },
      },
    })
  }

  if (categoryCanvas.value && budgetData.value.length) {
    categoryChart = new Chart(categoryCanvas.value, {
      type: 'bar',
      data: {
        labels: budgetData.value.map((category) => category.name),
        datasets: [
          {
            label: 'Available budget',
            data: budgetData.value.map((category) => fromMinorUnits(category.availableBudgetMinor, props.currency)),
            backgroundColor: '#d5a348',
            borderRadius: 6,
          },
          {
            label: 'Actual spending',
            data: budgetData.value.map((category) => fromMinorUnits(category.spentMinor, props.currency)),
            backgroundColor: '#c9874a',
            borderRadius: 6,
          },
        ],
      },
      options: {
        ...sharedOptions(),
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#3a4653', maxRotation: 40, minRotation: 0 },
          },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(17, 24, 32, 0.08)' },
            ticks: { color: '#3a4653', callback: moneyTick },
          },
        },
      },
    })
  }

  if (props.showTrend && trendCanvas.value && hasTrendData.value) {
    trendChart = new Chart(trendCanvas.value, {
      type: 'line',
      data: {
        labels: props.trend.map((row) => formatPeriod(row.period)),
        datasets: [
          {
            label: 'Income basis',
            data: props.trend.map((row) => fromMinorUnits(row.incomeMinor, props.currency)),
            borderColor: '#5e8067',
            backgroundColor: 'rgba(94, 128, 103, 0.12)',
            borderWidth: 3,
            tension: 0.3,
          },
          {
            label: 'Spending',
            data: props.trend.map((row) => fromMinorUnits(row.spendingMinor, props.currency)),
            borderColor: '#c96b61',
            backgroundColor: 'rgba(201, 107, 97, 0.12)',
            borderWidth: 3,
            tension: 0.3,
          },
          {
            label: 'Estimated savings',
            data: props.trend.map((row) => fromMinorUnits(row.savingsMinor, props.currency)),
            borderColor: '#c9874a',
            backgroundColor: 'rgba(201, 135, 74, 0.12)',
            borderWidth: 3,
            tension: 0.3,
          },
        ],
      },
      options: {
        ...sharedOptions(),
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#3a4653', maxRotation: 40, minRotation: 0 } },
          y: { grid: { color: 'rgba(17, 24, 32, 0.08)' }, ticks: { color: '#3a4653', callback: moneyTick } },
        },
      },
    })
  }
}

watch(() => [props.categorySummaries, props.trend, props.currency, props.showTrend], renderCharts, { deep: true })
onMounted(renderCharts)
onBeforeUnmount(destroyCharts)
</script>

<template>
  <!-- Charts | Visual summaries with visible text alternatives nearby -->
  <section class="chart-grid" :class="{ 'chart-grid--reports': props.showTrend }" aria-label="Budget charts">
    <article class="panel panel--padded chart-card">
      <div class="panel__heading">
        <div>
          <p class="eyebrow">Spending mix</p>
          <h3>Where spending went</h3>
        </div>
      </div>
      <div v-if="categoryData.length" class="chart-canvas chart-canvas--doughnut">
        <canvas ref="spendingCanvas" aria-label="Spending distribution by category" role="img"></canvas>
      </div>
      <div v-else class="empty-state empty-state--chart">
        <strong>No spending to chart.</strong>
        <p>Expense transactions will appear here by category.</p>
      </div>
      <ul v-if="categoryData.length" class="chart-value-list">
        <li v-for="category in categoryData" :key="category.id">
          <i :style="{ backgroundColor: category.color }" aria-hidden="true"></i>
          <span>{{ category.name }}</span>
          <strong>{{ formatCurrencyMinor(category.spentMinor, props.currency) }}</strong>
        </li>
      </ul>
    </article>

    <article class="panel panel--padded chart-card">
      <div class="panel__heading">
        <div>
          <p class="eyebrow">Plan versus actual</p>
          <h3>Category comparison</h3>
        </div>
      </div>
      <div v-if="budgetData.length" class="chart-canvas">
        <canvas ref="categoryCanvas" aria-label="Available budget compared with actual spending by category" role="img"></canvas>
      </div>
      <div v-else class="empty-state empty-state--chart">
        <strong>No category plan to compare.</strong>
        <p>Add category budgets or expense transactions to build this chart.</p>
      </div>
    </article>

    <article v-if="props.showTrend" class="panel panel--padded chart-card chart-card--wide">
      <div class="panel__heading">
        <div>
          <p class="eyebrow">Monthly trend</p>
          <h3>Income basis, spending, and estimated savings</h3>
        </div>
      </div>
      <div v-if="hasTrendData" class="chart-canvas chart-canvas--trend">
        <canvas ref="trendCanvas" aria-label="Monthly income basis, spending, and estimated savings trend" role="img"></canvas>
      </div>
      <div v-else class="empty-state empty-state--chart">
        <strong>Not enough monthly activity yet.</strong>
        <p>As you record transactions across months, the trend will appear here.</p>
      </div>
    </article>
  </section>
</template>
