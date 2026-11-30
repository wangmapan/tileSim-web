<script setup lang="ts">
import { ArrowRight, Braces, ChevronDown, FileJson, Play, Workflow } from "@lucide/vue";
import StatCard from "../components/StatCard.vue";
import OverviewRunState from "../components/OverviewRunState.vue";
import { reportKinds } from "../lib/reports";
import StatusPill from "../components/StatusPill.vue";
import InlineHelp from "../components/InlineHelp.vue";
import UtilizationMeasure from "../components/ui/UtilizationMeasure.vue";
import ArtifactEvidenceLink from "../components/ArtifactEvidenceLink.vue";
import "../styles/workbench.css";
import { computed } from "vue";
import { formatNumber, formatPercent } from "../lib/format";
import { rawArtifactUrl } from "../features/inspect-artifact";
import { useDashboard } from "../store/dashboard";
import { useI18n } from "../i18n";
import type { LosslessInteger, SourcedValue } from "../contracts/report-model";
import {
  availabilityDescription,
  availabilityLabel,
  AvailabilityBadge,
  buildRunVerdict,
  ReportCoveragePanel,
} from "../features/report-coverage";
import { useResultPageAccess } from "../features/result-surface";

const { state, dashboardView, setView } = useDashboard();
const { access, operator, source, sources } = useResultPageAccess(state);
const { t } = useI18n();
const kernelShape = computed(() => {
  const parameters = source.value?.parameters;
  if (!parameters || parameters.M == null || parameters.N == null || parameters.K == null) return "";
  return `${parameters.M}×${parameters.N}×${parameters.K}`;
});
const replacementSummary = computed(() => {
  const rows = sources.value;
  if (!rows.length) return { value: t("未报告"), hint: t("这次运行没有替换来源摘要") };
  if (rows.length === 1) {
    return {
      value: rows[0]?.selection_id || t("未报告"),
      hint: kernelShape.value || rows[0]?.cost_scope || t("单步替换"),
    };
  }
  const ids = rows.map((row) => row.selection_id).filter(Boolean);
  return {
    value: t("{count} 处替换", { count: rows.length }),
    hint: ids.length ? ids.join(" · ") : t("多步替换"),
  };
});
const networkSummary = computed(() => state.bundle.metrics?.system_summary);
const previewDomains = computed(() => networkSummary.value?.fabric_domain_utilization?.slice(0, 6) || []);
const runVerdict = computed(() => buildRunVerdict(state.bundle));
const selectedRun = computed(() => state.history.runs.find((run) => run.run_id === state.runId));
const hasReports = computed(() => reportKinds.some((kind) => state.bundle[kind] != null));
const failedRun = computed(() => (selectedRun.value?.status === "failed" ? selectedRun.value : null));

/**
 * C0-7: the availability of a value is one of five distinct states, never
 * collapsed into a shared "—" or "not applicable" placeholder.
 */
function stateText(metric: SourcedValue<number | LosslessInteger>, format: (value: unknown) => string): string {
  return metric.availability === "available" ? format(metric.value) : availabilityLabel(metric.availability);
}

function stateHint(metric: SourcedValue<number | LosslessInteger>, fallback: string): string {
  return metric.availability === "available" ? fallback : availabilityDescription(metric.availability);
}

function metricTone(metric: SourcedValue<number | LosslessInteger>) {
  return metric.availability === "available" ? "accent" : "muted";
}

function countText(value: unknown) {
  return formatNumber(value, 0);
}

function durationText(value: unknown) {
  return formatNumber(value);
}

const artifactCopy: Record<string, [string, string]> = {
  "input-runtime-trace": ["Runtime trace", "输入"],
  "input-topology": ["Fabric topology", "输入"],
  "input-design-space-candidates": ["Design-space candidates", "输入"],
  "run-result": ["Run result", "结果"],
  metrics: ["Metrics", "结果"],
  validation: ["Validation", "证据"],
  "tail-cause-chain": ["Tail cause chain", "证据"],
  "execution-envelope": ["Execution envelope", "事件"],
  "design-space": ["Design space", "结果"],
};
const artifacts = computed(() =>
  (state.artifactManifest?.artifacts || []).map((entry) => ({
    id: entry.artifact_id,
    label: artifactCopy[entry.artifact_id]?.[0] || entry.file_name,
    kind: artifactCopy[entry.artifact_id]?.[1] || "工件",
    bytes: entry.bytes,
  })),
);
const primarySubsystemName = computed(() => {
  const subsystem = state.bundle.run?.bottleneck_report?.primary_subsystem;
  const labels: Record<string, string> = {
    S0: "工作负载抽象与负载描述语言模块",
    S1: "推理引擎与服务运行时模块",
    S2: "执行语义建模模块",
    S3: "KV Cache 建模模块",
    S4: "设备性能建模模块",
    S5: "集合通信语义模块",
    S6: "网络与硬件资源模块",
  };
  return labels[subsystem || ""] ? t(labels[subsystem || ""]) : subsystem || t("未报告");
});
</script>

<template>
  <div class="view-stack overview-view">
    <OverviewRunState
      v-if="failedRun || !hasReports"
      :run-id="state.runId"
      :failure="failedRun"
      @configure="setView('experiment')"
    />
    <section v-if="state.isDemo && hasReports" class="demo-notice">
      <div>
        <Braces :size="18" /><span
          ><strong>{{ t("正在浏览内置示例") }}</strong
          >{{ t("内置数据，非本地运行") }}</span
        >
      </div>
      <button class="text-button" @click="setView('history')">{{ t("打开已有运行") }}<ArrowRight :size="15" /></button>
    </section>

    <template v-if="hasReports">
      <section class="overview-stage" data-help-anchor="overview-status">
        <div class="overview-lead" data-help-anchor="overview-finding">
          <div class="overview-lead__status">
            <h2>{{ t("运行摘要") }}</h2>
            <StatusPill :value="failedRun ? 'failed' : dashboardView.overview.status.value || 'unknown'" />
          </div>
          <article v-if="state.bundle.run?.bottleneck_report" class="finding-panel">
            <p>{{ t("主要瓶颈 · 后端报告") }}</p>
            <h3>{{ primarySubsystemName }}</h3>
            <button
              v-if="access.attribution?.enabled !== false"
              class="button"
              :class="failedRun ? 'button--secondary' : 'button--primary'"
              @click="setView('attribution')"
            >
              {{ t("查看归因证据") }}<ArrowRight :size="16" />
            </button>
          </article>
          <article v-else class="finding-panel">
            <h3>{{ t("未提供瓶颈报告") }}</h3>
            <button v-if="!failedRun" class="button button--primary" @click="setView('experiment')">
              <Play :size="16" />{{ t("配置新实验") }}
            </button>
          </article>
        </div>
        <div class="hero-measure">
          <span class="hero-measure__label">{{ t("报告模拟时长") }}</span>
          <div>
            <strong>{{ stateText(dashboardView.overview.endToEndLatencyUs, durationText) }}</strong>
            <small v-if="dashboardView.overview.endToEndLatencyUs.availability === 'available'">µs</small>
          </div>
        </div>
      </section>

      <section class="stat-grid stat-grid--three" data-help-anchor="overview-metrics">
        <StatCard
          v-if="operator"
          :label="t('替换来源')"
          :value="replacementSummary.value"
          :hint="replacementSummary.hint"
        />
        <StatCard
          v-else
          :label="t('吞吐')"
          :value="
            stateText(dashboardView.overview.throughputRequestsPerSecond, (value) => `${formatNumber(value)} req/s`)
          "
          :hint="stateHint(dashboardView.overview.throughputRequestsPerSecond, '')"
          :tone="metricTone(dashboardView.overview.throughputRequestsPerSecond)"
        />
        <StatCard
          :label="t('已完成请求 / 总请求')"
          :value="`${stateText(dashboardView.overview.completedRequestCount, countText)} / ${stateText(dashboardView.overview.requestCount, countText)}`"
          :tone="metricTone(dashboardView.overview.completedRequestCount)"
        />
        <StatCard
          :label="t('验证字段覆盖度')"
          :value="stateText(dashboardView.overview.validationCompleteness, (value) => formatPercent(value))"
          :hint="stateHint(dashboardView.overview.validationCompleteness, t('字段覆盖，非准确率'))"
          :tone="metricTone(dashboardView.overview.validationCompleteness)"
        />
      </section>

      <nav class="overview-analysis-index" :aria-label="t('分析路径')" data-help-anchor="overview-actions">
        <button v-if="access.execution?.enabled !== false" class="button" @click="setView('execution')">
          {{ t("查看执行过程") }}<Workflow :size="16" />
        </button>
        <button v-if="access.metrics?.enabled !== false" class="button" @click="setView('metrics')">
          {{ t("查看性能指标") }}<ArrowRight :size="16" />
        </button>
        <button class="button" @click="setView('validation')">{{ t("结果可信度") }}</button>
      </nav>

      <section v-if="!operator" class="overview-observation-layout">
        <article class="overview-network-observation">
          <header class="workbench-section-heading">
            <div>
              <h2>
                {{ t("通信域观测") }}
                <InlineHelp
                  :text="
                    t(
                      '按报告顺序显示前 {count} 个域；占用不等于拥塞或瓶颈排名。延迟沿用报告字段，不相加解释为请求耗时。',
                      {
                        count: previewDomains.length,
                      },
                    )
                  "
                />
              </h2>
            </div>
            <button class="text-button" @click="setView('fabric')">
              {{ t("查看网络与通信") }}<ArrowRight :size="16" />
            </button>
          </header>
          <template v-if="previewDomains.length">
            <div class="overview-domain-summary" role="list" :aria-label="t('通信域利用率摘要')">
              <div
                v-for="(domain, index) in previewDomains"
                :key="`${domain.domain_id}-${index}`"
                class="overview-domain-summary__item"
                role="listitem"
              >
                <strong class="overview-domain-summary__name" :title="domain.domain_id">{{ domain.domain_id }}</strong>
                <UtilizationMeasure :value="domain.utilization_ratio" :text="formatPercent(domain.utilization_ratio)" />
              </div>
            </div>
            <details class="overview-network-details">
              <summary>
                <span>{{
                  t("查看预览明细（{shown}/{total} 个域）", {
                    shown: previewDomains.length,
                    total: networkSummary?.fabric_domain_utilization?.length ?? 0,
                  })
                }}</span>
                <ChevronDown :size="15" aria-hidden="true" />
              </summary>
              <div class="table-wrap overview-network-scroll" role="region" :aria-label="t('通信域观测')" tabindex="0">
                <table class="overview-network-table">
                  <thead>
                    <tr>
                      <th scope="col">{{ t("域") }}</th>
                      <th scope="col">{{ t("利用率") }}<small>0–100%</small></th>
                      <th scope="col" class="numeric">{{ t("队列延迟") }}<small>µs</small></th>
                      <th scope="col" class="numeric">{{ t("拥塞延迟") }}<small>µs</small></th>
                    </tr>
                  </thead>
                  <tbody class="overview-domain-list">
                    <tr v-for="(domain, index) in previewDomains" :key="`${domain.domain_id}-${index}`">
                      <th scope="row">{{ domain.domain_id }}</th>
                      <td>
                        <UtilizationMeasure
                          :value="domain.utilization_ratio"
                          :text="formatPercent(domain.utilization_ratio)"
                        />
                      </td>
                      <td class="numeric">{{ formatNumber(domain.queue_delay_us) }}</td>
                      <td class="numeric">{{ formatNumber(domain.congestion_delay_us) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </details>
          </template>
          <div v-else class="overview-network-empty">
            <p>{{ t("尚无通信域占用记录") }}</p>
            <span>{{ t("当前报告未提供逐域占用，不以请求数或总时长推算。") }}</span>
          </div>
        </article>
      </section>

      <details v-if="state.bundle.run?.bottleneck_report" class="finding-raw-disclosure">
        <summary>{{ t("查看后端原始说明") }}<ChevronDown :size="15" /></summary>
        <strong>{{ state.bundle.run.bottleneck_report.title }}</strong>
        <p>{{ state.bundle.run.bottleneck_report.detail }}</p>
      </details>
      <details v-if="dashboardView.overview.claimSummary.value" class="hero-technical-summary">
        <summary>{{ t("证据范围") }}<ChevronDown :size="14" /></summary>
        <p>{{ dashboardView.overview.claimSummary.value }}</p>
      </details>
    </template>

    <details v-if="state.runId && artifacts.length" class="panel artifact-disclosure">
      <summary>
        <span
          ><FileJson :size="18" /><span
            ><strong>{{ t("原始工件") }}</strong></span
          ></span
        >
        <span>{{ artifacts.length }} {{ t("个文件") }} <ChevronDown :size="16" /></span>
      </summary>
      <div class="artifact-grid artifact-grid--disclosed">
        <a
          v-for="artifact in artifacts"
          :key="artifact.id"
          :href="rawArtifactUrl(state.runId, artifact.id)"
          target="_blank"
          rel="noopener"
          class="artifact-link"
        >
          <FileJson :size="18" /><span
            ><strong>{{ artifact.label }}</strong
            ><small>{{ t(artifact.kind) }} · {{ formatNumber(artifact.bytes, 0) }} bytes</small></span
          ><ArrowRight :size="15" />
        </a>
      </div>
    </details>

    <!--
      C0-1 #7b: `cause` and `next_action` are the run report's own verdict and sit at the
      same level of the payload. They are rendered together, verbatim, at the end of the
      page, below the domain comparison. `next_action` is never demoted to a hint or rewritten.
    -->
    <details v-if="runVerdict" class="panel run-verdict-disclosure" data-help-anchor="overview-verdict">
      <summary class="run-verdict-summary">
        <span>
          <strong>{{ t("后端结论") }}</strong>
          <small>{{ t("查看后端原样报告的原因与下一步") }}</small>
        </span>
        <span class="run-verdict-summary__action">
          <ChevronDown :size="16" aria-hidden="true" />
        </span>
      </summary>
      <div class="run-verdict">
        <dl>
          <div>
            <dt><code>cause</code></dt>
            <dd>
              <span v-if="runVerdict.cause.text !== null" class="run-verdict__text">{{ runVerdict.cause.text }}</span>
              <AvailabilityBadge v-else :availability="runVerdict.cause.availability" />
              <ArtifactEvidenceLink :source-path="runVerdict.cause.sourcePaths[0]" />
            </dd>
          </div>
          <div>
            <dt><code>next_action</code></dt>
            <dd>
              <span v-if="runVerdict.nextAction.text !== null" class="run-verdict__text">{{
                runVerdict.nextAction.text
              }}</span>
              <AvailabilityBadge v-else :availability="runVerdict.nextAction.availability" />
              <ArtifactEvidenceLink :source-path="runVerdict.nextAction.sourcePaths[0]" />
            </dd>
          </div>
        </dl>
      </div>
    </details>

    <ReportCoveragePanel v-if="state.bundle.run" section="run" :bundle="state.bundle" />
  </div>
</template>

<style scoped>
.run-verdict-disclosure {
  overflow: hidden;
}
.run-verdict-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  cursor: pointer;
  list-style: none;
}
.run-verdict-summary::-webkit-details-marker {
  display: none;
}
.run-verdict-summary > span:first-child {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.run-verdict-summary strong {
  font-size: var(--text-base);
}
.run-verdict-summary small {
  color: var(--muted);
  font-size: var(--text-xs);
}
.run-verdict-summary__action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
}
.run-verdict-summary__action > svg:last-child {
  transition: transform var(--motion-fast) var(--ease-emphasized);
}
.run-verdict-disclosure[open] .run-verdict-summary__action > svg:last-child {
  transform: rotate(180deg);
}
.run-verdict {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 0 20px 8px;
  min-width: 0;
  border-top: 1px solid var(--line);
}
.run-verdict dl {
  display: flex;
  flex-direction: column;
  margin: 0;
}
.run-verdict dl > div {
  display: grid;
  grid-template-columns: minmax(112px, 140px) minmax(0, 1fr);
  gap: 8px 16px;
  align-items: start;
  min-width: 0;
  padding: 11px 0;
  border-top: 1px solid var(--line);
}
.run-verdict dt {
  color: var(--muted);
}
.run-verdict dt code {
  font: 600 var(--text-xs)/1.6 var(--font-mono);
}
.run-verdict dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  min-width: 0;
  line-height: 1.55;
}
.run-verdict__text {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
