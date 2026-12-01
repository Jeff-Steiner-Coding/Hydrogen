/* Hydrogen · appearance (light/dark + paper palette). */

import { SKINS } from "./config.js";

const SKIN_IDS = new Set(SKINS.map((skin) => skin.id));

export function normalizeTheme(theme) {
  return theme === "dark" ? "dark" : "light";
}

export function normalizeSkin(skin) {
  return SKIN_IDS.has(skin) ? skin : "paper";
}

export function applyAppearance({ theme, skin } = {}) {
  const html = document.documentElement;
  const nextTheme = normalizeTheme(theme ?? html.dataset.theme);
  const nextSkin = normalizeSkin(skin ?? html.dataset.skin);

  html.dataset.theme = nextTheme;
  html.dataset.skin = nextSkin;
  html.style.colorScheme = nextTheme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const bg = getComputedStyle(html).getPropertyValue("--bg").trim();
    if (bg) meta.setAttribute("content", bg);
  }

  // WebKit can keep composited layers (sticky topbar, translucent sidebar)
  // painted with the old palette after a theme/skin switch. Re-composite the
  // page for two frames without changing the layout or leaving a transform.
  if (document.body) {
    const body = document.body;
    body.style.transform = "translateZ(0)";
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { body.style.transform = ""; });
    });
  }

  return { theme: nextTheme, skin: nextSkin };
}
