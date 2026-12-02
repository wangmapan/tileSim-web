<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "../i18n";

const props = defineProps<{ label: string; triggerId: string }>();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const section = ref<HTMLElement | null>(null);

onMounted(() => {
  section.value?.focus({ preventScroll: true });
  section.value?.scrollIntoView?.({ block: "start" });
});

async function close() {
  await router.replace({ path: route.path, query: route.query, hash: "" });
  document.getElementById(props.triggerId)?.focus();
}
</script>

<template>
  <section ref="section" class="view-stack inline-evidence-section" tabindex="-1" :aria-label="label">
    <header class="panel-header panel-header--row">
      <h2>{{ label }}</h2>
      <button type="button" class="text-button" @click="close">{{ t("收起") }}</button>
    </header>
    <slot />
  </section>
</template>

<style scoped>
.inline-evidence-section {
  scroll-margin-block-start: 5rem;
}
</style>
