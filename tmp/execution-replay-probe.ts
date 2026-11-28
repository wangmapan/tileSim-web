import fs from "node:fs";
import { normalizeCollectiveSteps, normalizeFabricRoutes, normalizeTopologyInput } from "../src/features/execution-replay/model/normalize";

const root = JSON.parse(fs.readFileSync("D:/tileSim-web/tmp/bridge-replay-state2/runs/run-20261026-144304-1694ffcc/execution-replay.json", "utf8"));
const topology = JSON.parse(fs.readFileSync("D:/tileSim-web/tmp/bridge-replay-state2/runs/run-20261026-144304-1694ffcc/input-topology.json", "utf8"));
const payload = { value: root, artifactId: "execution-replay", sha256: "x", schemaIdentity: "tilesim.execution_replay.v1", availability: "available" as const };
const routes = normalizeFabricRoutes(payload, root.run_id, normalizeTopologyInput({ value: topology, artifactId: "input-topology", sha256: "y", schemaIdentity: "tilesim.s6_topology_input.v1", availability: "available" }, root.run_id));
const collective = normalizeCollectiveSteps(payload, root.run_id);
console.log(JSON.stringify({ routes: routes.routes.length, events: routes.events.length, availability: routes.availability, state: routes.state, collective: collective.steps.length, collectiveAvailability: collective.availability, first: routes.routes[0] }));
