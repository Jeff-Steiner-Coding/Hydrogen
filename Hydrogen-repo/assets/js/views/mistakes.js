/* 错题本 · list, filter, and search. */

import { getImageURL } from "../db.js";
import { dueMistakes, listMistakes } from "../store.js";
import { emptyState, pageHead, subjectStyle } from "../ui.js";
import {
  dueLabel,
  endOfDay,
  esc,
  formatShortDate,
  icon,
  isOverdue,
  STATUS_LABELS,
  SUBJECTS,
  truncate,
} from "../util.js";

let state = { q: "", subject: "全部", status: "all", sort: "recent" };
let rows = [];
let images = new Map();
let listMode = localStorage.getItem("dengxia:mistakes-view") || "grid";

export async function render(root) {
  const [all, due] = await Promise.all([listMistakes(), dueMistakes()]);
  rows = all;
  images = new Map();
  await Promise.all(
    rows.map(async (m) => {
      const id = m.images?.[0];
      if (id) images.set(m.id, await getImageURL(id, true));
    }),
  );

  const present = SUBJECTS.filter((s) => rows.some((m) => m.subject === s));
  root.innerHTML = `
    ${pageHead({
      eyebrow: "MISTAKE BOOK",
      title: "错题本",
      sub: `共 <b>${rows.length}</b> 道题${due.length ? `，<b>${due.length}</b> 道到了复习时间` : "，今天没有到期的题"}。`,
      actions: `
        ${due.length ? `<a class="btn btn-accent" href="#/review/mistakes">${icon("cards")}复习 ${due.length} 道</a>` : ""}
        ${rows.length ? `<a class="btn btn-soft" href="#/mistakes/new">${icon("plus")}收录错题</a>` : ""}
      `,
    })}

    <div class="mistake-tools"${rows.length ? "" : ' style="display:none"'}>
    <div class="toolbar">
      <label class="search-box">
        ${icon("search")}
        <input id="mistake-search" type="search" placeholder="搜题目、知识点或标签…" value="${esc(state.q)}" autocomplete="off" />
      </label>
      <select class="select" id="mistake-status" aria-label="按状态筛选">
        <option value="all" ${state.status === "all" ? "selected" : ""}>全部状态</option>
        <option value="new" ${state.status === "new" ? "selected" : ""}>待复习</option>
        <option value="reviewing" ${state.status === "reviewing" ? "selected" : ""}>复习中</option>
        <option value="mastered" ${state.status === "mastered" ? "selected" : ""}>已掌握</option>
      </select>
      <select class="select" id="mistake-sort" aria-label="排序">
        <option value="recent" ${state.sort === "recent" ? "selected" : ""}>最近收录</option>
        <option value="due" ${state.sort === "due" ? "selected" : ""}>最先到期</option>
        <option value="difficulty" ${state.sort === "difficulty" ? "selected" : ""}>难度最高</option>
      </select>
      <div class="view-switch" role="group" aria-label="视图">
        <button type="button" data-view="grid" class="${listMode === "grid" ? "active" : ""}" aria-label="卡片视图">${icon("layers")}</button>
        <button type="button" data-view="list" class="${listMode === "list" ? "active" : ""}" aria-label="列表视图">${icon("menu")}</button>
      </div>
    </div>

    <div class="filter-row" id="subject-filter">
      <button class="chip ${state.subject === "全部" ? "active" : ""}" data-subject="全部">全部 <span class="count">${rows.length}</span></button>
      ${present.map((s) => `<button class="chip ${state.subject === s ? "active" : ""}" data-subject="${esc(s)}">${esc(s)} <span class="count">${rows.filter((m) => m.subject === s).length}</span></button>`).join("")}
    </div>
    </div>

    <div id="mistake-results" style="margin-top:16px"></div>
  `;

  const search = root.querySelector("#mistake-search");
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = search.value;
      renderResults(root);
    }, 120);
  });
  root.querySelector("#mistake-status").addEventListener("change", (e) => {
    state.status = e.target.value;
    renderResults(root);
  });
  root.querySelector("#mistake-sort").addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderResults(root);
  });
  root.querySelector("#subject-filter").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-subject]");
    if (!btn) return;
    state.subject = btn.dataset.subject;
    root.querySelectorAll("#subject-filter .chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderResults(root);
  });
  root.querySelector(".view-switch").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    listMode = btn.dataset.view;
    localStorage.setItem("dengxia:mistakes-view", listMode);
    root.querySelectorAll(".view-switch button").forEach((b) => b.classList.toggle("active", b === btn));
    renderResults(root);
  });

  renderResults(root);
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  const list = rows.filter((m) => {
    if (state.subject !== "全部" && m.subject !== state.subject) return false;
    if (state.status !== "all" && m.status !== state.status) return false;
    if (!q) return true;
    return [m.title, m.question, m.answer, m.analysis, ...(m.tags || []), ...(m.knowledgePoints || [])]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
  if (state.sort === "due") list.sort((a, b) => (a.review?.nextAt || 0) - (b.review?.nextAt || 0));
  else if (state.sort === "difficulty") list.sort((a, b) => (b.difficulty || 0) - (a.difficulty || 0) || b.createdAt - a.createdAt);
  else list.sort((a, b) => b.createdAt - a.createdAt);
  return list;
}

function renderResults(root) {
  const box = root.querySelector("#mistake-results");
  if (!box) return;
  const list = filtered();
  if (!list.length) {
    box.innerHTML = rows.length
      ? emptyState({
          kind: "search",
          title: "没有找到符合条件的题",
          text: "换一个关键词，或者把筛选条件放宽一点。",
          actions: `<button class="btn btn-soft btn-sm" data-reset>清除筛选</button>`,
          small: true,
        })
      : emptyState({
          kind: "book",
          title: "错题本还是空的",
          text: "拍照或粘贴题目，AI 会整理题干和解析。",
          actions: `<a class="btn btn-accent" href="#/mistakes/new">${icon("plus")}收录第一道错题</a>`,
        });
    box.querySelector("[data-reset]")?.addEventListener("click", () => {
      state = { q: "", subject: "全部", status: "all", sort: "recent" };
      render(root);
    });
    return;
  }

  box.innerHTML = `
    <div class="result-meta">
      <span><b>${list.length}</b> 道题</span>
      ${state.q ? `<span>· 搜索「${esc(state.q)}」</span>` : ""}
      ${state.subject !== "全部" ? `<span>· ${esc(state.subject)}</span>` : ""}
    </div>
    <div class="${listMode === "list" ? "list" : ""}">
      <div class="mistake-grid">
        ${list.map((m) => card(m, listMode === "list")).join("")}
      </div>
    </div>
  `;
}

function card(m, compact) {
  const status = STATUS_LABELS[m.status] || "待复习";
  const due = m.review?.nextAt;
  const img = images.get(m.id);
  const tags = [...(m.knowledgePoints || []), ...(m.tags || [])].slice(0, compact ? 0 : 2);
  return `
    <a class="card mistake-card hover-lift" href="#/mistakes/${m.id}" style="${subjectStyle(m.subject)}">
      <div class="mistake-cover">
        ${img
          ? `<img src="${img}" alt="${esc(m.title || "错题照片")}" loading="lazy" />`
          : `<div class="cover-empty"><span class="glyph">${esc((m.subject || "题").slice(0, 1))}</span><span>${esc(m.subject || "其他")} · NO IMAGE</span></div>`}
        ${m.images?.length > 1 ? `<span class="cover-count">${icon("image")}${m.images.length}</span>` : ""}
      </div>
      <div class="mistake-body">
        <div class="mistake-meta">
          <span class="subject">${esc(m.subject || "其他")}</span>
          <span class="status ${m.status}">${esc(status)}</span>
        </div>
        <h3>${esc(m.title || truncate(m.question, 32) || "未命名错题")}</h3>
        <p class="mistake-excerpt">${esc(truncate(m.question, 76) || "没有题干，打开看看。")}</p>
        ${tags.length ? `<div class="mistake-tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
        <div class="mistake-foot">
          <span class="due ${isOverdue(due) && m.status !== "mastered" ? "overdue" : ""}">${icon("clock")}${m.status === "mastered" ? "已掌握" : esc(dueLabel(due))}</span>
          <span>${esc(formatShortDate(m.createdAt))}</span>
        </div>
      </div>
    </a>
  `;
}
