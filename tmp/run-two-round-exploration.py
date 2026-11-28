import json
import time
import urllib.request
import urllib.error

BASE = "http://127.0.0.1:5174"
HEADERS = {
    "Accept": "application/json",
    "Content-Type": "application/json",
    "X-TileSim-Principal": "explore-two-round",
    "X-TileSim-Workspace": "explore-two-round-workspace",
    "X-TileSim-Scopes": "agent:submit_experiment,agent:read_run,agent:read_evidence,agent:read_capability,agent:cancel_experiment,agent:resume_experiment",
}

def request(path, payload=None, method=None, extra=None):
    body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode()
    headers = dict(HEADERS)
    if extra:
        headers.update(extra)
    req = urllib.request.Request(BASE + path, data=body, headers=headers, method=method or ("POST" if body is not None else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=180) as response:
            raw = response.read()
            return response.status, json.loads(raw.decode()) if raw else {}
    except urllib.error.HTTPError as error:
        raw = error.read()
        return error.code, json.loads(raw.decode()) if raw else {}

status, health = request("/api/health")
assert status == 200 and health["execution_ready"] is True, (status, health)
status, manifest = request("/api/manifest")
assert status == 200
backend_keys = ("backend_revision", "backend_branch", "source_revision", "build_revision", "source_state_digest", "build_state_digest", "state_digests_match", "versions_match", "deployment_mode", "deployment_ref", "deployed_at")
backend = {key: health.get(key) for key in backend_keys}
schema = manifest["schema_set_revision"]
catalog = "sha256:726e59ba8b38adc7441b945a0faf47ab5d6f4ab244f76d7fe98b87005fa6aa7b"
budget = {"max_rounds": 2, "max_runs": 2, "max_concurrency": 1, "max_no_improvement": 3, "max_failures": 2, "max_execution_time_ms": 900000, "max_model_calls": 24, "max_tool_calls_per_round": 4}
run_request = {"scenario_id": "s1_des_example", "fidelity_policy": "des", "gpu_participation_mode": "gpu_free", "overrides": {"runtime": {"max_batch_size": 4}}}
body = {
    "context": {
        "context_revision": "explore-two-round-context-1",
        "input_snapshot_digest": "sha256:" + "d" * 64,
        "schema_set_revision": schema,
        "backend_identity": backend,
        "parameter_catalog_revision": catalog,
        "current_page": "experiment",
        "run_id": None,
        "run_context_revision": None,
        "available_parameters": ["/overrides/runtime/max_batch_size"],
        "base_config": {"overrides": {"runtime": {"max_batch_size": 4}}},
    },
    "objective": {"metric_path": "/summary/throughput_requests_per_second", "direction": "maximize"},
    "parameter_grants": [{"pointer": "/overrides/runtime/max_batch_size", "min": 1, "max": 4, "step": 1, "kind": "number"}],
    "base_config": {"overrides": {"runtime": {"max_batch_size": 4}}},
    "run_request": run_request,
    "budget": budget,
}
status, created = request("/api/agent/explorations", body)
assert status == 201, (status, created)
session_id = created["session"]["session_id"]
status, authorized = request(f"/api/agent/explorations/{session_id}/authorization", {"budget": budget})
assert status == 200, (status, authorized)
terminal_states = {"completed", "cancelled", "parameter_validation_failed", "run_failed", "authorization_expired", "authorization_revoked", "budget_exhausted", "context_expired", "recovery_required", "manual_intervention_required"}
detail = None
for _ in range(360):
    status, detail = request(f"/api/agent/explorations/{session_id}")
    assert status == 200, (status, detail)
    if detail["session"]["state"] in terminal_states:
        break
    time.sleep(0.5)
assert detail and detail["session"]["state"] in terminal_states, detail
status, events = request(f"/api/agent/explorations/{session_id}/events?after=0")
assert status == 200
status, runs = request("/api/runs")
assert status == 200
run_records = []
for run in runs.get("runs", []):
    run_id = run.get("run_id")
    if not run_id:
        continue
    status, manifest_doc = request(f"/api/runs/{run_id}/artifacts")
    if status != 200:
        continue
    status, metric_doc = request(f"/api/runs/{run_id}/files/metrics")
    value = None
    if status == 200:
        value = metric_doc.get("summary", {}).get("throughput_requests_per_second")
    run_records.append({"run_id": run_id, "status": run.get("status"), "artifacts": manifest_doc, "metric_path": "/summary/throughput_requests_per_second", "metric_value": value})
result = {"session_id": session_id, "session": detail["session"], "summary": detail["detail"].get("summary"), "events": events, "runs": run_records, "provenance": detail.get("provenance")}
print(json.dumps(result, ensure_ascii=False, indent=2))
