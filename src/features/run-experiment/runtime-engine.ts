import type { JsonObject } from "./structured-input";

// This is deliberately narrower than the backend registry. It is the tested,
// dependency-free scheduling subset of the three published semantic profiles.
export const RUN_ENGINE_PROFILES = {
  vllm: { version: "vllm.0.6.semantic.v1", features: ["continuous_batching"] },
  sglang: { version: "sglang.0.4.semantic.v1", features: ["continuous_batching", "prefix_aware_scheduling"] },
  tensorrt_llm: {
    version: "tensorrt_llm.0.12.semantic.v1",
    features: ["inflight_batching", "paged_kv_cache", "capacity_aware_scheduling"],
  },
} as const;

export type RunEngine = keyof typeof RUN_ENGINE_PROFILES;
export type RunEngineMode = "generic" | "dynamic" | "replay";

export function enableDynamicRequests(
  document: JsonObject,
  preferredEngine?: RunEngine,
  participantDevices: string[] = [],
): void {
  const current = document.engine_type;
  const engine: RunEngine =
    typeof current === "string" && current in RUN_ENGINE_PROFILES
      ? (current as RunEngine)
      : preferredEngine || "vllm";
  const profile = RUN_ENGINE_PROFILES[engine];
  document.engine_type = engine;
  document.engine_semantic_version = profile.version;
  if (!Array.isArray(document.requested_features)) document.requested_features = [];
  const policy =
    document.policy && typeof document.policy === "object" && !Array.isArray(document.policy)
      ? (document.policy as JsonObject)
      : {};
  document.policy = policy;
  if (!(Number(policy.kv_capacity_tokens) > 0)) policy.kv_capacity_tokens = 4096;
  if (!(Number(policy.max_active_requests) > 0)) policy.max_active_requests = 1;
  if (!(Number(policy.max_batch_size) > 0)) policy.max_batch_size = 1;
  policy.initial_kv_tokens = 0;
  for (const value of Array.isArray(document.requests) ? document.requests : []) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as JsonObject;
    row.phase = "request";
    if (!(Number(row.prompt_tokens) > 0)) row.prompt_tokens = 1;
    if (!(Number(row.decode_tokens) >= 0)) row.decode_tokens = 1;
    const prompt = Number(row.prompt_tokens);
    const decode = Number(row.decode_tokens);
    if (!(Number(row.kv_tokens) >= prompt + decode)) row.kv_tokens = prompt + decode;
    const existingParticipants = Array.isArray(row.participants) ? row.participants : [];
    const allowedParticipants = new Set(participantDevices);
    const participants = [
      ...new Set(
        existingParticipants.filter(
          (item): item is string =>
            typeof item === "string" && item.length > 0 && (!allowedParticipants.size || allowedParticipants.has(item)),
        ),
      ),
    ];
    const selected = participants.length ? participants : participantDevices.slice(0, 1);
    const normalizedParticipants = selected.length ? selected : ["gpu0"];
    row.participants = normalizedParticipants;
    row.tp_degree = normalizedParticipants.length;
  }
}

export function switchToReplayRequests(document: JsonObject, phase: "prefill" | "decode"): void {
  const engine = document.engine_type;
  if (!(typeof engine === "string" && engine in RUN_ENGINE_PROFILES)) {
    delete document.engine_type;
    delete document.engine_semantic_version;
    delete document.requested_features;
  } else {
    const profile = RUN_ENGINE_PROFILES[engine as RunEngine];
    document.engine_semantic_version = profile.version;
    document.requested_features = [];
  }
  for (const value of Array.isArray(document.requests) ? document.requests : []) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as JsonObject;
    if (row.phase === "request") row.phase = phase;
  }
}

export function engineModeOf(document: JsonObject): RunEngineMode {
  if (!document.engine_type || document.engine_type === "legacy_generic") return "generic";
  const requests = Array.isArray(document.requests) ? document.requests : [];
  return requests.some((row) => row && typeof row === "object" && (row as JsonObject).phase === "request")
    ? "dynamic"
    : "replay";
}

/** Mirrors the backend's hosted dynamic-request constraints before submission. */
export function dynamicEngineIssue(
  document: JsonObject,
  topology?: JsonObject,
): { path: string; message: string } | null {
  const root = "/custom_inputs/runtime_trace";
  const engine = document.engine_type;
  if (!(typeof engine === "string" && engine in RUN_ENGINE_PROFILES)) {
    return { path: `${root}/engine_type`, message: "动态请求需要已发布的版本化引擎。" };
  }
  const profile = RUN_ENGINE_PROFILES[engine as RunEngine];
  if (document.engine_semantic_version !== profile.version)
    return { path: `${root}/engine_semantic_version`, message: "引擎画像版本不匹配。" };
  const features = document.requested_features;
  if (!Array.isArray(features)) return { path: `${root}/requested_features`, message: "请选择引擎特性集合。" };
  const allowed: readonly string[] = profile.features;
  for (const [index, feature] of features.entries()) {
    if (typeof feature !== "string" || !allowed.includes(feature) || features.indexOf(feature) !== index)
      return { path: `${root}/requested_features/${index}`, message: "引擎特性不属于画像或重复。" };
  }
  const policy = document.policy as JsonObject | undefined;
  for (const key of ["kv_capacity_tokens", "max_active_requests", "max_batch_size"]) {
    if (!policy || typeof policy[key] !== "number" || (policy[key] as number) <= 0)
      return { path: `${root}/policy/${key}`, message: `动态请求需要正数 ${key}。` };
  }
  if (!Array.isArray(document.requests) || !document.requests.length)
    return { path: `${root}/requests`, message: "动态请求至少需要一条。" };
  for (const [index, value] of document.requests.entries()) {
    const path = `${root}/requests/${index}`;
    const row = value as JsonObject;
    if (!row || typeof row !== "object" || row.phase !== "request")
      return { path: `${path}/phase`, message: "动态请求不得混入 prefill/decode 回放记录。" };
    for (const key of ["prompt_tokens", "decode_tokens", "kv_tokens", "tp_degree"]) {
      if (
        typeof row[key] !== "number" ||
        !Number.isSafeInteger(row[key]) ||
        (row[key] as number) < (key === "decode_tokens" ? 0 : 1)
      )
        return { path: `${path}/${key}`, message: `动态请求 ${key} 无效。` };
    }
    if ((row.kv_tokens as number) < (row.prompt_tokens as number) + (row.decode_tokens as number))
      return { path: `${path}/kv_tokens`, message: "KV 预留须覆盖 prompt + decode。" };
    if (
      !Array.isArray(row.participants) ||
      row.participants.length !== row.tp_degree ||
      row.participants.some((id) => typeof id !== "string" || !id) ||
      new Set(row.participants).size !== row.participants.length
    )
      return { path: `${path}/participants`, message: "参与设备须不重复，且数目与 TP 一致。" };
    if (topology) {
      const devices = (topology.topology as JsonObject | undefined)?.devices;
      const ids = new Set(Array.isArray(devices) ? devices.map((device) => (device as JsonObject).device_id) : []);
      if (row.participants.some((id) => !ids.has(id)))
        return { path: `${path}/participants`, message: "参与设备须引用拓扑中的设备。" };
    }
  }
  return null;
}

function topologyDeviceIds(topology?: JsonObject): string[] {
  const devices = (topology?.topology as JsonObject | undefined)?.devices;
  if (!Array.isArray(devices)) return [];
  return devices
    .map((device) => (device as JsonObject).device_id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
}

/** Makes a prefill/decode trace acceptable to dense operator execution. */
function denseParallelWidth(dense: JsonObject | undefined, requested: number): number {
  const dims = ["hidden_size", "attention_heads", "kv_heads", "intermediate_size", "vocab_size"]
    .map((key) => Number(dense?.[key]))
    .filter((value) => Number.isInteger(value) && value > 0);
  let width = Math.max(1, requested || 1);
  if (!dims.length) return width;
  while (width > 1 && dims.some((value) => value % width !== 0)) width -= 1;
  return width;
}

export function alignRuntimeForDenseExecution(
  draft: JsonObject,
  topology?: JsonObject,
  modelId?: string,
  dense?: JsonObject,
): void {
  const declaredDense =
    dense ||
    (draft.dense_execution && typeof draft.dense_execution === "object" && !Array.isArray(draft.dense_execution)
      ? (draft.dense_execution as JsonObject)
      : undefined);
  const operatorSafeDefaults = !declaredDense;
  const current = typeof draft.engine_type === "string" ? draft.engine_type : "";
  const engine: RunEngine = current in RUN_ENGINE_PROFILES ? (current as RunEngine) : "vllm";
  const profile = RUN_ENGINE_PROFILES[engine];
  draft.engine_type = engine;
  draft.engine_semantic_version = profile.version;
  if (!Array.isArray(draft.requested_features)) draft.requested_features = [profile.features[0]];
  const policy = (draft.policy && typeof draft.policy === "object" && !Array.isArray(draft.policy) ? draft.policy : {}) as JsonObject;
  draft.policy = policy;
  if (!(Number(policy.kv_capacity_tokens) > 0)) policy.kv_capacity_tokens = 4096;
  if (operatorSafeDefaults || !(Number(policy.max_active_requests) > 0)) policy.max_active_requests = 1;
  if (operatorSafeDefaults || !(Number(policy.max_batch_size) > 0)) policy.max_batch_size = 1;
  // A non-zero opening cache is rejected as an unsupported dense workload.
  policy.initial_kv_tokens = 0;
  const devices = topologyDeviceIds(topology);
  const requests = Array.isArray(draft.requests) ? draft.requests : [];
  const rows: JsonObject[] = [];
  for (const value of requests) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as JsonObject;
    row.phase = "request";
    if (modelId) row.model_id = modelId;
    if (operatorSafeDefaults) {
      row.prompt_tokens = 8;
      row.decode_tokens = 1;
      row.kv_tokens = 9;
    }
    if (!(Number(row.prompt_tokens) > 0)) row.prompt_tokens = 1;
    if (!(Number(row.decode_tokens) > 0)) row.decode_tokens = 1;
    const prompt = Number(row.prompt_tokens);
    const decode = Number(row.decode_tokens);
    if (!(Number(row.kv_tokens) >= prompt + decode)) row.kv_tokens = prompt + decode;
    row.message_size_bytes = 0;
    delete row.prefill_message_size_bytes;
    delete row.decode_message_size_bytes;
    delete row.kv_handoff_id;
    delete row.disaggregation_group_id;
    const existing = Array.isArray(row.participants)
      ? row.participants.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    const unique = [...new Set(existing)];
    const pool = unique.length ? unique : devices;
    const requested = operatorSafeDefaults
      ? 1
      : pool.length
        ? Math.min(Math.max(Number(row.tp_degree) || pool.length, 1), pool.length)
        : 1;
    const width = Math.min(requested, denseParallelWidth(declaredDense, requested));
    row.tp_degree = width;
    row.participants = pool.length ? pool.slice(0, width) : ["gpu0"];
    rows.push(row);
  }
  const canonical = rows[0]?.participants;
  const width = rows[0]?.tp_degree;
  if (Array.isArray(canonical) && canonical.length) {
    for (const row of rows) {
      row.participants = [...canonical];
      row.tp_degree = width;
    }
  }
  // dense_execution belongs to execution_input and the Bridge descriptor. It
  // is not part of the runtime_trace custom-input schema.
  delete draft.dense_execution;
}
