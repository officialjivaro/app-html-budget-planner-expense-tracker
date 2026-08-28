<script setup>
import { computed } from 'vue'
import { formatCurrencyCompact, formatCurrencyMinor, formatDate, formatPercent } from '../lib/format.js'
import { clamp } from '../lib/format.js'

const props = defineProps({
  summary: { type: Object, required: true },
  categories: { type: Array, required: true },
  recentTransactions: { type: Array, required: true },
  allCategories: { type: Array, required: true },
  goals: { type: Array, default: () => [] },
  currency: { type: String, required: true },
})

const emit = defineEmits(['navigate'])

const categoryNames = computed(() => new Map(props.allCategories.map((category) => [category.id, category.name])))
const topCategories = computed(() => props.categories
  .filter((category) => category.availableBudgetMinor > 0 || category.spentMinor > 0)
  .slice()
  .sort((a, b) => b.spentMinor - a.spentMinor)
  .slice(0, 6))

const cards = computed(() => [
  {
    label: 'Planned income',
    value: formatCurrencyCompact(props.summary.plannedIncomeMinor, props.currency),
    detail: 'Your target income for this month.',
  },
  {
    label: 'Actual income',
    value: formatCurrencyCompact(props.summary.actualIncomeMinor, props.currency),
    detail: props.summary.actualIncomeMinor ? 'Income transactions recorded.' : 'No income transactions yet.',
  },
  {
    label: 'Available budget',
    value: formatCurrencyCompact(props.summary.availableBudgetMinor, props.currency),
    detail: props.summary.rolloverMinor
      ? `${formatCurrencyMinor(props.summary.rolloverMinor, props.currency)} includes rollover.`
      : 'Planned category budgets.',
  },
  {
    label: 'Spent',
    value: formatCurrencyCompact(props.summary.actualSpendingMinor, props.currency),
    detail: `${props.summary.transactionCount} transaction${props.summary.transactionCount === 1 ? '' : 's'} this month.`,
  },
  {
    label: 'Budget remaining',
    value: formatCurrencyCompact(props.summary.remainingBudgetMinor, props.currency),
    detail: props.summary.remainingBudgetMinor >= 0 ? 'Still available to spend.' : 'Amount over budget.',
    tone: props.summary.remainingBudgetMinor < 0 ? 'danger' : 'success',
  },
  {
    label: 'Estimated savings',
    value: formatCurrencyCompact(props.summary.estimatedSavingsMinor, props.currency),
    detail: `Savings rate ${formatPercent(props.summary.savingsRate)}.`,
    tone: props.summary.estimatedSavingsMinor < 0 ? 'danger' : 'success',
  },
])

function progressWidth(category) {
  return `${clamp(category.percentUsed * 100, 0, 100)}%`
}
</script>

<template>
  <!-- Overview | Monthly health, category progress, recent activity, and goals -->
  <section class="view-stack" aria-labelledby="overview-heading">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Monthly snapshot</p>
        <h2 id="overview-heading">See where your money stands</h2>
        <p>Start with the summary, then open the focused workspace when something needs attention.</p>
      </div>
      <div class="health-pill" :class="`health-pill--${props.summary.health}`">
        <span aria-hidden="true"></span>
        {{ props.summary.healthLabel }}
      </div>
    </div>

    <div class="metric-grid">
      <article
        v-for="card in cards"
        :key="card.label"
        class="metric-card"
        :class="card.tone ? `metric-card--${card.tone}` : ''"
      >
        <p>{{ card.label }}</p>
        <strong>{{ card.value }}</strong>
        <span>{{ card.detail }}</span>
      </article>
    </div>

    <div class="overview-grid">
      <article class="panel panel--padded">
        <div class="panel__heading">
          <div>
            <p class="eyebrow">Category progress</p>
            <h3>Highest spending categories</h3>
          </div>
          <button class="text-button" type="button" @click="emit('navigate', 'budget')">Open budget →</button>
        </div>

        <div v-if="topCategories.length" class="progress-list">
          <div v-for="category in topCategories" :key="category.id" class="progress-item">
            <div class="progress-item__labels">
              <span><i :style="{ backgroundColor: category.color }"></i>{{ category.name }}</span>
              <strong>{{ formatCurrencyMinor(category.spentMinor, props.currency) }}</strong>
            </div>
            <div class="progress-track" role="progressbar" :aria-label="`${category.name} budget used`" :aria-valuenow="Math.round(clamp(category.percentUsed * 100, 0, 100))" aria-valuemin="0" aria-valuemax="100">
              <span :class="{ 'is-over': category.percentUsed > 1 }" :style="{ width: progressWidth(category), backgroundColor: category.color }"></span>
            </div>
            <small>
              {{ formatCurrencyMinor(category.remainingMinor, props.currency) }} remaining
              <template v-if="category.availableBudgetMinor"> · {{ formatPercent(category.percentUsed) }} used</template>
            </small>
          </div>
        </div>
        <div v-else class="empty-state">
          <strong>No category activity yet.</strong>
          <p>Add budgets and transactions to see which categories need attention.</p>
          <button class="button button--primary" type="button" @click="emit('navigate', 'budget')">Build this month’s budget</button>
        </div>
      </article>

      <article class="panel panel--padded">
        <div class="panel__heading">
          <div>
            <p class="eyebrow">Recent activity</p>
            <h3>Latest transactions</h3>
          </div>
          <button class="text-button" type="button" @click="emit('navigate', 'transactions')">View ledger →</button>
        </div>

        <ul v-if="props.recentTransactions.length" class="activity-list">
          <li v-for="transaction in props.recentTransactions" :key="transaction.id">
            <span class="activity-list__type" :class="`activity-list__type--${transaction.type}`" aria-hidden="true">
              {{ transaction.type === 'income' ? '+' : '−' }}
            </span>
            <span>
              <strong>{{ transaction.description }}</strong>
              <small>
                {{ formatDate(transaction.date) }}
                <template v-if="transaction.type === 'expense'"> · {{ categoryNames.get(transaction.categoryId) || 'Uncategorized' }}</template>
              </small>
            </span>
            <strong :class="transaction.type === 'income' ? 'amount-positive' : ''">
              {{ transaction.type === 'income' ? '+' : '−' }}{{ formatCurrencyMinor(transaction.amountMinor, props.currency) }}
            </strong>
          </li>
        </ul>
        <div v-else class="empty-state">
          <strong>No transactions recorded.</strong>
          <p>Add an expense or income entry to turn the plan into an actual monthly record.</p>
          <button class="button button--primary" type="button" @click="emit('navigate', 'transactions')">Add the first transaction</button>
        </div>
      </article>
    </div>

    <article v-if="props.goals.length" class="panel panel--padded goal-overview">
      <div class="panel__heading">
        <div>
          <p class="eyebrow">Savings goals</p>
          <h3>Progress beyond this month</h3>
        </div>
        <button class="text-button" type="button" @click="emit('navigate', 'planning')">Manage goals →</button>
      </div>
      <div class="goal-overview__grid">
        <div v-for="goal in props.goals.slice(0, 3)" :key="goal.id" class="goal-overview__item">
          <div>
            <strong>{{ goal.name }}</strong>
            <span>{{ formatPercent(goal.progress, 0) }}</span>
          </div>
          <div class="progress-track"><span :style="{ width: `${clamp(goal.progress * 100, 0, 100)}%` }"></span></div>
          <small>{{ formatCurrencyMinor(goal.currentMinor, props.currency) }} of {{ formatCurrencyMinor(goal.targetMinor, props.currency) }}</small>
        </div>
      </div>
    </article>
  </section>
</template>
