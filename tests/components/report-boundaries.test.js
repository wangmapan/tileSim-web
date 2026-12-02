/** @vitest-environment jsdom */

import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createPinia } from "pinia";
import { createRouter, createMemoryHistory } from "vue-router";
import ExecutionView from "../../src/views/ExecutionView.vue";
import MetricsView from "../../src/views/MetricsView.vue";
import UnsupportedSchemaView from "../../src/views/UnsupportedSchemaView.vue";
import { useDashboard } from "../../src/store/dashboard";
import { fixtureCase } from "../helpers/fixtures";

const { applyBundle } = useDashboard();

async function mountExecution(fixture) {
  applyBundle(fixture.reports, { runName: fixture.id, inputs: fixture.inputs });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/execution", component: ExecutionView }],
  });
  await router.push("/execution");
  return mount(ExecutionView, {
    global: {
      plugins: [createPinia(), router],
      stubs: {
        ExecutionVisualizationPanel: true,
        RuntimeEvidencePanel: true,
        OperatorEvidencePanel: true,
        ReportCoveragePanel: true,
        ArtifactEvidenceLink: { props: ["sourcePath"], template: '<a :data-source="sourcePath" />' },
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
});

describe("report boundary components", () => {
  it.each([
    ["metrics", MetricsView, "communication", "metrics-summary"],
    ["execution", ExecutionView, "request-evidence", "execution-flow"],
  ])(
    "opens and closes evidence within %s while preserving the run and keyboard focus",
    async (name, view, id, summary) => {
      const fixture = fixtureCase("synthetic-s1-s6-complete");
      applyBundle(fixture.reports, { runId: "run-review", runName: fixture.id, inputs: fixture.inputs });
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: `/${name}`, name, component: view }],
      });
      const query = { run: "run-review", evidence_request: "req-0" };
      await router.push({ name, query, hash: `#${id}` });
      const wrapper = mount(view, {
        attachTo: document.body,
        global: {
          plugins: [createPinia(), router],
          stubs: {
            RequestEvidenceSection: true,
            CommunicationEvidenceSection: true,
            RequestEvidenceAction: true,
            ExecutionVisualizationPanel: true,
            RuntimeEvidencePanel: true,
            OperatorEvidencePanel: true,
            ArtifactEvidenceLink: true,
            ReportCoveragePanel: true,
          },
        },
      });
      try {
        const trigger = wrapper.get(`#show-${id}`);
        const core = wrapper.get(`[data-help-anchor="${summary}"]`).element;
        expect(document.activeElement).toBe(wrapper.get(`#${id}`).element);
        expect(trigger.attributes("aria-expanded")).toBe("true");
        await wrapper.get(`#${id} header button`).trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual(query);
        expect(router.currentRoute.value.hash).toBe("");
        expect(wrapper.find(`#${id}`).exists()).toBe(false);
        expect(document.activeElement).toBe(trigger.element);
        await trigger.trigger("click");
        await flushPromises();
        expect(router.currentRoute.value.hash).toBe(`#${id}`);
        expect(document.activeElement).toBe(wrapper.get(`#${id}`).element);
        expect(wrapper.get(`[data-help-anchor="${summary}"]`).element).toBe(core);
      } finally {
        wrapper.unmount();
      }
    },
  );

  it("shows execution fidelity and links its record without printing a source expression", async () => {
    const fixture = fixtureCase("synthetic-s1-s6-complete");
    const wrapper = await mountExecution(fixture);
    const detail = wrapper.get("#execution-layer-detail");
    expect(detail.get(".layer-status-summary").text()).toContain("离散事件模拟（DES）");
    const index = fixture.reports.validation.resolution_entries.findIndex((entry) => entry.subsystem === "S1");
    expect(detail.get(".layer-status-summary a").attributes("data-source")).toBe(
      `validation:/resolution_entries/${index}`,
    );
    expect(detail.text()).not.toMatch(/actual_fidelity =|evidenceState =|metrics\.request_metrics/);
    wrapper.unmount();
  });

  it("keeps reported evidence and its original wording when implementation notes are partial", async () => {
    const fixture = fixtureCase("synthetic-s1-s6-complete");
    const entry = fixture.reports.run.multi_granularity_profile.entries.find((item) => item.subsystem === "S1");
    entry.evidence = "Runtime DES evidence is present.";
    entry.gap = "   ";
    const wrapper = await mountExecution(fixture);
    try {
      const panel = wrapper.get(".layer-context-disclosure");
      expect(panel.findAll("dt").map((term) => term.text())).toEqual([
        "报告说明",
        "当前实现证据",
        "独立 canonical trace",
      ]);
      expect(panel.text()).toContain("Fixture runtime stage.");
      expect(panel.text()).toContain("包含推理引擎与服务运行时模块的 DES 证据。");
      expect(panel.findAll(".execution-note-original p").map((note) => note.text())).toEqual([
        "Fixture runtime stage.",
        entry.evidence,
      ]);
      expect(panel.text()).not.toContain("本次报告没有提供说明。");
    } finally {
      wrapper.unmount();
    }
  });

  it("shows one empty note and the trace boundary when all layer explanations are absent", async () => {
    const fixture = fixtureCase("synthetic-s1-s6-complete");
    delete fixture.reports.execution_envelope.stages.find((item) => item.subsystem === "S1").detail;
    delete fixture.reports.validation.resolution_entries.find((item) => item.subsystem === "S1").detail;
    const wrapper = await mountExecution(fixture);
    try {
      const panel = wrapper.get(".layer-context-disclosure");
      expect(panel.findAll("dd").map((value) => value.text())).toEqual([
        "本次报告没有提供说明。",
        "当前网页报告包未提供",
      ]);
      expect(panel.find(".execution-report-note").exists()).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it("renders expected-absence boundary metrics with the five-state label while preserving real zero", () => {
    const fixture = fixtureCase("boundary-expected-absence");
    applyBundle(fixture.reports, { runName: fixture.id, inputs: fixture.inputs });
    const wrapper = mount(MetricsView, {
      global: {
        stubs: {
          RunBoundEvidencePanel: true,
          RequestEvidenceAction: true,
          RouterLink: { template: "<a><slot /></a>" },
        },
      },
    });
    // C0-7: the boundary fixture declares `expected_absence` for S1/S6, so the
    // metrics resolve to the dedicated 预期缺省 state instead of collapsing into
    // a generic 不适用 label. The metric must never fall back to an invented 0.
    expect(wrapper.text()).toContain("预期缺省");
    expect(wrapper.text()).not.toContain("不适用");
    expect(wrapper.text()).toContain("0/0 请求完成");
    expect(wrapper.text()).toContain("吞吐");
    expect(wrapper.text()).not.toContain("NaN");
  });

  it("shows an unknown-schema fallback and exposes the lazy complete-JSON viewer", () => {
    const fixture = fixtureCase("unknown-run-schema");
    applyBundle(fixture.reports, { runName: fixture.id, inputs: fixture.inputs });
    const wrapper = mount(UnsupportedSchemaView);
    expect(wrapper.text()).toContain("结构化视图尚未适配该报告版本");
    expect(wrapper.text()).toContain("wind_tunnel.run.v999");
    expect(wrapper.find(".json-artifact-panel").exists()).toBe(true);
  });
});
