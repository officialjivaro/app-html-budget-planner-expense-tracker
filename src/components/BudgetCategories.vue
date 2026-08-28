<script setup>
import { fromMinorUnits } from '../lib/calculations.js'
import { clamp, formatCurrencyMinor, formatPercent } from '../lib/format.js'

const props = defineProps({
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
})

const emit = defineEmits(['set-budget', 'manage-categories', 'add-transaction'])

function budgetValue(category) {
  return fromMinorUnits(category.plannedMinor, props.currency)
}
</script>

<template>
  <!-- Budget categories | Planned versus actual spending by category -->
  <section class="view-stack" aria-labelledby="budget-heading">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Category plan</p>
        <h2 id="budget-heading">Give every expense a clear limit</h2>
        <p>Enter planned amounts below. Rollover is shown separately so the new month’s plan stays understandable.</p>
      </div>
      <div class="section-heading__actions">
        <button class="button button--secondary" type="button" @click="emit('manage-categories')">Manage categories</button>
        <button class="button button--primary" type="button" @click="emit('add-transaction')">Add transaction</button>
      </div>
    </div>

    <div class="panel budget-table" role="table" aria-label="Monthly category budgets">
      <div class="budget-table__header" role="row">
        <span role="columnheader">Category</span>
        <span role="columnheader">Plan</span>
        <span role="columnheader">Rollover</span>
        <span role="columnheader">Spent</span>
        <span role="columnheader">Remaining</span>
        <span role="columnheader">Progress</span>
      </div>

      <div v-for="category in props.categories" :key="category.id" class="budget-row" :class="{ 'is-over': category.remainingMinor < 0 }" role="row">
        <div class="budget-row__category" role="cell" data-label="Category">
          <i :style="{ backgroundColor: category.color }" aria-hidden="true"></i>
          <span>
            <strong>{{ category.name }}</strong>
            <small v-if="category.sinkingTargetMinor">
              Sinking target {{ formatCurrencyMinor(category.sinkingTargetMinor, props.currency) }}
            </small>
            <small v-else>{{ category.rolloverMode === 'none' ? 'No rollover' : category.rolloverMode === 'all' ? 'Carries positive and negative balances' : 'Carries positive balances' }}</small>
          </span>
        </div>

        <label class="budget-row__input" role="cell" data-label="Plan">
          <span class="sr-only">Planned amount for {{ category.name }}</span>
          <input
            type="number"
            min="0"
            step="any"
            inputmode="decimal"
            :value="budgetValue(category)"
            @change="emit('set-budget', category.id, $event.target.value)"
          />
        </label>

        <span role="cell" data-label="Rollover">{{ formatCurrencyMinor(category.rolloverMinor, props.currency) }}</span>
        <span role="cell" data-label="Spent">{{ formatCurrencyMinor(category.spentMinor, props.currency) }}</span>
        <strong role="cell" data-label="Remaining" :class="category.remainingMinor < 0 ? 'amount-negative' : ''">
          {{ formatCurrencyMinor(category.remainingMinor, props.currency) }}
        </strong>
        <div class="budget-row__progress" role="cell" data-label="Progress">
          <div class="progress-track" role="progressbar" :aria-label="`${category.name} budget used`" :aria-valuenow="Math.round(clamp(category.percentUsed * 100, 0, 100))" aria-valuemin="0" aria-valuemax="100">
            <span :class="{ 'is-over': category.percentUsed > 1 }" :style="{ width: `${Math.min(100, Math.max(0, category.percentUsed * 100))}%`, backgroundColor: category.color }"></span>
          </div>
          <small>{{ category.availableBudgetMinor ? formatPercent(category.percentUsed) : 'No available budget' }}</small>
        </div>
      </div>
    </div>
  </section>
</template>
