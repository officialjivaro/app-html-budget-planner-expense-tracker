<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { parseCsv, guessCsvMapping, headersSignature } from '../lib/csv.js'
import { parseOfx } from '../lib/ofx.js'
import { dedupeImport, normalizeCsvRows, normalizeOfxRows } from '../lib/imports.js'
import { formatCurrencyMinor, formatDate } from '../lib/format.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
  activePeriod: { type: String, required: true },
  mappingProfiles: { type: Object, default: () => ({}) },
  existingTransactions: { type: Array, default: () => [] },
  importFingerprints: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['import', 'close'])
const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 50_000
const dialog = ref(null)
const fileInput = ref(null)
const fileData = ref(null)
const error = ref('')
const loading = ref(false)
const rememberMapping = ref(true)
const mapping = reactive({
  dateIndex: -1,
  descriptionIndex: -1,
  amountIndex: -1,
  debitIndex: -1,
  creditIndex: -1,
  categoryIndex: -1,
  typeIndex: -1,
  signMode: 'negative-expense',
  dateOrder: 'auto',
})

watch(() => props.open, (open) => {
  if (open) {
    reset()
    if (!dialog.value?.open) dialog.value?.showModal()
  } else if (dialog.value?.open) {
    dialog.value?.close()
  }
})

function reset() {
  fileData.value = null
  error.value = ''
  loading.value = false
  rememberMapping.value = true
  if (fileInput.value) fileInput.value.value = ''
  Object.assign(mapping, {
    dateIndex: -1,
    descriptionIndex: -1,
    amountIndex: -1,
    debitIndex: -1,
    creditIndex: -1,
    categoryIndex: -1,
    typeIndex: -1,
    signMode: 'negative-expense',
    dateOrder: 'auto',
  })
}

function close() {
  emit('close')
}

async function selectFile(event) {
  const file = event.target.files?.[0]
  if (!file) return
  loading.value = true
  error.value = ''

  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('Choose a file smaller than 10 MB.')
    const text = await file.text()
    const isOfx = /<OFX\b/i.test(text) || /^OFXHEADER:/im.test(text) || /<STMTTRN\b/i.test(text)
    if (isOfx) {
      const records = parseOfx(text)
      if (records.length > MAX_IMPORT_ROWS) throw new Error('This file contains more than 50,000 transactions. Split it into smaller files and try again.')
      fileData.value = {
        kind: 'ofx',
        filename: file.name,
        records,
      }
    } else {
      const parsed = parseCsv(text)
      const headers = parsed[0].map((header, index) => String(header || '').trim() || `Column ${index + 1}`)
      const rows = parsed.slice(1)
      if (!rows.length) throw new Error('The CSV contains headers but no transaction rows.')
      if (rows.length > MAX_IMPORT_ROWS) throw new Error('This CSV contains more than 50,000 rows. Split it into smaller files and try again.')
      const profileKey = headersSignature(headers)
      const guessed = guessCsvMapping(headers)
      const saved = props.mappingProfiles[profileKey]
      Object.assign(mapping, guessed, saved || {})
      fileData.value = {
        kind: 'csv',
        filename: file.name,
        headers,
        rows,
        profileKey,
      }
    }
  } catch (caught) {
    fileData.value = null
    error.value = caught.message || 'The selected file could not be read.'
  } finally {
    loading.value = false
  }
}

const normalized = computed(() => {
  if (!fileData.value) return { items: [], errors: [], skipped: [] }
  if (fileData.value.kind === 'ofx') {
    return normalizeOfxRows(fileData.value.records, {
      categories: props.categories,
      currency: props.currency,
    })
  }
  return normalizeCsvRows(fileData.value, mapping, {
    categories: props.categories,
    currency: props.currency,
    activePeriod: props.activePeriod,
  })
})

const deduped = computed(() => dedupeImport({
  transactions: props.existingTransactions,
  importFingerprints: props.importFingerprints,
}, normalized.value.items))

const categoryMap = computed(() => new Map(props.categories.map((category) => [category.id, category.name])))
const previewItems = computed(() => deduped.value.ready.slice(0, 8))
const canImport = computed(() => deduped.value.ready.length > 0 && !normalized.value.errors.length)

function commit() {
  if (!canImport.value) return
  emit('import', {
    items: deduped.value.ready,
    filename: fileData.value.filename,
    profileKey: fileData.value.kind === 'csv' && rememberMapping.value ? fileData.value.profileKey : '',
    mappingProfile: fileData.value.kind === 'csv' && rememberMapping.value ? { ...mapping } : null,
  })
}
</script>

<template>
  <!-- Import dialog | Local CSV and OFX/QFX mapping, preview, and deduplication -->
  <dialog ref="dialog" class="dialog dialog--wide" @cancel.prevent="close" @close="close">
    <form class="dialog__content" @submit.prevent="commit">
      <div class="dialog__heading">
        <div>
          <p class="eyebrow">Local file import</p>
          <h2>Import transactions</h2>
          <p>Your file is processed in this browser. It is not uploaded to a server.</p>
        </div>
        <button class="icon-button" type="button" aria-label="Close import dialog" @click="close">×</button>
      </div>

      <label class="file-drop" :class="{ 'is-loading': loading }">
        <input ref="fileInput" type="file" accept=".csv,.ofx,.qfx,text/csv,application/x-ofx" @change="selectFile" />
        <strong>{{ loading ? 'Reading file…' : fileData ? fileData.filename : 'Choose a CSV, OFX, or QFX file' }}</strong>
        <span>{{ fileData ? 'Choose another file to replace this preview.' : 'CSV files include a guided column mapper. OFX/QFX uses bank transaction fields automatically.' }}</span>
      </label>

      <p v-if="error" class="inline-alert inline-alert--error" role="alert">{{ error }}</p>

      <template v-if="fileData?.kind === 'csv'">
        <section class="import-section" aria-labelledby="mapping-heading">
          <div class="panel__heading">
            <div>
              <p class="eyebrow">Step 1</p>
              <h3 id="mapping-heading">Map the columns</h3>
              <p>Use either one Amount column or separate Debit and Credit columns.</p>
            </div>
          </div>

          <div class="form-grid form-grid--mapping">
            <label class="field">
              <span>Date</span>
              <select v-model.number="mapping.dateIndex">
                <option :value="-1">Use first day of active month</option>
                <option v-for="(header, index) in fileData.headers" :key="`date-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Description</span>
              <select v-model.number="mapping.descriptionIndex">
                <option :value="-1">Use “Imported transaction”</option>
                <option v-for="(header, index) in fileData.headers" :key="`description-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Single amount</span>
              <select v-model.number="mapping.amountIndex">
                <option :value="-1">Not used</option>
                <option v-for="(header, index) in fileData.headers" :key="`amount-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Debit / money out</span>
              <select v-model.number="mapping.debitIndex">
                <option :value="-1">Not used</option>
                <option v-for="(header, index) in fileData.headers" :key="`debit-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Credit / money in</span>
              <select v-model.number="mapping.creditIndex">
                <option :value="-1">Not used</option>
                <option v-for="(header, index) in fileData.headers" :key="`credit-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Category <small>Optional</small></span>
              <select v-model.number="mapping.categoryIndex">
                <option :value="-1">Use Uncategorized</option>
                <option v-for="(header, index) in fileData.headers" :key="`category-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Type <small>Optional</small></span>
              <select v-model.number="mapping.typeIndex">
                <option :value="-1">Infer from amount sign</option>
                <option v-for="(header, index) in fileData.headers" :key="`type-${index}`" :value="index">{{ header }}</option>
              </select>
            </label>
            <label class="field">
              <span>Date order</span>
              <select v-model="mapping.dateOrder">
                <option value="auto">Auto / month-day-year</option>
                <option value="mdy">Month-day-year</option>
                <option value="dmy">Day-month-year</option>
              </select>
            </label>
            <label v-if="mapping.amountIndex >= 0 && mapping.typeIndex < 0" class="field">
              <span>Amount sign meaning</span>
              <select v-model="mapping.signMode">
                <option value="negative-expense">Negative = expense; positive = income</option>
                <option value="positive-expense">Positive = expense; negative = income</option>
              </select>
            </label>
          </div>
          <label class="checkbox-field">
            <input v-model="rememberMapping" type="checkbox" /> Remember this mapping for files with the same headers
          </label>
        </section>
      </template>

      <section v-if="fileData" class="import-section" aria-labelledby="preview-heading">
        <div class="panel__heading">
          <div>
            <p class="eyebrow">{{ fileData.kind === 'csv' ? 'Step 2' : 'Preview' }}</p>
            <h3 id="preview-heading">Review before importing</h3>
            <p>
              {{ deduped.ready.length }} new {{ deduped.ready.length === 1 ? 'transaction' : 'transactions' }} ready,
              {{ deduped.duplicates.length }} {{ deduped.duplicates.length === 1 ? 'duplicate' : 'duplicates' }} skipped,
              and {{ normalized.skipped.length }} invalid {{ normalized.skipped.length === 1 ? 'row' : 'rows' }} skipped.
            </p>
          </div>
        </div>

        <p v-for="message in normalized.errors" :key="message" class="inline-alert inline-alert--error" role="alert">{{ message }}</p>

        <div v-if="previewItems.length" class="import-preview" role="table" aria-label="Import preview">
          <div class="import-preview__header" role="row">
            <span role="columnheader">Date</span>
            <span role="columnheader">Description</span>
            <span role="columnheader">Type</span>
            <span role="columnheader">Category</span>
            <span role="columnheader">Amount</span>
          </div>
          <div v-for="(item, index) in previewItems" :key="`${item.importFingerprint}-${index}`" class="import-preview__row" role="row">
            <span role="cell" data-label="Date">{{ formatDate(item.date) }}</span>
            <strong role="cell" data-label="Description">{{ item.description }}</strong>
            <span role="cell" data-label="Type" class="type-label" :class="`type-label--${item.type}`">{{ item.type }}</span>
            <span role="cell" data-label="Category">{{ item.type === 'expense' ? categoryMap.get(item.categoryId) || 'Uncategorized' : '—' }}</span>
            <strong role="cell" data-label="Amount">{{ formatCurrencyMinor(item.amountMinor, props.currency) }}</strong>
          </div>
        </div>

        <details v-if="normalized.skipped.length" class="details-box">
          <summary>Show skipped-row reasons</summary>
          <ul>
            <li v-for="item in normalized.skipped.slice(0, 20)" :key="`${item.row}-${item.reason}`">Row {{ item.row }}: {{ item.reason }}</li>
          </ul>
          <p v-if="normalized.skipped.length > 20">Only the first 20 skipped rows are shown.</p>
        </details>
      </section>

      <div class="dialog__actions">
        <button class="button button--secondary" type="button" @click="close">Cancel</button>
        <button class="button button--primary" type="submit" :disabled="!canImport">
          Import {{ deduped.ready.length || '' }} {{ deduped.ready.length === 1 ? 'transaction' : 'transactions' }}
        </button>
      </div>
    </form>
  </dialog>
</template>
