/* AI 初学者 · teach a beginner, keep a small knowledge base, then assess it. */

import { apiReady, beginnerAssess, beginnerTeach } from "../api.js";
import {
  cardFromText,
  assessmentQuestion,
  buildReport,
  isLesson,
  isQuestion,
  matchKnowledge,
  normalizeCard,
  scoreAnswer,
} from "../beginner.js";
import { renderRichText, stripCitationMarks } from "../richtext.js";
import {
  clearBeginnerChat,
  clearBeginnerKnowledge,
  deleteBeginnerKnowledge,
  loadBeginnerChat,
  loadBeginnerKnowledge,
  loadBeginnerReport,
  loadSettings,
  saveBeginnerChat,
  saveBeginnerReport,
  upsertBeginnerKnowledge,
} from "../store.js";
import { toast } from "../ui.js";
import { esc, icon, uid } from "../util.js";

const STARTERS = [
  "我来教你「指数函数」：它的定义是……",
  "我来教你「定语从句」：关系词在从句里充当……",
  "我来教你「牛顿第二定律」：物体加速度和合力的关系是……",
];

const state = {
  ready: false,
  settings: null,
  messages: [],
  knowledge: [],
  report: null,
  draft: "",
  busy: false,
  assessing: false,
  progress: null,
  error: "",
  loaded: false,
  focusComposer: false,
};

let rootEl = null;

function timeLabel(value) {
  const d = new Date(Number(value) || Date.now());
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function confidenceLabel(value) {
  const n = Math.round(Math.max(0, Math.min(1, Number(value) || 0.55)) * 100);
  return `${n}%`;
}

function scrollMessages() {
  const box = rootEl?.querySelector("#beginner-messages");
  if (box) box.scrollTop = box.scrollHeight;
}

function scrollReport() {
  requestAnimationFrame(() => {
    const card = rootEl?.querySelector(".beginner-report-card");
    if (card) card.scrollTop = 0;
  });
}

function introView() {
  return `
    <div class="beginner-intro">
      <div class="beginner-mark">${icon("sparkle")}</div>
      <h3>我是小初，刚开始学。</h3>
      <p>你讲，我听。我会把听懂的记进知识库，以后只回答已经学会的内容。</p>
      <div class="beginner-starters">
        ${STARTERS.map((text) => `<button class="beginner-starter" type="button" data-starter="${esc(text)}">${esc(text)}</button>`).join("")}
      </div>
    </div>`;
}

function messageView(message) {
  const isUser = message.role === "user";
  const text = isUser
    ? esc(message.content).replace(/\n/g, "<br>")
    : renderRichText(stripCitationMarks(message.content));
  const learned = !isUser && message.learned
    ? `<span class="beginner-learned">${icon("check")}学会：${esc(message.learned)}</span>`
    : "";
  return `
    <div class="chat-msg ${isUser ? "user" : "assistant"} beginner-msg">
      <div class="chat-avatar">${isUser ? "你" : "小"}</div>
      <div class="chat-bubble-wrap">
        <div class="chat-bubble beginner-bubble">${text}</div>
        ${learned}
        <div class="chat-meta"><span>${timeLabel(message.at)}</span>${learned ? "" : ""}</div>
      </div>
    </div>`;
}

function knowledgeItem(card) {
  return `
    <li class="beginner-kb-item">
      <div class="beginner-kb-top">
        <strong>${esc(card.topic)}</strong>
        <button class="icon-btn beginner-kb-del" type="button" data-kb-del="${esc(card.id)}" aria-label="删除${esc(card.topic)}" title="删除">${icon("x")}</button>
      </div>
      <p>${esc(card.summary || "还没有摘要")}</p>
      <div class="beginner-kb-meta">
        ${(card.tags || []).map((tag) => `<span>${esc(tag)}</span>`).join("")}
        <em>置信度 ${confidenceLabel(card.confidence)}</em>
      </div>
    </li>`;
}

function knowledgeView() {
  const cards = state.knowledge.slice().reverse();
  return `
    <section class="card beginner-kb-card">
      <div class="beginner-panel-head">
        <div><span class="mini-label">KNOWLEDGE</span><h2>知识库 <em>${state.knowledge.length}</em></h2></div>
        ${state.knowledge.length ? `<button class="text-btn" type="button" id="beginner-clear-kb">清空</button>` : ""}
      </div>
      ${cards.length
        ? `<ul class="beginner-kb-list">${cards.map(knowledgeItem).join("")}</ul>`
        : `<div class="beginner-empty-kb">${icon("layers")}还没有知识。<br>先当一次老师，讲一个小知识点。</div>`}
    </section>`;
}

function reportView() {
  if (state.assessing) {
    const p = state.progress || {};
    return `
      <section class="card beginner-report-card is-running">
        <div class="beginner-panel-head"><div><span class="mini-label">ASSESSMENT</span><h2>正在测评小初</h2></div><span class="beginner-pill">${p.index || 0}/${p.total || 0}</span></div>
        <p class="beginner-report-lede">正在问：${esc(p.topic || "准备下一题")}</p>
        <div class="beginner-progress"><i style="width:${p.total ? Math.round((p.index / p.total) * 100) : 0}%"></i></div>
        <p class="muted small">只能依据知识库回答，不会替它补课。</p>
      </section>`;
  }
  const report = state.report;
  if (!report) {
    return `
      <section class="card beginner-report-card">
        <div class="beginner-panel-head"><div><span class="mini-label">ASSESSMENT</span><h2>测评报告</h2></div><button class="btn btn-soft btn-sm" type="button" id="beginner-assess-empty">${icon("check-circle")}测评小初</button></div>
        <p class="beginner-report-lede">100 分制：覆盖定义、条件、关键结论，并完整复述；75 分才算掌握，100 分要求几乎无遗漏。</p>
        <div class="beginner-report-placeholder">${icon("target")}测评后这里会出现掌握度、欠缺项和一份能力报告。</div>
      </section>`;
  }
  const mastered = report.mastered || [];
  const weak = report.weak || [];
  const missing = report.missing || [];
  return `
    <section class="card beginner-report-card">
      <div class="beginner-panel-head">
        <div><span class="mini-label">ASSESSMENT · ${new Date(report.at).toLocaleDateString("zh-CN")}</span><h2>小初的能力报告</h2></div>
        <button class="btn btn-soft btn-sm" type="button" id="beginner-assess">${icon("rotate-ccw")}再测一次</button>
      </div>
      <div class="beginner-score-row">
        <div class="beginner-score"><strong>${report.ability}</strong><span>/ 100</span><em>${esc(report.level || "入门")}</em></div>
        <div class="beginner-score-notes">
          <p>抽查 ${report.sampled} / ${report.total} 个知识点，平均 ${report.average} 分。</p>
          <p>${report.coverageOnly ? "未接入模型，这次只按已有知识做覆盖度评估。" : "按关键点覆盖、复述完整度和准确度评分；75 分才算掌握。"}</p>
          <div class="beginner-metrics">
            <span><b>${mastered.length}</b> 已掌握</span>
            <span><b>${weak.length}</b> 薄弱</span>
            <span><b>${missing.length}</b> 没学会</span>
          </div>
        </div>
      </div>
      <div class="beginner-report-grid">
        <div><h3>已经能讲清楚</h3>${mastered.length ? `<ul>${mastered.map((item) => `<li><span>${esc(item.topic)}</span><em>${item.score}</em></li>`).join("")}</ul>` : `<p class="muted">还没有。</p>`}</div>
        <div><h3>还欠一点</h3>${weak.length ? `<ul>${weak.map((item) => `<li><span>${esc(item.topic)}</span><em>${item.score}</em></li>`).join("")}</ul>` : `<p class="muted">没有薄弱项。</p>`}</div>
        <div><h3>还没学会</h3>${missing.length ? `<ul>${missing.map((item) => `<li><span>${esc(item.topic)}</span><em>${item.score}</em></li>`).join("")}</ul>` : `<p class="muted">没有空缺。</p>`}</div>
      </div>
      ${report.suggestions?.length ? `<div class="beginner-suggestions"><strong>下一步</strong><ul>${report.suggestions.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>` : ""}
    </section>`;
}

function chatView() {
  return `
    <section class="card beginner-chat-card">
      <div class="beginner-panel-head beginner-chat-head">
        <div><span class="mini-label">AI BEGINNER</span><h2>小初 <span class="beginner-online"><i></i>${state.ready ? "在听" : "本地记忆"}</span></h2></div>
        ${state.messages.length ? `<button class="text-btn" type="button" id="beginner-clear-chat">清空对话</button>` : ""}
      </div>
      <div class="beginner-messages" id="beginner-messages">
        ${state.messages.length ? state.messages.map(messageView).join("") : introView()}
        ${state.busy ? `<div class="chat-msg assistant beginner-msg"><div class="chat-avatar">小</div><div class="chat-bubble-wrap"><div class="chat-bubble beginner-bubble beginner-thinking"><i></i><i></i><i></i><span>小初在听你说…</span></div></div></div>` : ""}
        ${state.error ? `<div class="beginner-error">${icon("alert")}<span>${esc(state.error)}</span></div>` : ""}
      </div>
      ${!state.ready ? `<div class="beginner-offline">${icon("alert")}未接入模型时，小初只能按本地知识库作答。<a href="#/settings">去接入</a></div>` : ""}
      <form class="beginner-compose" id="beginner-form">
        <textarea id="beginner-input" rows="2" placeholder="把小初当成学生，讲一段知识，或者问它一个学过的问题…">${esc(state.draft)}</textarea>
        <div class="beginner-compose-bottom">
          <span>${icon("book-open")}只聊学习 · 讲过的内容会进入知识库</span>
          <button class="btn btn-primary btn-sm" type="submit" id="beginner-send" ${state.busy || state.assessing ? "disabled" : ""}>${state.busy ? "在听…" : state.assessing ? "测评中…" : "讲给它听"}</button>
        </div>
      </form>
    </section>`;
}

function pageView() {
  const learned = state.knowledge.length;
  const score = state.report ? state.report.ability : "—";
  return `
    <div class="page-head beginner-page-head">
      <div>
        <h1>把你会的东西，教给一个初学者。</h1>
        <p class="lede">小初只会记住你讲过的内容。教它，再让它复述，最后看看它到底学会了多少。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-soft btn-sm" type="button" id="beginner-assess">${icon("check-circle")}测评小初</button>
      </div>
    </div>
    <div class="beginner-stats">
      <div><span>知识库</span><strong>${learned}</strong><em>个知识点</em></div>
      <div><span>上次测评</span><strong>${score}</strong><em>${state.report ? esc(state.report.level) : "还没测"}</em></div>
      <div><span>掌握率</span><strong>${state.report ? `${state.report.testedShare}%` : "—"}</strong><em>按抽查结果</em></div>
    </div>
    <div class="beginner-grid">
      ${chatView()}
      <div class="beginner-side">
        ${knowledgeView()}
        ${reportView()}
      </div>
    </div>`;
}

function bind() {
  if (!rootEl) return;
  rootEl.querySelector("#beginner-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    sendFromComposer();
  });
  const input = rootEl.querySelector("#beginner-input");
  input?.addEventListener("input", () => {
    state.draft = input.value;
    const send = rootEl.querySelector("#beginner-send");
    if (send) send.disabled = state.busy || !input.value.trim();
  });
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendFromComposer();
    }
  });
  rootEl.querySelectorAll("[data-starter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.draft = button.dataset.starter || "";
      const field = rootEl.querySelector("#beginner-input");
      if (field) {
        field.value = state.draft;
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    });
  });
  rootEl.querySelector("#beginner-clear-chat")?.addEventListener("click", async () => {
    if (!confirm("清空和小初的对话？知识库不会删除。")) return;
    state.messages = [];
    state.error = "";
    await clearBeginnerChat();
    paint();
  });
  rootEl.querySelector("#beginner-clear-kb")?.addEventListener("click", async () => {
    if (!confirm("清空小初的知识库？对话和报告不会自动删除。")) return;
    await clearBeginnerKnowledge();
    state.knowledge = [];
    state.report = null;
    await saveBeginnerReport(null);
    paint();
  });
  rootEl.querySelectorAll("[data-kb-del]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.kbDel;
      const card = state.knowledge.find((item) => item.id === id);
      if (!card || !confirm(`让小初忘记「${card.topic}」？`)) return;
      state.knowledge = await deleteBeginnerKnowledge(id);
      state.report = null;
      await saveBeginnerReport(null);
      paint();
    });
  });
  rootEl.querySelectorAll("#beginner-assess, #beginner-assess-empty").forEach((button) => {
    button.addEventListener("click", runAssessment);
  });
}

function paint() {
  if (!rootEl) return;
  rootEl.innerHTML = pageView();
  bind();
  scrollMessages();
  if (state.focusComposer) {
    state.focusComposer = false;
    rootEl.querySelector("#beginner-input")?.focus();
  }
}

function localReply(text, question, matches) {
  if (question) {
    if (!matches.length) {
      return { content: "这个我还没学过。老师能先教我一段，再问我吗？", card: null };
    }
    const card = matches[0].card;
    return {
      content: `我记得「${card.topic}」：${card.summary || card.details || "老师讲过这个。"} 我这样理解对吗？`,
      card: null,
    };
  }
  const card = cardFromText(text);
  return {
    content: `我记下了：${card.summary}。以后我会用这个回答老师。`,
    card,
    learned: card.topic,
  };
}

async function sendFromComposer() {
  if (state.busy || state.assessing) return;
  const input = rootEl?.querySelector("#beginner-input");
  const text = String(input?.value ?? state.draft ?? "").trim();
  if (!text) return;
  state.draft = "";
  state.error = "";
  state.busy = true;
  state.messages.push({
    id: uid("b"),
    role: "user",
    content: text,
    at: Date.now(),
  });
  await saveBeginnerChat(state.messages);
  paint();
  await scrollMessages();

  const question = isQuestion(text);
  const lesson = isLesson(text);
  const matches = question ? matchKnowledge(text, state.knowledge) : [];
  let reply;
  try {
    if (question && !matches.length && !state.knowledge.length) {
      reply = localReply(text, true, []);
    } else if (!state.ready) {
      reply = localReply(text, question, matches);
    } else {
      const knowledge = question
        ? (matches.length ? matches.map((item) => item.card) : state.knowledge.slice(-8))
        : state.knowledge;
      reply = await beginnerTeach({
        settings: state.settings,
        messages: state.messages.slice(-10),
        knowledge,
      });
      if (!reply.card && lesson) {
        reply.card = cardFromText(text);
      }
    }

    let learned = reply.learned || "";
    if (reply.card) {
      const card = normalizeCard(reply.card, text);
      if (card) {
        const saved = await upsertBeginnerKnowledge([card]);
        state.knowledge = saved.cards;
        learned = card.topic;
        toast(
          saved.added ? `小初学会了「${card.topic}」` : `小初更新了「${card.topic}」`,
          { type: "success" },
        );
      }
    }
    state.messages.push({
      id: uid("b"),
      role: "assistant",
      content: reply.content,
      learned,
      at: Date.now(),
    });
    await saveBeginnerChat(state.messages);
    state.report = null;
    await saveBeginnerReport(null);
    state.busy = false;
    state.focusComposer = true;
    paint();
  } catch (err) {
    state.busy = false;
    state.error = err?.message || "小初刚才卡住了，请再讲一次。";
    paint();
  }
}

async function runAssessment() {
  if (state.busy || state.assessing) return;
  if (!state.knowledge.length) {
    toast("先教小初一个知识点，再测评。", { type: "error" });
    return;
  }
  const cards = state.knowledge.slice(-4);
  state.assessing = true;
  state.error = "";
  state.progress = { index: 0, total: cards.length, topic: "准备第一题" };
  paint();
  scrollReport();
  const results = [];
  try {
    for (let index = 0; index < cards.length; index += 1) {
      const card = cards[index];
      state.progress = { index: index + 1, total: cards.length, topic: card.topic };
      paint();
      if (!state.ready) {
        results.push({
          id: card.id,
          topic: card.topic,
          question: assessmentQuestion(card),
          answer: "",
          score: Math.round(Math.max(0, Math.min(1, Number(card.confidence) || 0.55)) * 100),
        });
        continue;
      }
      const assessed = await beginnerAssess({ settings: state.settings, card });
      results.push({
        id: card.id,
        topic: card.topic,
        question: assessed.question,
        answer: assessed.content,
        score: scoreAnswer(assessed.content, card),
      });
    }
    const report = buildReport(results, state.knowledge, {
      sampled: cards.length,
      coverageOnly: !state.ready,
    });
    state.report = report;
    await saveBeginnerReport(report);
    state.assessing = false;
    state.progress = null;
    paint();
    scrollReport();
    toast(state.ready ? "测评完成" : "已按知识库生成覆盖报告", { type: "success" });
  } catch (err) {
    state.assessing = false;
    state.progress = null;
    state.error = err?.message || "测评没有完成，请再试一次。";
    paint();
  }
}

export async function render(root) {
  rootEl = root;
  state.ready = false;
  state.error = "";
  state.busy = false;
  state.assessing = false;
  state.progress = null;
  state.report = null;
  state.messages = [];
  state.knowledge = [];
  state.draft = "";

  const [settings, knowledge, chat, report] = await Promise.all([
    loadSettings(),
    loadBeginnerKnowledge(),
    loadBeginnerChat(),
    loadBeginnerReport(),
  ]);
  state.settings = settings;
  state.ready = apiReady(settings);
  state.knowledge = knowledge;
  state.messages = chat.messages || [];
  state.report = report || null;
  state.loaded = true;
  paint();
}

export function cleanup() {
  rootEl = null;
}
