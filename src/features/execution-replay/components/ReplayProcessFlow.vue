<script setup lang="ts">
import { computed } from "vue";
import type { RunInputs } from "../../../contracts/report-model";
import type { ReplayDocument } from "../model/types";

const props = defineProps<{ document: ReplayDocument; inputs: RunInputs }>();

const runtime = computed(() => props.inputs.runtime_trace);
const request = computed(() => runtime.value?.requests?.[0] || null);
const dense = computed(() => {
  const value = runtime.value?.dense_execution;
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
});
const layers = computed(() => {
  const value = Number(dense.value.layers);
  return Number.isInteger(value) && value > 0 ? value : null;
});
const decodeTokens = computed(() => {
  const value = Number(request.value?.decode_tokens);
  return Number.isInteger(value) && value > 0 ? value : 1;
});
const modelLabel = computed(() => String(dense.value.model_id || request.value?.model_id || "当前模型"));
const reported = computed(() => props.document.hasValidRange || props.document.events.length > 0);
const requestComplete = computed(() => props.document.events.some((event) => event.kind === "request_metric"));
const steps = computed(() => [
  {
    key: "prefill",
    title: "Prefill",
    subtitle: "提示词进入模型",
    detail: `Embedding → Transformer block × ${layers.value || "?"} → Final norm / logits`,
    state: reported.value ? "已回放" : "已声明",
  },
  {
    key: "decode",
    title: "Decode",
    subtitle: `${decodeTokens.value} 个 token 迭代`,
    detail: `Transformer block × ${layers.value || "?"} · 每轮产生一个 token`,
    state: reported.value ? "已回放" : "已声明",
  },
  {
    key: "sampling",
    title: "Sampling",
    subtitle: `token ${decodeTokens.value} / ${decodeTokens.value}`,
    detail: "从 logits 选择输出 token",
    state: reported.value ? "已回放" : "已声明",
  },
  {
    key: "complete",
    title: "请求完成",
    subtitle: requestComplete.value ? "已报告完成" : "等待完成证据",
    detail: requestComplete.value ? "请求指标已绑定到回放" : "当前页面不会推断缺失的完成事件",
    state: requestComplete.value ? "已回放" : "未报告",
  },
]);
</script>

<template>
  <section class="replay-process-flow" aria-label="请求执行主流程">
    <header class="replay-process-flow__header">
      <div>
        <span class="section-kicker">请求生命周期</span>
        <h3>{{ modelLabel }} · 执行主流程</h3>
      </div>
      <span class="replay-process-flow__scope">Decode {{ decodeTokens }} token</span>
    </header>
    <ol class="replay-process-flow__steps">
      <li v-for="(step, index) in steps" :key="step.key" class="replay-process-flow__step">
        <span class="replay-process-flow__index">{{ index + 1 }}</span>
        <div class="replay-process-flow__copy">
          <strong>{{ step.title }}</strong>
          <span>{{ step.subtitle }}</span>
          <small>{{ step.detail }}</small>
        </div>
        <span class="replay-process-flow__state" :data-state="step.state">{{ step.state }}</span>
        <span v-if="index < steps.length - 1" class="replay-process-flow__connector" aria-hidden="true">→</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.replay-process-flow {
  padding: 16px 22px 18px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: linear-gradient(120deg, var(--surface-subtle), var(--surface));
}
.replay-process-flow__header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 12px;
}
.replay-process-flow h3 {
  margin: 4px 0 0;
  font-size: 16px;
}
.replay-process-flow__scope,
.replay-process-flow__state {
  color: var(--muted);
  font-size: var(--text-xs);
  white-space: nowrap;
}
.replay-process-flow__steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}
.replay-process-flow__step {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 9px;
  min-width: 0;
  padding: 11px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
}
.replay-process-flow__index {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  color: var(--on-accent, #fff);
  background: var(--accent);
  font: 700 var(--text-xs) var(--font-mono);
}
.replay-process-flow__copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.replay-process-flow__copy strong {
  color: var(--ink);
  font-size: var(--text-sm);
}
.replay-process-flow__copy span,
.replay-process-flow__copy small {
  color: var(--muted);
  overflow-wrap: anywhere;
}
.replay-process-flow__copy small {
  margin-top: 5px;
  font-size: 10px;
  line-height: 1.35;
}
.replay-process-flow__state {
  grid-column: 2;
  justify-self: start;
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--surface-muted);
}
.replay-process-flow__state[data-state="已回放"] {
  color: var(--accent);
  background: var(--accent-soft);
}
.replay-process-flow__connector {
  position: absolute;
  top: 50%;
  right: -17px;
  color: var(--accent);
  font-size: 18px;
  transform: translateY(-50%);
  z-index: 1;
}
@media (max-width: 900px) {
  .replay-process-flow__steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .replay-process-flow__connector {
    display: none;
  }
}
@media (max-width: 560px) {
  .replay-process-flow__header {
    align-items: start;
    flex-direction: column;
  }
  .replay-process-flow__steps {
    grid-template-columns: 1fr;
  }
}
</style>
