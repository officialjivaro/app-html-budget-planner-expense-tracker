<script setup>
import { computed, ref, watch } from 'vue'
import { parseBackup } from '../lib/persistence.js'
import { formatDate } from '../lib/format.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  state: { type: Object, required: true },
  period: { type: String, required: true },
})

const emit = defineEmits([
  'close',
  'export-backup',
  'export-transactions',
  'export-categories',
  'restore',
  'undo-import',
  'clear-data',
])

const dialog = ref(null)
const fileInput = ref(null)
const restoreMode = ref('replace')
const pendingBackup = ref(null)
const pendingFilename = ref('')
const error = ref('')

watch(() => props.open, (open) => {
  if (open) {
    pendingBackup.value = null
    pendingFilename.value = ''
    restoreMode.value = 'replace'
    error.value = ''
    if (fileInput.value) fileInput.value.value = ''
    if (!dialog.value?.open) dialog.value?.showModal()
  } else if (dialog.value?.open) {
    dialog.value?.close()
  }
})

const backupSummary = computed(() => {
  if (!pendingBackup.value) return null
  return {
    months: Object.keys(pendingBackup.value.months).length,
    transactions: pendingBackup.value.transactions.length,
    recurringItems: pendingBackup.value.recurringItems.length,
    goals: pendingBackup.value.savingsGoals.length,
  }
})

function close() {
  emit('close')
}

async function chooseBackup(event) {
  const file = event.target.files?.[0]
  if (!file) return
  error.value = ''
  pendingBackup.value = null
  try {
    pendingBackup.value = parseBackup(await file.text())
    pendingFilename.value = file.name
  } catch (caught) {
    error.value = caught.message || 'The backup could not be read.'
  }
}

function applyRestore() {
  if (!pendingBackup.value) return
  emit('restore', {
    data: pendingBackup.value,
    mode: restoreMode.value,
    filename: pendingFilename.value,
  })
}
</script>

<template>
  <!-- Data manager | Exports, versioned restore, import undo, and local reset -->
  <dialog ref="dialog" class="dialog dialog--wide" @cancel.prevent="close" @close="close">
    <div class="dialog__content">
      <div class="dialog__heading">
        <div>
          <p class="eyebrow">Local data</p>
          <h2>Backup, export, and reset</h2>
          <p>The app stores its working data only in this browser unless you export a file yourself.</p>
        </div>
        <button class="icon-button" type="button" aria-label="Close data manager" @click="close">×</button>
      </div>

      <section class="data-section" aria-labelledby="export-heading">
        <div>
          <p class="eyebrow">Export</p>
          <h3 id="export-heading">Keep a portable copy</h3>
          <p>A JSON backup contains the entire app. CSV files contain readable records for the active month.</p>
        </div>
        <div class="data-action-grid">
          <button class="data-action" type="button" @click="emit('export-backup')">
            <strong>Full JSON backup</strong>
            <span>Months, budgets, transactions, recurring items, goals, and settings.</span>
          </button>
          <button class="data-action" type="button" @click="emit('export-transactions')">
            <strong>Transaction CSV</strong>
            <span>Income and expenses for {{ props.period }}.</span>
          </button>
          <button class="data-action" type="button" @click="emit('export-categories')">
            <strong>Category summary CSV</strong>
            <span>Plan, rollover, spending, and remaining totals for {{ props.period }}.</span>
          </button>
        </div>
      </section>

      <section class="data-section" aria-labelledby="restore-heading">
        <div>
          <p class="eyebrow">Restore</p>
          <h3 id="restore-heading">Load a JSON backup</h3>
          <p>Replace starts from the backup. Merge adds missing records without overwriting existing monthly plans.</p>
        </div>
        <label class="file-drop file-drop--small">
          <input ref="fileInput" type="file" accept="application/json,.json" @change="chooseBackup" />
          <strong>{{ pendingFilename || 'Choose a Budget Planner JSON backup' }}</strong>
          <span>Only backups exported by this app are accepted.</span>
        </label>
        <p v-if="error" class="inline-alert inline-alert--error" role="alert">{{ error }}</p>
        <div v-if="backupSummary" class="restore-preview">
          <span><strong>{{ backupSummary.months }}</strong> months</span>
          <span><strong>{{ backupSummary.transactions }}</strong> transactions</span>
          <span><strong>{{ backupSummary.recurringItems }}</strong> recurring items</span>
          <span><strong>{{ backupSummary.goals }}</strong> goals</span>
        </div>
        <div v-if="backupSummary" class="restore-actions">
          <fieldset class="segmented-field">
            <legend>Restore mode</legend>
            <label :class="{ 'is-selected': restoreMode === 'replace' }">
              <input v-model="restoreMode" type="radio" value="replace" /> Replace current data
            </label>
            <label :class="{ 'is-selected': restoreMode === 'merge' }">
              <input v-model="restoreMode" type="radio" value="merge" /> Merge missing records
            </label>
          </fieldset>
          <button class="button button--primary" type="button" @click="applyRestore">Apply restore</button>
        </div>
      </section>

      <section class="data-section data-section--danger" aria-labelledby="maintenance-heading">
        <div>
          <p class="eyebrow">Maintenance</p>
          <h3 id="maintenance-heading">Undo or clear local records</h3>
        </div>
        <div v-if="props.state.lastImport" class="last-import">
          <div>
            <strong>Last import</strong>
            <span>
              {{ props.state.lastImport.transactionIds.length }} transactions
              <template v-if="props.state.lastImport.filename"> from {{ props.state.lastImport.filename }}</template>
              <template v-if="props.state.lastImport.importedAt"> on {{ formatDate(props.state.lastImport.importedAt.slice(0, 10)) }}</template>
            </span>
          </div>
          <button class="button button--secondary" type="button" @click="emit('undo-import')">Remove last import</button>
        </div>
        <div class="clear-data-row">
          <div>
            <strong>Clear all browser data</strong>
            <span>This removes every month, transaction, recurring item, goal, and saved mapping.</span>
          </div>
          <button class="button button--danger" type="button" @click="emit('clear-data')">Clear all data</button>
        </div>
      </section>

      <div class="dialog__actions">
        <button class="button button--primary" type="button" @click="close">Done</button>
      </div>
    </div>
  </dialog>
</template>
