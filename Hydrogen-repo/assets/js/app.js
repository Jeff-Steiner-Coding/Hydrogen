/* Hydrogen · app shell, router, theme, command palette. */

import * as home from "./views/home.js";
import * as mistakes from "./views/mistakes.js";
import * as mistakeDetail from "./views/mistake-detail.js";
import * as mistakeEditor from "./views/mistake-editor.js";
import * as review from "./views/review.js";
import * as lookup from "./views/lookup.js";
import * as settings from "./views/settings.js";
import * as chat from "./views/chat.js";
import * as beginner from "./views/beginner.js";

import { apiReady } from "./api.js";
import { getSetting, setSetting } from "./db.js";
import { removeDemoMistakes, seedDemo } from "./demo.js";
import {
  getOverview,
  loadPrefs,
  loadSettings,
  savePrefs,
  searchAll,
} from "./store.js";
import { applyAppearance, normalizeSkin } from "./theme.js";
import { closeAllModals } from "./ui.js";
import {
  esc,
  icon,
  debounce,
} from "./util.js";

const viewEl = document.querySelector("#view");
const pageTitle = document.querySelector("#page-title");
const apiPill = document.querySelector("#api-pill");

const MODULES = {
  home,
  mistakes,
  "mistake-detail": mistakeDetail,
  "mistake-editor": mistakeEditor,
  review,
  lookup,
  settings,
  chat,
  beginner,
};

let currentModule = null;
let navToken = 0;
let lastFocus = null;

/* ------------------------------------------------------- floating scrollbar */

let pageScrollbar = null;
let pageScrollbarThumb = null;
let pageScrollbarObserver = null;

function scrollbarMetrics() {
  const doc = document.documentElement;
  const view = doc.clientHeight;
  const total = Math.max(doc.scrollHeight, view);
  const max = Math.max(0, total - view);
  const height = Math.max(32, Math.round((view / total) * view));
  const top = max ? Math.round((doc.scrollTop / max) * (view - height)) : 0;
  return { view, max, height, top };
}

function syncPageScrollbar() {
  if (!pageScrollbar || !pageScrollbarThumb) return;
  const { max, height, top } = scrollbarMetrics();
  pageScrollbar.hidden = max <= 1;
  if (!max) return;
  pageScrollbarThumb.style.height = `${height}px`;
  pageScrollbarThumb.style.transform = `translateY(${top}px)`;
}

function startScrollbarDrag(e) {
  if (e.button !== 0) return;
  e.preventDefault();
  const startY = e.clientY;
  const startTop = document.documentElement.scrollTop;
  const { view, max, height } = scrollbarMetrics();
  const travel = Math.max(1, view - height);
  pageScrollbarThumb.classList.add("dragging");
  pageScrollbarThumb.setPointerCapture(e.pointerId);

  const move = (ev) => {
    document.documentElement.scrollTop = startTop + ((ev.clientY - startY) / travel) * max;
  };
  const end = () => {
    pageScrollbarThumb.classList.remove("dragging");
    pageScrollbarThumb.removeEventListener("pointermove", move);
    pageScrollbarThumb.removeEventListener("pointerup", end);
    pageScrollbarThumb.removeEventListener("pointercancel", end);
    syncPageScrollbar();
  };

  pageScrollbarThumb.addEventListener("pointermove", move);
  pageScrollbarThumb.addEventListener("pointerup", end);
  pageScrollbarThumb.addEventListener("pointercancel", end);
}

function initPageScrollbar() {
  if (pageScrollbar) return;
  pageScrollbar = document.createElement("div");
  pageScrollbar.className = "page-scrollbar";
  pageScrollbar.setAttribute("aria-hidden", "true");
  pageScrollbar.innerHTML = '<div class="page-scrollbar-thumb"></div>';
  document.body.append(pageScrollbar);
  pageScrollbarThumb = pageScrollbar.firstElementChild;
  pageScrollbarThumb.addEventListener("pointerdown", startScrollbarDrag);
  window.addEventListener("scroll", syncPageScrollbar, { passive: true });
  window.addEventListener("resize", syncPageScrollbar);
  if ("ResizeObserver" in window) {
    pageScrollbarObserver = new ResizeObserver(() => requestAnimationFrame(syncPageScrollbar));
    pageScrollbarObserver.observe(document.body);
  }
  syncPageScrollbar();
}

/* ------------------------------------------------------------------- routes */

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "").split("?")[0];
  let seg;
  try {
    seg = raw.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    seg = [];
  }
  if (!seg.length || seg[0] === "home") {
    return { name: "home", params: [], nav: "home", title: "今日" };
  }
  const [a, b, c] = seg;
  if (a === "mistakes") {
    if (b === "new") return { name: "mistake-editor", params: ["new"], nav: "mistakes", title: "整理错题" };
    if (b && c === "edit") return { name: "mistake-editor", params: [b, "edit"], nav: "mistakes", title: "编辑错题" };
    if (b) return { name: "mistake-detail", params: [b], nav: "mistakes", title: "错题详情" };
    return { name: "mistakes", params: [], nav: "mistakes", title: "错题本" };
  }
  if (a === "review") {
    if (b === "mistakes" || !b) return { name: "review", params: ["mistakes"], nav: "mistakes", title: "复习错题" };
    return null;
  }
  if (a === "lookup") return { name: "lookup", params: [], nav: "lookup", title: "查词句" };
  if (a === "chat") return { name: "chat", params: [], nav: "chat", title: "AI 对话" };
  if (a === "beginner") return { name: "beginner", params: [], nav: "beginner", title: "AI 初学者" };
  if (a === "settings") return { name: "settings", params: [], nav: "settings", title: "设置" };
  return null;
}

async function navigate() {
  let route = parseRoute();
  const query = new URLSearchParams(location.hash.split("?")[1] || "");
  if (!route) {
    history.replaceState(null, "", "#/home");
    route = parseRoute();
  }

  const token = ++navToken;
  closeAllModals();
  closePalette();
  currentModule?.cleanup?.();
  currentModule = MODULES[route.name];

  document.querySelectorAll("[data-nav]").forEach((el) => {
    const active = el.dataset.nav === route.nav;
    el.classList.toggle("active", active);
    if (active) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  pageTitle.textContent = route.title;
  document.title = `${route.title} · Hydrogen`;

  window.scrollTo({ top: 0, behavior: "auto" });
  viewEl.innerHTML = "";

  try {
    await currentModule.render(viewEl, route.params, query);
    if (token !== navToken) return;
  } catch (err) {
    console.error(err);
    if (token !== navToken) return;
    viewEl.innerHTML = `
      <div class="error-card" style="margin-top:20px">
        <h3>${icon("alert")}这一页没有打开</h3>
        <p>${esc(err.message || "发生了未知错误。")}</p>
        <div class="actions">
          <button class="btn btn-soft btn-sm" type="button" id="route-retry">${icon("rotate-ccw")}重试</button>
          <a class="btn btn-ghost btn-sm" href="#/home">回到今日</a>
        </div>
      </div>`;
    viewEl.querySelector("#route-retry")?.addEventListener("click", () => navigate());
  }
  if (token !== navToken) return;
  refreshShell();
  requestAnimationFrame(syncPageScrollbar);
}

/* -------------------------------------------------------------------- shell */

async function refreshShell() {
  const [overview, settings] = await Promise.all([
    getOverview(),
    loadSettings(),
  ]);

  const setBadge = (kind, count) => {
    document.querySelectorAll(`[data-badge="${kind}"]`).forEach((el) => {
      el.textContent = count > 99 ? "99+" : String(count);
      el.hidden = !count;
    });
  };
  setBadge("mistakes", overview.dueMistakes.length);

  const ready = apiReady(settings);
  apiPill.classList.toggle("ready", ready);
  apiPill.querySelector("span").textContent = ready ? "模型已接入" : "未接入 API";
  apiPill.title = ready ? `${settings.model} · 点击管理连接` : "点击接入你的 API 密钥";

}

const refreshSoon = debounce(refreshShell, 220);

/* -------------------------------------------------------------------- theme */

function applyTheme(theme, persist = false) {
  const skin = normalizeSkin(document.documentElement.dataset.skin);
  const next = applyAppearance({ theme, skin });
  if (persist) savePrefs({ theme: next.theme });
  window.dispatchEvent(new CustomEvent("dengxia:theme"));
}

async function toggleTheme() {
  const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark", true);
}

/* ------------------------------------------------------------------ palette */

let palette = null;

function openPalette() {
  if (palette) return;
  lastFocus = document.activeElement;
  const backdrop = document.createElement("div");
  backdrop.className = "palette-backdrop";
  backdrop.innerHTML = `
    <div class="palette" role="dialog" aria-modal="true" aria-label="搜索">
      <div class="palette-input">
        ${icon("search")}
        <input id="palette-input" type="text" placeholder="搜索错题、查询或功能…" autocomplete="off" spellcheck="false" />
        <kbd>ESC</kbd>
      </div>
      <div class="palette-results" id="palette-results"></div>
      <div class="palette-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd>选择</span>
        <span><kbd>↵</kbd>打开</span>
        <span><kbd>⌘K</kbd>切换</span>
        <span style="margin-left:auto">只搜索本机</span>
      </div>
    </div>`;
  document.querySelector("#overlay-root").appendChild(backdrop);
  document.body.style.overflow = "hidden";

  const input = backdrop.querySelector("#palette-input");
  const results = backdrop.querySelector("#palette-results");
  let items = [];
  let active = 0;

  const quick = [
    { icon: "home", text: "今日", sub: "回到首页", hash: "#/home" },
    { icon: "book", text: "错题本", sub: "全部错题", hash: "#/mistakes" },
    { icon: "search", text: "查词句", sub: "本地优先，找不到再用 AI", hash: "#/lookup" },
    { icon: "sparkle", text: "AI 对话", sub: "问一道题", hash: "#/chat" },
    { icon: "seedling", text: "AI 初学者", sub: "教它，再让它复述", hash: "#/beginner" },
    { icon: "settings", text: "设置", sub: "API 与数据", hash: "#/settings" },
  ];

  const draw = (groups) => {
    items = groups.flatMap((g) => g.items);
    active = 0;
    results.innerHTML = groups.map((g) => `
      <div class="palette-group">${esc(g.label)}</div>
      ${g.items.map((item, i) => `
        <button class="palette-item" type="button" data-index="${groups.slice(0, groups.indexOf(g)).reduce((n, x) => n + x.items.length, 0) + i}">
          ${icon(item.icon || "arrow-right")}
          <span class="txt">${esc(item.text)}${item.sub ? `<small>${esc(item.sub)}</small>` : ""}</span>
          <span class="enter">↵</span>
        </button>`).join("")}
    `).join("") || `<div class="palette-empty">没有找到。换个关键词试试。</div>`;
    highlight();
  };

  const highlight = () => {
    results.querySelectorAll(".palette-item").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.index) === active);
    });
    results.querySelector(".palette-item.active")?.scrollIntoView({ block: "nearest" });
  };

  const go = (item) => {
    closePalette();
    if (item.action) item.action();
    else if (item.hash) location.hash = item.hash;
  };

  const showQuick = () => draw([{ label: "去哪里", items: quick }]);

  const run = debounce(async () => {
    const q = input.value.trim();
    if (!q) {
      showQuick();
      return;
    }
    const found = await searchAll(q, 6);
    const groups = [];
    if (found.mistakes.length) {
      groups.push({
        label: "错题",
        items: found.mistakes.map((m) => ({
          icon: "book",
          text: m.title || m.question.slice(0, 40),
          sub: [m.subject, m.status === "mastered" ? "已掌握" : "待复习"].filter(Boolean).join(" · "),
          hash: `#/mistakes/${m.id}`,
        })),
      });
    }
    groups.push({
      label: "动作",
      items: [
        { icon: "search", text: `查「${q}」`, sub: "查本地词库，找不到再用 AI", hash: "#/lookup", action: () => {
          if (location.hash === "#/lookup") window.dispatchEvent(new CustomEvent("dengxia:lookup", { detail: q }));
          else { window.__dengxiaLookup = q; location.hash = "#/lookup"; }
        } },
        { icon: "plus", text: "把这段整理成错题", sub: "新建错题", hash: "#/mistakes/new" },
      ],
    });
    if (groups[0].items.length || groups[1]?.items.length) {
      draw(groups);
    } else {
      draw(groups);
    }
  }, 130);

  input.addEventListener("input", run);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      active = Math.min(items.length - 1, active + 1);
      highlight();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      active = Math.max(0, active - 1);
      highlight();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = items[active];
      if (item) go(item);
    }
  });

  results.addEventListener("mousemove", (e) => {
    const btn = e.target.closest("[data-index]");
    if (!btn) return;
    active = Number(btn.dataset.index);
    highlight();
  });
  results.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-index]");
    if (!btn) return;
    const item = items[Number(btn.dataset.index)];
    if (item) go(item);
  });

  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) closePalette();
  });
  document.addEventListener("keydown", paletteKey, true);
  palette = { backdrop, input, items: () => items, close: closePalette };
  showQuick();
  input.focus();
}

function paletteKey(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    closePalette();
  }
}

function closePalette() {
  if (!palette) return;
  document.removeEventListener("keydown", paletteKey, true);
  palette.backdrop.remove();
  document.body.style.overflow = "";
  palette = null;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus?.();
  lastFocus = null;
}

/* -------------------------------------------------------------------- start */

document.querySelector("#theme-toggle")?.addEventListener("click", toggleTheme);
document.querySelector("#theme-toggle-2")?.addEventListener("click", toggleTheme);
document.querySelector("#search-trigger")?.addEventListener("click", openPalette);

document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (palette) closePalette();
    else openPalette();
  }
});

window.addEventListener("hashchange", navigate);
window.addEventListener("dengxia:data", refreshSoon);
window.addEventListener("dengxia:theme", () => {
  /* CSS handles the icon swap; nothing else to repaint. */
});

async function boot() {
  let prefs = await loadPrefs();
  // One-time migration: the Dragon Raja theme is the new default, but remains switchable.
  if (!(await getSetting("dragonThemeSeen", false))) {
    await savePrefs({ skin: "dragon", theme: "dark" });
    await setSetting("dragonThemeSeen", true);
    prefs = await loadPrefs(true);
  }
  // One-time migration to the DSH-inspired neutral shell.
  if (!(await getSetting("dshThemeSeen", false))) {
    await savePrefs({ skin: "dsh", theme: "dark" });
    await setSetting("dshThemeSeen", true);
    prefs = await loadPrefs(true);
  }
  applyAppearance({ theme: prefs.theme || "dark", skin: prefs.skin || "dsh" });
  initPageScrollbar();
  try {
    await removeDemoMistakes();
    await seedDemo();
  } catch (err) {
    console.warn("示例数据初始化失败", err);
  }
  if (!location.hash) history.replaceState(null, "", "#/home");
  await navigate();
  refreshShell();
}

boot().catch((err) => {
  console.error(err);
  viewEl.innerHTML = `
    <div class="error-card" style="margin-top:20px">
      <h3>${icon("alert")}Hydrogen 没有启动</h3>
      <p>${esc(err.message || "启动时发生错误。")}</p>
      <div class="actions"><button class="btn btn-soft btn-sm" onclick="location.reload()">${icon("refresh")}刷新重试</button></div>
    </div>`;
});
