export const operatorExecutionModes = ["kernel_strategy", "tilelang_source", "execution_partition"] as const;

export interface OperatorSourceSummary {
  selection_id?: string;
  cost_scope?: string;
  claim_scope?: string;
  parameters?: { M?: number; N?: number; K?: number };
}

export interface ResultRunRecord {
  scenario_id?: string;
  execution_input_summary?: {
    mode?: string;
    sources?: OperatorSourceSummary[];
  };
}

export interface ResultPageAccess {
  enabled: boolean;
  reason: string;
}

export function isOperatorResult(run: ResultRunRecord | null | undefined): boolean {
  const mode = run?.execution_input_summary?.mode;
  return Boolean(mode && (operatorExecutionModes as readonly string[]).includes(mode));
}

export function operatorSource(run: ResultRunRecord | null | undefined): OperatorSourceSummary | null {
  return operatorSources(run)[0] || null;
}

export function operatorSources(run: ResultRunRecord | null | undefined): OperatorSourceSummary[] {
  const sources = run?.execution_input_summary?.sources;
  return Array.isArray(sources) ? sources.filter((item) => item && typeof item === "object") : [];
}

function countOf(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return 0;
}

export function resultPageAccess(options: {
  isDemo: boolean;
  hasRun: boolean;
  operator: boolean;
  runtimeEventCount: unknown;
  fabricRecordCount: unknown;
  hasTailAttribution: boolean;
  designSpaceApplicable: boolean;
}): Record<string, ResultPageAccess> {
  const open = { enabled: true, reason: "" };
  if (options.isDemo || !options.hasRun) {
    return {
      overview: open,
      execution: open,
      replay: open,
      history: open,
      metrics: open,
      fabric: open,
      attribution: open,
      validation: open,
      design_space: open,
      raw_evidence: open,
      evidence_lab: open,
    };
  }
  const events = countOf(options.runtimeEventCount);
  const fabric = countOf(options.fabricRecordCount);
  const closed = (reason: string): ResultPageAccess => ({ enabled: false, reason });
  return {
    overview: open,
    history: open,
    validation: open,
    raw_evidence: open,
    execution:
      options.operator || events > 0 ? open : closed("这次运行没有可展示的执行过程"),
    replay: events > 0 ? open : closed("这次运行没有可回放的调度事件"),
    metrics: options.operator ? closed("替换执行的指标不在本页报告") : open,
    fabric: fabric > 0 ? open : closed("这次运行没有网络通信记录"),
    attribution:
      options.hasTailAttribution && !options.operator ? open : closed("这次运行没有可展示的慢请求归因"),
    design_space: options.designSpaceApplicable && !options.operator ? open : closed("这次运行没有可展示的方案对比"),
    evidence_lab: options.operator ? closed("这次运行没有校准记录") : open,
  };
}
