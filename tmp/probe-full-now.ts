import fs from "node:fs";
import { normalizeReplayDocument } from "../src/features/execution-replay/model/normalize";

const dir = "D:/tileSim-web/tmp/bridge-replay-state2/runs/run-20261026-144304-1694ffcc";
const read = (name: string) => JSON.parse(fs.readFileSync(`${dir}/${name}`, "utf8"));
const runId = read("execution-replay.json").run_id;
const payload = (name: string, artifactId: string, schemaIdentity: string, value = read(name)) => ({
  value,
  artifactId,
  sha256: "x".repeat(64),
  schemaIdentity,
  availability: "available" as const,
});
const document = normalizeReplayDocument({
  runId,
  envelope: read("execution-envelope.json"),
  runtimeEvents: payload("runtime-events.json", "runtime-events", "tilesim.s1_runtime_event_trace.v1"),
  runtimeRequests: payload("runtime-requests.json", "runtime-requests", "tilesim.s1_runtime_request_summaries.v1"),
  fabricRoutes: payload("execution-replay.json", "execution-replay", "tilesim.execution_replay.v1"),
  collectiveSteps: payload("execution-replay.json", "execution-replay", "tilesim.execution_replay.v1"),
  topology: payload("input-topology.json", "input-topology", "tilesim.s6_topology_input.v1"),
  metrics: read("metrics.json"),
});
console.log(JSON.stringify({
  start: document.startPs,
  end: document.endPs,
  hasValidRange: document.hasValidRange,
  status: document.coverage.status,
  statuses: {
    stages: document.coverage.stages,
    runtimeEvents: document.coverage.runtimeEvents,
    requestSummaries: document.coverage.requestSummaries,
    phaseFabric: document.coverage.phaseFabric,
    fabricRoutes: document.coverage.fabricRoutes,
    topology: document.coverage.topology,
    collectiveSteps: document.coverage.collectiveSteps,
  },
  counts: {
    stages: document.stages.length,
    events: document.events.length,
    routes: document.routes.length,
    fabricEvents: document.fabricEvents.length,
    collective: document.collective.steps.length,
  },
  reasons: document.coverage.reasons,
}));
