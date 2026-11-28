import { describe, expect, it } from "vitest";
import { collectivePhaseLabel } from "../../src/features/execution-replay";
import { attentionWindowPresentation, reportedCollectiveAlgorithmLabel } from "../../src/lib/dense-reporting";

describe("dense reporting presentation", () => {
  it("classifies attention windows without equating fixed windows to full history", () => {
    expect(attentionWindowPresentation(undefined)).toMatchObject({ kind: "missing", headline: "未报告" });
    expect(attentionWindowPresentation(null)).toMatchObject({ kind: "full_history", headline: "完整历史" });
    expect(attentionWindowPresentation(0)).toMatchObject({ kind: "full_history", headline: "完整历史" });
    expect(attentionWindowPresentation("16")).toMatchObject({ kind: "windowed", headline: "固定窗口 · 16 tokens" });
  });

  it("labels Ring and Tree without inventing unknown algorithms", () => {
    expect(reportedCollectiveAlgorithmLabel("ring")).toBe("Ring");
    expect(reportedCollectiveAlgorithmLabel("tree")).toBe("Tree");
    expect(reportedCollectiveAlgorithmLabel("custom-ring-v2")).toBe("custom-ring-v2");
  });
});

describe("collective phase labels", () => {
  it("localizes tree collective phases", () => {
    expect(collectivePhaseLabel("tree_reduce")).toBe("Tree Reduce（树形归约）");
    expect(collectivePhaseLabel("tree_broadcast")).toBe("Tree Broadcast（树形广播）");
    expect(collectivePhaseLabel("reduce_scatter")).toBe("Reduce-Scatter（归约分发）");
    expect(collectivePhaseLabel("allgather")).toBe("AllGather（全收集）");
  });
});