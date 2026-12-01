/* 首页对话 · a quiet place to think out loud. */

import { apiReady, chat } from "../api.js";
import { clearChat, loadChat, loadSettings, saveChat } from "../store.js";
import { confirmDialog, toast } from "../ui.js";
import { blobToDataURL, compressImage, copyText, esc, icon, uid } from "../util.js";
import { renderRichText, stripCitationMarks } from "../richtext.js";

const PROMPTS = [
  "帮我把这道题的思路讲清楚",
  "这个词在这句话里怎么理解",
  "我这次错在哪里，下次怎么避免",
];

const WEB_KEY = "hydrogen-web-search";

function webSearchSupported(settings) {
  const base = String(settings?.baseUrl || "");
  return settings?.provider === "zhipu" || /bigmodel\.cn/i.test(base);
}

function webSearchEnabled() {
  try {
    return localStorage.getItem(WEB_KEY) !== "0";
  } catch {
    return true;
  }
}

function setWebSearchEnabled(value) {
  try {
    localStorage.setItem(WEB_KEY, value ? "1" : "0");
  } catch {
    /* preference is optional */
  }
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

/* One conversation lives at module scope, not inside a page view. Switching
   routes only detaches the view; the request keeps running and the answer is
   waiting here when the user comes back. */
let session = null;
let sessionPromise = null;
const views = new Set();

function clock(ts) {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ts || Date.now()));
  } catch {
    return "";
  }
}

function phaseLabel(phase) {
  if (phase === "settings") return "正在读取连接配置";
  if (phase === "request") return "已交给模型，正在思考";
  if (phase === "saving") return "正在保存回答";
  return "正在准备";
}

function messageView(message, isLast) {
  const isUser = message.role === "user";
  const answerText = isUser
    ? String(message.content || "").trim()
    : stripCitationMarks(message.content);
  const thoughtText = isUser ? "" : stripCitationMarks(message.reasoning);
  const images = isUser && Array.isArray(message.images)
    ? message.images
        .filter((image) => /^data:image\//i.test(String(image?.data || "")))
        .slice(0, 3)
    : [];
  const imageGrid = images.length
    ? `<div class="chat-images">${images.map((image) => `<img class="chat-image" src="${esc(image.thumb || image.data)}" alt="${esc(image.name || "上传的图片")}" loading="lazy" />`).join("")}</div>`
    : "";
  const bubble = answerText
    ? renderRichText(answerText)
    : isUser ? "" : `<span class="chat-empty-answer">模型只返回了思考过程，没有给出最终答案。</span>`;
  const thought = !isUser && thoughtText
    ? `<details class="chat-thought">
        <summary>${icon("sparkle")}查看思考过程</summary>
        <div class="chat-thought-body">${renderRichText(thoughtText)}</div>
      </details>`
    : "";
  const sources = !isUser && Array.isArray(message.sources)
    ? message.sources
        .map((source) => ({ ...source, href: safeHttpUrl(source?.url) }))
        .filter((source) => source.href)
        .slice(0, 6)
    : [];
  const sourceList = sources.length
    ? `<div class="chat-sources">
        <span class="chat-sources-label">联网来源</span>
        <ol>${sources.map((source, index) => `<li><a href="${esc(source.href)}" target="_blank" rel="noopener">${esc(source.title || `来源 ${index + 1}`)}</a>${source.date ? `<small>${esc(source.date)}</small>` : ""}</li>`).join("")}</ol>
      </div>`
    : "";
  const searchNote = !isUser && message.search && message.search.used === false && ["error", "empty"].includes(message.search.reason)
    ? `<div class="chat-search-note">联网搜索未返回结果，已按普通回答。</div>`
    : "";
  return `
    <div class="chat-msg ${isUser ? "user" : "assistant"}">
      <span class="chat-avatar" aria-hidden="true">${isUser ? "你" : "H"}</span>
      <div class="chat-bubble-wrap">
        ${imageGrid}
        ${bubble ? `<div class="chat-bubble">${bubble}</div>` : ""}
        ${sourceList}
        ${searchNote}
        ${thought}
        <div class="chat-meta">
          <span>${clock(message.at)}</span>
          ${isUser ? "" : `<button type="button" class="chat-copy" data-copy="${esc(answerText)}">${icon("copy")}复制</button>`}
        </div>
      </div>
    </div>`;
}

function thinkingView(s) {
  return `
    <div class="chat-msg assistant chat-waiting">
      <span class="chat-avatar" aria-hidden="true">H</span>
      <div class="chat-bubble-wrap">
        <div class="chat-waiting-card" role="status" aria-live="polite">
          <div class="chat-waiting-head">
            <span class="chat-spinner" aria-hidden="true"></span>
            <span>${esc(phaseLabel(s.phase))}</span>
          </div>
          <p>请求在后台继续，切换页面不会中断；回来时结果还会在这里。</p>
          <button class="chat-stop" type="button" data-chat-stop><span class="chat-stop-glyph" aria-hidden="true"></span>停止生成</button>
        </div>
      </div>
    </div>`;
}

async function ensureSession() {
  if (session) return session;
  if (!sessionPromise) {
    sessionPromise = (async () => {
      let saved = { messages: [] };
      try {
        saved = await loadChat();
      } catch (err) {
        console.warn("对话记录读取失败", err);
      }
      let ready = false;
      let searchSupported = false;
      try {
        const settings = await loadSettings();
        ready = apiReady(settings);
        searchSupported = webSearchSupported(settings);
      } catch {
        ready = false;
      }
      session = {
        messages: Array.isArray(saved.messages) ? saved.messages : [],
        ready,
        searchSupported,
        busy: false,
        phase: "",
        error: null,
        stopped: false,
        lastFailed: null,
        abortController: null,
      };
      return session;
    })();
  }
  return sessionPromise;
}

function emit() {
  for (const update of Array.from(views)) {
    try {
      update();
    } catch (err) {
      console.warn("对话界面刷新失败", err);
    }
  }
}

async function refreshReady(s) {
  if (s.busy) return;
  try {
    const settings = await loadSettings();
    s.ready = apiReady(settings);
    s.searchSupported = webSearchSupported(settings);
  } catch {
    s.ready = false;
    s.searchSupported = false;
  }
  emit();
}

async function persist(s) {
  try {
    await saveChat(s.messages);
  } catch (err) {
    console.warn("对话记录保存失败", err);
  }
}

async function sendText(text, { append = true, images = [] } = {}) {
  const content = String(text || "").trim();
  const attachments = Array.isArray(images) ? images.slice(0, 3) : [];
  if (session.busy) return;
  if (!content && !attachments.length) return;
  if (!session.ready) {
    toast("先接入 API，才能开始对话", { type: "info" });
    return;
  }

  session.error = null;
  session.stopped = false;
  session.lastFailed = null;
  if (append) {
    session.messages.push({ id: uid("msg"), role: "user", content, images: attachments, at: Date.now() });
  }
  const controller = new AbortController();
  session.abortController = controller;
  session.busy = true;
  session.phase = "settings";
  emit();

  if (append) await persist(session);

  try {
    const settings = await loadSettings();
    if (!apiReady(settings)) {
      throw new Error("还没有接入 API 密钥。请到「设置」里填写，然后回来再试。");
    }
    session.ready = true;
    session.phase = "request";
    emit();
    const useWebSearch = session.searchSupported && webSearchEnabled();
    const reply = await chat({
      settings,
      messages: session.messages,
      webSearch: useWebSearch,
      signal: controller.signal,
    });
    session.messages.push({
      id: uid("msg"),
      role: "assistant",
      content: reply.content,
      reasoning: reply.reasoning || "",
      sources: reply.sources || [],
      search: reply.search || null,
      at: Date.now(),
    });
    session.lastFailed = null;
    session.phase = "saving";
    emit();
    await persist(session);
  } catch (err) {
    if (err?.code === "aborted" || controller.signal.aborted) {
      session.stopped = true;
      session.error = null;
      session.lastFailed = { text: content, images: attachments };
    } else {
      console.warn("对话请求失败", err);
      session.error = {
        message: err.message || "这次没有连上模型",
        detail: err.detail || "",
      };
      session.lastFailed = { text: content, images: attachments };
    }
  } finally {
    if (session.abortController === controller) session.abortController = null;
    session.busy = false;
    session.phase = "";
    emit();
  }
}

function stopGeneration() {
  session?.abortController?.abort();
}

async function clearConversation() {
  if (session.busy || (!session.messages.length && !session.error)) return;
  const ok = await confirmDialog({
    title: "清空这段对话？",
    message: "清空后不能恢复。错题和查词记录不会被删除。",
    confirmText: "清空对话",
    danger: true,
  });
  if (!ok) return;
  session.messages = [];
  session.error = null;
  session.stopped = false;
  session.lastFailed = null;
  await clearChat();
  emit();
  toast("对话已清空", { type: "info" });
}

export async function mountHomeChat(root, { page = false } = {}) {
  const card = root.querySelector("#home-chat");
  if (!card) return;

  const s = await ensureSession();
  if (!card.isConnected) return;

  card.classList.toggle("chat-card--page", page);
  card.innerHTML = `
    ${page ? "" : `<header class="chat-head">
      <div class="chat-heading">
        <span class="eyebrow">ASK · 和 Hydrogen 对话</span>
        <h2>把卡住的地方，<br class="chat-break" />说出来。</h2>
        <p>不用组织得很漂亮。题目、句子、思路卡在哪里，都可以直接说。</p>
      </div>
      <div class="chat-head-actions">
        <span class="chat-local">${icon("check")}只在本机</span>
        <button class="icon-btn" type="button" data-chat-clear title="清空对话" aria-label="清空对话">${icon("trash")}</button>
      </div>
    </header>`}
    <div class="chat-body">
      <div class="chat-messages" id="chat-messages" aria-live="polite"></div>
      ${s.ready ? "" : `
        <div class="chat-notice">
          ${icon("sparkle")}
          <span>接入 API 后开始对话，记录只保存在本机。</span>
          <a href="#/settings">去接入</a>
        </div>`}
      <div class="chat-attach-bar" id="chat-attach-bar">
        <button class="chat-attach-btn" id="chat-attach" type="button" ${s.ready ? "" : "disabled"}>
          ${icon("image")}<span>图片</span>
        </button>
        <div class="chat-attachments" id="chat-attachments"></div>
        <span class="chat-attach-note">最多 3 张</span>
      </div>
      <form class="chat-compose" id="chat-form">
        <textarea id="chat-input" rows="1" placeholder="${s.ready ? "写下题目、句子，或者你卡住的那一步…" : "接入 API 后可以继续对话"}" ${s.ready ? "" : "disabled"}></textarea>
        <button class="chat-send" type="submit" ${s.ready ? "" : "disabled"}>
          ${icon("arrow-right")}<span>发送</span>
        </button>
      </form>
      <input class="chat-image-input" id="chat-image-input" type="file" accept="image/*" multiple />
      <div class="chat-foot">
        <span>Enter 发送 · Shift + Enter 换行 · 支持图片</span>
        <span>默认只显示结论；需要时点开「查看思考过程」</span>
      </div>
    </div>`;

  const messagesEl = card.querySelector("#chat-messages");
  const form = card.querySelector("#chat-form");
  const input = card.querySelector("#chat-input");
  const sendBtn = card.querySelector(".chat-send");
  const attachBar = card.querySelector("#chat-attach-bar");
  const attachBtn = card.querySelector("#chat-attach");
  const attachmentsEl = card.querySelector("#chat-attachments");
  const imageInput = card.querySelector("#chat-image-input");
  const clearBtn = root.querySelector("[data-chat-clear]") || card.querySelector("[data-chat-clear]");
  const webBtn = root.querySelector("[data-chat-web]");
  let draftImages = [];

  function renderAttachments() {
    attachmentsEl.innerHTML = draftImages.map((image, index) => `
      <div class="chat-attachment">
        <img src="${esc(image.thumb || image.data)}" alt="${esc(image.name)}" />
        <button type="button" data-remove-image="${index}" title="移除图片" aria-label="移除图片">${icon("x")}</button>
      </div>`).join("");
    attachmentsEl.classList.toggle("has-items", draftImages.length > 0);
    attachBtn.disabled = !s.ready || s.busy || draftImages.length >= 3;
  }

  async function addImages(files) {
    const list = Array.from(files || []).filter((file) => file?.type?.startsWith("image/"));
    if (!list.length) return;
    const room = 3 - draftImages.length;
    if (room <= 0) {
      toast("一次最多上传 3 张图片", { type: "info" });
      return;
    }
    for (const file of list.slice(0, room)) {
      try {
        const { blob, thumb } = await compressImage(file, { max: 1500, thumbMax: 360, quality: 0.82 });
        const [data, thumbData] = await Promise.all([blobToDataURL(blob), blobToDataURL(thumb)]);
        draftImages.push({ data, thumb: thumbData, name: file.name || "图片" });
      } catch (err) {
        toast(err.message || "图片读取失败", { type: "error" });
      }
    }
    if (list.length > room) toast("一次最多上传 3 张图片", { type: "info" });
    renderAttachments();
    updateSend();
  }

  function syncWebButton() {
    if (!webBtn) return;
    const enabled = webSearchEnabled();
    webBtn.classList.toggle("is-on", enabled);
    webBtn.setAttribute("aria-pressed", String(enabled));
    webBtn.disabled = !s.searchSupported;
    webBtn.title = s.searchSupported
      ? (enabled ? "联网搜索已开启" : "联网搜索已关闭")
      : "当前模型不支持联网搜索";
  }

  function grow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
  }

  function updateSend() {
    sendBtn.disabled = s.busy || !s.ready || (!input.value.trim() && !draftImages.length);
  }

  function syncComposer() {
    input.disabled = !s.ready;
    input.placeholder = s.ready
      ? "写下题目、句子，或者你卡住的那一步…"
      : "接入 API 后可以继续对话";
    imageInput.disabled = !s.ready || s.busy;
    renderAttachments();
    let notice = card.querySelector(".chat-notice");
    if (s.ready) {
      notice?.remove();
    } else if (!notice && attachBar?.parentNode) {
      attachBar.insertAdjacentHTML("beforebegin", `
        <div class="chat-notice">
          ${icon("sparkle")}
          <span>接入 API 后开始对话，记录只保存在本机。</span>
          <a href="#/settings">去接入</a>
        </div>`);
    }
  }

  function emptyView() {
    return `
      <div class="chat-empty">
        <span class="chat-spark">${icon("sparkle")}</span>
        <p>从一个具体的问题开始。说不清楚也没关系，慢慢讲。</p>
        <div class="chat-prompts">
          ${PROMPTS.map((prompt) => `<button type="button" class="chat-prompt" data-prompt="${esc(prompt)}" ${s.ready ? "" : "disabled"}>${esc(prompt)}${icon("arrow-right")}</button>`).join("")}
        </div>
      </div>`;
  }

  function stoppedView() {
    if (!s.stopped) return "";
    return `
      <div class="chat-stopped">
        <span>${icon("x")}已停止生成。</span>
        ${s.lastFailed ? `<button type="button" data-chat-retry>${icon("refresh")}重新生成</button>` : ""}
      </div>`;
  }

  function errorView() {
    if (!s.error) return "";
    return `
      <div class="chat-error">
        <span>${icon("alert")}</span>
        <div>
          <strong>${esc(s.error.message || "这次没有连上模型")}</strong>
          ${s.error.detail ? `<small>${esc(String(s.error.detail).slice(0, 240))}</small>` : ""}
          ${s.lastFailed ? `<button type="button" data-chat-retry>${icon("refresh")}再试一次</button>` : ""}
        </div>
      </div>`;
  }

  function bindMessageActions() {
    messagesEl.querySelectorAll("[data-copy]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await copyText(button.dataset.copy || "");
          toast("已复制", { type: "info" });
        } catch {
          toast("复制失败，请手动选择", { type: "error" });
        }
      });
    });

    messagesEl.querySelectorAll("[data-prompt]").forEach((button) => {
      button.addEventListener("click", () => sendText(button.dataset.prompt || ""));
    });

    messagesEl.querySelector("[data-chat-stop]")?.addEventListener("click", stopGeneration);
    messagesEl.querySelector("[data-chat-retry]")?.addEventListener("click", () => {
      if (s.lastFailed) sendText(s.lastFailed.text || "", { append: false, images: s.lastFailed.images || [] });
    });
  }

  function paint() {
    if (!card.isConnected) return;
    const body = s.messages.map((message, index) => messageView(message, index === s.messages.length - 1)).join("");
    const waiting = s.busy ? thinkingView(s) : "";
    const empty = !s.messages.length && !s.busy ? emptyView() : "";
    messagesEl.innerHTML = `${empty}${body}${waiting}${stoppedView()}${errorView()}`;
    bindMessageActions();
    clearBtn.hidden = !s.messages.length && !s.error;
    syncWebButton();
    syncComposer();
    updateSend();
    requestAnimationFrame(() => {
      if (!card.isConnected) return;
      messagesEl.scrollTop = messagesEl.scrollHeight;
    });
  }

  const update = () => paint();
  views.add(update);

  clearBtn.addEventListener("click", () => clearConversation());

  attachBtn.addEventListener("click", () => {
    if (!s.ready || s.busy) return;
    imageInput.click();
  });

  imageInput.addEventListener("change", async () => {
    const files = Array.from(imageInput.files || []);
    imageInput.value = "";
    await addImages(files);
  });

  attachmentsEl.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-image]");
    if (!button) return;
    const index = Number(button.dataset.removeImage);
    draftImages.splice(index, 1);
    renderAttachments();
    updateSend();
  });

  webBtn?.addEventListener("click", () => {
    if (!s.searchSupported) {
      toast("当前模型不支持联网搜索", { type: "info" });
      return;
    }
    const next = !webSearchEnabled();
    setWebSearchEnabled(next);
    syncWebButton();
    toast(next ? "联网搜索已开启" : "联网搜索已关闭", { type: "info" });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const content = input.value;
    if ((!content.trim() && !draftImages.length) || s.busy) return;
    const images = draftImages.slice();
    input.value = "";
    draftImages = [];
    grow();
    renderAttachments();
    updateSend();
    sendText(content, { images });
  });

  input.addEventListener("input", () => {
    grow();
    updateSend();
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  paint();
  grow();
  if (!s.busy) refreshReady(s);

  return () => views.delete(update);
}
