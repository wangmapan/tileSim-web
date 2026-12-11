<script setup lang="ts">
import { t } from "../../../i18n";
import { coverageLabel } from "../model/coverage";
import { formatReportedPicoseconds } from "../model/playback";
import type { ReplayDocument } from "../model/types";

defineProps<{
  document: ReplayDocument;
  runName?: string;
  evidenceCount: number;
  routeHeadline: string;
  error?: string | null;
  concise?: boolean;
}>();
</script>

<template>
  <details class="replay-summary" data-help-anchor="replay-overview">
    <summary>
      <strong>{{ runName || t("回放范围") }}</strong>
      <span v-if="!concise" class="replay-coverage-status" :data-status="document.coverage.status">
        {{ t(coverageLabel(document.coverage.status)) }} · {{ t("{count} 条回放记录", { count: evidenceCount }) }}
      </span>
      <span v-if="document.hasValidRange" class="replay-summary__time">
        {{ formatReportedPicoseconds(document.startPs) }} – {{ formatReportedPicoseconds(document.endPs) }}
      </span>
    </summary>
    <dl>
      <template v-if="document.runId"
        ><dt>运行 ID</dt>
        <dd>{{ document.runId }}</dd></template
      >
      <dt>来源模式</dt>
      <dd>{{ document.traceProvenance.sourceMode || t("未报告") }}</dd>
      <dt>校准级别</dt>
      <dd>{{ document.traceProvenance.calibrationLevel || t("未报告") }}</dd>
      <dt>声明范围</dt>
      <dd>{{ document.traceProvenance.allowedClaimScope || t("未报告") }}</dd>
      <dt v-if="!concise">路径</dt>
      <dd v-if="!concise">{{ routeHeadline }}</dd>
    </dl>
    <ul v-if="!concise && document.coverage.reasons.length">
      <li v-for="reason in document.coverage.reasons" :key="reason">{{ reason }}</li>
    </ul>
    <p v-if="error">{{ error }}</p>
  </details>
</template>

<style scoped>
.replay-summary {
  padding: 10px 22px;
  color: var(--muted);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}
.replay-summary summary {
  cursor: pointer;
}
.replay-summary strong {
  color: var(--ink);
}
.replay-summary summary span {
  margin-inline-start: 1em;
}
.replay-summary__time {
  font-variant-numeric: tabular-nums;
}
.replay-summary dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 4px 14px;
}
.replay-summary dd {
  margin: 0;
}
</style>
