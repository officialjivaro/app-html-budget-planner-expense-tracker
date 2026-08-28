<script setup>
import { reactive, ref, watch } from 'vue'
import { CATEGORY_COLORS, makeId } from '../lib/model.js'
import { fromMinorUnits, toMinorUnits } from '../lib/calculations.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  categories: { type: Array, required: true },
  currency: { type: String, required: true },
})

const emit = defineEmits(['save', 'close'])
const dialog = ref(null)
const draft = reactive([])
const error = ref('')
const COLOR_LABELS = {
  '#c9874a': 'Copper',
  '#d5a348': 'Gold',
  '#c96b61': 'Coral',
  '#5e8067': 'Sage',
  '#5f7384': 'Slate',
  '#8b6f91': 'Plum',
  '#7b8490': 'Gray',
  '#a76b33': 'Deep copper',
  '#697b5e': 'Moss',
  '#4f6d7a': 'Blue slate',
  '#8a6259': 'Rose gray',
}

function loadDraft() {
  draft.splice(0, draft.length, ...props.categories.map((category) => ({ ...category })))
  error.value = ''
}

watch(() => props.open, (open) => {
  if (open) {
    loadDraft()
    if (!dialog.value?.open) dialog.value?.showModal()
  } else if (dialog.value?.open) {
    dialog.value?.close()
  }
})

function close() {
  emit('close')
}

function addCategory() {
  draft.push({
    id: makeId('cat'),
    name: 'New category',
    color: CATEGORY_COLORS[draft.length % CATEGORY_COLORS.length],
    archived: false,
    order: draft.length,
    rolloverMode: 'positive',
    rolloverCapMinor: 0,
    sinkingTargetMinor: 0,
  })
}

function move(index, delta) {
  const target = index + delta
  if (target < 0 || target >= draft.length) return
  const [item] = draft.splice(index, 1)
  draft.splice(target, 0, item)
}

function updateMoney(category, field, value) {
  category[field] = Math.max(0, toMinorUnits(value, props.currency))
}

function save() {
  error.value = ''
  const names = draft.map((category) => category.name.trim().toLowerCase())
  if (names.some((name) => !name)) {
    error.value = 'Every category needs a name.'
    return
  }
  if (new Set(names).size !== names.length) {
    error.value = 'Category names must be unique.'
    return
  }

  emit('save', draft.map((category, order) => ({
    ...category,
    name: category.id === 'cat-uncategorized' ? 'Uncategorized' : category.name.trim(),
    archived: category.id === 'cat-uncategorized' ? false : category.archived,
    order,
  })))
}
</script>

<template>
  <!-- Category manager | Names, colors, order, rollover, and sinking targets -->
  <dialog ref="dialog" class="dialog dialog--wide" @cancel.prevent="close" @close="close">
    <form class="dialog__content" novalidate @submit.prevent="save">
      <div class="dialog__heading">
        <div>
          <p class="eyebrow">Budget structure</p>
          <h2>Manage categories</h2>
          <p>Archive categories instead of deleting them so older transactions remain understandable.</p>
        </div>
        <button class="icon-button" type="button" aria-label="Close category manager" @click="close">×</button>
      </div>

      <p v-if="error" class="inline-alert inline-alert--error" role="alert">{{ error }}</p>

      <div class="category-manager">
        <article v-for="(category, index) in draft" :key="category.id" class="category-editor" :class="{ 'is-archived': category.archived }">
          <div class="category-editor__identity">
            <span class="category-editor__swatch" :style="{ backgroundColor: category.color }" aria-hidden="true"></span>
            <label class="field">
              <span>Name</span>
              <input v-model="category.name" type="text" maxlength="60" :disabled="category.id === 'cat-uncategorized'" />
            </label>
            <label class="field field--color">
              <span>Color</span>
              <select v-model="category.color" aria-label="Category color">
                <option v-for="color in CATEGORY_COLORS" :key="color" :value="color">{{ COLOR_LABELS[color] || color }}</option>
              </select>
            </label>
          </div>

          <div class="category-editor__settings">
            <label class="field">
              <span>Rollover</span>
              <select v-model="category.rolloverMode">
                <option value="none">Do not carry balances</option>
                <option value="positive">Carry positive balances</option>
                <option value="all">Carry positive and negative balances</option>
              </select>
            </label>
            <label class="field">
              <span>Positive rollover cap <small>0 = no cap</small></span>
              <input
                type="number"
                min="0"
                step="any"
                :value="fromMinorUnits(category.rolloverCapMinor, props.currency)"
                @change="updateMoney(category, 'rolloverCapMinor', $event.target.value)"
              />
            </label>
            <label class="field">
              <span>Sinking target <small>Optional</small></span>
              <input
                type="number"
                min="0"
                step="any"
                :value="fromMinorUnits(category.sinkingTargetMinor, props.currency)"
                @change="updateMoney(category, 'sinkingTargetMinor', $event.target.value)"
              />
            </label>
          </div>

          <div class="category-editor__actions">
            <button class="icon-button" type="button" :disabled="index === 0" :aria-label="`Move ${category.name} up`" @click="move(index, -1)">↑</button>
            <button class="icon-button" type="button" :disabled="index === draft.length - 1" :aria-label="`Move ${category.name} down`" @click="move(index, 1)">↓</button>
            <label v-if="category.id !== 'cat-uncategorized'" class="checkbox-field">
              <input v-model="category.archived" type="checkbox" /> Archived
            </label>
            <span v-else class="locked-label">Required fallback</span>
          </div>
        </article>
      </div>

      <div class="dialog__actions dialog__actions--spread">
        <button class="button button--secondary" type="button" @click="addCategory">Add category</button>
        <span>
          <button class="button button--secondary" type="button" @click="close">Cancel</button>
          <button class="button button--primary" type="submit">Save categories</button>
        </span>
      </div>
    </form>
  </dialog>
</template>
