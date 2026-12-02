// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const key = "tilesim-web.appearance.v1";

function mockSystem(matches: boolean) {
  const media = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal("matchMedia", () => media);
  return (dark: boolean) => media.dispatchEvent(Object.assign(new Event("change"), { matches: dark }));
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("appearance", () => {
  it("follows the system until the user makes an explicit choice", async () => {
    const changeSystem = mockSystem(true);
    const { currentAppearance, useAppearance } = await import("./index");
    expect(currentAppearance()).toBe("dark");
    changeSystem(false);
    expect(document.documentElement.dataset.appearance).toBe("light");
    expect(localStorage.getItem(key)).toBeNull();
    useAppearance().toggleAppearance();
    expect(currentAppearance()).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(localStorage.getItem(key)).toBe("dark");
    changeSystem(true);
    changeSystem(false);
    expect(currentAppearance()).toBe("dark");
  });

  it.each(["blue", "mint", "cloud", "classic", "custom"])(
    "discards the %s skin and keeps saved appearance",
    async (skin) => {
      mockSystem(true);
      localStorage.setItem(key, "light");
      localStorage.setItem("tilesim-web.theme.v1", skin);
      localStorage.setItem("tilesim-web.custom-color.v1", "#578899");
      localStorage.setItem("unrelated", "keep");
      const { currentAppearance } = await import("./index");
      expect(currentAppearance()).toBe("light");
      expect(localStorage.getItem(key)).toBe("light");
      expect(localStorage.getItem("tilesim-web.theme.v1")).toBeNull();
      expect(localStorage.getItem("tilesim-web.custom-color.v1")).toBeNull();
      expect(localStorage.getItem("unrelated")).toBe("keep");
      expect(document.documentElement.dataset.theme).toBeUndefined();
    },
  );

  it("ignores invalid saved appearance", async () => {
    mockSystem(true);
    localStorage.setItem(key, "invalid");
    const { currentAppearance } = await import("./index");
    expect(currentAppearance()).toBe("dark");
  });

  it("keeps the toggle usable when storage is blocked", async () => {
    mockSystem(true);
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage disabled", "SecurityError");
    });
    const { currentAppearance, useAppearance } = await import("./index");
    expect(currentAppearance()).toBe("dark");
    useAppearance().toggleAppearance();
    expect(currentAppearance()).toBe("light");
  });
});
