<script setup>
import { computed, ref } from 'vue'
import TransactionEditor from './TransactionEditor.vue'
import { formatCurrencyMinor, formatDate, formatPeriod } from '../lib/format.js'

const props = defineProps({
  transactions: { type: Array, required: true },
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
  period: { type: String, required: true },
  defaultDate: { type: String, required: true },
})

const emit = defineEmits(['add', 'update', 'duplicate', 'delete'])

const search = ref('')
const typeFilter = ref('all')
const categoryFilter = ref('all')
const sort = ref('date-desc')
const editorOpen = ref(false)
const editingId = ref(null)

const categoryMap = computed(() => new Map(props.categories.map((category) => [category.id, category])))
const referencedCategoryIds = computed(() => new Set(
  props.transactions
    .filter((transaction) => transaction.type === 'expense' && transaction.categoryId)
    .map((transaction) => transaction.categoryId),
))
const visibleCategories = computed(() => props.categories.filter((category) => (
  !category.archived || referencedCategoryIds.value.has(category.id)
)))
const editingTransaction = computed(() => props.transactions.find((transaction) => transaction.id === editingId.value) || null)

const filteredTransactions = computed(() => {
  const query = search.value.trim().toLowerCase()
  return props.transactions
    .filter((transaction) => !query || `${transaction.description} ${transaction.note}`.toLowerCase().includes(query))
    .filter((transaction) => typeFilter.value === 'all' || transaction.type === typeFilter.value)
    .filter((transaction) => (
      categoryFilter.value === 'all'
      || (transaction.type === 'expense' && transaction.categoryId === categoryFilter.value)
    ))
    .slice()
    .sort((a, b) => {
      if (sort.value === 'date-asc') return a.date.localeCompare(b.date)
      if (sort.value === 'amount-desc') return b.amountMinor - a.amountMinor
      if (sort.value === 'amount-asc') return a.amountMinor - b.amountMinor
      if (sort.value === 'description') return a.description.localeCompare(b.description)
      return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    })
})

function openNew() {
  editingId.value = null
  editorOpen.value = true
}

function openEdit(id) {
  editingId.value = id
  editorOpen.value = true
}

function closeEditor() {
  editorOpen.value = false
  editingId.value = null
}

function save(input) {
  if (editingId.value) emit('update', editingId.value, input)
  else emit('add', input)
  closeEditor()
}

defineExpose({ openNew })
</script>

<template>
  <!-- Transaction ledger | Searchable monthly income and expense history -->
  <section class="view-stack" aria-labelledby="transactions-heading">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Monthly ledger</p>
        <h2 id="transactions-heading">Transactions for {{ formatPeriod(props.period) }}</h2>
        <p>Record individual expenses and income. Category totals and reports update automatically.</p>
      </div>
      <button class="button button--primary" type="button" @click="openNew">Add transaction</button>
    </div>

    <Transition name="slide-fade">
      <div v-if="editorOpen" class="panel panel--padded">
        <TransactionEditor
          :transaction="editingTransaction"
          :categories="visibleCategories"
          :currency="props.currency"
          :period="props.period"
          :default-date="props.defaultDate"
          @save="save"
          @cancel="closeEditor"
        />
      </div>
    </Transition>

    <div class="panel panel--padded ledger-controls">
      <label class="field field--search">
        <span>Search</span>
        <input v-model="search" type="search" placeholder="Description or note" />
      </label>
      <label class="field field--compact">
        <span>Type</span>
        <select v-model="typeFilter">
          <option value="all">All types</option>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
        </select>
      </label>
      <label class="field field--compact">
        <span>Category</span>
        <select v-model="categoryFilter">
          <option value="all">All categories</option>
          <option v-for="category in visibleCategories" :key="category.id" :value="category.id">
            {{ category.name }}{{ category.archived ? ' (archived)' : '' }}
          </option>
        </select>
      </label>
      <label class="field field--compact">
        <span>Sort</span>
        <select v-model="sort">
          <option value="date-desc">Newest first</option>
          <option value="date-asc">Oldest first</option>
          <option value="amount-desc">Largest amount</option>
          <option value="amount-asc">Smallest amount</option>
          <option value="description">Description</option>
        </select>
      </label>
    </div>

    <div v-if="filteredTransactions.length" class="panel transaction-table" role="table" aria-label="Transactions">
      <div class="transaction-table__header" role="row">
        <span role="columnheader">Date</span>
        <span role="columnheader">Description</span>
        <span role="columnheader">Category</span>
        <span role="columnheader">Amount</span>
        <span role="columnheader">Actions</span>
      </div>

      <div v-for="transaction in filteredTransactions" :key="transaction.id" class="transaction-row" role="row">
        <span role="cell" data-label="Date">{{ formatDate(transaction.date) }}</span>
        <span class="transaction-row__description" role="cell" data-label="Description">
          <strong>{{ transaction.description }}</strong>
          <small v-if="transaction.note">{{ transaction.note }}</small>
          <small v-if="transaction.recurringKey">Recurring entry</small>
          <small v-else-if="transaction.importBatchId">Imported entry</small>
        </span>
        <span role="cell" data-label="Category">
          <template v-if="transaction.type === 'expense'">
            <i class="category-dot" :style="{ backgroundColor: categoryMap.get(transaction.categoryId)?.color || '#7b8490' }" aria-hidden="true"></i>
            {{ categoryMap.get(transaction.categoryId)?.name || 'Uncategorized' }}{{ categoryMap.get(transaction.categoryId)?.archived ? ' (archived)' : '' }}
          </template>
          <span v-else class="type-label type-label--income">Income</span>
        </span>
        <strong :class="transaction.type === 'income' ? 'amount-positive' : ''" role="cell" data-label="Amount">
          {{ transaction.type === 'income' ? '+' : '−' }}{{ formatCurrencyMinor(transaction.amountMinor, props.currency) }}
        </strong>
        <div class="row-actions" role="cell" data-label="Actions">
          <button class="text-button" type="button" @click="openEdit(transaction.id)">Edit</button>
          <button class="text-button" type="button" @click="emit('duplicate', transaction.id)">Duplicate</button>
          <button class="text-button text-button--danger" type="button" @click="emit('delete', transaction.id)">Delete</button>
        </div>
      </div>
    </div>

    <div v-else class="panel panel--padded empty-state empty-state--large">
      <strong>{{ props.transactions.length ? 'No transactions match these filters.' : 'This month has no transactions yet.' }}</strong>
      <p>{{ props.transactions.length ? 'Clear or change the search and filters to see more entries.' : 'Add income and expense entries to compare your plan with actual spending.' }}</p>
      <button v-if="!props.transactions.length" class="button button--primary" type="button" @click="openNew">Add the first transaction</button>
    </div>
  </section>
</template>
