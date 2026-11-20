import { afterEach, describe, expect, it, vi } from "vitest";
import { bridgeApi } from "../../src/lib/api";
import { queryClient } from "../../src/lib/query-client";
import { fetchBridgeBootstrap } from "../../src/features/bridge-status/queries";

afterEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
});

describe("bridge bootstrap", () => {
  it("publishes the connection before the descriptor requests finish", async () => {
    let release!: (value: never) => void;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const manifest = {
      legacy_unversioned: false,
      schema_set_revision: "rev-bootstrap-test",
      experiment_descriptor: { schema_identity: "tilesim.experiment" },
      evidence_agent: null,
      agent_orchestration_capability: null,
    };
    vi.spyOn(bridgeApi, "manifest").mockResolvedValue(manifest as never);
    vi.spyOn(bridgeApi, "health").mockResolvedValue({ versions_match: true, execution_ready: true } as never);
    vi.spyOn(bridgeApi, "catalog").mockResolvedValue({ scenarios: [] } as never);
    vi.spyOn(bridgeApi, "capabilities").mockResolvedValue({ run_surface: {} } as never);
    vi.spyOn(bridgeApi, "experimentSchema").mockReturnValue(gate as never);

    let published = false;
    const pending = fetchBridgeBootstrap({
      refresh: true,
      onConnection() {
        published = true;
      },
    });
    await vi.waitFor(() => expect(published).toBe(true));
    expect(bridgeApi.experimentSchema).toHaveBeenCalled();
    release({ schema_set_revision: "rev-bootstrap-test" } as never);
    await pending;
  });
});
