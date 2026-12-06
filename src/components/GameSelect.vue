<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'Select...' },
  ariaLabel: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const isOpen = ref(false)
const rootEl = ref(null)

const selectedOption = computed(
  () => props.options.find((o) => o.value === props.modelValue) || null,
)

function toggleOpen() {
  if (props.disabled) return
  isOpen.value = !isOpen.value
}

function chooseOption(val) {
  emit('update:modelValue', val)
  isOpen.value = false
}

function handleOutsidePointer(e) {
  if (isOpen.value && rootEl.value && !rootEl.value.contains(e.target)) {
    isOpen.value = false
  }
}

function handleKeydown(e) {
  if (e.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleOutsidePointer)
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', handleOutsidePointer)
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div ref="rootEl" class="game-select" :class="{ open: isOpen, compact, disabled }">
    <button
      type="button"
      class="game-select-trigger"
      :aria-label="ariaLabel || placeholder"
      :aria-expanded="isOpen"
      :disabled="disabled"
      @click.stop="toggleOpen"
    >
      <span class="game-select-value">
        <span
          v-if="selectedOption?.color"
          class="game-select-dot"
          :style="{ backgroundColor: selectedOption.color }"
        />
        <span class="game-select-label">{{ selectedOption?.label || placeholder }}</span>
        <span v-if="selectedOption?.badge" class="game-select-badge mono">
          {{ selectedOption.badge }}
        </span>
      </span>
      <i class="tiny game-select-arrow">expand_more</i>
    </button>

    <div v-if="isOpen" class="game-select-menu" role="listbox">
      <button
        v-for="opt in options"
        :key="String(opt.value)"
        type="button"
        role="option"
        class="game-select-option"
        :class="{ active: opt.value === modelValue }"
        :aria-selected="opt.value === modelValue"
        @click.stop="chooseOption(opt.value)"
      >
        <span class="game-select-opt-main">
          <span
            v-if="opt.color"
            class="game-select-dot"
            :style="{ backgroundColor: opt.color }"
          />
          <span class="game-select-opt-text">
            <span class="game-select-opt-label">{{ opt.label }}</span>
            <span v-if="opt.sublabel" class="game-select-opt-sub">{{ opt.sublabel }}</span>
          </span>
        </span>
        <span class="game-select-opt-right">
          <span v-if="opt.badge" class="game-select-badge mono">{{ opt.badge }}</span>
          <i v-if="opt.value === modelValue" class="tiny" style="color: var(--ctp-red);">check</i>
        </span>
      </button>
    </div>
  </div>
</template>
