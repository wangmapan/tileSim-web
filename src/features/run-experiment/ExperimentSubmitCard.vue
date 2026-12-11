<script setup>
import { LoaderCircle, Play } from "@lucide/vue";
import { useI18n } from "../../i18n";

defineProps({
  canRun: Boolean,
  submitting: Boolean,
  blocker: { type: String, default: "" },
  runStatus: { type: String, default: "" },
});
defineEmits(["submit"]);
const { t } = useI18n();
</script>

<template>
  <section class="run-submit-actions" :aria-label="t('运行操作')">
    <button
      type="button"
      class="button button--primary run-submit"
      :disabled="!canRun"
      aria-describedby="submit-readiness"
      @click="$emit('submit')"
    >
      <LoaderCircle v-if="submitting" class="spin" :size="17" /><Play v-else :size="17" />{{
        submitting ? t("正在运行") : t("运行 TileSim 模拟")
      }}
    </button>
    <div class="submit-feedback" role="status">
      <strong id="submit-readiness">{{ submitting ? runStatus : blocker || t("可以提交") }}</strong>
      <p v-if="!submitting && runStatus" class="run-progress">{{ runStatus }}</p>
    </div>
    <slot />
  </section>
</template>

<style scoped>
.run-submit-actions {
  position: sticky;
  z-index: 3;
  bottom: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 16px;
  padding: 12px max(72px, var(--space-panel)) 12px var(--space-panel);
  border-block-start: 1px solid var(--line-strong);
  background: var(--panel);
}
.submit-feedback {
  color: var(--ink-soft);
  overflow-wrap: anywhere;
  font-size: var(--text-sm);
}
.run-submit-actions :deep(.experiment-request-preview) {
  min-width: 0;
  margin: 0;
}
.run-submit-actions :deep(pre) {
  max-height: min(30vh, 300px);
}
.run-submit-actions :deep(details[open]) {
  grid-column: 1 / -1;
}
</style>
