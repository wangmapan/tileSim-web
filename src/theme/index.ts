import { readonly, ref } from "vue";

type AppAppearance = "light" | "dark";
export const appearanceStorageKey = "tilesim-web.appearance.v1";

function storedPreference(): AppAppearance | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage;
    storage.removeItem("tilesim-web.theme.v1");
    storage.removeItem("tilesim-web.custom-color.v1");
    const value = storage.getItem(appearanceStorageKey);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

const systemScheme = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : undefined;
let preference = storedPreference();
const appearanceState = ref<AppAppearance>(preference ?? (systemScheme?.matches ? "dark" : "light"));

function applyAppearance(appearance: AppAppearance) {
  appearanceState.value = appearance;
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("switching-appearance");
  root.dataset.appearance = appearance;
  root.style.colorScheme = appearance;
  // Resolve foregrounds and surfaces together before restoring hover transitions.
  void root.offsetWidth;
  root.classList.remove("switching-appearance");
}

function followSystem(event: MediaQueryListEvent) {
  if (preference === null) applyAppearance(event.matches ? "dark" : "light");
}

applyAppearance(appearanceState.value);
systemScheme?.addEventListener("change", followSystem);
if (import.meta.hot) import.meta.hot.dispose(() => systemScheme?.removeEventListener("change", followSystem));

export function setAppearance(appearance: AppAppearance) {
  preference = appearance;
  applyAppearance(appearance);
  try {
    window.localStorage.setItem(appearanceStorageKey, appearance);
  } catch {
    // The explicit choice still applies for this session when storage is unavailable.
  }
}

export function currentAppearance(): AppAppearance {
  return appearanceState.value;
}

export function useAppearance() {
  return {
    appearance: readonly(appearanceState),
    toggleAppearance: () => setAppearance(appearanceState.value === "light" ? "dark" : "light"),
  };
}
