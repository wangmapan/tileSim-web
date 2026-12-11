import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createF8ExperimentDescriptor, f8Capabilities, f8SchemaRevision } from "../fixtures/experiment-descriptor";
import { createEvidenceAgentDescriptor, f9DescriptorRevision } from "../fixtures/evidence-agent-descriptor";

const agentOrchestrationCatalog = JSON.parse(
  readFileSync(
    new URL("../../bridge/contracts/agent_orchestration_capability/catalog-content.json", import.meta.url),
    "utf8",
  ),
);

const topologyEnvelope = {
  scenario_name: "topology-pointer-e2e",
  provenance: {
    source_mode: "synthetic_trace",
    calibration_level: "uncalibrated",
    allowed_claim_scope: "exploratory_s6_only",
  },
  topology: {
    topology_name: "pointer-e2e-topology",
    devices: [
      { device_id: "gpu-0", device_type: "gpu", group_id: "node-0" },
      { device_id: "gpu-1", device_type: "gpu", group_id: "node-0" },
      { device_id: "gpu-2", device_type: "gpu", group_id: "node-1" },
    ],
    module_bindings: [{ module_name: "fabric-0", module_kind: "scale_up" }],
    domains: [
      {
        domain_id: "fabric-0",
        domain_type: "scale_up",
        member_devices: ["gpu-0", "gpu-1", "gpu-2"],
        module_binding: "fabric-0",
      },
    ],
    links: [],
  },
  workload: { requests: [] },
};

function manifest() {
  return {
    schema_version: "tilesim.bridge.manifest.v1",
    api_version: "tilesim.bridge.api.v1",
    schema_set_revision: f8SchemaRevision,
    error_schema_version: "tilesim.bridge.error.v1",
    artifact_manifest_schema_version: "tilesim.bridge.artifact_manifest.v2",
    known_report_schema_identities: {},
    experiment_descriptor: {
      endpoint: "GET /api/experiment-schema",
      schema_identity: "tilesim.bridge.experiment_descriptor.v1",
      create_run_schema_identity: "tilesim.bridge.create_run_request.v1",
    },
    trace_packages: {
      catalog_endpoint: "GET /api/trace-packages",
      inspect_endpoint: "POST /api/trace-packages/{package_id}/inspect",
      package_schema_identity: "tilesim.trace_package.v1alpha1",
      catalog_schema_identity: "tilesim.bridge.trace_package_catalog.v1",
      inspect_schema_identity: "tilesim.bridge.trace_package_inspect.v1",
      submission_source_modes: ["synthetic_trace"],
    },
    evidence_agent: {
      capability_endpoint: "GET /api/agent/evidence-capabilities",
      analysis_endpoint: "POST /api/runs/{run_id}/agent/evidence-analyses",
      descriptor_schema_identity: "tilesim.bridge.evidence_agent_descriptor.v2",
      descriptor_revision: f9DescriptorRevision,
      request_schema_identity: "tilesim.bridge.evidence_agent_request.v1",
      response_schema_identity: "tilesim.bridge.evidence_agent_response.v1",
      citation_schema_identity: "tilesim.bridge.evidence_agent_citation.v1",
      snapshot_reference_schema_identity: "tilesim.bridge.evidence_snapshot_reference.v1",
      structured_report_schema_identity: "tilesim.web.structured-performance-report.v2",
      idempotency_header: "Idempotency-Key",
      execution_mode: "synchronous_terminal",
    },
    agent_orchestration_capability: {
      endpoint: "GET /api/agent/orchestration-capabilities",
      snapshot_schema_identity: "tilesim.bridge.agent_orchestration_capability_snapshot.v1",
      catalog_schema_identity: "tilesim.bridge.agent_orchestration_capability_catalog.v1",
      parameter_descriptor_schema_identity: "tilesim.bridge.agent_orchestration_parameter_descriptor.v1",
      profile_schema_identities: [
        "tilesim.bridge.agent_orchestration_model_profile.v1",
        "tilesim.bridge.agent_orchestration_engine_profile.v1",
        "tilesim.bridge.agent_orchestration_device_profile.v1",
        "tilesim.bridge.agent_orchestration_topology_profile.v1",
        "tilesim.bridge.agent_orchestration_workload_profile.v1",
      ],
      catalog_revision: agentOrchestrationCatalog.catalog_revision,
      contract_package_revision: agentOrchestrationCatalog.contract_package_revision,
    },
    endpoints: {},
    run_creation: {
      idempotency_header: "Idempotency-Key",
      idempotency_required: true,
      payload_identity: "canonical_json_sha256",
    },
    run_events: {
      endpoint: "GET /api/runs/{run_id}/events",
      media_type: "text/event-stream",
      resume_header: "Last-Event-ID",
      event_ids: { active: "1", terminal: "2" },
    },
  };
}

async function installTopologyApi(page) {
  await page.route(/^https?:\/\/[^/]+\/api(?:\/|$)/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let status = 200;
    let body;
    if (path === "/api/manifest") body = manifest();
    else if (path === "/api/health") {
      body = {
        cli_available: true,
        execution_ready: true,
        versions_match: true,
        state_digests_match: true,
        source_revision: "topology-pointer-fixture",
        build_revision: "topology-pointer-fixture",
        source_state_digest: "topology-pointer-fixture",
        build_state_digest: "topology-pointer-fixture",
        deployment_ref: "fixture:topology-pointer",
      };
    } else if (path === "/api/catalog") {
      body = {
        scenarios: [{ scenario_id: "s1_des_example", label: "S1 → S6 synthetic runtime example" }],
        fidelity_policies: ["default", "des"],
        input_modes: ["controls", "json", "trace_package"],
        design_space_modes: ["built_in_synthetic", "strict_s6_manifest"],
        gpu_participation_modes: ["gpu_free"],
        model_ids: ["llama3-8b"],
      };
    } else if (path === "/api/capabilities") body = f8Capabilities;
    else if (path === "/api/experiment-schema") body = createF8ExperimentDescriptor();
    else if (path === "/api/agent/evidence-capabilities") body = createEvidenceAgentDescriptor(false);
    else if (path === "/api/runs") body = { runs: [] };
    else {
      status = 404;
      body = { error: "fixture route not found" };
    }
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: { "X-TileSim-Schema-Set-Revision": f8SchemaRevision },
      body: JSON.stringify(body),
    });
  });
}

function node(page, deviceId) {
  return page.locator(".topology-device").filter({ hasText: deviceId });
}

test.describe("topology preview in the JSON tab", () => {
  test("reveals cross-group endpoints on demand for keyboard inspection", async ({ page }) => {
    await installTopologyApi(page);
    await page.goto("/experiment", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "JSON 输入", exact: true }).click();
    const editor = page.locator(".topology-editor");
    const json = editor.locator(".topology-editor__json textarea");
    const value = structuredClone(topologyEnvelope);
    value.topology.domains[0].domain_type = "scale_out";
    value.topology.module_bindings[0].module_kind = "scale_out";
    value.topology.links = ["gpu-0", "gpu-1"].map((src_device) => ({
      src_device,
      dst_device: "gpu-2",
      domain_id: "fabric-0",
    }));
    const source = JSON.stringify(value, null, 2);
    await json.fill(source);
    const channel = editor.getByRole("button", { name: /node-0 ↔ node-1 · fabric-0/ });
    await expect(channel).toHaveAttribute("aria-expanded", "false");
    const endpoint = editor.getByRole("button", { name: "gpu-1 → gpu-2" });
    await expect(endpoint).toBeHidden();
    await channel.press("Enter");
    await page.keyboard.press("Tab");
    await expect(editor.getByRole("button", { name: "gpu-0 → gpu-2" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(endpoint).toBeFocused();
    await endpoint.press("Space");
    await expect(editor.locator(".topology-link-inspector-readonly")).toContainText("gpu-1 ↔ gpu-2");
    await endpoint.press("Delete");
    await channel.press("Space");
    await expect(endpoint).toBeHidden();
    await expect(json).toHaveValue(source);
  });

  test("draws a read-only graph that follows the JSON text and offers no editing", async ({ page }) => {
    await installTopologyApi(page);
    await page.goto("/experiment", { waitUntil: "networkidle" });
    await page.setViewportSize({ width: 1024, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);

    await page.getByRole("button", { name: "JSON 输入", exact: true }).click();
    const editor = page.locator(".topology-editor");
    await expect(editor).toBeVisible();
    await expect(editor).toHaveClass(/topology-editor--readonly/);

    const json = editor.locator(".topology-editor__json textarea");
    await json.fill(JSON.stringify(topologyEnvelope, null, 2));
    // The primary canvas always shows every GPU; there is no secondary
    // relationship graph or domain-node layer to interpret.
    await expect(editor.locator(".topology-device")).toHaveCount(3);
    await expect(editor.locator(".topology-view-more")).toHaveCount(0);
    await expect(editor.locator(".topology-domain-node")).toHaveCount(0);
    await expect(editor.locator(".topology-link")).toHaveCount(0);

    // JSON preview is still read-only and exposes no relation/domain editor.
    await expect(editor.locator(".topology-module-bindings")).toHaveCount(0);
    await expect(editor.locator(".topology-domains")).toHaveCount(0);
    await expect(editor.locator(".topology-editor__hint")).toHaveCount(0);

    // A node click opens nothing and leaves the JSON text untouched.
    const before = await json.inputValue();
    await node(page, "gpu-0").click();
    await expect(editor.locator(".topology-link-panel")).toHaveCount(0);
    await expect(json).toHaveValue(before);

    // Editing the text is what moves the graph: a hand-written link appears...
    const linked = structuredClone(topologyEnvelope);
    linked.topology.links = [{ src_device: "gpu-0", dst_device: "gpu-1", domain_id: "fabric-0" }];
    await json.fill(JSON.stringify(linked, null, 2));
    await expect(editor.locator(".topology-link")).toHaveCount(1);

    // ...and shrinking the document shrinks the picture.
    linked.topology.devices = [{ device_id: "gpu-0", device_type: "gpu" }];
    linked.topology.domains[0].member_devices = ["gpu-0"];
    linked.topology.links = [];
    await json.fill(JSON.stringify(linked, null, 2));
    await expect(editor.locator(".topology-device")).toHaveCount(1);
    await expect(editor.locator(".topology-link")).toHaveCount(0);
  });
});

test("versioned engine JSON preview keeps requested DES separate and invalid input never posts", async ({ page }) => {
  await installTopologyApi(page);
  let posts = 0;
  await page.route("**/api/runs", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts += 1;
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({
        error: { field_path: "/custom_inputs/runtime_trace/requested_features/0", message: "Unsupported feature" },
      }),
    });
  });
  await page.goto("/experiment", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "JSON 输入", exact: true }).click();
  const runtime = {
    engine_type: "sglang",
    engine_semantic_version: "sglang.0.4.semantic.v1",
    requested_features: [],
    policy: { kv_capacity_tokens: 1024, max_active_requests: 2, max_batch_size: 2 },
    requests: [
      {
        request_id: "r",
        phase: "request",
        prompt_tokens: 8,
        decode_tokens: 2,
        kv_tokens: 10,
        tp_degree: 1,
        participants: ["gpu-0"],
      },
    ],
  };
  await page.locator(".json-grid textarea").first().fill(JSON.stringify(runtime));
  await page.locator(".topology-editor__json textarea").fill(JSON.stringify(topologyEnvelope));
  await expect(page.locator(".experiment-request-preview pre")).toContainText('"engine_type": "sglang"');
  await expect(page.locator(".experiment-request-preview pre")).not.toContainText("resolved_fidelity");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator(".experiment-request-preview pre")).toContainText('"engine_type": "sglang"');
  await expect(page.locator(".experiment-request-preview pre")).toContainText('"phase": "request"');
  runtime.requested_features = ["prefix_cache"];
  await page.locator(".json-grid textarea").first().fill(JSON.stringify(runtime));
  await expect(page.locator(".request-preview-error code")).toContainText("requested_features");
  await expect(page.locator(".run-submit")).toBeDisabled();
  expect(posts).toBe(0);
});

test("recovers a dangling topology reference from the structured tab by keyboard", async ({ page }) => {
  await installTopologyApi(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/experiment", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "JSON 输入", exact: true }).click();
  const broken = structuredClone(topologyEnvelope);
  broken.topology.domains[0].member_devices.push("absent-gpu");
  const source = `\n${JSON.stringify(broken)}\n`;
  const json = page.locator(".topology-editor__json textarea");
  const runtime = page.locator(".json-grid textarea").first();
  const trace = await runtime.inputValue();
  await json.fill(source);
  await page.getByRole("button", { name: "快捷控制", exact: true }).click();
  await page.getByRole("tab", { name: "拓扑" }).click();
  await expect(page.locator(".topology-editor__error").first()).toContainText("absent-gpu");
  const action = page.getByRole("button", { name: "编辑拓扑 JSON" });
  await action.focus();
  await page.keyboard.press("Enter");
  await expect(json).toBeFocused();
  await expect(json).toHaveValue(source);
  await expect(runtime).toHaveValue(trace);
  await json.fill(JSON.stringify(topologyEnvelope));
  await expect(page.locator(".topology-device")).toHaveCount(3);
});
