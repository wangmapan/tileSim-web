<script setup lang="ts">
import { computed } from "vue";
import type { ReportBundle } from "../../../contracts/report-model";
import { buildCoverage, type CoverageSection } from "../model";
import CoveragePanel from "./CoveragePanel.vue";

const props = defineProps<{ section: CoverageSection; bundle: ReportBundle }>();

const titles: Record<CoverageSection, string> = {
  run: "运行结果的数据完整度",
  metrics: "性能结果的数据完整度",
  validation: "结果边界的数据完整度",
  tail: "慢请求原因的数据完整度",
  execution_envelope: "执行记录的数据完整度",
};

const descriptions: Record<CoverageSection, string> = {
  run: "查看哪些结果已经提供，以及缺少信息会影响什么判断。",
  metrics: "查看哪些性能信息可以直接比较，以及哪些请求缺少足够样本。",
  validation: "查看结果可以支持到什么范围，以及仍需注意的限制。",
  tail: "查看慢请求原因的依据是否完整，以及哪些原因仍待确认。",
  execution_envelope: "查看执行记录是否足以还原本次运行的关键过程。",
};

const groups = computed(() => buildCoverage(props.bundle, props.section));
</script>

<template>
  <CoveragePanel
    v-if="groups.length"
    :title="titles[props.section]"
    :description="descriptions[props.section]"
    :groups="groups"
  />
</template>
