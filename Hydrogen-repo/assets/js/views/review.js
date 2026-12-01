/* 复习 · 错题翻面自评。 */

import { getImageURL } from "../db.js";
import {
  dueMistakes,
  mistakeIntervalLabel,
  rateMistake,
} from "../store.js";
import { emptyState } from "../ui.js";
import { esc, icon } from "../util.js";

const GRADES = [
  { id: "again", label: "忘了", hint: "重来", cls: "again" },
  { id: "hard", label: "模糊", hint: "有点难", cls: "hard" },
  { id: "good", label: "记得", hint: "刚刚好", cls: "good" },
  { id: "easy", label: "很熟", hint: "太简单", cls: "easy" },
];

let session = null;
let onKey = null;
let ratingLock = false;

export function cleanup() {
  if (onKey) document.removeEventListener("keydown", onKey);
  onKey = null;
  session = null;
  ratingLock = false;
}

export async function render(root) {
  cleanup();
  const items = await dueMistakes();
  session = {
    items,
    index: 0,
    ratings: { again: 0, hard: 0, good: 0, easy: 0 },
    startedAt: Date.now(),
  };

  if (!items.length) {
    root.innerHTML = `
      <div class="review-head">
        <a class="exit" href="#/mistakes">${icon("arrow-left")}退出复习</a>
        <div class="review-progress"><span class="mono">0 / 0</span></div>
        <span></span>
      </div>
      <div class="review-empty">
        ${emptyState({
          kind: "book",
          title: "没有到期的错题",
          text: "所有错题都还在复习间隔里。想提前看，可以去错题本挑一道。",
          actions: `
            <a class="btn btn-soft" href="#/mistakes">${icon("arrow-left")}去错题本</a>
            <a class="btn btn-ghost" href="#/lookup">${icon("search")}查个词</a>
          `,
        })}
      </div>`;
    return;
  }

  await draw(root);

  onKey = (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    const card = root.querySelector("#flashcard");
    if (!card || session.index >= session.items.length) return;
    if (e.key === "Escape") {
      location.hash = "#/mistakes";
      return;
    }
    if (e.code === "Space" || e.key === "Enter") {
      e.preventDefault();
      flip(root);
    } else if (["1", "2", "3", "4"].includes(e.key)) {
      const grade = GRADES[Number(e.key) - 1];
      rate(root, grade.id);
    }
  };
  document.addEventListener("keydown", onKey);
}

async function draw(root) {
  const s = session;
  if (s.index >= s.items.length) {
    drawDone(root);
    return;
  }
  const item = s.items[s.index];
  const image = item.images?.[0] ? await getImageURL(item.images[0], true) : null;
  const pct = Math.round((s.index / s.items.length) * 100);

  root.innerHTML = `
    <div class="review-head">
      <a class="exit" href="#/mistakes">${icon("arrow-left")}退出复习</a>
      <div class="review-progress">
        <div class="bar"><i style="width:${pct}%"></i></div>
        <span>${s.index + 1} / ${s.items.length}</span>
      </div>
      <span class="eyebrow" style="color:var(--faint)">${esc(item.subject || "MISTAKE")}</span>
    </div>

    <div class="flash-stage">
      <div class="flashcard" id="flashcard" role="button" tabindex="0" aria-label="复习卡片，点击翻面">
        <div class="flash-face flash-front">
          <span class="kicker">MISTAKE ${String(s.index + 1).padStart(2, "0")} · ${esc(item.subject || "其他")}</span>
          <div class="term" style="font-family:var(--font-sans);font-size:clamp(19px,2.5vw,26px);line-height:1.7;max-width:100%">${esc(item.title || "这道题，还记得吗？")}</div>
          ${image ? `<img src="${image}" alt="" style="max-height:104px;margin-top:14px;border:1px solid var(--line);border-radius:8px;object-fit:cover" />` : ""}
          <div class="phonetic" style="font-family:var(--font-serif);font-size:13px;color:var(--muted);max-width:100%;margin-top:14px;line-height:1.7">${esc(truncateText(item.question, 96))}</div>
          <div class="flash-hint">先在心里做一遍，再 <kbd>空格</kbd> 看答案</div>
        </div>
        <div class="flash-face flash-back">
          <span class="back-kicker">ANSWER · ${esc(item.subject || "其他")}</span>
          <div class="meaning" style="font-size:20px">${esc(item.answer || "还没有写答案")}</div>
          ${item.analysis ? `<div class="example" style="font-style:normal;color:var(--ink-soft);font-size:12.5px;max-height:120px;overflow:auto">${esc(item.analysis)}</div>` : ""}
          ${(item.knowledgePoints || []).length ? `<div class="flash-notes">${item.knowledgePoints.map((t) => `<span class="tag accent">${esc(t)}</span>`).join("")}</div>` : ""}
        </div>
      </div>
    </div>

    <div class="grade-row disabled" id="grade-row">
      ${GRADES.map((g) => `
        <button class="grade-btn ${g.cls}" type="button" data-grade="${g.id}">
          <strong>${g.label}</strong>
          <span>${esc(mistakeIntervalLabel(g.id, item.review))}</span>
        </button>`).join("")}
    </div>
    <div class="review-foot">翻面后按 <b>1</b>–<b>4</b> 也可以评分 · <kbd>Esc</kbd> 退出</div>
  `;

  const card = root.querySelector("#flashcard");
  card.addEventListener("click", () => flip(root));
  card.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.key === "Enter") {
      e.preventDefault();
      flip(root);
    }
  });
  root.querySelectorAll("[data-grade]").forEach((btn) => {
    btn.addEventListener("click", () => rate(root, btn.dataset.grade));
  });
}

function flip(root) {
  const card = root.querySelector("#flashcard");
  if (!card) return;
  card.classList.toggle("flipped");
  const row = root.querySelector("#grade-row");
  if (card.classList.contains("flipped")) {
    row.classList.remove("disabled");
    root.querySelector(".review-foot").innerHTML = "这次记得怎样？评价只影响下一次出现的时间。";
  } else {
    row.classList.add("disabled");
    root.querySelector(".review-foot").innerHTML = "点击卡片翻面 · <kbd>空格</kbd> 也可以";
  }
}

async function rate(root, rating) {
  if (ratingLock) return;
  const card = root.querySelector("#flashcard");
  if (!card || !card.classList.contains("flipped")) return;
  ratingLock = true;
  const s = session;
  const item = s.items[s.index];
  try {
    await rateMistake(item.id, rating);
    s.ratings[rating] = (s.ratings[rating] || 0) + 1;
    s.index += 1;
    window.dispatchEvent(new CustomEvent("dengxia:data"));
    await draw(root);
  } finally {
    ratingLock = false;
  }
}

function drawDone(root) {
  const s = session;
  const seconds = Math.max(1, Math.round((Date.now() - s.startedAt) / 1000));
  const time = seconds >= 60 ? `${Math.round(seconds / 60)} 分钟` : `${seconds} 秒`;
  const again = s.ratings.again || 0;
  const good = (s.ratings.good || 0) + (s.ratings.easy || 0);

  root.innerHTML = `
    <div class="review-empty">
      <div class="empty">
        <div class="ring-center" style="position:relative;width:130px;height:130px;margin:0 auto 18px;border:1px solid var(--line);border-radius:50%">
          <strong style="font-size:34px">${s.items.length}<small style="font-size:13px">项</small></strong>
          <span>这一轮</span>
        </div>
        <h3>这一轮错题过完了</h3>
        <p>用了 ${time}。${again ? `有 ${again} 个还不太熟，已经安排稍后再见。` : "状态不错，都记得。"}${good ? ` 其中 ${good} 个很稳。` : ""}</p>
        <div class="tag-cloud" style="justify-content:center;margin-top:16px">
          ${GRADES.map((g) => `<span class="tag ${g.id === "good" ? "green" : g.id === "again" ? "accent" : ""}">${g.label} · ${s.ratings[g.id] || 0}</span>`).join("")}
        </div>
        <div class="actions">
          <a class="btn btn-accent" href="#/mistakes">${icon("check")}回到错题本</a>
          <a class="btn btn-soft" href="#/home">${icon("home")}今日</a>
        </div>
      </div>
    </div>
  `;
}

function truncateText(text, n) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
