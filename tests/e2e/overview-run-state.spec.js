import { createHash } from "node:crypto";
import { test, expect } from "@playwright/test";
import { demoBundle } from "../../src/data/demo.js";

const runId = "run-overview-state";
const revision = `sha256:${"1".repeat(64)}`;

async function openOverview(page, { status, reports = {}, input = false, name }) {
  const files = { ...reports };
  if (input) files["input-runtime-trace"] = { trace_name: "state-fixture" };
  const entries = Object.entries(files).map(([id, value]) => {
    const text = JSON.stringify(value);
    return {
      artifact_id: id,
      file_name: `${id}.json`,
      bytes: Buffer.byteLength(text),
      sha256: createHash("sha256").update(text).digest("hex"),
      media_type: "application/json",
      schema_identity: "",
      report_kind: id === "run-result" ? "run" : id === "input-runtime-trace" ? null : id,
      contract_status: "legacy_compatibility",
    };
  });
  const responses = {
    "/api/health": { cli_available: true, execution_ready: true, versions_match: true },
    "/api/catalog": {},
    "/api/capabilities": {},
    "/api/manifest": {
      schema_version: "tilesim.bridge.manifest.v1",
      api_version: "tilesim.bridge.api.v1",
      schema_set_revision: revision,
      error_schema_version: "tilesim.bridge.error.v1",
      artifact_manifest_schema_version: "tilesim.bridge.artifact_manifest.v2",
      run_creation: { idempotency_header: "Idempotency-Key", idempotency_required: true },
      run_events: { resume_header: "Last-Event-ID", media_type: "text/event-stream" },
    },
    "/api/runs": {
      runs: [
        {
          run_id: runId,
          run_name: name,
          status,
          ...(status === "failed"
            ? { failure_code: "cli_nonzero_exit", error: "CLI stopped", stderr_summary: "stack frame 42", exit_code: 8 }
            : {}),
        },
      ],
    },
    [`/api/runs/${runId}/artifacts`]: {
      run_id: runId,
      schema_version: "tilesim.bridge.artifact_manifest.v2",
      api_version: "tilesim.bridge.api.v1",
      schema_set_revision: revision,
      artifacts: entries,
      rejected_artifacts: [],
    },
    ...Object.fromEntries(Object.entries(files).map(([id, value]) => [`/api/runs/${runId}/files/${id}`, value])),
  };
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => {
      const payload = responses[new URL(route.request().url()).pathname];
      return route.fulfill({ status: payload ? 200 : 404, json: payload ?? { error: "absent in fixture" } });
    },
  );
  await page.goto(`/overview?run=${runId}`);
}

test("a named run leads with its result and keeps backend interpretation in one disclosure", async ({ page }) => {
  const name = "Batch sweep / grouped requests";
  await openOverview(page, {
    name,
    status: "completed",
    reports: {
      "run-result": { ...demoBundle.run, next_action: "Inspect the reported queue." },
      metrics: demoBundle.metrics,
    },
  });
  const result = page.locator('[data-help-anchor="overview-status"]');
  await expect(result.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await expect(result.locator('[data-help-anchor="overview-metrics"]')).toContainText("3 / 3");
  const details = page.locator(".overview-report-details");
  await expect(details.getByText(demoBundle.run.cause)).toBeHidden();
  await details.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(details.getByText(demoBundle.run.cause)).toBeVisible();
  await expect(details.getByText("Inspect the reported queue.")).toBeVisible();
});

test("an input-only run offers experiment setup and retains its raw input", async ({ page }) => {
  await openOverview(page, { status: "incomplete", input: true });
  const state = page.getByRole("region", { name: "此运行尚无报告" });
  await expect(state).toContainText(runId);
  await expect(page.locator(".overview-stage, [data-help-anchor='overview-metrics']")).toHaveCount(0);
  const artifacts = page.locator(".artifact-disclosure");
  await artifacts.locator("summary").click();
  await expect(artifacts.getByRole("link")).toHaveAttribute("href", `/api/runs/${runId}/files/input-runtime-trace`);
  await state.getByRole("button", { name: "配置新实验" }).click();
  await expect(page).toHaveURL(new RegExp(`/experiment\\?run=${runId}$`));
});

test("a failed run without reports keeps a retry action and omits empty evidence panels", async ({ page }) => {
  await openOverview(page, { status: "failed" });
  const state = page.getByRole("region", { name: "运行失败" });
  await expect(state).toContainText("CLI stopped");
  await expect(
    page.locator(".overview-stage, .artifact-disclosure, [data-help-anchor='overview-metrics']"),
  ).toHaveCount(0);
  await state.getByRole("button", { name: "返回实验配置并重试" }).click();
  await expect(page).toHaveURL(new RegExp(`/experiment\\?run=${runId}$`));
});

test("a failed run exposes keyboard-accessible diagnostics and its partial metrics", async ({ page }) => {
  await openOverview(page, { status: "failed", reports: { metrics: demoBundle.metrics } });
  const state = page.getByRole("region", { name: "运行失败" });
  await expect(state).toContainText("cli_nonzero_exit");
  await expect(state.getByText("stack frame 42")).toBeHidden();
  await state.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(state.getByText("stack frame 42")).toBeVisible();
  await expect(page.getByRole("button", { name: "查看性能与瓶颈" })).toBeVisible();
  await page.getByRole("button", { name: "查看性能与瓶颈" }).click();
  await expect(page).toHaveURL(new RegExp(`/metrics\\?run=${runId}$`));
});
