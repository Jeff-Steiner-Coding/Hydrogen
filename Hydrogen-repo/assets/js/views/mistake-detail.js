/* 错题详情 · read, review, and re-schedule one page. */

import { getImageURL } from "../db.js";
import {
  deleteMistake,
  getMistake,
  mistakeIntervalLabel,
  rateMistake,
  resetMistake,
} from "../store.js";
import {
  confirmDialog,
  openLightbox,
  subjectStyle,
  toast,
} from "../ui.js";
import {
  difficultyLabel,
  dueLabel,
  esc,
  formatDate,
  icon,
  isOverdue,
  STATUS_LABELS,
} from "../util.js";

const RATINGS = [
  { id: "again", label: "忘了", cls: "again" },
  { id: "hard", label: "有点难", cls: "hard" },
  { id: "good", label: "记得", cls: "good" },
  { id: "easy", label: "很熟", cls: "easy" },
];

export async function render(root, params = []) {
  const mistake = await getMistake(params[0]);
  if (!mistake) {
    root.innerHTML = `
      <div class="empty">
        <h3>这道题不在了</h3>
        <p>它可能已经被删除，或者链接不太对。</p>
        <div class="actions"><a class="btn btn-soft" href="#/mistakes">${icon("arrow-left")}回到错题本</a></div>
      </div>`;
    return;
  }

  const urls = [];
  for (const id of mistake.images || []) {
    const url = await getImageURL(id, false);
    if (url) urls.push(url);
  }

  const review = mistake.review || {};
  const over = isOverdue(review.nextAt) && mistake.status !== "mastered";

  root.innerHTML = `
    <a class="detail-back" href="#/mistakes">${icon("arrow-left")}返回错题本</a>

    <header class="detail-head">
      <div>
        <p class="eyebrow" style="${subjectStyle(mistake.subject)}">
          <span class="subject">${esc(mistake.subject || "其他")}</span>
          <span class="status ${mistake.status}">${esc(STATUS_LABELS[mistake.status] || "待复习")}</span>
        </p>
        <h1>${esc(mistake.title || "未命名错题")}</h1>
        <div class="sub">
          <span>${icon("calendar")} 收录于 ${esc(formatDate(mistake.createdAt, true))}</span>
          <span>${icon("layers")} ${esc(difficultyLabel(mistake.difficulty))}</span>
          <span>${icon("refresh")} 已复习 ${review.reps || 0} 次</span>
        </div>
      </div>
      <div class="detail-actions">
        <a class="btn btn-soft" href="#/mistakes/${mistake.id}/edit">${icon("edit")}编辑</a>
        <button class="icon-btn" type="button" data-reset title="重新安排复习">${icon("rotate-ccw")}</button>
        <button class="icon-btn" type="button" data-delete title="删除这道题">${icon("trash")}</button>
      </div>
    </header>

    <div class="detail-grid">
      <div class="detail-main">
        ${urls.length ? `
          <div class="image-gallery">
            ${urls.map((url, i) => `<div class="gallery-item ${urls.length === 1 ? "single" : ""}" data-img="${url}" role="button" tabindex="0" aria-label="查看第 ${i + 1} 张原图"><img src="${url}" alt="错题原图 ${i + 1}" /></div>`).join("")}
          </div>` : ""}

        <section class="card paper-card">
          <div class="paper-label"><i>01</i> QUESTION · 题干</div>
          <div class="paper-body">${esc(mistake.question || "还没有题干。可以点右上角「编辑」补上。")}</div>
        </section>

        <section class="card paper-card">
          <div class="paper-label"><i>02</i> ANSWER · 答案</div>
          <div class="paper-body answer">${esc(mistake.answer || "还没有写下答案。")}</div>
        </section>

        ${mistake.analysis ? `
          <section class="card paper-card">
            <div class="paper-label"><i>03</i> ANALYSIS · 解析</div>
            <div class="paper-body">${esc(mistake.analysis)}</div>
          </section>` : ""}

        ${mistake.note ? `
          <section class="card paper-card">
            <div class="paper-label"><i>04</i> NOTE · 我的批注</div>
            <div class="paper-body">${esc(mistake.note)}</div>
          </section>` : ""}
      </div>

      <aside class="detail-side">
        <section class="card side-card">
          <h3>复习安排</h3>
          <div class="kv"><span>状态</span><b>${esc(STATUS_LABELS[mistake.status] || "待复习")}</b></div>
          <div class="kv"><span>下次复习</span><b style="${over ? "color:var(--accent)" : ""}">${mistake.status === "mastered" ? "已掌握" : esc(dueLabel(review.nextAt))}</b></div>
          <div class="kv"><span>复习间隔</span><b>${review.interval ? `${review.interval} 天` : "首次"}</b></div>
          <div class="kv"><span>熟练度</span><b>${(review.ease || 2.4).toFixed(2)}</b></div>
          ${mistake.status === "mastered" ? `
            <div class="note-box">${icon("check-circle")} 已经掌握。如果考前想再看一遍，可以点「重新安排复习」。</div>
          ` : `
            <p class="eyebrow" style="margin-top:18px">这次记得怎样？</p>
            <div class="grade-row" style="grid-template-columns:repeat(2,1fr);margin-top:8px">
              ${RATINGS.map((r) => `
                <button class="grade-btn ${r.cls}" type="button" data-rate="${r.id}">
                  <strong>${r.label}</strong>
                  <span>${esc(mistakeIntervalLabel(r.id, review))}</span>
                </button>`).join("")}
            </div>
          `}
        </section>

        <section class="card side-card">
          <h3>知识点</h3>
          ${(mistake.knowledgePoints || []).length
            ? `<div class="tag-cloud">${mistake.knowledgePoints.map((k) => `<span class="tag accent">${esc(k)}</span>`).join("")}</div>`
            : `<p class="prose-note">还没有知识点标签。</p>`}
          ${(mistake.tags || []).length ? `
            <h3 style="margin-top:16px">标签</h3>
            <div class="tag-cloud">${mistake.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
        </section>

        <section class="card side-card">
          <h3>记录</h3>
          <div class="kv"><span>加入</span><b>${esc(formatDate(mistake.createdAt))}</b></div>
          <div class="kv"><span>最后复习</span><b>${review.lastAt ? esc(formatDate(review.lastAt)) : "还没复习"}</b></div>
          <div class="kv"><span>遗忘次数</span><b>${review.lapses || 0}</b></div>
          ${mistake.aiNotes ? `<div class="note-box"><b>AI 备注</b><br>${esc(mistake.aiNotes)}</div>` : ""}
        </section>
      </aside>
    </div>
  `;

  root.querySelectorAll(".gallery-item").forEach((el) => {
    const open = () => openLightbox(el.dataset.img);
    el.addEventListener("click", open);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });

  root.querySelectorAll("[data-rate]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const updated = await rateMistake(mistake.id, btn.dataset.rate);
      toast(`下次复习：${dueLabel(updated.review.nextAt)}`, { title: "已记下这次的感觉" });
      await render(root, params);
    });
  });

  root.querySelector("[data-reset]")?.addEventListener("click", async () => {
    await resetMistake(mistake.id);
    toast("已重新加入复习队列", { type: "info" });
    await render(root, params);
  });

  root.querySelector("[data-delete]")?.addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "删除这道错题？",
      message: "题目、解析与照片都会从本机删除，无法恢复。",
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    await deleteMistake(mistake.id);
    toast("已删除", { type: "info" });
    location.hash = "#/mistakes";
  });
}
