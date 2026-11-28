async ({ page }) => {
  const runId = "run-replay-visual";
  const replay = {
    schema_version: "tilesim.execution_replay.v1",
    run_id: runId,
    fabric: { timeline: [{ request_id: "request-0", phase_id: "phase-0", start_time_ps: "0", finish_time_ps: "1000", actual_path: ["gpu-0", "switch-0", "gpu-1"], link_endpoints: { "link-0": { source: "gpu-0", destination: "switch-0" }, "link-1": { source: "switch-0", destination: "gpu-1" } } }] },
    collective_steps: [{ step_id: "collective-0", collective_id: "allreduce-0", phase_id: "phase-0", round: "0", chunk: "0", start_time_ps: "0", finish_time_ps: "1000", source_device: "gpu-0", destination_device: "gpu-1", bytes: "4096", dependencies: [] }]
  };
  const topology = { schema_version: "tilesim.s6_topology_input.v1", run_id: runId, topology: { devices: [{ device_id: "gpu-0", device_type: "gpu" }, { device_id: "switch-0", device_type: "switch" }, { device_id: "gpu-1", device_type: "gpu" }], domains: [], links: [{ link_id: "link-0", src_device: "gpu-0", dst_device: "switch-0" }, { link_id: "link-1", src_device: "switch-0", dst_device: "gpu-1" }] } };
  const encode = (value) => JSON.stringify(value);
  const digest = async (value) => {
    const bytes = new TextEncoder().encode(encode(value));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  };
  const replayHash = await digest(replay);
  const topologyHash = await digest(topology);
  const revision = "sha256:" + "1".repeat(64);
  const entries = [
    { artifact_id: "execution-replay", file_name: "execution-replay.json", report_kind: null, media_type: "application/json", bytes: encode(replay).length, sha256: replayHash, schema_identity: "tilesim.execution_replay.v1", contract_status: "supported", content_status: "ready" },
    { artifact_id: "input-topology", file_name: "input-topology.json", report_kind: null, media_type: "application/json", bytes: encode(topology).length, sha256: topologyHash, schema_identity: "tilesim.s6_topology_input.v1", contract_status: "supported", content_status: "ready" }
  ];
  const manifest = { schema_version: "tilesim.bridge.artifact_manifest.v2", api_version: "tilesim.bridge.api.v1", schema_set_revision: revision, run_id: runId, artifacts: entries, rejected_artifacts: [] };
  const reports = { run_id: runId, reports: {} };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (pathname === "/api/manifest") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ schema_version: "tilesim.bridge.manifest.v1", api_version: "tilesim.bridge.api.v1", schema_set_revision: revision }) });
    if (pathname === `/api/runs/${runId}/reports`) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reports) });
    if (pathname === `/api/runs/${runId}/artifacts`) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(manifest) });
    if (pathname === `/api/runs/${runId}/files/execution-replay`) return route.fulfill({ status: 200, contentType: "application/json", body: encode(replay) });
    if (pathname === `/api/runs/${runId}/files/input-topology`) return route.fulfill({ status: 200, contentType: "application/json", body: encode(topology) });
    if (pathname === "/api/health") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cli_available: true, execution_ready: true, versions_match: true, state_digests_match: true }) });
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "not mocked" }) });
  });
  await page.evaluate(({ runId }) => localStorage.setItem("tilesim-web.dashboard-state.v2", JSON.stringify({ view: "replay", runId, comparisonIds: [] })), { runId });
  await page.goto(`http://127.0.0.1:5173/replay?run=${runId}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  return { url: page.url(), tokens: await page.locator(".replay-topology__flow-token").count(), flowLinks: await page.locator(".replay-topology__flow-link").count(), text: await page.locator("body").innerText() };
}
