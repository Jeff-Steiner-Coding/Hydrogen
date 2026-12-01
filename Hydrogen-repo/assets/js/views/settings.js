/* 设置 · API connection, preferences, local data. */

import { apiReady, loadServerConfig, testConnection } from "../api.js";
import { DEFAULT_SETTINGS, PROVIDERS, SKINS } from "../config.js";
import {
  clearLearningData,
  exportAll,
  importAll,
  requestPersistence,
  storageEstimate,
} from "../db.js";
import {
  getStorageSummary,
  loadPrefs,
  loadSettings,
  savePrefs,
  saveSettings,
} from "../store.js";
import { applyAppearance, normalizeSkin } from "../theme.js";
import { confirmDialog, pageHead, toast } from "../ui.js";
import {
  downloadFile,
  esc,
  formatBytes,
  icon,
  readTextFile,
} from "../util.js";

let providerCache = {};
let currentProvider = "openai";
let themeListener = null;

export function cleanup() {
  if (themeListener) window.removeEventListener("dengxia:theme", themeListener);
  themeListener = null;
}

export async function render(root) {
  cleanup();
  const [settings, prefs, summary, estimate, persisted, file] = await Promise.all([
    loadSettings(),
    loadPrefs(),
    getStorageSummary(),
    storageEstimate(),
    navigator.storage?.persisted ? navigator.storage.persisted() : Promise.resolve(false),
    loadServerConfig().catch(() => null),
  ]);

  currentProvider = PROVIDERS.some((p) => p.id === settings.provider) ? settings.provider : "openai";
  providerCache = {};
  for (const item of PROVIDERS) {
    const entry = file?.providers?.[item.id];
    if (entry) providerCache[item.id] = { ...entry };
  }
  providerCache[currentProvider] = {
    ...(providerCache[currentProvider] || {}),
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    visionModel: settings.visionModel,
  };
  const provider = PROVIDERS.find((p) => p.id === currentProvider);
  const usagePct = estimate.quota ? Math.min(100, (estimate.usage / estimate.quota) * 100) : 0;
  const theme = prefs.theme === "dark" ? "dark" : "light";
  const skin = normalizeSkin(prefs.skin);

  root.innerHTML = `
    ${pageHead({
      eyebrow: "SETTINGS",
      title: "设置",
      sub: "接入你自己的模型，调好每天的节奏。所有内容只留在这台电脑上。",
    })}

    <div class="settings-wrap">
      <section class="card settings-card">
        <div class="settings-head">
          <div>
            <h2>模型接入</h2>
            <p>选择服务商，填入 API 密钥。密钥写入本机 config.local.json。</p>
          </div>
          <span class="api-pill ${apiReady(settings) ? "ready" : ""}" style="margin:0" data-status-pill>
            <span class="dot"></span>${apiReady(settings) ? "已接入" : "未接入"}
          </span>
        </div>

        <div class="provider-grid" id="provider-grid">
          ${PROVIDERS.map((p) => `
            <button class="provider ${p.id === currentProvider ? "active" : ""}" type="button" data-provider="${p.id}">
              <span class="tick">${icon("check")}</span>
              <strong>${esc(p.name)}</strong>
              <span>${esc(p.note)}</span>
            </button>`).join("")}
        </div>

        <form id="api-form" autocomplete="off">
          <div class="form-grid">
            <div class="field full">
              <label for="f-base">API 地址 <span class="hint">OpenAI 兼容接口</span></label>
              <input class="input mono" id="f-base" name="baseUrl" value="${esc(settings.baseUrl || provider.baseUrl)}" placeholder="https://api.openai.com/v1" spellcheck="false" />
            </div>
            <div class="field full">
              <label for="f-key">API 密钥 <span class="hint">保存在项目 config.local.json</span></label>
              <div class="input-group">
                <input class="input mono" id="f-key" name="apiKey" type="password" value="${esc(providerCache[currentProvider]?.apiKey || settings.apiKey || "")}" placeholder="sk-…" spellcheck="false" />
                <button class="icon-btn" type="button" id="toggle-key" title="显示或隐藏密钥">${icon("eye")}</button>
              </div>
            </div>
            <div class="field">
              <label for="f-model">文本模型</label>
              <input class="input mono" id="f-model" name="model" value="${esc(settings.model || provider.model)}" placeholder="gpt-6-luna" spellcheck="false" />
            </div>
            <div class="field">
              <label for="f-vision">视觉模型 <span class="hint">图片识别用</span></label>
              <input class="input mono" id="f-vision" name="visionModel" value="${esc(settings.visionModel || "")}" placeholder="留空则用文本模型" spellcheck="false" />
            </div>
          </div>

          <div class="test-result" id="test-result" role="status"></div>

          <div class="form-actions">
            <span class="note">${icon("check")}密钥不会写进导出文件</span>
            <div style="display:flex;gap:8px">
              <button class="btn btn-soft" type="button" id="test-api">${icon("sparkle")}测试连接</button>
              <button class="btn btn-accent" type="submit" id="save-api">${icon("check")}保存设置</button>
            </div>
          </div>
        </form>
        <p class="prose-note" style="margin-top:12px">密钥写入项目根目录的 <b>config.local.json</b>（权限 600，不参与备份），重启后仍保留。Hydrogen 固定从 <b>127.0.0.1:4173</b> 打开；浏览器里的学习记录仍按这个地址保存。</p>
      </section>

      <section class="card settings-card">
        <div class="settings-head">
          <div>
            <h2>学习节奏</h2>
            <p>目标小一点，才能一直做下去。</p>
          </div>
        </div>

        <div class="pref-row">
          <div class="txt"><strong>怎么称呼你</strong><span>首页问候会用这个名字</span></div>
          <input class="input" id="pref-name" style="width:180px" maxlength="20" value="${esc(prefs.name || "")}" placeholder="可以不填" />
        </div>
        <div class="pref-row">
          <div class="txt"><strong>每天整理错题</strong><span>包括复习和重新作答</span></div>
          <div class="stepper" data-stepper="dailyMistakes">
            <button type="button" data-step="-1">−</button><span id="pref-mistakes">${prefs.dailyMistakes}</span><button type="button" data-step="1">+</button>
          </div>
        </div>
      </section>

      <section class="card settings-card appearance-card">
        <div class="settings-head">
          <div>
            <h2>外观</h2>
            <p>换一套颜色，也换一种心情。</p>
          </div>
        </div>

        <div class="appearance-layout">
          <div class="appearance-preview" aria-hidden="true">
            <div class="appearance-preview-card">
              <div class="preview-top"><i class="preview-dot"></i><b>Hydrogen</b><em>今日</em></div>
              <div class="preview-kicker">LOCAL STUDY DESK</div>
              <div class="preview-title">把没弄懂的地方，<br />慢慢弄懂。</div>
              <div class="preview-lines"><i></i><i></i><i></i></div>
              <div class="preview-foot"><span>Aa</span><small>背景 · 字色</small><b>H</b></div>
            </div>
            <div class="appearance-preview-caption">实时预览</div>
          </div>

          <div class="appearance-controls">
            <div class="appearance-label">明暗</div>
            <div class="theme-mode" id="theme-mode">
              <button type="button" data-mode="light" class="${theme === "light" ? "active" : ""}" aria-pressed="${theme === "light"}">
                <span class="mode-ico">${icon("sun")}</span>
                <span class="mode-copy"><strong>浅色</strong><small>白天与亮处</small></span>
              </button>
              <button type="button" data-mode="dark" class="${theme === "dark" ? "active" : ""}" aria-pressed="${theme === "dark"}">
                <span class="mode-ico">${icon("moon")}</span>
                <span class="mode-copy"><strong>深色</strong><small>夜里与暗处</small></span>
              </button>
            </div>

            <div class="appearance-label">主题</div>
            <div class="skin-grid" id="skin-grid">
              ${SKINS.map((item) => `
                <button type="button" class="skin-card ${skin === item.id ? "active" : ""}" data-skin="${item.id}" aria-pressed="${skin === item.id}">
                  <span class="skin-swatch" data-preview="${item.id}" aria-hidden="true"><i></i></span>
                  <span class="skin-copy"><strong>${item.name}</strong><small>${item.note}</small></span>
                  <span class="skin-check">${icon("check")}</span>
                </button>`).join("")}
            </div>
          </div>
        </div>
      </section>

      <section class="card settings-card">
        <div class="settings-head">
          <div>
            <h2>本机数据</h2>
            <p>数据都在浏览器里；换浏览器或清缓存会丢，记得备份。</p>
          </div>
        </div>

        <div class="data-actions">
          <button class="btn btn-soft" type="button" id="export-data">${icon("download")}导出备份</button>
          <button class="btn btn-soft" type="button" id="import-data">${icon("upload")}导入备份</button>
          <button class="btn btn-danger" type="button" id="clear-data">${icon("trash")}清空学习数据</button>
          <input id="import-file" type="file" accept="application/json,.json" hidden />
        </div>

        <div class="storage-visual">
          <div class="row"><span>${summary.mistakes} 道错题 · ${summary.lexicon || 0} 条收藏 · ${summary.images} 张图片 · ${summary.lookups} 条查询</span><span>${formatBytes(estimate.usage)} / ${formatBytes(estimate.quota)}</span></div>
          <div class="track"><i style="width:${Math.max(2, usagePct)}%"></i></div>
          <div class="row" style="margin:8px 0 0;color:var(--faint)">${persisted ? "浏览器已允许持久存储，数据不会被自动清理。" : "浏览器可能自动清理存储，建议点击下方按钮申请持久化。"}</div>
        </div>

        <div class="data-actions" style="margin-top:12px">
          <button class="btn btn-ghost btn-sm" type="button" id="persist-data">${icon("check-circle")}${persisted ? "已申请持久存储" : "申请持久存储"}</button>
        </div>
      </section>

      <section class="card settings-card">
        <div class="settings-head">
          <div>
            <h2>关于 Hydrogen</h2>
            <p>没有账号，没有同步，没有广告。</p>
          </div>
        </div>
        <div class="kbd-list">
          <div class="kbd-row"><span>打开命令面板，搜索错题和查询</span><kbd>⌘ K</kbd></div>
          <div class="kbd-row"><span>复习卡片时翻面</span><kbd>Space</kbd></div>
          <div class="kbd-row"><span>错题复习评分：忘了 / 有点难 / 记得 / 很熟</span><kbd>1 – 4</kbd></div>
          <div class="kbd-row"><span>查词时直接提交</span><kbd>Enter</kbd></div>
        </div>
        <p class="prose-note" style="margin-top:16px">模型回答由你接入的服务生成，可能有误，重要内容请自己核对。Hydrogen 只负责把问题留在眼前，把复习安排得轻一点。</p>
      </section>
    </div>
  `;

  /* ------------------------------------------------------------- providers */
  const grid = root.querySelector("#provider-grid");
  grid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-provider]");
    if (!btn) return;
    saveDraftToCache(root);
    currentProvider = btn.dataset.provider;
    grid.querySelectorAll(".provider").forEach((b) => b.classList.toggle("active", b === btn));
    const p = PROVIDERS.find((x) => x.id === currentProvider);
    const cached = providerCache[currentProvider] || {};
    root.querySelector("#f-base").value = cached.baseUrl ?? p.baseUrl ?? "";
    root.querySelector("#f-model").value = cached.model ?? p.model ?? "";
    root.querySelector("#f-vision").value = cached.visionModel ?? p.visionModel ?? "";
    root.querySelector("#f-key").value = cached.apiKey ?? "";
  });

  root.querySelector("#toggle-key").addEventListener("click", () => {
    const input = root.querySelector("#f-key");
    const btn = root.querySelector("#toggle-key");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.innerHTML = icon(show ? "eye-off" : "eye");
  });

  root.querySelector("#test-api").addEventListener("click", async () => {
    const btn = root.querySelector("#test-api");
    const box = root.querySelector("#test-result");
    const draft = readForm(root);
    btn.classList.add("loading");
    box.className = "test-result show";
    box.textContent = "正在连接模型…";
    try {
      const { reply, ms } = await testConnection(draft);
      box.className = "test-result show ok";
      box.innerHTML = `${icon("check-circle")} 连接成功 · ${ms} ms · 模型回复：${esc(reply || "（空）")}`;
    } catch (err) {
      box.className = "test-result show err";
      box.innerHTML = `${icon("alert")} ${esc(err.message || "连接失败")}`;
    } finally {
      btn.classList.remove("loading");
    }
  });

  root.querySelector("#api-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const draft = readForm(root);
    if (!draft.baseUrl) {
      toast("API 地址不能为空", { type: "info" });
      return;
    }
    const btn = root.querySelector("#save-api");
    btn.classList.add("loading");
    try {
      const saved = await saveSettings({ ...draft, provider: currentProvider });
      providerCache[currentProvider] = { baseUrl: saved.baseUrl, apiKey: saved.apiKey, model: saved.model, visionModel: saved.visionModel };
      const pill = root.querySelector("[data-status-pill]");
      pill.classList.toggle("ready", apiReady(saved));
      pill.innerHTML = `<span class="dot"></span>${apiReady(saved) ? "已接入" : "未接入"}`;
      toast(apiReady(saved) ? "设置已保存，连接就绪" : "设置已保存，还需要填写密钥", { type: "success" });
      window.dispatchEvent(new CustomEvent("dengxia:data"));
    } catch (err) {
      toast(err.message || "保存失败", { type: "error" });
    } finally {
      btn.classList.remove("loading");
    }
  });

  /* ------------------------------------------------------------ preferences */
  root.querySelector("#pref-name").addEventListener("change", async (e) => {
    await savePrefs({ name: e.target.value.trim() });
    window.dispatchEvent(new CustomEvent("dengxia:data"));
  });

  root.querySelectorAll("[data-stepper]").forEach((step) => {
    const key = step.dataset.stepper;
    step.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-step]");
      if (!btn) return;
      const span = step.querySelector("span");
      const next = Math.min(30, Math.max(1, Number(span.textContent) + Number(btn.dataset.step)));
      span.textContent = next;
      await savePrefs({ [key]: next });
      window.dispatchEvent(new CustomEvent("dengxia:data"));
    });
  });

  const syncThemeUI = (nextTheme) => {
    root.querySelectorAll("#theme-mode [data-mode]").forEach((button) => {
      const active = button.dataset.mode === nextTheme;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  root.querySelector("#theme-mode").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-mode]");
    if (!btn) return;
    const next = btn.dataset.mode;
    const currentSkin = normalizeSkin(document.documentElement.dataset.skin);
    applyAppearance({ theme: next, skin: currentSkin });
    syncThemeUI(next);
    await savePrefs({ theme: next });
    window.dispatchEvent(new CustomEvent("dengxia:theme"));
  });

  root.querySelector("#skin-grid").addEventListener("click", async (e) => {
    const card = e.target.closest("[data-skin]");
    if (!card) return;
    const next = card.dataset.skin;
    const currentTheme = document.documentElement.dataset.theme;
    applyAppearance({ theme: currentTheme, skin: next });
    root.querySelectorAll(".skin-card").forEach((item) => {
      const active = item === card;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    await savePrefs({ skin: next });
    window.dispatchEvent(new CustomEvent("dengxia:theme"));
  });

  themeListener = () => syncThemeUI(document.documentElement.dataset.theme);
  window.addEventListener("dengxia:theme", themeListener);

  /* -------------------------------------------------------------- data i/o */
  root.querySelector("#export-data").addEventListener("click", async () => {
    const btn = root.querySelector("#export-data");
    btn.classList.add("loading");
    try {
      const payload = await exportAll({ includeKey: false });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(`hydrogen-backup-${stamp}.json`, JSON.stringify(payload, null, 2));
      toast("备份已导出，API 密钥没有包含在内", { type: "success" });
    } catch (err) {
      toast(err.message || "导出失败", { type: "error" });
    } finally {
      btn.classList.remove("loading");
    }
  });

  root.querySelector("#import-data").addEventListener("click", () => root.querySelector("#import-file").click());
  root.querySelector("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let payload;
    try {
      payload = JSON.parse(await readTextFile(file));
    } catch {
      toast("这个文件不是有效的 JSON", { type: "error" });
      return;
    }
    const ok = await confirmDialog({
      title: "导入这份备份？",
      message: "同 ID 的内容会保留本机版本，不会覆盖。建议先导出一次当前数据。",
      confirmText: "导入",
    });
    if (!ok) return;
    try {
      const result = await importAll(payload, { merge: true });
      toast(`已导入 ${result.mistakes} 道错题`, { type: "success" });
      window.dispatchEvent(new CustomEvent("dengxia:data"));
      await render(root);
    } catch (err) {
      toast(err.message || "导入失败", { type: "error" });
    }
  });

  root.querySelector("#clear-data").addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "清空所有学习数据？",
      message: "错题、图片、复习记录和查询历史都会被删除，且无法恢复。设置和 API 密钥会保留。",
      confirmText: "全部清空",
      danger: true,
    });
    if (!ok) return;
    await clearLearningData();
    toast("学习数据已清空", { type: "info" });
    window.dispatchEvent(new CustomEvent("dengxia:data"));
    await render(root);
  });

  root.querySelector("#persist-data").addEventListener("click", async () => {
    const ok = await requestPersistence();
    toast(ok ? "浏览器已同意持久存储" : "浏览器没有授予持久存储，记得定期导出备份", { type: ok ? "success" : "info" });
    await render(root);
  });
}

function readForm(root) {
  const get = (id) => root.querySelector(`#${id}`).value.trim();
  return {
    ...DEFAULT_SETTINGS,
    provider: currentProvider,
    baseUrl: get("f-base"),
    apiKey: get("f-key"),
    model: get("f-model"),
    visionModel: get("f-vision"),
  };
}

function saveDraftToCache(root) {
  providerCache[currentProvider] = {
    baseUrl: root.querySelector("#f-base").value.trim(),
    apiKey: root.querySelector("#f-key").value.trim(),
    model: root.querySelector("#f-model").value.trim(),
    visionModel: root.querySelector("#f-vision").value.trim(),
  };
}
