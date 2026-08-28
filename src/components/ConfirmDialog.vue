<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: 'Confirm action' },
  message: { type: String, default: '' },
  confirmLabel: { type: String, default: 'Confirm' },
  danger: { type: Boolean, default: false },
})

const emit = defineEmits(['confirm', 'cancel'])
const dialog = ref(null)

watch(() => props.open, (open) => {
  if (open && !dialog.value?.open) dialog.value?.showModal()
  if (!open && dialog.value?.open) dialog.value?.close()
})

function cancel() {
  emit('cancel')
}
</script>

<template>
  <!-- Confirmation dialog | Protects destructive or replacing actions -->
  <dialog ref="dialog" class="dialog dialog--small" @cancel.prevent="cancel" @close="cancel">
    <form method="dialog" class="dialog__content" @submit.prevent="emit('confirm')">
      <div class="dialog__heading">
        <div>
          <p class="eyebrow">Please confirm</p>
          <h2>{{ props.title }}</h2>
        </div>
        <button class="icon-button" type="button" aria-label="Close confirmation" @click="cancel">×</button>
      </div>
      <p class="dialog__message">{{ props.message }}</p>
      <div class="dialog__actions">
        <button class="button button--secondary" type="button" @click="cancel">Cancel</button>
        <button class="button" :class="props.danger ? 'button--danger' : 'button--primary'" type="submit">
          {{ props.confirmLabel }}
        </button>
      </div>
    </form>
  </dialog>
</template>
