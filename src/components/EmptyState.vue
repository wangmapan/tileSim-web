<script setup>
import { FileQuestion } from "@lucide/vue";
import { useI18n } from "../i18n";
const { t } = useI18n();
defineProps({
  title: { type: String, default: "" },
  description: { type: String, default: "请先打开一次完整运行或导入对应报告。" },
  actionLabel: { type: String, default: "" },
  actionTo: { type: String, default: "" },
});
</script>

<template>
  <div class="empty-state">
    <FileQuestion :size="22" aria-hidden="true" />
    <strong>{{ t(title || "暂无数据") }}</strong>
    <p v-if="description">{{ t(description) }}</p>
    <a v-if="actionLabel && actionTo" class="button button--primary" :href="actionTo">
      {{ t(actionLabel) }}
    </a>
  </div>
</template>
