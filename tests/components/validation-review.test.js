/** @vitest-environment jsdom */

import { enableAutoUnmount, mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ValidationView from "../../src/views/ValidationView.vue";
import { setLocale } from "../../src/i18n";
import { useDashboard } from "../../src/store/dashboard";
import fixtures from "../fixtures/report-bundles.json";

const { state } = useDashboard();
function reports(id) {
  return structuredClone(fixtures.cases.find((item) => item.id === id).reports);
}
function render() {
  return mount(ValidationView, {
    global: {
      stubs: {
        ArtifactEvidenceLink: { props: ["sourcePath"], template: '<a :data-source="sourcePath" />' },
      },
    },
  });
}

enableAutoUnmount(afterEach);
const initialBundle = state.bundle;
beforeEach(() => {
  setLocale("en-US");
  state.bundle = {
    ...initialBundle,
    validation: reports("synthetic-s1-s6-complete").validation,
    metrics: reports("held-out-s1-s6").metrics,
  };
});
afterEach(() => {
  state.bundle = initialBundle;
  setLocale("zh-CN");
});

describe("validation report review", () => {
  it("leads with the validation report's claim, even when the metrics report has held-out provenance", async () => {
    const wrapper = render();
    const summary = wrapper.get('[data-help-anchor="validation-scope"]');
    expect(summary.get("h2").text()).toBe("Exploratory claims");
    expect(summary.text()).toContain("Synthetic consistency only.");
    expect(summary.text()).toContain("Uncalibrated");
    expect(summary.text()).not.toMatch(/Technical field:|calibration_level =/);
    expect(summary.find('[data-source="validation:/trace_provenance/calibration_level"]').exists()).toBe(true);
    expect(summary.text()).toContain("Synthetic consistency check");
    expect(summary.text()).toContain("Production use requires separate validation.");
    expect(summary.text()).not.toContain("Held-out validation");
    expect(summary.get('[data-help-anchor="validation-gaps"] dd').text()).toBe("1");
    expect(summary.text()).not.toMatch(/blocker/i);
    expect(summary.text()).toContain("95%");
    expect(summary.get(".validation-coverage-summary dt small").text()).toBe("Field coverage, not accuracy");

    delete state.bundle.validation.trace_provenance;
    await nextTick();
    expect(summary.get("h2").text()).toBe("Synthetic consistency only.");
    delete state.bundle.validation.claim_scope_summary;
    await nextTick();
    expect(summary.get("h2").text()).toBe("Not provided by report");
    state.bundle.validation = reports("held-out-s1-s6").validation;
    await nextTick();
    expect(wrapper.get("#validation-claim").text()).toBe("Held-out validation");
  });

  it("distinguishes missing counts and coverage from reported zeros independently of check outcomes", async () => {
    state.bundle.validation.checks[0].status = "fail";
    delete state.bundle.validation.open_gaps;
    delete state.bundle.validation.completeness;
    const wrapper = render();
    const values = () => wrapper.findAll(".validation-coverage-summary dd").map((field) => field.text());
    expect(values()).toEqual(["Not reported", "Not reported"]);
    state.bundle.validation.open_gaps = [];
    state.bundle.validation.completeness = 0;
    state.bundle.validation.resolution_control = { not_covered_count: 3 };
    await nextTick();
    expect(values()).toEqual(["0", "0%", "3"]);
  });

  it("keeps gap pointers, requested and actual fidelity, checks, and coverage inside the closed details layer", async () => {
    const wrapper = render();
    const details = wrapper.get('[data-help-anchor="validation-details"]');
    expect(details.element.open).toBe(false);
    await details.get("summary").trigger("click");
    expect(details.element.open).toBe(true);
    expect(details.get(".gap-panel a").attributes("data-source")).toBe("validation:/open_gaps/0");
    const fidelity = details.get('[data-help-anchor="validation-fidelity"]');
    await fidelity.get("summary").trigger("click");
    const analytical = fidelity.findAll(".fidelity-row")[2];
    expect(
      analytical.findAll(".fidelity-value").map((item) => [item.get("small").text(), item.get("b").text()]),
    ).toEqual([
      ["Requested simulation fidelity", "Discrete-event simulation (DES)"],
      ["Actual simulation fidelity", "Analytical estimation"],
    ]);
    expect(analytical.text()).not.toMatch(/requested_fidelity|actual_fidelity|Backend original:/);
    expect(analytical.get("a").attributes("data-source")).toBe("validation:/resolution_entries/2");
    const checks = details
      .findAll(".validation-disclosure")
      .find((item) => item.text().includes("Individual validation records"));
    await checks.get("summary").trigger("click");
    expect(checks.get(".check-row a").attributes("data-source")).toBe("validation:/checks/0");
    const coverage = details.get(".coverage-panel");
    const checkCoverage = coverage.get('[data-coverage-group="validation-checks-refs"] .coverage-diagnostics');
    await checkCoverage.get("summary").trigger("click");
    expect(checkCoverage.text()).toContain("evidence_refs");
  });
});
