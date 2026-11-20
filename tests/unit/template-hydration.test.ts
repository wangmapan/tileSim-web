import { describe, expect, it } from "vitest";
import { shouldLoadDefaultTemplate, templateHydrationRequestIsCurrent } from "../../src/features/run-experiment/template-hydration";

function fixture() {
  const controller = { signal: { aborted: false } };
  const request = {
    token: 1,
    controller,
    scenarioId: "s1_des_example",
    schemaRevision: "schema-a",
    mode: "controls",
    inputToken: 4,
  };
  return {
    request,
    current: {
      mounted: true,
      token: 1,
      controller,
      scenarioId: "s1_des_example",
      schemaRevision: "schema-a",
      mode: "controls",
      inputToken: 4,
    },
  };
}

describe("template hydration fencing", () => {
  it("accepts an unchanged request identity", () => {
    const { request, current } = fixture();
    expect(templateHydrationRequestIsCurrent(request, current)).toBe(true);
  });

  it.each([
    ["user input", { inputToken: 5 }],
    ["scenario", { scenarioId: "pd_disaggregation_example" }],
    ["schema revision", { schemaRevision: "schema-b" }],
    ["mode", { mode: "json" }],
    ["unmounted", { mounted: false }],
    ["stale request token", { token: 2 }],
  ])("rejects a response after %s", (_label, change) => {
    const { request, current } = fixture();
    expect(templateHydrationRequestIsCurrent(request, { ...current, ...change })).toBe(false);
  });

  it("rejects an aborted request and a different active controller", () => {
    const { request, current } = fixture();
    request.controller.signal.aborted = true;
    expect(templateHydrationRequestIsCurrent(request, current)).toBe(false);
    request.controller.signal.aborted = false;
    expect(templateHydrationRequestIsCurrent(request, { ...current, controller: { signal: { aborted: false } } })).toBe(
      false,
    );
  });
});

const openGate = {
  draftRestored: true,
  connected: true,
  available: true,
  checking: false,
  hasManifest: true,
  contractError: false,
  jsonModeAvailable: true,
  mode: "controls",
  runtimeJson: "",
  topologyJson: "  ",
};

describe("default template gate", () => {
  it("loads when a new experiment has no runtime or topology document", () => {
    expect(shouldLoadDefaultTemplate(openGate)).toBe(true);
  });

  it("loads an empty JSON document even when scalar controls are no longer at their defaults", () => {
    expect(shouldLoadDefaultTemplate({ ...openGate, mode: "json" })).toBe(true);
  });

  it("keeps a restored or typed document", () => {
    expect(shouldLoadDefaultTemplate({ ...openGate, runtimeJson: "{}" })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, topologyJson: "{}" })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, draftRestored: false })).toBe(false);
  });

  it("waits until the descriptor can supply a template", () => {
    expect(shouldLoadDefaultTemplate({ ...openGate, available: false })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, checking: true })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, hasManifest: false })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, jsonModeAvailable: false })).toBe(false);
    expect(shouldLoadDefaultTemplate({ ...openGate, mode: "trace_package" })).toBe(false);
  });
});
