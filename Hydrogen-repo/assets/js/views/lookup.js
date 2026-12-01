/* 查词句 · lookup with AI, results and local history. */

import { apiReady, lookup } from "../api.js";
import { localLookup } from "../local-lookup.js";
import { SAMPLE_QUERIES } from "../config.js";
import {
  deleteLookup,
  getLexicon,
  listLookups,
  loadSettings,
  saveLexicon,
  saveLookup,
} from "../store.js";
import { emptyState, toast } from "../ui.js";
import {
  copyText,
  esc,
  icon,
  relativeTime,
  speak,
} from "../util.js";

let mode = "auto";
let session = null;
let renderToken = 0;
let onLookupEvent = null;

export async function render(root) {
  mode = session?.mode || "auto";
  const token = ++renderToken;
  const settings = await loadSettings();
  const ready = apiReady(settings);

  root.innerHTML = `
    <div class="lookup-hero">
      <h1>遇到不认识的，<em>停下来查清楚</em>。</h1>
      <p>单词先查本地词库；整句默认交给 AI 翻译。没接入模型时，句子退回本地规则拆解。</p>
    </div>

    <section class="lookup-panel">
      <div class="lookup-modes" role="tablist" aria-label="查询方式">
        <button type="button" data-mode="auto" class="${mode === "auto" ? "active" : ""}">自动判断</button>
        <button type="button" data-mode="word" class="${mode === "word" ? "active" : ""}">单词 / 短语</button>
        <button type="button" data-mode="sentence" class="${mode === "sentence" ? "active" : ""}">句子</button>
      </div>
      <div class="lookup-input-row">
        <textarea class="lookup-input" id="lookup-input" rows="1" placeholder="输入一个单词，或者粘贴一句读不懂的话…" aria-label="要查询的内容"></textarea>
        <button class="btn btn-accent lookup-submit" type="button" id="lookup-go" aria-label="查询">${icon("arrow-right")}</button>
      </div>
      <div class="lookup-foot">
        <div class="samples">
          <span>试试</span>
          ${SAMPLE_QUERIES.map((q) => `<button class="sample-chip" type="button" data-sample="${esc(q)}">${esc(q)}</button>`).join("")}
        </div>
        <span>Enter 查询 · Shift + Enter 换行</span>
      </div>
    </section>

    <div id="lookup-notice"></div>
    <div class="lookup-body">
      <div id="lookup-result"></div>
      <section class="card card-pad" id="history-card" style="margin-top:18px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:2px">
          <div class="paper-label" style="margin:0">最近查过</div>
          <button class="btn btn-ghost btn-sm" type="button" id="clear-history" style="display:none">清空</button>
        </div>
        <div class="history-list" id="history-list"></div>
      </section>
    </div>
  `;

  if (!ready && !session) {
    root.querySelector("#lookup-notice").innerHTML = `
      <div class="notice" style="max-width:780px;margin:16px auto 0">
        ${icon("keyboard")}
        <div>
          <b>还没有接入模型</b>
          <p>内置词库可直接查；生词和句子才需要模型。</p>
          <a class="btn btn-soft btn-sm" href="#/settings">${icon("settings")}去接入</a>
        </div>
      </div>`;
  }

  const input = root.querySelector("#lookup-input");
  const grow = () => {
    input.style.height = "auto";
    input.style.height = Math.min(150, input.scrollHeight) + "px";
  };
  if (session?.query) {
    input.value = session.query;
    grow();
  }
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit(root);
    }
  });

  root.querySelectorAll(".lookup-modes button").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = btn.dataset.mode;
      root.querySelectorAll(".lookup-modes button").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });
  root.querySelectorAll("[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      input.value = btn.dataset.sample;
      grow();
      submit(root);
    });
  });
  root.querySelector("#lookup-go").addEventListener("click", () => submit(root));
  root.querySelector("#history-list").addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del]");
    if (del) {
      e.stopPropagation();
      await deleteLookup(del.dataset.del);
      toast("这条记录已删除", { type: "info" });
      if (session?.record?.id === del.dataset.del) {
        session = null;
        root.querySelector("#lookup-result").innerHTML = "";
      }
      await drawHistory(root);
      return;
    }
    const row = e.target.closest("[data-open]");
    if (!row) return;
    const record = (await listLookups(40)).find((r) => r.id === row.dataset.open);
    if (!record) return;
    session = {
      query: record.query,
      mode: record.mode || record.result?.kind || "auto",
      status: "done",
      record,
      error: null,
      sentenceMode: record.result?.kind === "sentence",
    };
    mode = session.mode;
    root.querySelectorAll(".lookup-modes button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    input.value = record.query;
    grow();
    drawResult(root, record);
    root.querySelector("#lookup-result").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  root.querySelector("#history-list").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = e.target.closest("[data-open]");
    if (!row) return;
    e.preventDefault();
    row.click();
  });
  root.querySelector("#clear-history").addEventListener("click", async () => {
    const rows = await listLookups(200);
    await Promise.all(rows.map((r) => deleteLookup(r.id)));
    await drawHistory(root);
    toast("查询记录已清空", { type: "info" });
  });

  await drawHistory(root);

  onLookupEvent = async (e) => {
    const q = String(e.detail || window.__dengxiaLookup || "").trim();
    if (!q) return;
    delete window.__dengxiaLookup;
    input.value = q;
    grow();
    await submit(root);
  };
  window.addEventListener("dengxia:lookup", onLookupEvent);

  const pending = window.__dengxiaLookup;
  if (pending) {
    delete window.__dengxiaLookup;
    input.value = pending;
    grow();
    await submit(root);
  } else if (session) {
    paintSession(root);
    if (session.status === "loading") {
      session.promise?.then(() => {
        if (token === renderToken && isLive(root)) paintSession(root);
      });
    }
  }
}

export function cleanup() {
  if (onLookupEvent) window.removeEventListener("dengxia:lookup", onLookupEvent);
  onLookupEvent = null;
}

async function submit(root) {
  const input = root.querySelector("#lookup-input");
  const query = input.value.trim();
  if (!query) {
    toast("先写一个词或一句话", { type: "info" });
    input.focus();
    return;
  }
  if (session?.status === "loading") {
    toast("上一个查询还在进行，稍等一下", { type: "info" });
    return;
  }

  const request = {
    query,
    mode,
    status: "loading",
    label: mode === "sentence" ? "正在准备 AI 翻译…" : "正在翻本地词库…",
    record: null,
    error: null,
    sentenceMode: mode === "sentence",
    startedAt: Date.now(),
    promise: null,
  };
  session = request;
  const notice = root.querySelector("#lookup-notice");
  if (notice) notice.hidden = true;
  paintSession(root);
  request.promise = runLookup(request, root);
  await request.promise;
}

async function runLookup(request, root) {
  try {
    const settings = await loadSettings();
    const local = await localLookup(request.query, { mode: request.mode });
    const ready = apiReady(settings);
    const sentenceMode = request.mode === "sentence"
      || local?.kind === "sentence"
      || (request.mode === "auto" && !local && /\s/.test(request.query.trim()));
    request.sentenceMode = sentenceMode;

    // Phrases/words stay local-first. Sentences go to AI by default; the
    // local rule translator is only a fallback when no API is configured.
    if (local && (!sentenceMode || !ready)) {
      const record = await saveLookup({ query: request.query, mode: request.mode, result: local });
      request.record = record;
      request.status = "done";
      afterLookup(request, root);
      return;
    }

    if (!ready) {
      request.status = "noapi";
      afterLookup(request, root);
      return;
    }

    request.label = sentenceMode
      ? "正在用 AI 翻译并拆解句子…"
      : "词库没有收录，正在用 AI 查询…";
    if (isLive(root)) paintSession(root);
    const result = await lookup({ settings, query: request.query, mode: request.mode });
    const record = await saveLookup({ query: request.query, mode: request.mode, result });
    request.record = record;
    request.status = "done";
    afterLookup(request, root);
  } catch (err) {
    request.error = err;
    request.status = "error";
    afterLookup(request, root);
  }
}

function afterLookup(request, root) {
  if (session !== request) return;
  if (!isLive(root)) return;
  paintSession(root);
  if (request.status === "done") drawHistory(root).catch(() => {});
}

function isLive(root) {
  const input = root.querySelector("#lookup-input");
  return Boolean(input && input.isConnected);
}

function paintSession(root) {
  const s = session;
  if (!s || !isLive(root)) return;
  const box = root.querySelector("#lookup-result");
  if (!box) return;
  if (s.status === "loading") box.innerHTML = loadingMarkup(s.label);
  else if (s.status === "done" && s.record) drawResult(root, s.record);
  else if (s.status === "noapi") drawNoApi(root, s.query, s.sentenceMode, false);
  else if (s.status === "error") drawLookupError(root, s.error, () => submit(root));
  const go = root.querySelector("#lookup-go");
  if (go) go.classList.toggle("loading", s.status === "loading");
}

function drawNoApi(root, query, sentenceMode, notify = true) {
  root.querySelector("#lookup-result").innerHTML = `
    <div class="error-card local-miss-card">
      <h3>${sentenceMode ? "查句子需要接入模型" : "词库没有收录这个词"}</h3>
      <p>${sentenceMode
        ? "句子的翻译和结构拆解需要 AI；接入模型后会直接查询。"
        : "内置词库没有收录这个词；接入模型后会自动用 AI 查询。"}</p>
      <div class="actions">
        <a class="btn btn-accent btn-sm" href="#/settings">${icon("settings")}去接入模型</a>
      </div>
    </div>`;
  if (notify) toast("本地词库没有收录，接入模型后会自动用 AI 查询", { type: "info" });
}

function drawLookupError(root, err, retry) {
  root.querySelector("#lookup-result").innerHTML = `
    <div class="error-card">
      <h3>这次没有查成</h3>
      <p>${esc(err.message || "网络或模型出了点问题。")}</p>
      <div class="actions">
        <button class="btn btn-soft btn-sm" type="button" id="lookup-retry">${icon("rotate-ccw")}再试一次</button>
        <a class="btn btn-ghost btn-sm" href="#/settings">检查设置</a>
      </div>
    </div>`;
  root.querySelector("#lookup-retry")?.addEventListener("click", retry);
}

function loadingMarkup(label = "正在拆开看，请稍候…") {
  return `
    <div class="lookup-loading">
      <div class="loading-line"><span class="pulse"></span>${esc(label)}</div>
      <div class="skeleton" style="height:44px;width:52%;margin-bottom:18px"></div>
      <div class="skeleton" style="height:88px;margin-bottom:10px"></div>
      <div class="skeleton" style="height:88px;margin-bottom:10px"></div>
      <div class="skeleton" style="height:58px;width:76%"></div>
    </div>`;
}

function drawResult(root, record) {
  const r = record.result;
  if (!r) return;
  const isWord = r.kind !== "sentence";
  const isLocal = r.origin === "local";
  const localBooks = r.localBooks && r.localBooks.length ? r.localBooks : ["内置词库"];
  const localLabel = isLocal
    ? `LOCAL · ${localBooks.length > 3 ? `${localBooks.slice(0, 3).join(" / ")} 等 ${localBooks.length} 本` : localBooks.join(" / ")}`
    : "";
  const sections = [];

  if (isWord) {
    if (r.translations.length) {
      sections.push(section("MEANINGS · 释义", `<div class="meaning-list">${r.translations.map((t) => `
        <div class="meaning-item">${t.pos ? `<span class="pos">${esc(t.pos)}</span>` : ""}<span>${esc(t.meaning)}</span></div>`).join("")}</div>`));
    }
    if (r.examples.length) {
      sections.push(section("EXAMPLES · 例句", `<div class="example-list">${r.examples.map((ex) => `
        <div class="example-item"><div class="en">${esc(ex.en)}</div>${ex.zh ? `<div class="zh">${esc(ex.zh)}</div>` : ""}</div>`).join("")}</div>`));
    }
    if (r.phrases.length) {
      sections.push(section("PHRASES · 搭配", `<div class="phrase-grid">${r.phrases.map((p) => `
        <div class="phrase-item"><b>${esc(p.en)}</b><span>${esc(p.zh)}</span></div>`).join("")}</div>`));
    }
    if (r.synonyms.length) {
      sections.push(section("SYNONYMS · 近义", `<div class="phrase-grid">${r.synonyms.map((s) => `
        <div class="phrase-item"><b>${esc(s.term)}</b><span>${esc(s.note)}</span></div>`).join("")}</div>`));
    }
    if (r.memoryTip) {
      sections.push(section("MEMORY · 记忆", `<div class="tip-box"><b>钩子：</b>${esc(r.memoryTip)}</div>`));
    }
    if (r.notes) {
      sections.push(section("NOTES · 补充", `<div class="prose-note">${esc(r.notes)}</div>`));
    }
    if (!sections.length) {
      sections.push(section("NOTES · 补充", `<p class="prose-note">这次模型没有给出更多内容，可以换个方式再查一次。</p>`));
    }
  } else {
    if (r.translation) {
      sections.push(section("TRANSLATION · 翻译", `<p style="font-size:14px;line-height:1.95;font-family:var(--font-serif)">${esc(r.translation)}</p>`));
    }
    if (r.structure) {
      sections.push(section("STRUCTURE · 结构", `<div class="structure-box">${esc(r.structure)}</div>`));
    }
    if (r.chunks.length) {
      sections.push(section("CHUNKS · 意群", `<div class="chunk-list">${r.chunks.map((c) => `
        <div class="chunk"><b>${esc(c.text)}</b><span>${[c.role, c.note].filter(Boolean).map(esc).join(" · ")}</span></div>`).join("")}</div>`));
    }
    if (r.grammar.length) {
      sections.push(section("GRAMMAR · 语法", `<div class="grammar-list">${r.grammar.map((g) => `
        <div class="grammar-item"><b>${esc(g.title)}</b><p>${esc(g.detail)}</p></div>`).join("")}</div>`));
    }
    if (r.keyWords.length) {
      sections.push(section("KEY WORDS · 关键词", `<div class="phrase-grid">${r.keyWords.map((k) => `
        <div class="phrase-item"><b>${esc(k.term)}</b><span>${esc(k.meaning)}</span></div>`).join("")}</div>`));
    }
    if (r.tone) {
      sections.push(section("TONE · 语气", `<div class="tip-box">${esc(r.tone)}</div>`));
    }
    if (r.notes) {
      sections.push(section("NOTES · 补充", `<div class="prose-note">${esc(r.notes)}</div>`));
    }
  }

  const box = root.querySelector("#lookup-result");
  box.innerHTML = `
    <div class="lookup-result-head">
      <div style="min-width:0">
        <span class="kind ${isLocal ? "local" : ""}">${isLocal ? esc(localLabel) : isWord ? "WORD / PHRASE" : "SENTENCE"}</span>
        <div class="term ${isWord ? "" : "sentence-term"}">${esc(r.term || record.query)}${!isLocal ? `<span class="ai-mark">AI 查询</span>` : ""}</div>
        ${r.phonetic ? `<div class="phonetic">${esc(r.phonetic)}</div>` : ""}
      </div>
      <div class="actions">
        ${isWord && r.localSource !== "alphabet" ? `<button class="btn btn-soft btn-sm" type="button" id="lookup-save">${icon("star")}存入词库</button>` : ""}
        <button class="btn btn-soft btn-sm" type="button" id="lookup-speak">${icon("volume")}朗读</button>
        <button class="icon-btn" type="button" id="lookup-copy" title="复制释义">${icon("copy")}</button>
      </div>
    </div>
    <div class="lookup-sections">${sections.join("")}</div>
  `;

  box.querySelector("#lookup-speak").addEventListener("click", () => {
    speak(r.term || record.query, isWord ? "en-US" : "en-US");
  });
  box.querySelector("#lookup-copy").addEventListener("click", async () => {
    await copyText(plain(r));
    toast("已复制到剪贴板", { type: "success" });
  });

  if (isWord && r.localSource !== "alphabet") syncLexiconButton(root, r, record);
}

async function syncLexiconButton(root, result, record) {
  const btn = root.querySelector("#lookup-save");
  if (!btn) return;
  const term = result.term || record.query;
  const saved = await getLexicon(term);
  if (!btn.isConnected) return;
  if (saved) {
    btn.disabled = true;
    btn.innerHTML = `${icon("check")}已在词库`;
    return;
  }
  btn.addEventListener("click", async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add("loading");
    try {
      await saveLexicon({
        term,
        phonetic: result.phonetic,
        translations: result.translations,
        examples: result.examples,
        phrases: result.phrases,
        synonyms: result.synonyms,
        memoryTip: result.memoryTip,
        notes: result.notes,
        source: result.origin === "local" ? "local" : "ai",
      });
      btn.classList.remove("loading");
      btn.innerHTML = `${icon("check")}已存入词库`;
      toast("已存入词库，以后查词会优先找到它", { type: "success" });
    } catch (err) {
      btn.disabled = false;
      btn.classList.remove("loading");
      toast(err.message || "没有存进去", { type: "error" });
    }
  });
}

function section(label, body) {
  return `<section class="card lookup-section"><h3><i></i>${esc(label)}</h3>${body}</section>`;
}

function plain(r) {
  const lines = [r.term, r.phonetic, ""];
  if (r.kind !== "sentence") {
    r.translations.forEach((t) => lines.push(`${t.pos ? t.pos + " " : ""}${t.meaning}`));
    if (r.examples.length) {
      lines.push("", "例句：");
      r.examples.forEach((e) => lines.push(`· ${e.en}${e.zh ? `  ${e.zh}` : ""}`));
    }
    if (r.memoryTip) lines.push("", `记忆：${r.memoryTip}`);
  } else {
    if (r.translation) lines.push(r.translation);
    if (r.structure) lines.push("", r.structure);
    if (r.tone) lines.push("", `语气：${r.tone}`);
  }
  if (r.notes) lines.push("", r.notes);
  return lines.filter((l) => l !== undefined).join("\n").trim();
}

async function drawHistory(root) {
  const rows = await listLookups(30);
  const card = root.querySelector("#history-card");
  const box = root.querySelector("#history-list");
  const clear = root.querySelector("#clear-history");
  clear.style.display = rows.length ? "" : "none";
  if (!rows.length) {
    box.innerHTML = emptyState({
      kind: "search",
      title: "还没有查过什么",
      text: "上面输入一个词，或者点一个示例试试。结果会自动留在这里。",
      small: true,
    });
    return;
  }
  box.innerHTML = rows.map((row) => {
    const kind = row.result?.kind === "sentence" ? "句" : "词";
    return `
      <div class="history-item" data-open="${row.id}" role="button" tabindex="0">
        <span class="q">${esc(row.query)}<small>${kind} · ${esc(row.result?.term || "")}</small></span>
        <span class="time">${esc(relativeTime(row.createdAt))}</span>
        <button class="icon-btn mini" type="button" data-del="${row.id}" title="删除这条">${icon("trash")}</button>
      </div>`;
  }).join("");
}
