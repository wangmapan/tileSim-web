// @vitest-environment jsdom
import { mount, flushPromises } from "@vue/test-utils";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "../fixtures/operator-execution.json";
import { StepReplacementPanel } from "../../src/features/kernel-authoring";
import { bridgeApi } from "../../src/lib/api";
import { queryClient } from "../../src/lib/query-client";

const clients: QueryClient[] = [];
afterEach(() => {
  clients.forEach((client) => client.clear());
  queryClient.clear();
  vi.restoreAllMocks();
});

const standardRuntime = {
  policy: { initial_kv_tokens: 256 },
  requests: [
    {
      request_id: "req_prefill_0",
      phase: "prefill",
      model_id: "cpu-dense-2layer",
      prompt_tokens: 16,
      decode_tokens: 0,
      message_size_bytes: 128,
      participants: ["gpu0"],
    },
  ],
};

async function panel(runtime = standardRuntime) {
  vi.spyOn(bridgeApi, "operatorExecution").mockResolvedValue({
    schema_version: "tilesim.bridge.operator_execution.v1",
    schema_set_revision: "test",
    backend_identity: { versions_match: true, source_revision: "native-fixture" },
    modes: Object.fromEntries(
      ["kernel_strategy", "tilelang_source", "execution_partition"].map((key) => [
        key,
        { status: "available", reason: "test-native-admission" },
      ]),
    ),
    ...fixture,
  } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const wrapper = mount(StepReplacementPanel, {
    props: {
      backendIdentity: "native-fixture",
      revision: "test",
      request: null,
      runtimeJson: JSON.stringify(runtime),
      topologyJson: JSON.stringify(fixture.custom_inputs.topology),
      scenarioId: "s1_des_example",
      fidelity: "des",
    },
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  });
  const details = wrapper.get("details").element as HTMLDetailsElement;
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  await flushPromises();
  return wrapper;
}

describe("step replacement window", () => {
  it("does not show the cpu fixture flow for another selected model", async () => {
    const wrapper = await panel({
      ...standardRuntime,
      requests: standardRuntime.requests.map((request) => ({ ...request, model_id: "qwen3-0.6b" })),
    });
    expect(wrapper.find("[data-model-binding-warning]").text()).toContain("qwen3-0.6b");
    expect(wrapper.findAll(".step-flow__node")).toHaveLength(0);
    wrapper.unmount();
  });

  it("lets Bridge validate request-specific admission", async () => {
    const wrapper = await panel();
    expect(wrapper.emitted("applyExample")).toBeUndefined();
    const step = wrapper.findAll("button").find((button) => button.text().includes("Attention 输出"))!;
    await step.trigger("click");
    await wrapper.get('input[value="kernel_strategy"]').setValue();
    await flushPromises();
    const last = wrapper.emitted("change")?.at(-1);
    expect((last?.[0] as { kernel_execution: { operations: Record<string, unknown> } }).kernel_execution.operations).toHaveProperty(
      "prefill/attention_output",
    );
    expect(last?.[1]).toBe(true);
    expect(wrapper.text()).not.toContain("阶段还不是 request");
    expect(wrapper.emitted("applyExample")).toBeUndefined();
    wrapper.unmount();
  });

  it("does not duplicate Bridge admission rules in the example flow", async () => {
    const wrapper = await panel();
    const step = wrapper.findAll("button").find((button) => button.text().includes("Norm QKV"))!;
    await step.trigger("click");
    await wrapper.get('input[value="kernel_strategy"]').setValue();
    const insert = wrapper.findAll("button").find((button) => button.text() === "插入已验证示例")!;
    await insert.trigger("click");
    expect(wrapper.emitted("applyExample")).toBeUndefined();
    expect(wrapper.findAll("button").some((button) => button.text() === "改用这份可运行请求")).toBe(false);
    wrapper.unmount();
  });

  it("opens the execution partition editor on the already selected node", async () => {
    const wrapper = await panel();
    await wrapper.findAll("button").find((button) => button.text() === "Attention 输出")!.trigger("click");
    await wrapper.get('input[value="execution_partition"]').setValue();
    await flushPromises();
    expect(wrapper.text()).toContain("拓扑排序预览");
    expect(wrapper.text()).not.toContain("点选流程中的一步。");
    wrapper.unmount();
  });
});
