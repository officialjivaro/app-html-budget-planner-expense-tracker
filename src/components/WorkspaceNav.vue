<script setup>
const props = defineProps({
  modelValue: {
    type: String,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue'])

const items = [
  { id: 'overview', label: 'Overview' },
  { id: 'budget', label: 'Budget' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'planning', label: 'Planning' },
  { id: 'reports', label: 'Reports' },
]
</script>

<template>
  <!-- Workspace navigation | Switches panels without changing the URL -->
  <nav class="workspace-nav" aria-label="Budget workspace">
    <button
      v-for="item in items"
      :key="item.id"
      class="workspace-nav__button"
      :class="{ 'is-active': props.modelValue === item.id }"
      type="button"
      :aria-current="props.modelValue === item.id ? 'page' : undefined"
      @click="emit('update:modelValue', item.id)"
    >
      {{ item.label }}
    </button>
  </nav>
</template>
