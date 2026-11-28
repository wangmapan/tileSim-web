import { describe, expect, it } from "vitest";
import fixture from "../fixtures/operator-execution.json";
import {
  bindExecutionDocument,
  alignTilelangSourceArguments,
  denseModelBinding,
  authoringForRuntime,
  examplesForRuntime,
  inferenceSteps,
  replacementIssues,
  semanticTracks,
  type AuthoringCatalog,
} from "../../src/features/kernel-authoring/steps";

const authoring = fixture.authoring as AuthoringCatalog;

const standardRuntime = {
  policy: { initial_kv_tokens: 256 },
  requests: [
    {
      request_id: "req_prefill_0",
      phase: "prefill",
      model_id: "llama3-8b",
      prompt_tokens: 16,
      decode_tokens: 0,
      message_size_bytes: 128,
      participants: ["gpu0"],
      tp_degree: 1,
    },
  ],
};

describe("inference step replacement", () => {
  it("selects the Bridge-published flow and example for the selected model", () => {
    const qwenDense = { ...fixture.examples.kernel_strategy.dense_execution, model_id: "qwen2.5-math-7b-instruct" };
    const descriptor = {
      model_catalog: {
        "qwen2.5-math-7b-instruct": {
          status: "available",
          reason: "test",
          dense_execution: qwenDense,
          examples: {
            kernel_strategy: { ...fixture.examples.kernel_strategy, dense_execution: qwenDense },
          },
          custom_inputs: fixture.custom_inputs,
          authoring: fixture.authoring,
        },
      },
      authoring: fixture.authoring,
      examples: fixture.examples,
      custom_inputs: fixture.custom_inputs,
    } as never;
    const runtime = { requests: [{ request_id: "req", model_id: "qwen2.5-math-7b-instruct" }] };
    expect(authoringForRuntime(descriptor, runtime)).toBe(fixture.authoring);
    expect(
      (examplesForRuntime(descriptor, runtime)?.kernel_strategy as { dense_execution?: { model_id?: string } })
        ?.dense_execution?.model_id,
    ).toBe("qwen2.5-math-7b-instruct");
  });

  it("binds the authoring flow to the selected runtime model", () => {
    const dense = fixture.examples.kernel_strategy.dense_execution;
    expect(denseModelBinding(dense, fixture.custom_inputs.runtime_trace).status).toBe("matched");
    expect(
      denseModelBinding(dense, {
        requests: [{ request_id: "req", phase: "request", model_id: "qwen3-0.6b" }],
      }).status,
    ).toBe("mismatch");
  });

  it("follows the dense model call order and omits collectives on one card", () => {
    const [track] = semanticTracks(JSON.stringify(standardRuntime), authoring);
    const operations = track?.segments.flatMap((segment) => segment.nodes.map((node) => node.operation));
    expect(track?.phase).toBe("prefill");
    expect(operations).toEqual([
      "embedding",
      "norm_qkv",
      "attention",
      "attention_output",
      "norm_gate_up",
      "activation_down",
      "final_norm_lm_head",
      "sampling",
    ]);
    expect(track?.segments[1]?.kind).toBe("layer");
  });

  it("does not infer a flow from dense_execution without a Bridge catalog", () => {
    const runtime = {
      dense_execution: {
        model_id: "cpu-dense-2layer",
        layers: 2,
        prefill_kernel_layout: "vllm06_eager_bf16_v1",
        attention_qk_norm: "rmsnorm_per_head_v1",
      },
      requests: [{ request_id: "req", phase: "prefill", tp_degree: 1, participants: ["gpu0"] }],
    };
    expect(semanticTracks(JSON.stringify(runtime))).toEqual([]);
  });

  it("does not infer MoE operations from local Dense flags", () => {
    const runtime = {
      dense_execution: { model_id: "moe", layers: 4, moe_des: { enabled: true } },
      requests: [{ request_id: "req", phase: "prefill", participants: ["gpu0"] }],
    };
    expect(semanticTracks(JSON.stringify(runtime))).toEqual([]);
    expect(inferenceSteps(JSON.stringify(runtime), "operation")).toEqual([]);
  });

  it("inserts the collective steps when a request uses more than one card", () => {
    const runtime = {
      requests: [{ request_id: "req", phase: "prefill", tp_degree: 2, participants: ["gpu0", "gpu1"] }],
    };
    const operations = semanticTracks(JSON.stringify(runtime), authoring)[0]?.segments.flatMap((segment) =>
      segment.nodes.map((node) => node.operation),
    );
    expect(operations).toEqual([
      "embedding",
      "norm_qkv",
      "attention",
      "attention_output",
      "norm_gate_up",
      "activation_down",
      "final_norm_lm_head",
      "sampling",
    ]);
  });

  it("lists operators from the current request without inventing a second workload", () => {
    const steps = inferenceSteps(JSON.stringify(standardRuntime), "operation", authoring);
    expect(steps.map((step) => step.id)).toContain("req_prefill_0/prefill/attention_output");
    expect(steps.some((step) => step.phase === "decode")).toBe(false);
  });

  it("keeps a dynamic request open to both prefill and decode steps", () => {
    const steps = inferenceSteps(JSON.stringify(fixture.custom_inputs.runtime_trace), "window");
    expect(steps.map((step) => step.id)).toEqual(["req000/prefill", "req000/decode"]);
  });

  it("leaves admission rules to the Bridge", () => {
    const execution = fixture.examples.kernel_strategy;
    expect(
      replacementIssues({
        scenarioId: "other",
        fidelity: "analytical",
        runtimeText: JSON.stringify(standardRuntime),
        execution,
      }),
    ).toEqual([]);
    expect(
      replacementIssues({
        scenarioId: "s1_des_example",
        fidelity: "des",
        runtimeText: JSON.stringify(fixture.custom_inputs.runtime_trace),
        execution,
      }),
    ).toEqual([]);
  });

  it("retargets one kernel strategy onto the selected step", () => {
    const [step] = inferenceSteps(JSON.stringify(fixture.custom_inputs.runtime_trace), "operation", authoring).filter(
      (item) => item.operation === "attention_output" && item.phase === "prefill",
    );
    const bound = bindExecutionDocument(
      fixture.examples.kernel_strategy,
      "kernel_strategy",
      [step],
      fixture.examples.kernel_strategy,
    );
    expect(Object.keys(bound.kernel_execution.operations)).toEqual(["prefill/attention_output"]);
  });

  it("aligns the default TileLang source shape and grouping to a large Dense model", () => {
    const document = structuredClone(fixture.examples.tilelang_source) as typeof fixture.examples.tilelang_source;
    Object.assign(document.dense_execution as Record<string, unknown>, {
      ...document.dense_execution,
      hidden_size: 3584,
      intermediate_size: 18944,
      attention_heads: 28,
      kv_heads: 4,
      head_dim: 128,
    });
    document.tilelang_kernels[0].operation = "attention_output";
    const aligned = alignTilelangSourceArguments(
      document,
      JSON.stringify({ requests: [{ phase: "request", prompt_tokens: 8, decode_tokens: 1, tp_degree: 1 }] }),
    );
    expect(aligned.tilelang_kernels[0].source.arguments).toMatchObject({
      M: 8,
      N: 3584,
      K: 3584,
      block_M: 8,
      block_N: 448,
      block_K: 448,
    });
  });

  it("creates exact-shape source variants for mixed request token counts", () => {
    const document = structuredClone(fixture.examples.tilelang_source) as typeof fixture.examples.tilelang_source;
    Object.assign(document.dense_execution as Record<string, unknown>, {
      hidden_size: 3584,
      intermediate_size: 18944,
      attention_heads: 28,
      kv_heads: 4,
      head_dim: 128,
    });
    const aligned = alignTilelangSourceArguments(
      document,
      JSON.stringify({
        requests: [
          { phase: "request", prompt_tokens: 512, decode_tokens: 32, tp_degree: 1 },
          { phase: "request", prompt_tokens: 1024, decode_tokens: 16, tp_degree: 1 },
        ],
      }),
    );
    expect(aligned.tilelang_kernels.map((kernel: { selection_id: string }) => kernel.selection_id)).toEqual([
      "prefill_attention_output_m512",
      "prefill_attention_output_m1024",
    ]);
    expect(
      aligned.tilelang_kernels.map(
        (kernel: { source: { arguments: { M: number } } }) => kernel.source.arguments.M,
      ),
    ).toEqual([512, 1024]);
  });

  it("gives only the matching operation the TileLang example source", () => {
    const steps = inferenceSteps(JSON.stringify(fixture.custom_inputs.runtime_trace), "operation", authoring).filter(
      (item) => item.phase === "prefill" && ["attention_output", "norm_qkv"].includes(item.operation),
    );
    const bound = bindExecutionDocument(
      fixture.examples.tilelang_source,
      "tilelang_source",
      steps,
      fixture.examples.tilelang_source,
    );
    const kernels = bound.tilelang_kernels as Array<{
      selection_id: string;
      operation: string;
      source: { source_text: string };
    }>;
    expect(kernels.map((kernel) => kernel.operation)).toEqual(["attention_output"]);
    expect(kernels[0]?.selection_id).toBe("prefill_attention_output");
    expect(kernels[0]?.source.source_text.length).toBeGreaterThan(0);
  });

  it("keeps an empty TileLang draft only on the active unmatched step", () => {
    const steps = inferenceSteps(JSON.stringify(fixture.custom_inputs.runtime_trace), "operation", authoring).filter(
      (item) => item.phase === "prefill" && ["attention_output", "norm_qkv"].includes(item.operation),
    );
    const norm = steps.find((step) => step.operation === "norm_qkv");
    const bound = bindExecutionDocument(
      fixture.examples.tilelang_source,
      "tilelang_source",
      steps,
      fixture.examples.tilelang_source,
      norm?.id || "",
    );
    const kernels = bound.tilelang_kernels as Array<{
      selection_id: string;
      operation: string;
      source: { source_text: string };
    }>;
    expect(kernels.map((kernel) => kernel.operation).sort()).toEqual(["attention_output", "norm_qkv"]);
    expect(kernels.find((kernel) => kernel.operation === "norm_qkv")?.source.source_text).toBe("");
  });
});
