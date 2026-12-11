<script setup lang="ts">
import { computed, useId } from "vue";
import type { RunListItem } from "../entities/dashboard/types";
import { useI18n } from "../i18n";

const props = defineProps<{ runId: string | null; failure?: RunListItem | null }>();
const emit = defineEmits<{ configure: [] }>();
const { t } = useI18n();
const headingId = useId();
const reason = computed(() => {
  const run = props.failure;
  if (!run) return "";
  // The Bridge may append the entire stderr summary to `error` on a nonzero exit.
  const error = run.error?.trim() || "";
  const stderr = run.stderr_summary?.trim();
  const message =
    run.cli_cause?.trim() || (stderr && error.endsWith(stderr) ? error.slice(0, -stderr.length).trim() : error);
  if (!message) return stderr ? t("请展开运行诊断查看错误输出。") : t("执行服务未提供错误详情。");
  const firstLine = message.split(/\r?\n/, 1)[0] || "";
  return firstLine.length > 180 || firstLine !== message ? `${firstLine.slice(0, 180)}…` : firstLine;
});
</script>

<template>
  <section
    class="panel overview-run-state"
    :class="{ 'overview-run-state--failed': failure }"
    :aria-labelledby="headingId"
  >
    <h2 :id="headingId">{{ t(failure ? "运行失败" : runId ? "此运行尚无报告" : "尚未载入运行报告") }}</h2>
    <template v-if="failure">
      <strong>{{ failure.failure_code || t("错误码未提供") }}</strong>
      <p>{{ reason }}</p>
      <details>
        <summary>{{ t("运行诊断") }}</summary>
        <dl>
          <dt>run_id</dt>
          <dd>{{ failure.run_id }}</dd>
          <template v-if="failure.exit_code != null"
            ><dt>exit_code</dt>
            <dd>{{ failure.exit_code }}</dd></template
          >
          <template v-if="failure.finished_at"
            ><dt>finished_at</dt>
            <dd>{{ failure.finished_at }}</dd></template
          >
          <template v-if="failure.cli_cause && failure.cli_cause !== reason"
            ><dt>cli_cause</dt>
            <dd>{{ failure.cli_cause }}</dd></template
          >
          <template v-if="failure.error && failure.error !== reason && failure.error !== failure.stderr_summary"
            ><dt>error</dt>
            <dd>{{ failure.error }}</dd></template
          >
          <template v-if="failure.stderr_summary"
            ><dt>stderr_summary</dt>
            <dd>{{ failure.stderr_summary }}</dd></template
          >
        </dl>
      </details>
    </template>
    <p v-else>{{ runId ? t("{runId} 没有可显示的报告。", { runId }) : t("打开已有运行或配置新实验以查看报告。") }}</p>
    <button type="button" class="button button--primary" @click="emit('configure')">
      {{ t(failure ? "返回实验配置并重试" : "配置新实验") }}
    </button>
  </section>
</template>

<style scoped>
.overview-run-state {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 20px;
  overflow-wrap: anywhere;
}
.overview-run-state--failed {
  border-inline-start: 3px solid var(--danger);
}
.overview-run-state h2,
.overview-run-state p,
.overview-run-state dd {
  margin: 0;
}
.overview-run-state summary,
.overview-run-state button {
  width: fit-content;
  cursor: pointer;
}
.overview-run-state dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 6px 16px;
  font: var(--text-sm)/1.5 var(--font-mono);
}
.overview-run-state dd {
  white-space: pre-wrap;
}
</style>
