import { computed } from "vue";
import { useDashboard } from "../../store/dashboard";
import { isOperatorResult, operatorSource, operatorSources, resultPageAccess } from "./model";
import type { ResultRunRecord } from "./model";

export function useResultPageAccess() {
  const { state } = useDashboard();
  const currentRun = computed(() => {
    const run = state.history.runs.find((item) => item.run_id === state.runId);
    return (run as ResultRunRecord | undefined) || null;
  });
  const operator = computed(() => !state.isDemo && Boolean(state.runId) && isOperatorResult(currentRun.value));
  const source = computed(() => operatorSource(currentRun.value));
  const sources = computed(() => operatorSources(currentRun.value));
  const access = computed(() => {
    const design = state.bundle.design_space;
    const designCount = Number(design?.candidate_count ?? 0);
    return resultPageAccess({
      isDemo: state.isDemo,
      hasRun: Boolean(state.runId) && !state.isDemo,
      operator: operator.value,
      runtimeEventCount: state.bundle.run?.summary.runtime_event_count,
      fabricRecordCount: state.bundle.run?.summary.fabric_record_count,
      hasTailAttribution: state.bundle.run?.summary.has_tail_attribution === true,
      designSpaceApplicable: Boolean(
        design && design.manifest_validation_status !== "not_applicable" && Number.isFinite(designCount) && designCount > 0,
      ),
    });
  });
  return { access, operator, source, sources };
}
