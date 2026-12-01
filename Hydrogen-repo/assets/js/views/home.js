/* 今日 · the desk at a glance. */

import { getOverview } from "../store.js";
import {
  dateLine,
  esc,
  greeting,
  icon,
  relativeDay,
  subjectColor,
} from "../util.js";

function smoothLine(points) {
  if (!points.length) return "";
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export async function render(root) {
  const o = await getOverview();
  const now = new Date();
  const name = o.prefs.name ? `，${esc(o.prefs.name)}` : "";
  const greet = greeting(now);
  const dueMistakeCount = o.dueMistakes.length;
  const circumference = 2 * Math.PI * 78;
  const offset = circumference * (1 - o.progress / 100);
  const dayTotal = o.activity.reduce((sum, d) => sum + d.count, 0);
  const max = Math.max(4, ...o.activity.map((d) => d.count));
  const chartH = 150;
  const points = o.activity.map((d, i) => {
    const x = 6 + (i * 688) / Math.max(1, o.activity.length - 1);
    const y = chartH - 18 - (d.count / max) * (chartH - 36);
    return { ...d, x, y, xPct: (x / 700) * 100, yPct: (y / chartH) * 100 };
  });
  const linePath = smoothLine(points);
  const areaPath = `${linePath} L 694 ${chartH} L 6 ${chartH} Z`;

  const tasks = [
    {
      title: "过一遍错题",
      sub: dueMistakeCount ? `${dueMistakeCount} 道题到复习时间` : "没有到期的错题",
      done: dueMistakeCount === 0,
      doneLabel: "无到期",
      value: o.mistakesDone,
      target: o.targetMistakes,
      go: "#/review/mistakes",
      icon: "book",
    },
    {
      title: "收录一道新错题",
      sub: "拍照或粘贴题目",
      done: false,
      doneLabel: "",
      value: 0,
      target: 1,
      go: "#/mistakes/new",
      icon: "plus",
    },
    {
      title: "查一个词",
      sub: "先查本地词库",
      done: false,
      doneLabel: "",
      value: 0,
      target: 1,
      go: "#/lookup",
      icon: "search",
    },
  ];

  const recentLookups = o.lookups.slice(0, 3);

  root.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">${esc(dateLine(now))}</p>
        <h1>${esc(greet)}${name}。<br><span class="soft"><span>把没弄懂的地方，</span><span>慢慢弄懂。</span></span></h1>
        <p class="lede">
          ${dueMistakeCount ? `今天还有 <b>${dueMistakeCount}</b> 道错题需要过一遍。` : "今天没有到期的错题。"}
        </p>
        <div class="hero-actions">
          ${dueMistakeCount
            ? `<a class="btn btn-accent" href="#/review/mistakes">${icon("book")}开始复习错题</a>`
            : `<a class="btn btn-accent" href="#/mistakes/new">${icon("plus")}收录一道错题</a>`}
        </div>
      </div>
      <div class="hero-lamp">
        <div class="progress-ring">
          <svg viewBox="0 0 176 176" aria-hidden="true">
            <defs>
              <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="var(--gold)"/>
                <stop offset="100%" stop-color="var(--accent)"/>
              </linearGradient>
            </defs>
            <circle class="track" cx="88" cy="88" r="78" fill="none" stroke-width="7"/>
            <circle class="orbit" cx="88" cy="88" r="68" fill="none" stroke-width="1"/>
            <circle class="fill" cx="88" cy="88" r="78" fill="none" stroke-width="7"
              stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
          </svg>
          <div class="ring-center">
            <strong>${o.progress}<small>%</small></strong>
            <span>今日进度</span>
          </div>
        </div>
        <p class="ring-caption">错题 <b>${o.mistakesDone}/${o.targetMistakes}</b></p>
        <div class="lamp-glow"></div>
      </div>
    </section>

    <section class="stat-grid">
      <div class="stat" style="--stat-color:var(--gold)">
        <div class="stat-label">${icon("book")}待复习错题</div>
        <div class="stat-num"><strong>${dueMistakeCount}</strong><span>道</span></div>
      </div>
      <div class="stat" style="--stat-color:var(--accent)">
        <div class="stat-label">${icon("target")}今日已复习</div>
        <div class="stat-num"><strong>${o.mistakesDone}</strong><span>道</span></div>
        <div class="stat-note">目标 <b>${o.targetMistakes}</b> 道</div>
      </div>
      <div class="stat" style="--stat-color:var(--green)">
        <div class="stat-label">${icon("check-circle")}已经掌握</div>
        <div class="stat-num"><strong>${o.masteredMistakes}</strong><span>道</span></div>
      </div>
      <div class="stat" style="--stat-color:var(--blue)">
        <div class="stat-label">${icon("flame")}连续学习</div>
        <div class="stat-num"><strong>${o.streak}</strong><span>天</span></div>
      </div>
    </section>


    <div class="home-grid">
      <section class="card tasks span-5">
        <div class="section-title">
          <h2>今日功课</h2>
        </div>
        ${tasks.map((t) => {
          const pct = Math.min(100, Math.round((t.value / Math.max(1, t.target)) * 100));
          return `
            <a class="task ${t.done ? "done" : ""}" href="${t.go}">
              <span class="task-mark">${icon(t.done ? "check" : "arrow-right")}</span>
              <span class="task-body">
                <strong>${esc(t.title)}</strong>
                <span>${esc(t.sub)}</span>
              </span>
              <span class="task-progress">
                <em>${t.done ? esc(t.doneLabel) : `${t.value}/${t.target}`}</em>
                <span class="bar"><i style="width:${t.done ? 100 : pct}%"></i></span>
              </span>
            </a>`;
        }).join("")}
      </section>

      <section class="card chart-card span-7">
        <div class="section-title">
          <h2>近七日学习曲线</h2>
        </div>
        <div class="chart-wrap" role="img" aria-label="近七日学习曲线，共 ${dayTotal} 次">
          <div class="chart-plot">
            <svg class="chart-svg" viewBox="0 0 700 150" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--accent)" stop-opacity=".2"/>
                  <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
                </linearGradient>
              </defs>
              <path class="chart-area" d="${areaPath}"/>
              <path class="chart-line" d="${linePath}"/>
            </svg>
            ${points.map((d, i) => `
              <span class="chart-dot ${d.isToday ? "today" : ""} ${i === 0 ? "first" : i === points.length - 1 ? "last" : ""}" style="left:${d.xPct.toFixed(2)}%;top:${d.yPct.toFixed(2)}%" title="${esc(d.key)} · ${d.count} 次">
                <em>${d.count || ""}</em>
              </span>`).join("")}
          </div>
          <div class="chart-days">
            ${o.activity.map((d) => `<span class="${d.isToday ? "today" : ""}">${esc(d.short)}</span>`).join("")}
          </div>
        </div>
        <div class="chart-foot">
          <span>共 <b>${dayTotal}</b> 次 · 复习、收录、查词都算</span>
        </div>
      </section>

      <section class="card recent-card span-7">
        <div class="section-title">
          <h2>最近收录</h2>
        </div>
        ${o.mistakes.length ? `<div class="recent-list">${o.mistakes.slice(0, 3).map((m) => `
          <a class="recent-item" href="#/mistakes/${m.id}">
            <span class="subject-dot" style="--subj:${subjectColor(m.subject)}"></span>
            <span class="recent-main">
              <strong>${esc(m.title || m.question || "未命名错题")}</strong>
              <span>${esc(m.subject)} · ${esc(relativeDay(m.createdAt))} · ${esc(m.status === "mastered" ? "已掌握" : m.status === "new" ? "待复习" : "复习中")}</span>
            </span>
            ${icon("chevron-right")}
          </a>`).join("")}</div>` : `<p class="recent-empty">还没有错题。</p>`}
      </section>

      <section class="card recent-card span-5">
        <div class="section-title">
          <h2>最近查过</h2>
        </div>
        ${recentLookups.length ? `<div class="recent-list">${recentLookups.map((l) => `
          <a class="recent-item" href="#/lookup">
            <span class="subject-dot" style="--subj:var(--blue)"></span>
            <span class="recent-main">
              <strong>${esc(l.query)}</strong>
              <span>${l.mode === "sentence" ? "句子" : "单词 / 短语"} · ${esc(relativeDay(l.createdAt))}</span>
            </span>
            ${icon("chevron-right")}
          </a>`).join("")}</div>` : `<p class="recent-empty">还没有查询记录。</p>`}
      </section>
    </div>
  `;

}
