<script setup>
import { computed, reactive, watch } from 'vue'
import { fromMinorUnits } from '../lib/calculations.js'

const props = defineProps({
  transaction: { type: Object, default: null },
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
  period: { type: String, required: true },
  defaultDate: { type: String, required: true },
})

const emit = defineEmits(['save', 'cancel'])

const form = reactive({
  type: 'expense',
  date: props.defaultDate,
  description: '',
  amount: '',
  categoryId: 'cat-uncategorized',
  note: '',
})
const errors = reactive({})

const activeCategories = computed(() => props.categories.filter((category) => !category.archived))
const minimumDate = computed(() => `${props.period}-01`)
const maximumDate = computed(() => {
  const [year, month] = props.period.split('-').map(Number)
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${props.period}-${String(day).padStart(2, '0')}`
})

function defaultCategoryId() {
  return activeCategories.value[0]?.id || 'cat-uncategorized'
}

function resetForm(transaction = null) {
  form.type = transaction?.type || 'expense'
  form.date = transaction?.date || props.defaultDate
  form.description = transaction?.description || ''
  form.amount = transaction ? fromMinorUnits(transaction.amountMinor, props.currency) : ''
  form.categoryId = transaction?.categoryId || defaultCategoryId()
  form.note = transaction?.note || ''
  Object.keys(errors).forEach((key) => delete errors[key])
}

watch(
  () => [props.transaction, props.defaultDate, props.currency, props.period, props.categories],
  () => resetForm(props.transaction),
  { immediate: true, deep: true },
)

function submit() {
  Object.keys(errors).forEach((key) => delete errors[key])
  if (!form.date) errors.date = 'Choose a transaction date.'
  else if (!form.date.startsWith(`${props.period}-`)) errors.date = `Choose a date within ${props.period}.`
  if (!form.description.trim()) errors.description = 'Enter a short description.'
  if (!(Number(form.amount) > 0)) errors.amount = 'Enter an amount greater than zero.'
  if (form.type === 'expense' && !form.categoryId) errors.categoryId = 'Choose a category.'
  if (Object.keys(errors).length) return

  emit('save', {
    type: form.type,
    date: form.date,
    description: form.description.trim(),
    amount: form.amount,
    categoryId: form.type === 'expense' ? form.categoryId : null,
    note: form.note.trim(),
  })
}
</script>

<template>
  <!-- Transaction form | Adds or edits one income or expense entry -->
  <form class="transaction-editor" novalidate @submit.prevent="submit">
    <div class="transaction-editor__heading">
      <div>
        <p class="eyebrow">{{ props.transaction ? 'Edit entry' : 'New entry' }}</p>
        <h3>{{ props.transaction ? 'Update transaction' : 'Add a transaction' }}</h3>
      </div>
      <button class="icon-button" type="button" aria-label="Close transaction editor" @click="emit('cancel')">×</button>
    </div>

    <div class="form-grid form-grid--transaction">
      <fieldset class="segmented-field">
        <legend>Transaction type</legend>
        <label :class="{ 'is-selected': form.type === 'expense' }">
          <input v-model="form.type" type="radio" value="expense" /> Expense
        </label>
        <label :class="{ 'is-selected': form.type === 'income' }">
          <input v-model="form.type" type="radio" value="income" /> Income
        </label>
      </fieldset>

      <label class="field">
        <span>Date</span>
        <input
          v-model="form.date"
          type="date"
          :min="minimumDate"
          :max="maximumDate"
          :aria-invalid="Boolean(errors.date)"
        />
        <small v-if="errors.date" class="field-error">{{ errors.date }}</small>
      </label>

      <label class="field field--wide">
        <span>Description</span>
        <input v-model="form.description" type="text" maxlength="120" placeholder="Groceries, salary, rent…" :aria-invalid="Boolean(errors.description)" />
        <small v-if="errors.description" class="field-error">{{ errors.description }}</small>
      </label>

      <label class="field">
        <span>Amount ({{ props.currency }})</span>
        <input v-model="form.amount" type="number" min="0" step="any" inputmode="decimal" placeholder="0" :aria-invalid="Boolean(errors.amount)" />
        <small v-if="errors.amount" class="field-error">{{ errors.amount }}</small>
      </label>

      <label v-if="form.type === 'expense'" class="field">
        <span>Category</span>
        <select v-model="form.categoryId" :aria-invalid="Boolean(errors.categoryId)">
          <option
            v-for="category in props.categories"
            :key="category.id"
            :value="category.id"
            :disabled="category.archived && category.id !== form.categoryId"
          >
            {{ category.name }}{{ category.archived ? ' (archived)' : '' }}
          </option>
        </select>
        <small v-if="errors.categoryId" class="field-error">{{ errors.categoryId }}</small>
      </label>

      <label class="field field--wide">
        <span>Note <small>Optional</small></span>
        <textarea v-model="form.note" rows="2" maxlength="300" placeholder="Add a private note for this record"></textarea>
      </label>
    </div>

    <div class="form-actions">
      <button class="button button--secondary" type="button" @click="emit('cancel')">Cancel</button>
      <button class="button button--primary" type="submit">{{ props.transaction ? 'Save changes' : 'Add transaction' }}</button>
    </div>
  </form>
</template>
