<script setup lang="ts">
import EmptyState from "../components/EmptyState.vue";
import { ExecutionReplayPanel } from "../features/execution-replay";
import { evidenceAgentBackendIdentity } from "../features/evidence-agent";
import { useResultPageAccess } from "../features/result-surface";
import { useDashboard } from "../store/dashboard";
import { computed } from "vue";

const { state } = useDashboard();
const { operator } = useResultPageAccess(state);
const hasResult = computed(() =>
  Boolean(
    state.runId ||
    state.artifactManifest ||
    state.bundle.run ||
    state.bundle.metrics ||
    state.bundle.validation ||
    state.bundle.execution_envelope,
  ),
);
</script>

<template>
  <EmptyState
    v-if="!hasResult"
    title="还没有可回放的执行记录"
    description="请先打开一次已完成的实验，或运行一个新实验。"
    action-label="新建实验"
    action-to="/experiment"
  />
  <ExecutionReplayPanel
    v-else
    :run-name="state.runName || undefined"
    :run-id="state.runId"
    :bundle="state.bundle"
    :inputs="state.inputs"
    :artifact-manifest="state.artifactManifest"
    :backend-identity="(state.bridge.identity && evidenceAgentBackendIdentity(state.bridge.identity)) || 'unknown'"
    :schema-set-revision="state.bridge.manifest?.schema_set_revision || 'unknown'"
    :bridge-manifest="state.bridge.manifest"
    :concise="operator"
  />
</template>
