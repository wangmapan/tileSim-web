<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";

export type SelectMenuOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    options: readonly SelectMenuOption[];
    disabled?: boolean;
  }>(),
  { modelValue: "", disabled: false },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
  change: [event: Event];
}>();

defineOptions({ inheritAttrs: false });

const root = ref<HTMLElement | null>(null);
const triggerEl = ref<HTMLButtonElement | null>(null);
const selectEl = ref<HTMLSelectElement | null>(null);
const open = ref(false);
const activeIndex = ref(0);
const placement = ref({ top: 0, left: 0, width: 0, origin: "50% 0" });

const selected = computed(() => props.options.find((option) => option.value === props.modelValue));
const listId = `select-menu-${Math.random().toString(36).slice(2, 8)}`;

function place() {
  const rect = triggerEl.value?.getBoundingClientRect();
  if (!rect) return;
  const spaceBelow = window.innerHeight - rect.bottom;
  const upward = spaceBelow < 220 && rect.top > spaceBelow;
  placement.value = {
    top: upward ? Math.max(8, rect.top - 220) : rect.bottom + 6,
    left: rect.left,
    width: rect.width,
    origin: upward ? "50% 100%" : "50% 0",
  };
}

function openMenu() {
  if (props.disabled || selectEl.value?.disabled) return;
  const current = props.options.findIndex((option) => option.value === props.modelValue && !option.disabled);
  activeIndex.value =
    current >= 0
      ? current
      : Math.max(
          0,
          props.options.findIndex((option) => !option.disabled),
        );
  place();
  open.value = true;
}

function closeMenu() {
  open.value = false;
}

function emitValue(value: string) {
  emit("update:modelValue", value);
  emit("change", { target: { value } } as unknown as Event);
}

function choose(option: SelectMenuOption) {
  if (option.disabled) return;
  emitValue(option.value);
  closeMenu();
  void nextTick(() => triggerEl.value?.focus());
}

let fromPointer = false;

function toggleMenu() {
  if (open.value) closeMenu();
  else openMenu();
}

function onPointerDown(event: PointerEvent) {
  if (props.disabled || selectEl.value?.disabled) return;
  event.preventDefault();
  event.stopPropagation();
  fromPointer = true;
  toggleMenu();
}

function onClick() {
  if (fromPointer) {
    fromPointer = false;
    return;
  }
  if (props.disabled || selectEl.value?.disabled) return;
  toggleMenu();
}

function onNativeChange(event: Event) {
  emit("update:modelValue", (event.target as HTMLSelectElement).value);
  emit("change", event);
}

function move(step: number) {
  if (!props.options.length) return;
  let index = activeIndex.value;
  for (let count = 0; count < props.options.length; count += 1) {
    index = (index + step + props.options.length) % props.options.length;
    if (!props.options[index]?.disabled) {
      activeIndex.value = index;
      return;
    }
  }
}

function onKeydown(event: KeyboardEvent) {
  if (props.disabled || selectEl.value?.disabled) return;
  if (!open.value && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
    event.preventDefault();
    openMenu();
    return;
  }
  if (!open.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu();
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    move(1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    move(-1);
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    const option = props.options[activeIndex.value];
    if (option) choose(option);
  }
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!open.value || root.value?.contains(event.target as Node)) return;
  closeMenu();
}

watch(open, (isOpen) => {
  if (!isOpen) return;
  place();
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
});

watch(open, (isOpen, wasOpen) => {
  if (isOpen || !wasOpen) return;
  window.removeEventListener("scroll", place, true);
  window.removeEventListener("resize", place);
});

document.addEventListener("pointerdown", onDocumentPointerDown);
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  window.removeEventListener("scroll", place, true);
  window.removeEventListener("resize", place);
});
</script>

<template>
  <div ref="root" class="select-menu">
    <button
      ref="triggerEl"
      type="button"
      class="select-menu__trigger"
      :disabled="disabled"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      @pointerdown="onPointerDown"
      @click="onClick"
      @keydown="onKeydown"
    >
      <span class="select-menu__value" :class="{ 'is-placeholder': !selected }">{{ selected?.label || "未选择" }}</span>
      <svg class="select-menu__chevron" viewBox="0 0 12 8" aria-hidden="true">
        <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>
    <select
      ref="selectEl"
      v-bind="$attrs"
      class="select-menu__native"
      tabindex="-1"
      aria-hidden="true"
      :value="modelValue"
      :disabled="disabled"
      @change="onNativeChange"
    >
      <option v-for="option in options" :key="option.value" :value="option.value" :disabled="option.disabled">
        {{ option.label }}
      </option>
    </select>
    <Transition name="menu-pop">
      <div
        v-if="open"
        :id="listId"
        class="select-menu__list"
        role="listbox"
        :style="{
          top: `${placement.top}px`,
          left: `${placement.left}px`,
          width: `${placement.width}px`,
          transformOrigin: placement.origin,
        }"
      >
        <button
          v-for="(option, index) in options"
          :key="option.value"
          type="button"
          class="select-menu__option"
          role="option"
          :disabled="option.disabled"
          :aria-selected="option.value === modelValue"
          :class="{ 'is-active': index === activeIndex }"
          @pointerdown.prevent.stop="choose(option)"
        >
          <span>{{ option.label }}</span>
          <i v-if="option.value === modelValue" class="select-menu__mark" aria-hidden="true" />
        </button>
      </div>
    </Transition>
  </div>
</template>

<style>
.select-menu {
  position: relative;
  width: 100%;
  min-width: 0;
}
.select-menu__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 38px;
  padding: 7px 8px 7px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control, 6px);
  color: var(--ink);
  background: var(--control-bg);
  font: inherit;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px transparent;
  transition:
    border-color 180ms var(--ease-emphasized, ease),
    background-color 180ms ease,
    box-shadow 180ms var(--ease-emphasized, ease);
}
.select-menu__trigger:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--ink) 18%, var(--line));
  background: var(--control-bg);
}
.select-menu__trigger:focus-visible,
.select-menu__trigger[aria-expanded="true"] {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
}
.select-menu__trigger:disabled {
  cursor: not-allowed;
  opacity: 0.62;
}
.select-menu__value {
  display: block;
  width: 0;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: normal;
  overflow-wrap: anywhere;
}
.select-menu__value.is-placeholder {
  color: var(--muted);
}
.select-menu__chevron {
  width: 12px;
  height: 8px;
  flex: none;
  color: var(--muted);
  transition-property: transform !important;
  transition-duration: 320ms !important;
  transition-timing-function: cubic-bezier(0.16, 1, 0.3, 1) !important;
}
.request-table .select-menu__trigger,
.operator-field .select-menu__trigger,
.operator-authoring .select-menu__trigger {
  min-height: 32px;
  padding: 4px 8px;
  font-size: 12px;
}
.request-table .select-menu__value {
  white-space: nowrap;
  overflow-wrap: normal;
}
.select-menu__trigger[aria-expanded="true"] .select-menu__chevron {
  transform: rotate(180deg);
}
.select-menu__native {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
  pointer-events: none;
}
.select-menu__list {
  position: fixed;
  z-index: 80;
  max-height: 280px;
  overflow: auto;
  margin: 0;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel, #fff);
  box-shadow: var(--shadow-overlay, 0 16px 40px rgba(16, 30, 42, 0.14));
  transform-origin: top center;
  animation-name: select-menu-in !important;
  animation-duration: 320ms !important;
  animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1) !important;
  animation-fill-mode: both !important;
}
.select-menu__list.menu-pop-leave-active {
  animation-name: select-menu-out !important;
  animation-duration: 200ms !important;
}
@keyframes select-menu-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes select-menu-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: translateY(-6px);
  }
}
.select-menu__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 34px;
  padding: 7px 10px;
  border: 0;
  border-radius: 5px;
  color: var(--ink);
  background: transparent;
  font: inherit;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}
.select-menu__option > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.select-menu__option:hover:not(:disabled),
.select-menu__option.is-active:not(:disabled) {
  color: var(--ink);
  background: color-mix(in srgb, var(--accent-soft) 70%, transparent);
}
.select-menu__option[aria-selected="true"] {
  color: var(--accent-ink);
  font-weight: 650;
  background: var(--accent-soft);
}
.select-menu__mark {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--accent);
}
.select-menu__option:disabled {
  color: var(--muted);
  cursor: not-allowed;
  background: transparent;
}
</style>
