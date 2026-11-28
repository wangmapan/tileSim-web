<script setup>
import { LoaderCircle, Play } from "@lucide/vue";
import { useI18n } from "../../i18n";

defineProps({
  canRun: Boolean,
  submitting: Boolean,
  runStatus: { type: String, default: "" },
});
defineEmits(["submit"]);
const { t } = useI18n();
const contractLabel = computed(() => {
  if (!props.bridgeAvailable) return t("等待本地服务");
  const value = String(props.surface.contractStatus || "");
  return (
    {
      supported: t("可执行"),
      legacy_compatibility: t("兼容模式"),
      contract_error: t("契约错误"),
    }[value] || value
  );
});
const inputLabel = computed(() => {
  if (props.mode === "controls") return t("受控参数");
  if (props.mode === "json") return t("JSON 输入");
  return props.tracePackage?.package_id || "—";
});
const designSpaceLabel = computed(() => {
  if (props.mode === "trace_package") return t("不合并");
  return props.designSpaceJson.trim() ? t("外部清单") : t("内置 S6");
});
</script>

<template>
  <div class="run-submit-actions" :aria-label="t('运行操作')">
    <button class="button button--primary run-submit" :disabled="!canRun" @click="$emit('submit')">
      <LoaderCircle v-if="submitting" class="spin" :size="17" /><Play v-else :size="17" />{{
        submitting ? t("正在运行") : t("运行 TileSim 模拟")
      }}
    </button>
    <p v-if="runStatus" class="run-progress" role="status">{{ runStatus }}</p>
  </div>
</template>
