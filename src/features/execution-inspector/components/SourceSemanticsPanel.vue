<script setup lang="ts">
import { computed, ref } from "vue";
import { useQuery } from "@tanstack/vue-query";
import { RouterLink } from "vue-router";
import type { ApiManifestResponse, ArtifactManifestResponse } from "../../../contracts/bridge-api";
import type { ExecutionDocument as Document } from "../../../contracts/execution-authoring";
import { queryClient } from "../../../lib/query-client";
import { fetchVerifiedArtifact } from "../../run-evidence";
import { artifactEvidenceRoute } from "../../inspect-artifact";
import {
  fieldLabel,
  optionLabel,
  statusMessage,
  statusText,
  displayValue,
} from "../../../components/execution-field-labels";
import { attentionWindowPresentation } from "../../../lib/dense-reporting";
function show(value: unknown) {
  return displayValue(value);
}
const props = defineProps<{
  runId: string | null;
  backendIdentity: string;
  schemaSetRevision: string;
  artifactManifest: ArtifactManifestResponse | null;
  bridgeManifest: ApiManifestResponse | null;
  artifactId: "source-semantics" | "input-execution";
}>();
const entry = computed(() => props.artifactManifest?.artifacts.find((e) => e.artifact_id === props.artifactId));
const query = useQuery(
  {
    queryKey: computed(() => [
      "operator-input-evidence",
      props.runId,
      props.backendIdentity,
      props.schemaSetRevision,
      props.artifactId,
      entry.value?.sha256,
    ]),
    enabled: computed(() => !!entry.value && !!props.runId && props.artifactManifest?.run_id === props.runId),
    queryFn: async () => {
      const expected =
        props.artifactId === "source-semantics"
          ? "tilesim.bridge.source_semantics.v1"
          : "tilesim.bridge.execution_input_snapshot.v1";
      if (entry.value!.schema_identity !== expected) throw new Error("unsupported_schema");
      if (BigInt(entry.value!.bytes) > 16000000n) throw new Error("partial · 超出查看预算");
      return (await fetchVerifiedArtifact(props.runId!, entry.value!, {
        backendRevision: props.backendIdentity,
        manifest: props.bridgeManifest,
      })) as Document;
    },
    retry: false,
  },
  queryClient,
);
const cpuKeys = [
  "completed",
  "termination",
  "output_valid",
  "source_sha256",
  "source_selected",
  "mapping_group_size",
  "completion_time_ps",
  "tasks_completed",
  "operations_completed",
  "committed_events",
  "transferred_bytes",
  "flops",
  "acquisitions",
  "releases",
  "all_buffers_free",
  "restored_events",
  "executed_events_this_run",
  "semantic_error",
  "failure_event",
  "cost_scope",
  "claim_scope",
];
const page = ref(0);
const attentionWindow = computed(() => {
  const dense = query.data.value?.dense_execution as Record<string, unknown> | undefined;
  return attentionWindowPresentation(dense?.attention_window_tokens);
});
const target = computed(() =>
  entry.value && props.runId
    ? artifactEvidenceRoute({
        runId: props.runId,
        artifactId: props.artifactId,
        sha256: entry.value.sha256,
        pointer: "",
      })
    : null,
);
</script>
<template>
  <details v-if="entry" class="source-evidence">
    <summary>
      {{ artifactId === "source-semantics" ? "TileLang CPU 语义结果" : "运行输入与 Kernel 来源" }}
    </summary>
    <p v-if="artifactManifest?.run_id !== runId" role="alert" title="unsupported_schema">
      Schema 不受支持 · 工件清单的运行身份不匹配
    </p>
    <p v-else-if="query.isPending.value" title="pending">等待中 · 正在校验工件摘要</p>
    <p v-else-if="query.error.value" role="alert" :title="query.error.value.message">
      {{ statusMessage(query.error.value.message) }}
    </p>
    <template v-if="query.data.value && !query.error.value && artifactManifest?.run_id === runId">
      <p>
        <RouterLink v-if="target" :to="target">原始输入与证据</RouterLink> · 工件摘要
        <code :title="entry.sha256">{{ entry.sha256 }}</code>
      </p>
      <p>
        配置摘要 <code>{{ query.data.value.config_sha256 }}</code>
      </p>
      <template v-if="artifactId === 'input-execution'">
        <p>
          来源：{{ optionLabel(query.data.value.input.mode) }} · 模型：{{ query.data.value.dense_execution.model_id }} /
          {{ query.data.value.dense_execution.model_revision }}
        </p>
        <p v-if="artifactId === 'input-execution'" class="source-evidence__attention" :title="attentionWindow.detail">
          注意力窗口：<strong>{{ attentionWindow.headline }}</strong>
        </p>
        <pre>{{
          JSON.stringify(
            query.data.value.input.kernel_execution ||
              query.data.value.input.execution_partition_program ||
              query.data.value.sources,
            null,
            2,
          )
        }}</pre>
        <details
          v-for="selection in query.data.value.dense_execution.tilelang_kernels || []"
          :key="selection.selection_id"
        >
          <summary>
            {{ selection.selection_id }} · {{ optionLabel(selection.phase) }} / {{ optionLabel(selection.operation) }}
          </summary>
          <p>
            实例：{{ show(selection.instances) }} · 输出策略：{{ show(selection.output_policy) }} · 输出缓冲槽：{{
              show(selection.output_buffer_slots)
            }}
            · 输出准入：{{ show(selection.output_admission_policy) }}
          </p>
          <p>显式 Rank：{{ show(Object.keys(selection.rank_programs || {})) }}</p>
          <pre>{{ JSON.stringify(selection.rank_cost_profiles || {}, null, 2) }}</pre>
        </details>
      </template>
      <template v-else>
        <p>
          独立 CPU 数值语义检查，时间从自身原点开始。下表不是 Dense 模型运行时间线，不与共享回放游标叠加，不证明 GPU
          执行或数值正确性。
        </p>
        <section
          v-for="row in query.data.value.results"
          :key="row.selection_id + row.rank"
          aria-label="TileLang CPU 语义结果"
        >
          <h4>{{ row.selection_id }} / {{ row.rank }} · {{ statusText(row.status) }}</h4>
          <p>{{ row.reason }}</p>
          <dl v-if="row.result">
            <template v-for="key in cpuKeys" :key="key"
              ><dt :title="key">{{ fieldLabel(key) }}</dt>
              <dd>{{ show(row.result[key]) }}</dd></template
            >
          </dl>
          <div v-if="row.result" class="source-timeline">
            <table>
              <thead>
                <tr>
                  <th>事件</th>
                  <th>时间 / 阶段</th>
                  <th>工作项 / 任务</th>
                  <th>槽位 / 状态</th>
                  <th>队列 / 资源</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(event, i) in row.result.timeline.slice(page * 40, (page + 1) * 40)" :key="i">
                  <td>{{ show(event.id) }} / {{ show(event.kind) }}</td>
                  <td>{{ show(event.time_ps) }} / {{ show(event.phase) }}</td>
                  <td>{{ show(event.worker) }} / {{ show(event.task) }} / {{ show(event.k) }}</td>
                  <td>
                    {{ show(event.slot) }} / {{ show(event.slot_state) }} / {{ show(event.owner_task) }}:{{
                      show(event.owner_k)
                    }}
                    /
                    {{ show(event.copy_done_mask) }}
                  </td>
                  <td>
                    {{ show(event.queue_wait_ps) }} / {{ show(event.resource) }} /
                    {{ show(event.dependencies) }}
                  </td>
                </tr>
              </tbody>
            </table>
            <button type="button" :disabled="page === 0" @click="page--">上一页</button> {{ page + 1 }}
            <button type="button" :disabled="(page + 1) * 40 >= row.result.timeline.length" @click="page++">
              下一页
            </button>
            <details>
              <summary>完整 CPU 结果</summary>
              <pre>{{ JSON.stringify(row.result, null, 2) }}</pre>
            </details>
          </div>
        </section>
      </template>
    </template>
  </details>
</template>
<style scoped>
.source-evidence {
  border-top: 1px solid var(--line);
  margin-top: 12px;
  padding-top: 12px;
  font-size: 12px;
  min-width: 0;
}
.source-evidence summary {
  cursor: pointer;
  font-weight: 600;
}
.source-evidence p,
.source-evidence dd {
  overflow-wrap: anywhere;
}
.source-evidence dl {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) 2fr;
  gap: 6px;
}
.source-evidence dd {
  margin: 0;
  font-family: var(--font-mono);
}
.source-evidence pre {
  max-height: 340px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.source-timeline {
  overflow: auto;
  max-width: 100%;
}
.source-timeline table {
  min-width: 900px;
  width: 100%;
  border-collapse: collapse;
}
.source-timeline td,
.source-timeline th {
  padding: 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  max-width: 240px;
  overflow-wrap: anywhere;
}
.source-timeline th {
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  background: var(--table-header, var(--surface-muted));
}
.source-evidence :focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
