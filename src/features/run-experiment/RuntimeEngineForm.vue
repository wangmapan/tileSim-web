<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "../../i18n";
import InlineHelp from "../../components/InlineHelp.vue";
import SelectMenu from "../../components/SelectMenu.vue";
import {
  dynamicEngineIssue,
  enableDynamicRequests,
  engineModeOf,
  RUN_ENGINE_PROFILES,
  switchToReplayRequests,
  type RunEngine,
  type RunEngineMode,
} from "./runtime-engine";
import { parseJsonDocument, patchJsonDocument, type JsonObject } from "./structured-input";

const props = defineProps<{ modelValue: string; fieldPath?: string }>();
const emit = defineEmits<{ (event: "update:modelValue", value: string): void }>();
const { t } = useI18n();

const FEATURE_LABELS: Readonly<Record<string, string>> = {
  continuous_batching: "连续批处理",
  prefix_aware_scheduling: "前缀感知调度",
  inflight_batching: "在途批处理",
  paged_kv_cache: "分页 KV 缓存",
  capacity_aware_scheduling: "容量感知调度",
};

const error = ref("");
const parsed = computed(() => parseJsonDocument(props.modelValue, "Runtime trace"));
const documentValue = computed(() => (parsed.value.ok ? parsed.value.value : null));
const mode = computed(() => (documentValue.value ? engineModeOf(documentValue.value) : "generic"));
const dynamicIssue = computed(() =>
  mode.value === "dynamic" && documentValue.value ? dynamicEngineIssue(documentValue.value) : null,
);
const engine = computed(() => documentValue.value?.engine_type as RunEngine | undefined);
const selectedEngine = ref<RunEngine>("vllm");
const modeOptions = computed(() => [
  { value: "generic", label: t("通用运行时（旧默认）") },
  { value: "dynamic", label: t("版本化引擎动态请求") },
  { value: "replay", label: t("已观测阶段回放（保留顺序）") },
]);
const profileOptions = computed(() =>
  (Object.entries(RUN_ENGINE_PROFILES) as [RunEngine, (typeof RUN_ENGINE_PROFILES)[RunEngine]][]).map(
    ([key, profile]) => ({ value: key, label: `${key} · ${profile.version}` }),
  ),
);
const availableFeatures = computed<readonly string[]>(() =>
  engine.value && engine.value in RUN_ENGINE_PROFILES ? RUN_ENGINE_PROFILES[engine.value].features : [],
);

function featureLabel(feature: string): string {
  return t(FEATURE_LABELS[feature] ?? feature);
}

function chooseMode(next: RunEngineMode) {
  if (!documentValue.value) return;
  const rows = Array.isArray(documentValue.value.requests) ? (documentValue.value.requests as JsonObject[]) : [];
  const allReplay =
    rows.length > 0 &&
    rows.every((row) => row.phase === undefined || row.phase === "prefill" || row.phase === "decode");
  const updated = patchJsonDocument(props.modelValue, "Runtime trace", (draft) => {
    if (next === "dynamic") {
      enableDynamicRequests(draft, selectedEngine.value);
      for (const value of Array.isArray(draft.requests) ? draft.requests : []) {
        if (!value || typeof value !== "object" || Array.isArray(value)) continue;
        const row = value as JsonObject;
        row.phase = "request";
        if (!(Number(row.prompt_tokens) > 0)) row.prompt_tokens = 1;
        if (!(Number(row.decode_tokens) > 0)) row.decode_tokens = 1;
      }
    } else if (!allReplay) {
      const phase = rows.find((row) => row.phase === "prefill" || row.phase === "decode")?.phase;
      switchToReplayRequests(draft, phase === "prefill" ? "prefill" : "decode");
    }
    if (next === "generic") {
      delete draft.engine_type;
      delete draft.engine_semantic_version;
      delete draft.requested_features;
    } else {
      const chosen =
        engine.value && engine.value in RUN_ENGINE_PROFILES ? (engine.value as RunEngine) : selectedEngine.value;
      draft.engine_type = chosen;
      draft.engine_semantic_version = RUN_ENGINE_PROFILES[chosen].version;
      if (!Array.isArray(draft.requested_features)) draft.requested_features = [];
    }
  });
  // Keep the explicit engine selection as a draft, but derive any input error
  // from the current document so correcting a field clears its old message.
  error.value =
    next !== "dynamic" && !allReplay ? t("已将动态请求切换为阶段回放，请继续检查每行的 Prefill 或 Decode 阶段。") : "";
  emit("update:modelValue", updated);
}

function chooseEngine(event: Event) {
  selectedEngine.value = (event.target as HTMLSelectElement).value as RunEngine;
  if (mode.value !== "generic") {
    emit(
      "update:modelValue",
      patchJsonDocument(props.modelValue, "Runtime trace", (draft) => {
        draft.engine_type = selectedEngine.value;
        draft.engine_semantic_version = RUN_ENGINE_PROFILES[selectedEngine.value].version;
        draft.requested_features = [];
      }),
    );
  }
}

function toggleFeature(feature: string, checked: boolean) {
  emit(
    "update:modelValue",
    patchJsonDocument(props.modelValue, "Runtime trace", (draft) => {
      const current = Array.isArray(draft.requested_features) ? (draft.requested_features as string[]) : [];
      draft.requested_features = checked
        ? [...new Set([...current, feature])]
        : current.filter((item) => item !== feature);
    }),
  );
}
</script>

<template>
  <section class="structured-block structured-block--engine" :aria-label="t('推理引擎语义模型')">
    <header class="structured-block__header">
      <strong>{{ t("推理引擎语义模型") }}</strong>
    </header>
    <p v-if="!parsed.ok" role="alert">{{ parsed.error }}</p>
    <template v-else>
      <label
        ><span
          >{{ t("运行语义")
          }}<InlineHelp
            :text="
              mode === 'generic'
                ? t('batch_scheduler 控制通用运行时；缺省为 decode_priority。')
                : mode === 'dynamic'
                  ? t(
                      '由所选画像调度；policy.batch_scheduler 不覆盖画像。先填写正数容量、请求 token、足额 KV 与 TP/参与设备。',
                    )
                  : t('回放按观测记录顺序，不会重新执行引擎调度；请勿将合成记录标作真实观测。')
            "
        /></span>
        <SelectMenu
          data-engine-mode
          :model-value="mode"
          :options="modeOptions"
          @change="chooseMode(($event.target as HTMLSelectElement).value as RunEngineMode)"
        />
      </label>
      <label
        ><span>{{ t("引擎画像") }}<InlineHelp :text="t('当前画像尚未开放完整放置与 handoff。')" /></span>
        <SelectMenu
          data-engine-profile
          :model-value="mode === 'generic' ? selectedEngine : engine"
          :options="profileOptions"
          @change="chooseEngine"
        />
      </label>
      <template v-if="mode !== 'generic'">
        <label v-for="feature in availableFeatures" :key="feature">
          <input
            type="checkbox"
            :checked="(documentValue?.requested_features as string[] | undefined)?.includes(feature)"
            @change="toggleFeature(feature, ($event.target as HTMLInputElement).checked)"
          />
          {{ featureLabel(feature) }}
        </label>
      </template>
      <p v-if="mode === 'dynamic'" class="structured-note">
        {{ t("单步 token 预算请在进阶运行策略中设置 policy.max_batch_tokens；省略或 0 表示关闭预算。") }}
      </p>
      <p v-if="error || dynamicIssue || fieldPath?.startsWith('/custom_inputs/runtime_trace/engine_')" role="alert">
        {{ error || (dynamicIssue ? `${dynamicIssue.path}: ${dynamicIssue.message}` : fieldPath) }}
      </p>
    </template>
  </section>
</template>
