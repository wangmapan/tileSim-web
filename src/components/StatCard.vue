<script setup>
import InlineHelp from "./InlineHelp.vue";

defineProps({
  label: String,
  value: String,
  hint: String,
  hintInline: { type: Boolean, default: false },
  accent: { type: Boolean, default: false },
  tone: { type: String, default: "accent" },
});
</script>

<template>
  <article class="stat-card" :class="[{ 'stat-card--accent': accent }, `stat-card--${tone}`]">
    <p class="stat-card__label">
      <span>{{ label }}</span>
      <InlineHelp v-if="hint && !hintInline" :text="hint" />
    </p>
    <strong>{{ value }}</strong>
    <small v-if="hintInline && hint" class="stat-card__hint-inline">{{ hint }}</small>
  </article>
</template>
