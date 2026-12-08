<script setup>
defineProps({
  color: { type: String, required: true },
  accent: { type: String, default: '#0b0b0c' },
  seat: { type: Number, default: 1 },
  disabled: { type: Boolean, default: false },
})
</script>

<template>
  <svg
    viewBox="0 0 40 20"
    width="34"
    height="17"
    :style="{ opacity: disabled ? 0.35 : 1, flexShrink: 0, display: 'block' }"
  >
    <!-- Rear & Front Tires -->
    <rect x="3" y="1" width="6.5" height="4.2" rx="1" fill="#101011" stroke="#38383c" stroke-width="0.6" />
    <rect x="3" y="14.8" width="6.5" height="4.2" rx="1" fill="#101011" stroke="#38383c" stroke-width="0.6" />
    <rect x="27" y="1.4" width="6" height="3.8" rx="1" fill="#101011" stroke="#38383c" stroke-width="0.6" />
    <rect x="27" y="14.8" width="6" height="3.8" rx="1" fill="#101011" stroke="#38383c" stroke-width="0.6" />
    <!-- Rear Wing -->
    <rect x="0.8" y="3" width="2.6" height="14" rx="0.6" :fill="accent" :stroke="color" stroke-width="0.6" />
    <!-- Main Chassis & Sidepods -->
    <path
      d="M 4 7 L 14 5.2 L 24 6.2 L 35.5 8.8 L 35.5 11.2 L 24 13.8 L 14 14.8 L 4 13 Z"
      :fill="color"
      stroke="#0b0b0c"
      stroke-width="0.6"
    />
    <!-- Livery Stripe & Nose -->
    <path d="M 10 9.1 L 34 9.3 L 34 10.7 L 10 10.9 Z" :fill="accent" />
    <!-- Front Wing -->
    <rect x="35.2" y="2.2" width="3" height="15.6" rx="0.8" :fill="color" stroke="#0b0b0c" stroke-width="0.5" />
    <!-- Cockpit & T-cam (Yellow on Car #2, Black on Car #1) -->
    <ellipse cx="19" cy="10" rx="3.2" ry="1.8" fill="#0b0b0c" />
    <rect x="13" y="9" width="2" height="2" :fill="seat === 2 ? '#d9a441' : '#0b0b0c'" stroke="#eaeaeb" stroke-width="0.3" />
  </svg>
</template>
