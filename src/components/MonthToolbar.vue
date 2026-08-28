<script setup>
import { computed } from 'vue'
import { CURRENCIES } from '../lib/model.js'
import { fromMinorUnits } from '../lib/calculations.js'
import { formatPeriod } from '../lib/format.js'

const props = defineProps({
  period: { type: String, required: true },
  currency: { type: String, required: true },
  plannedIncomeMinor: { type: Number, required: true },
  saveStatus: { type: String, default: 'saved' },
  recurringCount: { type: Number, default: 0 },
})

const emit = defineEmits([
  'previous',
  'next',
  'update-period',
  'update-currency',
  'update-income',
  'copy-previous',
  'generate-recurring',
  'open-import',
  'open-data',
])

const incomeValue = computed(() => fromMinorUnits(props.plannedIncomeMinor, props.currency))
function changeCurrency(event) {
  const select = event.currentTarget
  emit('update-currency', select.value)
  window.requestAnimationFrame(() => {
    select.value = props.currency
  })
}

const saveLabel = computed(() => ({
  saving: 'Saving…',
  saved: 'Saved locally',
  error: 'Save failed',
}[props.saveStatus] || 'Saved locally'))
</script>

<template>
  <!-- Month controls | Keeps the active period and primary actions visible -->
  <section class="month-toolbar" aria-labelledby="active-month-heading">
    <div class="month-toolbar__period">
      <p class="eyebrow">Active month</p>
      <div class="month-toolbar__month-row">
        <button class="icon-button" type="button" aria-label="Previous month" @click="emit('previous')">←</button>
        <div>
          <h2 id="active-month-heading">{{ formatPeriod(props.period) }}</h2>
          <input
            class="month-toolbar__month-input"
            type="month"
            :value="props.period"
            aria-label="Choose active month"
            @change="emit('update-period', $event.target.value)"
          />
        </div>
        <button class="icon-button" type="button" aria-label="Next month" @click="emit('next')">→</button>
      </div>
    </div>

    <div class="month-toolbar__fields">
      <label class="field field--compact">
        <span>Currency</span>
        <select :value="props.currency" @change="changeCurrency">
          <option v-for="item in CURRENCIES" :key="item.code" :value="item.code">
            {{ item.code }} — {{ item.label }}
          </option>
        </select>
      </label>

      <label class="field field--compact">
        <span>Planned monthly income</span>
        <input
          type="number"
          min="0"
          step="any"
          inputmode="decimal"
          :value="incomeValue"
          @change="emit('update-income', $event.target.value)"
        />
      </label>
    </div>

    <div class="month-toolbar__actions">
      <span class="save-status" :class="`save-status--${props.saveStatus}`" role="status" aria-live="polite">
        {{ saveLabel }}
      </span>
      <button class="button button--secondary" type="button" @click="emit('copy-previous')">
        Copy previous plan
      </button>
      <button
        class="button button--secondary"
        type="button"
        :disabled="props.recurringCount === 0"
        @click="emit('generate-recurring')"
      >
        Add recurring items<span v-if="props.recurringCount"> ({{ props.recurringCount }})</span>
      </button>
      <button class="button button--secondary" type="button" @click="emit('open-import')">Import</button>
      <button class="button button--primary" type="button" @click="emit('open-data')">Data &amp; export</button>
    </div>
  </section>
</template>
