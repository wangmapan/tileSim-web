import { isLosslessInteger } from "../contracts/lossless-json";

export type AttentionWindowKind = "missing" | "full_history" | "windowed";

export interface AttentionWindowPresentation {
  kind: AttentionWindowKind;
  /** Short label for summary rows and stats. */
  headline: string;
  detail: string;
}

function integerToken(value: unknown): bigint | null {
  if (isLosslessInteger(value)) {
    try {
      return BigInt(String(value));
    } catch {
      return null;
    }
  }
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0) {
    return BigInt(value);
  }
  return null;
}

/**
 * Classify backend-reported `attention_window_tokens` without treating a fixed
 * window as full-history attention.
 */
export function attentionWindowPresentation(value: unknown): AttentionWindowPresentation {
  if (value === undefined) {
    return {
      kind: "missing",
      headline: "未报告",
      detail: "后端未报告 attention_window_tokens。",
    };
  }
  if (value === null) {
    return {
      kind: "full_history",
      headline: "完整历史",
      detail: "attention_window_tokens 缺省；按完整历史注意力解释。",
    };
  }
  const tokens = integerToken(value);
  if (tokens === null) {
    return {
      kind: "missing",
      headline: "未报告",
      detail: "attention_window_tokens 存在但无法作为非负整数读取。",
    };
  }
  if (tokens === 0n) {
    return {
      kind: "full_history",
      headline: "完整历史",
      detail: "attention_window_tokens 为 0；未启用固定注意力窗口。",
    };
  }
  return {
    kind: "windowed",
    headline: `固定窗口 · ${tokens.toString()} tokens`,
    detail: `后端报告固定注意力窗口 attention_window_tokens = ${tokens.toString()}。`,
  };
}

export function reportedCollectiveAlgorithmLabel(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.length) return undefined;
  const token = value.trim().toLowerCase();
  if (token === "ring") return "Ring";
  if (token === "tree") return "Tree";
  if (token === "hierarchical") return "Hierarchical";
  if (token === "direct") return "Direct";
  return value;
}