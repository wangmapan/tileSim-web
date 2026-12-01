import type {
  AttributionItem,
  DesignSpaceReport,
  LosslessInteger,
  MetricsReport,
} from "../../../contracts/report-model";
import { isLosslessInteger, losslessIntegerToBigInt } from "../../../contracts/lossless-json";
import { t } from "../../../i18n";
import {
  attributionSource,
  fabricDomainSource,
  requestFabricContributionSource,
  requestMetricSource,
} from "./evidence-pointers";
import { executionLayerName } from "../presentation";
import type { LayerVisualization, VisualizationRow } from "./types";

const palette = {
  primary: "#3f7868",
  queue: "#d89a45",
  congestion: "#bd6457",
  secondary: "#567fb0",
};
const decimalPattern = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function localized(visualization: LayerVisualization): LayerVisualization {
  return {
    ...visualization,
    title: t(visualization.title),
    description: t(visualization.description),
    question: t(visualization.question),
    firstLook: t(visualization.firstLook),
    boundary: t(visualization.boundary),
    rationale: t(visualization.rationale),
    columns: visualization.columns.map((column) => t(column)),
    rawColumns: visualization.rawColumns?.map((column) => t(column)),
    series: visualization.series.map((series) => ({ ...series, name: t(series.name) })),
    emptyReason: visualization.emptyReason ? t(visualization.emptyReason) : undefined,
  };
}

function safePsToMicroseconds(value: LosslessInteger | number | undefined, allowDecimal = false): number | null {
  if (typeof value === "number") {
    // A backend uint64 may only arrive as a number when it is exactly
    // representable.  Treat an unsafe integer as unavailable instead of
    // plotting a rounded value as if it were an observed latency.
    if (!Number.isFinite(value)) return null;
    if (Number.isInteger(value)) return Number.isSafeInteger(value) ? value / 1_000_000 : null;
    return allowDecimal ? value / 1_000_000 : null;
  }
  // Integer strings are the canonical lossless representation for uint64
  // fields.  Convert through bigint before the display-unit conversion so
  // values above Number.MAX_SAFE_INTEGER never pass through Number().
  if (isLosslessInteger(value)) {
    const ps = losslessIntegerToBigInt(value);
    const integer = ps / 1_000_000n;
    const remainder = ps % 1_000_000n;
    if (integer > BigInt(Number.MAX_SAFE_INTEGER) || integer < BigInt(Number.MIN_SAFE_INTEGER)) return null;
    return Number(integer) + Number(remainder) / 1_000_000;
  }
  if (allowDecimal && typeof value === "string" && decimalPattern.test(value)) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed / 1_000_000 : null;
  }
  return null;
}

function rawLossless(value: LosslessInteger | number | undefined) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value))
    ? String(value)
    : typeof value === "string" && decimalPattern.test(value)
      ? value
      : isLosslessInteger(value)
        ? String(value)
        : "";
}

type RequestLatencyField = "ttft_ps" | "tpot_ps" | "end_to_end_latency_ps";
type RequestLatencySample =
  | "sample_reported"
  | "sample_observed"
  | "sample_unsampled"
  | "sample_unavailable"
  | "sample_inferred"
  | "sample_synthetic"
  | "sample_fallback"
  | "sample_compatibility";

export function requestLatencySampleState(
  request: NonNullable<MetricsReport["request_metrics"]>[number],
  field: RequestLatencyField,
  traceMode?: string,
): RequestLatencySample {
  const flag =
    field === "ttft_ps"
      ? request.has_ttft_sample
      : field === "tpot_ps"
        ? request.has_tpot_sample
        : request.has_end_to_end_latency_sample;
  if (flag === false) return "sample_unsampled";
  if (flag !== true) return "sample_unavailable";
  if (!isLosslessInteger(request[field])) return "sample_unavailable";
  const source = request[`${field}_source`];
  const provenance = request.metric_provenance?.[field];
  if (provenance?.kind === "inferred" || provenance?.kind === "modelled" || source === "inferred")
    return "sample_inferred";
  if (provenance?.kind === "observed" || source === "observed") return "sample_observed";
  if (source === "fallback") return "sample_fallback";
  if (source === "synthetic" || traceMode === "synthetic_trace") return "sample_synthetic";
  if (traceMode === "compatibility_harness_trace") return "sample_compatibility";
  return "sample_reported";
}

function requestLatencyValue(
  request: NonNullable<MetricsReport["request_metrics"]>[number],
  field: RequestLatencyField,
  traceMode?: string,
) {
  return [
    "sample_reported",
    "sample_observed",
    "sample_synthetic",
    "sample_compatibility",
    "sample_inferred",
    "sample_fallback",
  ].includes(requestLatencySampleState(request, field, traceMode))
    ? safePsToMicroseconds(request[field])
    : null;
}

function unavailable(id: string, title: string, reason: string, boundary: string): LayerVisualization {
  return localized({
    id,
    kind: "none",
    title,
    description: "保留完整字段与缺失原因，不为不可用数据生成占位图。",
    question: "当前报告是否提供了足够且适合绘图的数据？",
    firstLook: "先看降级原因，再决定是否检查原始 artifact。",
    boundary,
    rationale: "缺少正式字段或数值超出安全显示范围时失败关闭。",
    unit: "",
    sourcePaths: [],
    derivation: "identity",
    columns: ["报告值"],
    series: [],
    rows: [],
    emptyReason: reason,
  });
}

export function buildRequestLatencyVisualization(metrics: MetricsReport | null | undefined): LayerVisualization {
  const requests = metrics?.request_metrics || [];
  const traceMode = metrics?.trace_provenance?.source_mode;
  const rows: VisualizationRow[] = requests.map((request) => ({
    label: request.request_id,
    values: [
      requestLatencyValue(request, "ttft_ps", traceMode),
      requestLatencyValue(request, "tpot_ps", traceMode),
      requestLatencyValue(request, "end_to_end_latency_ps", traceMode),
    ],
    rawValues: [
      requestLatencyValue(request, "ttft_ps", traceMode) !== null ? rawLossless(request.ttft_ps) : "",
      requestLatencyValue(request, "tpot_ps", traceMode) !== null ? rawLossless(request.tpot_ps) : "",
      requestLatencyValue(request, "end_to_end_latency_ps", traceMode) !== null
        ? rawLossless(request.end_to_end_latency_ps)
        : "",
    ],
    sourcePath: requestMetricSource(requests, request.request_id),
    status: request.status,
    valueStatuses: [
      requestLatencySampleState(request, "ttft_ps", traceMode),
      requestLatencySampleState(request, "tpot_ps", traceMode),
      requestLatencySampleState(request, "end_to_end_latency_ps", traceMode),
    ],
    detail:
      "TTFT/TPOT/端到端样本状态：" +
      [
        requestLatencySampleState(request, "ttft_ps", traceMode),
        requestLatencySampleState(request, "tpot_ps", traceMode),
        requestLatencySampleState(request, "end_to_end_latency_ps", traceMode),
      ].join(" / "),
  }));
  if (!rows.length)
    return unavailable(
      "metrics-request-latency",
      "请求延迟比较",
      "没有 request_metrics；这不等于存在 0 µs 请求。",
      "boundary run 可以没有 TTFT/TPOT；missing、not applicable 与真实 0 必须分开。",
    );
  return localized({
    id: "metrics-request-latency",
    kind: "bar",
    title: "请求延迟比较",
    description: "并列比较每个请求的 TTFT、TPOT 与端到端延迟；图中换算为 µs，字段表保留精确 ps。",
    question: "哪些请求开始响应、连续生成或全部完成得更慢？",
    firstLook: "先找端到端最长的请求，再比较它的 TTFT 与 TPOT 构成。",
    boundary: "三项均直接来自 request_metrics；前端只做 ps→µs 显示换算，不计算分位数或补造缺失指标。",
    rationale: "请求是离散实体，同单位延迟适合分组水平条形图；不使用暗示时间趋势的折线图。",
    unit: "µs",
    sourcePaths: ["metrics:/request_metrics/*/{ttft_ps,tpot_ps,end_to_end_latency_ps}"],
    derivation: "unit_conversion",
    columns: ["TTFT", "TPOT", "端到端"],
    rawColumns: ["ttft_ps", "tpot_ps", "end_to_end_latency_ps"],
    rawUnit: "ps",
    series: [
      { name: "TTFT", color: palette.primary },
      { name: "TPOT", color: palette.secondary },
      { name: "端到端", color: palette.congestion },
    ],
    rows,
  });
}

export function buildDeviceActivityVisualization(metrics: MetricsReport | null | undefined): LayerVisualization {
  const devices = metrics?.system_summary?.device_metrics || [];
  const rows: VisualizationRow[] = devices.map((device, index) => {
    const ratio =
      typeof device.active_time_ratio === "number" &&
      Number.isFinite(device.active_time_ratio) &&
      device.active_time_ratio >= 0 &&
      device.active_time_ratio <= 1
        ? device.active_time_ratio
        : null;
    return {
      label: device.device_id || `device-${index + 1}`,
      values: [ratio],
      sourcePath: `metrics:/system_summary/device_metrics/${index}`,
      status: device.evidence_state,
      detail: device.group_id || undefined,
    };
  });
  if (!rows.length)
    return unavailable(
      "metrics-device-activity",
      "设备活动占比",
      "没有 device_metrics 记录；这不等于设备活动为 0%。",
      "设备活动占比只展示后端报告的 active_time_ratio；缺失、未映射和没有设备任务不会绘制成 0%。",
    );
  return localized({
    id: "metrics-device-activity",
    kind: "bar",
    title: "设备活动占比",
    description: "按设备显示后端报告的 active_time_ratio，帮助快速查看哪些设备有活动记录。",
    question: "哪些设备有较高的报告活动占比？",
    firstLook: "先看活动占比较高的设备，再结合设备状态和任务数判断记录是否完整。",
    boundary: "这是仿真报告中的活动时间占比，不等同于真实硬件利用率、设备参与率或瓶颈排名。",
    rationale: "设备是离散实体，单一比例适合用水平条形图比较；缺失值保持为空。",
    unit: "%",
    sourcePaths: ["metrics:/system_summary/device_metrics/*/active_time_ratio"],
    derivation: "identity",
    columns: ["活跃占比"],
    series: [{ name: "活跃占比", color: palette.primary }],
    rows,
  });
}

export function buildFabricCompositionVisualizations(metrics: MetricsReport | null | undefined): LayerVisualization[] {
  const domains = metrics?.system_summary?.fabric_domain_utilization || [];
  const requests = metrics?.system_summary?.request_fabric_contributions || [];
  const domainRows: VisualizationRow[] = domains.map((domain, index) => ({
    label: domain.domain_id || `domain-${index + 1}`,
    values: [domain.runtime_us ?? null, domain.queue_delay_us ?? null, domain.congestion_delay_us ?? null],
    sourcePath: fabricDomainSource(domains, domain.domain_id),
  }));
  const requestRows: VisualizationRow[] = requests.map((request, index) => ({
    label: request.request_id || `request-${index + 1}`,
    values: [request.runtime_us ?? null, request.queue_delay_us ?? null, request.congestion_delay_us ?? null],
    sourcePath: requestFabricContributionSource(requests, request.request_id),
    status: request.dominant_delay_kind,
    detail: request.dominant_domain_id,
  }));
  const shared = {
    kind: "stacked-bar" as const,
    unit: "µs",
    derivation: "identity" as const,
    columns: ["Runtime", "Queue", "Congestion"],
    series: [
      { name: "Runtime", color: palette.primary },
      { name: "Queue", color: palette.queue },
      { name: "Congestion", color: palette.congestion },
    ],
  };
  return [
    domainRows.length
      ? {
          ...shared,
          id: "fabric-domain-composition",
          title: "通信域时间构成",
          description: "逐域并列显示后端报告的 runtime、queue 与 congestion 字段。",
          question: "每个通信域的执行、排队和拥塞时间分别有多少？",
          firstLook: "先看 queue 或 congestion 较突出的域，再与主导瓶颈和 topology 证据交叉检查。",
          boundary: "不把三个字段重新解释为完整端到端延迟；利用率与时间构成也不能单独证明因果。",
          rationale: "同一域内三个同单位后端字段适合堆叠比较，字段表保留每个原值。",
          sourcePaths: [
            "metrics:/system_summary/fabric_domain_utilization/*/{runtime_us,queue_delay_us,congestion_delay_us}",
          ],
          rows: domainRows,
        }
      : unavailable(
          "fabric-domain-composition",
          "通信域时间构成",
          "没有 fabric_domain_utilization 域记录。",
          "缺少域记录时不能从系统汇总或 request 记录反推出域构成。",
        ),
    requestRows.length
      ? {
          ...shared,
          id: "fabric-request-composition",
          title: "请求通信时间构成",
          description: "逐请求并列显示后端报告的 runtime、queue 与 congestion 字段。",
          question: "哪些请求把更多时间花在通信执行、排队或拥塞上？",
          firstLook: "先看 queue/congestion 较高的请求，再通过稳定 request_id 查看正式证据。",
          boundary: "只展示 request_fabric_contributions；dominant phase 仍以正式稳定 ID 连接，不按数值猜测。",
          rationale: "请求是离散实体，三个同单位字段适合堆叠水平条形图。",
          sourcePaths: [
            "metrics:/system_summary/request_fabric_contributions/*/{runtime_us,queue_delay_us,congestion_delay_us}",
          ],
          rows: requestRows,
        }
      : unavailable(
          "fabric-request-composition",
          "请求通信时间构成",
          "没有 request_fabric_contributions；这不等于每个请求贡献为 0。",
          "缺少请求贡献时不能从 phase 或域记录按名称、顺序或数值补造请求构成。",
        ),
  ].map(localized);
}

type ObjectiveSource = (candidateIndex: number, objectiveIndex: number) => string | null;
type CandidateSource = (candidateIndex: number) => string | null;

export function buildDesignSpaceVisualization(
  report: DesignSpaceReport | null | undefined,
  objectiveSource: ObjectiveSource = () => null,
  candidateSource: CandidateSource = () => null,
): LayerVisualization {
  // The legacy ranking is not a formal candidate collection. The callbacks resolve
  // candidate and objective references against the current run's validated manifest.
  const candidates = report?.schema_version === "tilesim.design_space_report.v1" ? report.candidates || [] : [];
  type Objective = NonNullable<(typeof candidates)[number]["objectives"]>[number];
  const dimensions = new Map<string, { objective: Objective; comparable: boolean; present: number[] }>();
  const indexed = candidates.map((candidate, index) => {
    const sourcePath = candidateSource(index);
    const cells = new Map<string, { value: number | null; status: string; sourcePath: string | null }>();
    if (sourcePath) {
      (candidate.objectives || []).forEach((objective, objectiveIndex) => {
        const path = objectiveSource(index, objectiveIndex);
        const { objective_id: id, metric_kind, unit, direction } = objective;
        if (!path) {
          cells.set(id, { value: null, status: "invalid_reference", sourcePath: null });
          return;
        }
        const dimension = dimensions.get(id) || { objective, comparable: true, present: [] };
        dimensions.set(id, dimension);
        if (
          !id ||
          !metric_kind ||
          !unit ||
          !["minimize", "maximize"].includes(direction) ||
          cells.has(id) ||
          metric_kind !== dimension.objective.metric_kind ||
          unit !== dimension.objective.unit ||
          direction !== dimension.objective.direction
        )
          dimension.comparable = false;
        const value =
          objective.availability === "available" &&
          typeof objective.value === "number" &&
          Number.isFinite(objective.value)
            ? objective.value
            : null;
        if (value !== null) dimension.present.push(index);
        const status =
          objective.availability === "available" && value === null ? "invalid_reference" : objective.availability;
        cells.set(id, { value, status, sourcePath: path });
      });
    }
    return { candidate, sourcePath, cells };
  });
  const usable = [...dimensions.values()].filter((dimension) => dimension.comparable && dimension.present.length);
  if (!usable.length)
    return unavailable(
      "design-space-objectives",
      "正式 Objective 候选图",
      "没有正式 objectives 可绘制；前端不会用 projected 指标重建 Pareto。",
      "Pareto membership、dominance、rank 与 promotion reason 必须来自正式后端报告。",
    );
  // Choose the first pair in report order with two shared candidates. Only visit
  // co-reported cells, so sparse reports do not generate all possible pairs.
  const order = new Map(usable.map(({ objective }, index) => [objective.objective_id, index]));
  let selected = [usable[0]];
  for (const [x, dimension] of usable.entries()) {
    if (dimension.present.length < 2) continue;
    const seen = new Set<number>();
    let bestY = usable.length;
    for (const index of dimension.present) {
      for (const [id, cell] of indexed[index].cells) {
        const y = order.get(id);
        if (y === undefined || y <= x || y >= bestY || cell.value === null) continue;
        if (seen.has(y)) bestY = y;
        else seen.add(y);
      }
      if (bestY === x + 1) break;
    }
    if (bestY < usable.length) {
      selected = [dimension, usable[bestY]];
      break;
    }
  }
  const useScatter = selected.length === 2;
  const columns = selected.map(
    ({ objective }) => `${objective.objective_id} (${objective.unit}, ${objective.direction})`,
  );
  const rows = indexed.flatMap(({ candidate, sourcePath, cells }) => {
    if (!sourcePath) return [];
    const resolved = selected.map(({ objective }) => cells.get(objective.objective_id));
    if (useScatter && resolved.some((cell) => cell?.value == null)) return [];
    return [
      {
        label: candidate.candidate_id,
        values: resolved.map((cell) => cell?.value ?? null),
        valueSourcePaths: resolved.map((cell) => cell?.sourcePath ?? null),
        valueStatuses: resolved.map((cell) => cell?.status ?? "missing"),
        sourcePath,
        status: candidate.pareto_member === true ? "pareto_member" : candidate.dominance_status,
        detail: `final_rank=${candidate.final_rank ?? "missing"} · pareto_member=${candidate.pareto_member ?? "missing"}`,
      },
    ];
  });
  return localized({
    id: "design-space-objectives",
    kind: useScatter ? "scatter" : "bar",
    title: "正式 Objective 候选图",
    description: useScatter
      ? columns.join(" × ")
      : "可配对的正式 objective 不足，降级为首个可用 objective 的候选条形图。",
    question: "候选在正式 objectives 上如何权衡，哪些被后端标记为 Pareto member？",
    firstLook: "先看标记为 pareto_member 的候选，再核对方向、单位、rank 与正式 objective evidence。",
    boundary: "前端不计算 Pareto、dominance、rank 或 promotion reason；当前执行范围必须保持网络参数范围。",
    rationale: useScatter
      ? "两个正式定量 objective 且至少两个完整候选适合散点比较；membership 仅使用报告标签。"
      : "正式双 objective 数据不足时不伪造二维关系，改用单 objective 条形图。",
    unit: selected.map(({ objective }) => objective.unit).join(" / "),
    reportedColumnUnits: selected.map(({ objective }) => objective.unit),
    sourcePaths: ["design-space:/candidates/*/objectives/*", "design-space:/candidates/*/pareto_member"],
    derivation: "identity",
    columns,
    series: [{ name: useScatter ? "Candidate" : columns[0], color: palette.primary }],
    rows,
  });
}

export function buildAttributionVisualization(
  items: AttributionItem[],
  source: (item: AttributionItem) => string | null = (item) => attributionSource(items, item.attribution_id),
): LayerVisualization {
  const causalItems = items.filter((item) => /^S[0-6]$/.test(item.subsystem || ""));
  const rows = causalItems.map((item) => ({
    label: `${executionLayerName(item.subsystem)} · ${item.component_code || item.attribution_id || "unknown"}`,
    values: [safePsToMicroseconds(item.score_ps, true)],
    rawValues: [rawLossless(item.score_ps)],
    sourcePath: source(item),
    status: item.subsystem,
    detail: item.detail,
  }));
  if (!rows.length)
    return unavailable(
      "s9-causal-attribution",
      "各环节延迟贡献",
      "当前没有可用的延迟贡献记录。",
      "执行宿主、校准与验证记录属于输出面，不参与当前延迟原因排序。",
    );
  return localized({
    id: "s9-causal-attribution",
    kind: "bar",
    title: "各环节延迟贡献",
    description: "按报告顺序显示延迟贡献；图中换算为 µs，字段表保留精确 ps。",
    question: "报告把当前尾延迟分数分配给了哪些环节？",
    firstLook: "先看分数较高的条目，再阅读其 detail 和正式 evidence pointer。",
    boundary: "只显示报告排序；不把输出记录混入，也不把排序当作真实系统因果证明。",
    rationale: "后端已给出有序离散贡献项，水平条形图便于比较且不改变正式 rank。",
    unit: "µs",
    sourcePaths: ["tail:/attribution_ranking/*/{rank,subsystem,score_ps,share}"],
    derivation: "unit_conversion",
    columns: ["score"],
    rawColumns: ["score_ps"],
    rawUnit: "ps",
    series: [{ name: "score", color: palette.congestion }],
    rows,
  });
}
