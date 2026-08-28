<script setup>
import { computed, reactive, ref } from 'vue'
import { fromMinorUnits } from '../lib/calculations.js'
import { formatCurrencyMinor, formatDate, humanFrequency } from '../lib/format.js'

const props = defineProps({
  items: { type: Array, required: true },
  preview: { type: Array, required: true },
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
  defaultDate: { type: String, required: true },
})

const emit = defineEmits(['add', 'update', 'toggle', 'delete', 'generate'])

const activeCategories = computed(() => props.categories.filter((category) => !category.archived))
const categoryMap = computed(() => new Map(props.categories.map((category) => [category.id, category])))

const formOpen = ref(false)
const editingId = ref(null)
const error = ref('')
const form = reactive({
  type: 'expense',
  description: '',
  amount: '',
  categoryId: 'cat-uncategorized',
  frequency: 'monthly',
  startDate: props.defaultDate,
  endDate: '',
  note: '',
})

function reset() {
  editingId.value = null
  form.type = 'expense'
  form.description = ''
  form.amount = ''
  form.categoryId = activeCategories.value[0]?.id || 'cat-uncategorized'
  form.frequency = 'monthly'
  form.startDate = props.defaultDate
  form.endDate = ''
  form.note = ''
  error.value = ''
}

function openNew() {
  reset()
  formOpen.value = true
}

function openEdit(item) {
  editingId.value = item.id
  form.type = item.type
  form.description = item.description
  form.amount = fromMinorUnits(item.amountMinor, props.currency)
  form.categoryId = item.categoryId || activeCategories.value[0]?.id || 'cat-uncategorized'
  form.frequency = item.frequency
  form.startDate = item.startDate
  form.endDate = item.endDate || ''
  form.note = item.note || ''
  error.value = ''
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
  reset()
}

function submit() {
  error.value = ''
  if (!form.description.trim()) {
    error.value = 'Enter a description.'
    return
  }
  if (!(Number(form.amount) > 0)) {
    error.value = 'Enter an amount greater than zero.'
    return
  }
  if (!form.startDate) {
    error.value = 'Choose a start date.'
    return
  }
  if (form.endDate && form.endDate < form.startDate) {
    error.value = 'The end date cannot be before the start date.'
    return
  }

  const payload = {
    ...form,
    description: form.description.trim(),
    categoryId: form.type === 'expense' ? form.categoryId : null,
    note: form.note.trim(),
  }
  if (editingId.value) emit('update', editingId.value, payload)
  else emit('add', payload)
  closeForm()
}
</script>

<template>
  <!-- Recurring items | Templates for predictable income and expenses -->
  <article class="panel panel--padded planning-panel" aria-labelledby="recurring-heading">
    <div class="panel__heading panel__heading--top">
      <div>
        <p class="eyebrow">Recurring schedule</p>
        <h2 id="recurring-heading">Automate predictable entries</h2>
        <p>Create templates first, then preview and add only the entries missing from the active month.</p>
      </div>
      <button class="button button--primary" type="button" @click="openNew">New recurring item</button>
    </div>

    <Transition name="slide-fade">
      <form v-if="formOpen" class="nested-form" novalidate @submit.prevent="submit">
        <div class="nested-form__heading">
          <h3>{{ editingId ? 'Edit recurring item' : 'Add recurring item' }}</h3>
          <button class="icon-button" type="button" aria-label="Close recurring item form" @click="closeForm">×</button>
        </div>
        <p v-if="error" class="inline-alert inline-alert--error" role="alert">{{ error }}</p>
        <div class="form-grid">
          <label class="field">
            <span>Type</span>
            <select v-model="form.type">
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
          <label class="field field--wide">
            <span>Description</span>
            <input v-model="form.description" type="text" maxlength="120" placeholder="Rent, salary, subscription…" />
          </label>
          <label class="field">
            <span>Amount ({{ props.currency }})</span>
            <input v-model="form.amount" type="number" min="0" step="any" inputmode="decimal" />
          </label>
          <label v-if="form.type === 'expense'" class="field">
            <span>Category</span>
            <select v-model="form.categoryId">
              <option
                v-for="category in props.categories"
                :key="category.id"
                :value="category.id"
                :disabled="category.archived && category.id !== form.categoryId"
              >
                {{ category.name }}{{ category.archived ? ' (archived)' : '' }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>Frequency</span>
            <select v-model="form.frequency">
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every two weeks</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </label>
          <label class="field">
            <span>Start date</span>
            <input v-model="form.startDate" type="date" />
          </label>
          <label class="field">
            <span>End date <small>Optional</small></span>
            <input v-model="form.endDate" type="date" />
          </label>
          <label class="field field--wide">
            <span>Note <small>Optional</small></span>
            <input v-model="form.note" type="text" maxlength="300" />
          </label>
        </div>
        <div class="form-actions">
          <button class="button button--secondary" type="button" @click="closeForm">Cancel</button>
          <button class="button button--primary" type="submit">{{ editingId ? 'Save changes' : 'Add recurring item' }}</button>
        </div>
      </form>
    </Transition>

    <div v-if="props.items.length" class="planning-list">
      <div v-for="item in props.items" :key="item.id" class="planning-list__item" :class="{ 'is-inactive': !item.active }">
        <label class="switch" :aria-label="`${item.active ? 'Disable' : 'Enable'} ${item.description}`">
          <input type="checkbox" :checked="item.active" @change="emit('toggle', item.id, $event.target.checked)" />
          <span></span>
        </label>
        <div class="planning-list__main">
          <strong>{{ item.description }}</strong>
          <span>
            {{ humanFrequency(item.frequency) }} from {{ formatDate(item.startDate) }}
            <template v-if="item.endDate"> through {{ formatDate(item.endDate) }}</template>
          </span>
          <small v-if="item.type === 'expense'">
            {{ categoryMap.get(item.categoryId)?.name || 'Uncategorized' }}{{ categoryMap.get(item.categoryId)?.archived ? ' (archived)' : '' }}
          </small>
          <small v-if="item.note">{{ item.note }}</small>
        </div>
        <strong :class="item.type === 'income' ? 'amount-positive' : ''">
          {{ item.type === 'income' ? '+' : '−' }}{{ formatCurrencyMinor(item.amountMinor, props.currency) }}
        </strong>
        <div class="row-actions">
          <button class="text-button" type="button" @click="openEdit(item)">Edit</button>
          <button class="text-button text-button--danger" type="button" @click="emit('delete', item.id)">Delete</button>
        </div>
      </div>
    </div>
    <div v-else class="empty-state">
      <strong>No recurring templates yet.</strong>
      <p>Add rent, salary, subscriptions, or other predictable entries. Nothing is added to the ledger until you confirm generation.</p>
    </div>

    <div class="recurring-preview">
      <div>
        <strong>{{ props.preview.length }} missing {{ props.preview.length === 1 ? 'entry' : 'entries' }} for the active month</strong>
        <p v-if="props.preview.length">The preview excludes entries that were already generated.</p>
        <p v-else>All active recurring entries are already present, or no template is due this month.</p>
      </div>
      <button class="button button--secondary" type="button" :disabled="!props.preview.length" @click="emit('generate')">
        Add previewed entries
      </button>
    </div>
  </article>
</template>
