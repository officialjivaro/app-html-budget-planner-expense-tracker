<script setup>
import { reactive, ref } from 'vue'
import { fromMinorUnits } from '../lib/calculations.js'
import { clamp, formatCurrencyMinor, formatDate, formatPercent } from '../lib/format.js'

const props = defineProps({
  goals: { type: Array, required: true },
  currency: { type: String, required: true },
})

const emit = defineEmits(['add', 'update', 'contribute', 'delete'])

const formOpen = ref(false)
const editingId = ref(null)
const error = ref('')
const contribution = reactive({})
const form = reactive({
  name: '',
  target: '',
  current: '',
  targetDate: '',
  monthlyContribution: '',
})

function reset() {
  editingId.value = null
  form.name = ''
  form.target = ''
  form.current = ''
  form.targetDate = ''
  form.monthlyContribution = ''
  error.value = ''
}

function openNew() {
  reset()
  formOpen.value = true
}

function openEdit(goal) {
  editingId.value = goal.id
  form.name = goal.name
  form.target = fromMinorUnits(goal.targetMinor, props.currency)
  form.current = fromMinorUnits(goal.currentMinor, props.currency)
  form.targetDate = goal.targetDate || ''
  form.monthlyContribution = fromMinorUnits(goal.monthlyContributionMinor, props.currency)
  error.value = ''
  formOpen.value = true
}

function closeForm() {
  formOpen.value = false
  reset()
}

function submit() {
  error.value = ''
  if (!form.name.trim()) {
    error.value = 'Enter a goal name.'
    return
  }
  if (!(Number(form.target) > 0)) {
    error.value = 'Enter a target greater than zero.'
    return
  }
  if (Number(form.current) < 0 || Number(form.monthlyContribution) < 0) {
    error.value = 'Current savings and monthly contribution cannot be negative.'
    return
  }

  const payload = {
    ...form,
    name: form.name.trim(),
  }
  if (editingId.value) emit('update', editingId.value, payload)
  else emit('add', payload)
  closeForm()
}

function addContribution(goalId) {
  const value = Number(contribution[goalId])
  if (!(value > 0)) return
  emit('contribute', goalId, value)
  contribution[goalId] = ''
}
</script>

<template>
  <!-- Savings goals | Tracks longer-term targets outside monthly expense categories -->
  <article class="panel panel--padded planning-panel" aria-labelledby="goals-heading">
    <div class="panel__heading panel__heading--top">
      <div>
        <p class="eyebrow">Savings goals</p>
        <h2 id="goals-heading">Track progress toward future plans</h2>
        <p>Goals remain separate from spending categories so the amount already saved stays clear.</p>
      </div>
      <button class="button button--primary" type="button" @click="openNew">New savings goal</button>
    </div>

    <Transition name="slide-fade">
      <form v-if="formOpen" class="nested-form" novalidate @submit.prevent="submit">
        <div class="nested-form__heading">
          <h3>{{ editingId ? 'Edit savings goal' : 'Add savings goal' }}</h3>
          <button class="icon-button" type="button" aria-label="Close savings goal form" @click="closeForm">×</button>
        </div>
        <p v-if="error" class="inline-alert inline-alert--error" role="alert">{{ error }}</p>
        <div class="form-grid">
          <label class="field field--wide">
            <span>Goal name</span>
            <input v-model="form.name" type="text" maxlength="120" placeholder="Emergency fund, vacation, new car…" />
          </label>
          <label class="field">
            <span>Target ({{ props.currency }})</span>
            <input v-model="form.target" type="number" min="0" step="any" inputmode="decimal" />
          </label>
          <label class="field">
            <span>Already saved</span>
            <input v-model="form.current" type="number" min="0" step="any" inputmode="decimal" />
          </label>
          <label class="field">
            <span>Target date <small>Optional</small></span>
            <input v-model="form.targetDate" type="date" />
          </label>
          <label class="field">
            <span>Planned monthly contribution <small>Optional</small></span>
            <input v-model="form.monthlyContribution" type="number" min="0" step="any" inputmode="decimal" />
          </label>
        </div>
        <div class="form-actions">
          <button class="button button--secondary" type="button" @click="closeForm">Cancel</button>
          <button class="button button--primary" type="submit">{{ editingId ? 'Save changes' : 'Add goal' }}</button>
        </div>
      </form>
    </Transition>

    <div v-if="props.goals.length" class="goal-grid">
      <article v-for="goal in props.goals" :key="goal.id" class="goal-card" :class="{ 'is-complete': goal.complete }">
        <div class="goal-card__heading">
          <div>
            <strong>{{ goal.name }}</strong>
            <span v-if="goal.targetDate">Target {{ formatDate(goal.targetDate) }}</span>
            <span v-else>No target date</span>
          </div>
          <span class="goal-card__percent">{{ formatPercent(goal.progress, 0) }}</span>
        </div>
        <div class="progress-track progress-track--large">
          <span :style="{ width: `${clamp(goal.progress * 100, 0, 100)}%` }"></span>
        </div>
        <div class="goal-card__amounts">
          <span><small>Saved</small><strong>{{ formatCurrencyMinor(goal.currentMinor, props.currency) }}</strong></span>
          <span><small>Remaining</small><strong>{{ formatCurrencyMinor(goal.remainingMinor, props.currency) }}</strong></span>
          <span><small>Target</small><strong>{{ formatCurrencyMinor(goal.targetMinor, props.currency) }}</strong></span>
        </div>
        <p v-if="goal.complete" class="inline-alert inline-alert--success">Goal reached.</p>
        <p v-else-if="goal.targetDate && goal.remainingMonths" class="goal-card__suggestion">
          Suggested pace: <strong>{{ formatCurrencyMinor(goal.suggestedMonthlyMinor, props.currency) }} per month</strong>
          for {{ goal.remainingMonths }} {{ goal.remainingMonths === 1 ? 'month' : 'months' }}.
        </p>
        <p v-else-if="goal.targetDate && goal.remainingMonths === 0" class="inline-alert inline-alert--error">
          The target date has passed. Update the date or contribution plan.
        </p>
        <p v-else-if="goal.monthlyContributionMinor" class="goal-card__suggestion">
          Planned contribution: <strong>{{ formatCurrencyMinor(goal.monthlyContributionMinor, props.currency) }} per month</strong>.
        </p>

        <form class="contribution-form" @submit.prevent="addContribution(goal.id)">
          <label>
            <span class="sr-only">Contribution to {{ goal.name }}</span>
            <input v-model="contribution[goal.id]" type="number" min="0" step="any" inputmode="decimal" placeholder="Add contribution" />
          </label>
          <button class="button button--secondary" type="submit">Add</button>
        </form>
        <div class="row-actions row-actions--end">
          <button class="text-button" type="button" @click="openEdit(goal)">Edit</button>
          <button class="text-button text-button--danger" type="button" @click="emit('delete', goal.id)">Delete</button>
        </div>
      </article>
    </div>
    <div v-else class="empty-state">
      <strong>No savings goals yet.</strong>
      <p>Create a goal to track what is already saved and the pace needed to reach the target.</p>
    </div>
  </article>
</template>
