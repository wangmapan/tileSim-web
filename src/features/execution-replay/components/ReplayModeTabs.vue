<script setup lang="ts">
import { replayModeDefinitions, type ReplayMode } from "../model/modes";

defineProps<{ modelValue: ReplayMode }>();
const emit = defineEmits<{ "update:modelValue": [mode: ReplayMode] }>();
function navigate(event: KeyboardEvent, index: number) {
  const count = replayModeDefinitions.length;
  const positions: Record<string, number> = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  };
  const next = positions[event.key];
  if (next === undefined) return;
  event.preventDefault();
  const button = event.currentTarget as HTMLButtonElement;
  button.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  emit("update:modelValue", replayModeDefinitions[next].key);
}
</script>

<template>
  <div role="tablist" class="replay-mode-tabs" aria-label="回放视图模式" data-help-anchor="replay-modes">
    <button
      v-for="(mode, index) in replayModeDefinitions"
      :key="mode.key"
      type="button"
      class="replay-mode-tabs__tab"
      :class="{ 'is-active': modelValue === mode.key }"
      :aria-selected="modelValue === mode.key"
      role="tab"
      :tabindex="modelValue === mode.key ? 0 : -1"
      :title="mode.description"
      @keydown="navigate($event, index)"
      @click="emit('update:modelValue', mode.key)"
    >
      <strong>{{ mode.label }}</strong>
    </button>
  </div>
</template>

<style scoped>
.replay-mode-tabs {
  display: flex;
  gap: 6px;
  padding: 8px 22px 0;
}

.replay-mode-tabs__tab {
  display: grid;
  gap: 3px;
  min-width: 0;
  padding: 10px 12px 11px;
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--muted);
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.replay-mode-tabs__tab strong {
  color: var(--ink-soft);
  font-size: var(--text-sm);
}

.replay-mode-tabs__tab small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
}

.replay-mode-tabs__tab:hover,
.replay-mode-tabs__tab:focus-visible,
.replay-mode-tabs__tab.is-active {
  border-color: var(--accent);
  color: var(--ink);
  background: transparent;
}

.replay-mode-tabs__tab.is-active {
  border-bottom: 2px solid var(--accent);
}

.replay-mode-tabs__tab.is-active strong {
  color: var(--accent);
}

@media (max-width: 720px) {
  .replay-mode-tabs {
    grid-template-columns: 1fr;
    padding-inline: 14px;
  }
  .replay-mode-tabs__tab {
    border-radius: var(--radius-control);
  }
}
</style>
