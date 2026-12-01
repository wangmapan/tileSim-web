<script setup>
import {
  Activity,
  Braces,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Gauge,
  History,
  Layers3,
  Network,
  PanelLeftClose,
  PlayCircle,
  ShieldCheck,
  ScanSearch,
  Workflow,
} from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { navItems, useDashboard } from "../store/dashboard";
import { useResultPageAccess } from "../features/result-surface";
import { useI18n } from "../i18n";
import BrandMark from "./ui/BrandMark.vue";

const { state, setView, checkBridge } = useDashboard();
const { access } = useResultPageAccess(state);
const { t } = useI18n();
watch(access, (pages) => {
  const current = pages[state.view];
  if (current && !current.enabled) setView("overview");
});
const icons = {
  overview: Gauge,
  execution: Workflow,
  replay: PlayCircle,
  metrics: ChartNoAxesCombined,
  fabric: Network,
  design_space: Layers3,
  attribution: Activity,
  validation: ShieldCheck,
  raw_evidence: Braces,
  evidence_lab: ScanSearch,
  history: History,
};
const groupOpen = ref({});
const navGroups = computed(() => {
  const groups = [];
  for (const item of navItems) {
    if (item.visible === false) continue;
    let group = groups.find((entry) => entry.label === item.group);
    if (!group) {
      group = { label: item.group, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
});

function isGroupOpen(label) {
  return groupOpen.value[label] ?? true;
}

function toggleGroup(label) {
  groupOpen.value[label] = !isGroupOpen(label);
}

watch(
  () => state.view,
  (view) => {
    const activeItem = navItems.find((item) => item.id === view);
    if (activeItem) groupOpen.value[activeItem.group] = true;
  },
  { immediate: true },
);
const bridgeDetail = computed(() => {
  const health = state.bridge.identity;
  if (!health) return t("未连接本地执行服务");
  const source =
    health.source_revision && health.source_revision !== "unknown" ? health.source_revision.slice(0, 7) : t("未知");
  const build =
    health.build_revision && health.build_revision !== "unknown" ? health.build_revision.slice(0, 7) : t("未知");
  if (state.bridge.manifest?.legacy_unversioned) {
    return t("API 尚未版本化 · 历史报告可读 · 源码 {source} / CLI {build}", { source, build });
  }
  return t("{deployment} · 源码 {source} / CLI {build}", {
    deployment: health.deployment_ref || health.backend_branch || t("未托管"),
    source,
    build,
  });
});
</script>

<template>
  <aside class="app-sidebar" :class="{ 'is-open': state.mobileNavOpen }">
    <div class="sidebar-brand">
      <BrandMark />
      <div class="brand-wordmark">
        <strong>TileSim</strong><small>{{ t("仿真实验台") }}</small>
      </div>
      <button class="icon-button mobile-only" :aria-label="t('关闭导航')" @click="state.mobileNavOpen = false">
        <PanelLeftClose :size="19" />
      </button>
    </div>

    <button class="new-run-button" @click="setView('experiment')">
      <FlaskConical :size="17" />
      <span>{{ t("新建实验") }}</span>
    </button>

    <nav :aria-label="t('主导航')">
      <section v-for="group in navGroups" :key="group.label" class="nav-group">
        <button
          class="nav-caption"
          type="button"
          :aria-expanded="isGroupOpen(group.label)"
          @click="toggleGroup(group.label)"
        >
          <span>{{ t(group.label) }}</span>
          <ChevronDown v-if="isGroupOpen(group.label)" :size="14" aria-hidden="true" />
          <ChevronRight v-else :size="14" aria-hidden="true" />
        </button>
        <Transition name="nav-group">
          <div v-show="isGroupOpen(group.label)" class="nav-group__items">
            <button
              v-for="item in group.items"
              :key="item.id"
              class="nav-link"
              :class="{ active: state.view === item.id, 'is-disabled': access[item.id] && !access[item.id].enabled }"
              :disabled="Boolean(access[item.id] && !access[item.id].enabled)"
              :aria-current="state.view === item.id ? 'page' : undefined"
              :title="access[item.id] && !access[item.id].enabled ? t(access[item.id].reason) : t(item.description)"
              @click="access[item.id]?.enabled !== false && setView(item.id)"
            >
              <component :is="icons[item.id]" :size="18" stroke-width="1.8" />
              <strong>{{ t(item.label) }}</strong>
            </button>
          </div>
        </Transition>
      </section>
    </nav>

    <button
      class="bridge-card"
      :class="{ online: state.bridge.available, warning: state.bridge.identity && !state.bridge.synchronized }"
      :title="
        state.bridge.identity ? `${state.bridge.identity.tilesim_root}\n${state.bridge.identity.tilesim_cli}` : ''
      "
      @click="checkBridge"
    >
      <span class="bridge-dot"></span>
      <span
        ><strong>{{ state.bridge.checking ? t("正在检查") : t(state.bridge.title) }}</strong
        ><small>{{ bridgeDetail }}</small></span
      >
    </button>
  </aside>
  <button
    v-if="state.mobileNavOpen"
    class="nav-backdrop mobile-only"
    :aria-label="t('关闭导航')"
    @click="state.mobileNavOpen = false"
  ></button>
</template>
