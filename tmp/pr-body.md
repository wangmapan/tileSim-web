## Summary

This PR updates the existing `codex/experiment-layout-polish` branch and adds a real end-to-end operator execution path:

- Adds formal `CreateRunRequest.execution_input` contracts for Kernel strategy, TileLang source selection, and execution partition programs.
- Adds structured and advanced JSON authoring in the experiment page, including selector/shape/dtype/resource/placement/dependency/buffer validation and fail-closed unsupported states.
- Sends each selected configuration through Bridge preflight and the real TileSimCLI. Kernel input is lowered into `dense_execution.kernel_execution`, TileLang source is parsed by the trusted isolated AST path, and partitions use `--execution-partitions`.
- Rejects partial backend consumption and never silently falls back to default model execution.
- Publishes input/config/source/program SHA provenance and verified execution/source-semantics artifacts.
- Adds Kernel, source, partition, buffer, Rank, request-metric, and reported timing evidence to the existing execution inspector and shared replay clock.
- Adds explicit TP2/rank-program/output-admission coverage plus allreduce/sendrecv and finite-buffer integration coverage.

The branch also retains the earlier workbench, Agent Harness, replay, topology, deployment, and diagnostic changes that were already part of the open PR.

## Verification

- Bridge: `python -m unittest test_server.py test_operator_execution.py` — **219 passed**.
- Operator frontend unit/component tests — **38 passed**.
- Native operator Playwright flow against an isolated Bridge and TileSimCLI — **7 passed**.
- `pnpm contracts:check`, `pnpm docs:check`, `pnpm deps:check`, `pnpm typecheck`, `pnpm build`, `git diff --check` — passed.
- Task-owned ESLint and Prettier checks — passed.
- Native fixture CLI SHA256: `6073b64576eee4cf966abc8eab4ac512899bb1e89d75ec53fbcae79ce7990132`.

## Known repository gates

- Full Vitest: **1512 passed / 8 skipped / 1 failed**; the failure is the pre-existing missing English translation for `拓扑输入` in `TopologyGraphEditor`.
- Full lint remains blocked by four pre-existing errors in `ReplayTopologyCanvas.vue` and temporary Playwright files.
- Full format check remains blocked by pre-existing formatting in 129 repository/generated/temporary files.
- The normal fixture E2E suite and backend CTest were not rerun in this operator-specific pass.

## Evidence boundaries

Results remain explicitly scoped as `cpu_source_semantics_and_synthetic_consistency`, with declared cost `declared_uncalibrated_not_compiled_gpu_timing` and Kernel timing `modeled_synchronized_waves_not_measured_cta_timing`. No GPU compilation, measured CTA timing, numerical-correctness claim, real-trace calibration, or held-out validation is claimed. Arbitrary PTX/SASS, Split-K, autotuning, per-instance Kernel strategies, and Web restore remain unsupported.

## Safety and scope

- No changes were made to `D:/tileSim`.
- `127.0.0.1:5173` was not replaced.
- `tmp/` artifacts are excluded from the commit.
- The PR was updated through the GitHub API because the local Git HTTPS push path was reset by the network.
