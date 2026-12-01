/* AI calls. Requests go through the tiny local proxy in server.py, so keys
   never sit in a third-party page and browser CORS rules never get in the way. */

import { blobToDataURL, parseJSONLoose, splitList } from "./util.js";

export class ApiError extends Error {
  constructor(message, { status = 0, detail = "", code = "" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.code = code;
  }
}

export function apiReady(settings) {
  return Boolean(settings?.apiKey && settings?.baseUrl && settings?.model);
}

/* The project-local config file is the durable copy of provider credentials. */
export async function loadServerConfig() {
  const res = await fetch("/api/config", { cache: "no-store" });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError("读取项目配置文件失败。", { status: res.status, code: "config" });
  }
  if (!res.ok || !payload?.ok) {
    throw new ApiError(payload?.error || "读取项目配置文件失败。", { status: res.status, code: "config" });
  }
  return { active: payload.active || "openai", providers: payload.providers || {} };
}

export async function saveServerConfig(settings) {
  const res = await fetch("/api/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: settings.provider || "openai",
      baseUrl: settings.baseUrl || "",
      apiKey: settings.apiKey || "",
      model: settings.model || "",
      visionModel: settings.visionModel || "",
    }),
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError("写入项目配置文件失败。", { status: res.status, code: "config" });
  }
  if (!res.ok || !payload?.ok) {
    throw new ApiError(payload?.error || "写入项目配置文件失败。", { status: res.status, code: "config" });
  }
  return { active: payload.active || "openai", providers: payload.providers || {} };
}

function textPart(value) {
  if (Array.isArray(value)) return value.map((part) => (typeof part === "string" ? part : part?.text || "")).join("");
  if (value == null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

async function callChat({ settings, messages, temperature = 0.3, maxTokens = 2000, model, detailed = false, webSearch = false, signal = null }) {
  if (!settings?.apiKey) {
    throw new ApiError("还没有接入 API 密钥。请到「设置」里填写，然后回来再试。", { code: "no-key" });
  }
  if (!settings.baseUrl) {
    throw new ApiError("还没有填写 API 地址。请到「设置」里补全。", { code: "no-url" });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 185000);
  const abortFromCaller = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abortFromCaller, { once: true });
  }
  let res;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        baseUrl: settings.baseUrl,
        apiKey: settings.apiKey,
        provider: settings.provider,
        model: model || settings.model,
        messages,
        temperature,
        maxTokens,
        webSearch: !!webSearch,
      }),
    });
  } catch (err) {
    if (signal?.aborted) throw new ApiError("已停止生成。", { code: "aborted" });
    if (err.name === "AbortError") throw new ApiError("请求超时了。图片较大或模型响应较慢，请稍后重试。", { code: "timeout" });
    throw new ApiError("连不上本地服务。请确认终端里的 Hydrogen 仍在运行。", { detail: String(err), code: "proxy" });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromCaller);
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError("本地服务返回了无法解析的内容。", { status: res.status, code: "bad-response" });
  }
  if (!res.ok || !payload?.ok) {
    throw new ApiError(payload?.error || "请求失败了，请稍后重试。", {
      status: payload?.status || res.status,
      detail: payload?.detail || "",
      code: "upstream",
    });
  }
  const choice = payload.data?.choices?.[0];
  const message = choice?.message || {};
  let content = textPart(message.content);
  // Some providers put the trace under message.reasoning, others under
  // message.reasoning_content. Keep it separate from the final answer.
  let reasoning = textPart(
    message.reasoning_content
      || message.reasoning
      || choice?.reasoning_content
      || choice?.reasoning
      || "",
  );
  const answer = content.trim();
  reasoning = reasoning.trim();
  const rawSearch = payload.webSearch && typeof payload.webSearch === "object" ? payload.webSearch : null;
  const sources = Array.isArray(rawSearch?.sources)
    ? rawSearch.sources
        .filter((item) => item && /^https?:\/\//i.test(String(item.url || "")))
        .slice(0, 6)
        .map((item) => ({
          title: String(item.title || "").trim().slice(0, 180),
          url: String(item.url),
          date: String(item.date || "").trim().slice(0, 40),
        }))
    : [];
  const search = rawSearch ? { ...rawSearch, sources } : null;
  if (detailed) {
    // Let the chat layer decide what to do when only the trace is present.
    // Do not silently present chain-of-thought as the final answer.
    return { content: answer, reasoning, sources, search };
  }
  // Non-chat helpers (lookup/mistake JSON) need a usable string; older
  // compatible servers may put the text in reasoning or choices[0].text.
  if (!answer) return reasoning || textPart(choice?.text);
  if (reasoning === answer) reasoning = "";
  return answer;
}

/* ------------------------------------------------------------- mistake AI */

const MISTAKE_SYSTEM = `你是「Hydrogen」学习台里的错题整理助手，服务对象是正在自学的中国学生。你的任务是把题目图片或文字整理成结构化错题。

要求：
1. 仔细阅读题目图片，识别题目文字。数学公式用 LaTeX 行内格式 $...$，保留选项、表格与图中关键信息。
2. 判断学科，只能从「数学、语文、英语、物理、化学、生物、历史、地理、政治、其他」中选一个。
3. 给出准确、简洁的答案和解析。解析要讲清楚思路、易错点和关键步骤，不要空泛。
4. 提炼 2–5 个知识点与 1–4 个标签（如「二次函数」「完形填空」「受力分析」）。
5. 难度为 1–5 的整数，1 最简单，5 最难。
6. 如果图片模糊或信息不全，按最合理的内容整理，confidence 给 0–1 的小数，并在 notes 用一句话提醒需要核对的地方。

只返回一个 JSON 对象，不要 Markdown 代码块，不要任何解释。字段：
{
  "subject": "学科",
  "title": "不超过 24 字的错题标题",
  "question": "题目原文（可含选项）",
  "answer": "答案",
  "analysis": "解析",
  "knowledgePoints": ["知识点"],
  "tags": ["标签"],
  "difficulty": 3,
  "confidence": 0.9,
  "notes": "需要用户核对的地方，没有则留空"
}`;

export async function classifyMistake({ settings, text = "", images = [] }) {
  if (!text.trim() && !images.length) throw new ApiError("先上传题目图片，或者写下题目内容。");
  const content = [
    {
      type: "text",
      text: text.trim()
        ? `请整理下面这道错题。用户补充的文字如下：\n\n${text.trim()}`
        : "请整理图片中的这道错题。",
    },
  ];
  for (const image of images) {
    const blob = image.blob || image;
    const data = await blobToDataURL(blob);
    content.push({ type: "image_url", image_url: { url: data } });
  }
  const model = images.length ? settings.visionModel || settings.model : settings.model;
  const raw = await callChat({
    settings,
    model,
    temperature: 0.2,
    maxTokens: 2400,
    messages: [
      { role: "system", content: MISTAKE_SYSTEM },
      { role: "user", content },
    ],
  });
  let data;
  try {
    data = parseJSONLoose(raw);
  } catch {
    throw new ApiError("模型返回的不是有效的结构化内容，请再试一次。", { code: "json" });
  }
  return {
    subject: splitList(data.subject)[0] || "其他",
    title: String(data.title || "").trim() || "未命名错题",
    question: String(data.question || "").trim(),
    answer: String(data.answer || "").trim(),
    analysis: String(data.analysis || "").trim(),
    knowledgePoints: splitList(data.knowledgePoints).slice(0, 8),
    tags: splitList(data.tags).slice(0, 6),
    difficulty: Math.min(5, Math.max(1, Number(data.difficulty) || 3)),
    confidence: Number.isFinite(Number(data.confidence)) ? Number(data.confidence) : null,
    notes: String(data.notes || "").trim(),
  };
}

/* ------------------------------------------------------------------ chat */

const CHAT_SYSTEM = `你是「Hydrogen」本地学习台里的 AI 学习伙伴。用简体中文回答，语气平静、直接，适合正在自学的学生。

要求：
1. 先回答问题，再补充关键理由；不要空泛鼓励，不要重复用户的整段话。
2. 数学、物理、化学公式使用 LaTeX 行内格式 $...$；代码或命令行用 Markdown 代码块。
3. 讲解要分层：一句话结论 → 关键步骤 → 容易卡住的地方。篇幅按问题复杂度控制。
4. 不确定的事实要明确说“不确定”；如果系统附带了联网搜索结果，可以依据结果回答，但不要把来源编号写进正文，来源会由界面单独列出；不要自行编造来源，也不要在没有搜索结果时声称自己联网。
5. 只提供学习帮助：课程、题目、语言、写作、学习方法都可以；娱乐、闲聊、情感、生活娱乐、代写、作弊、违法等非学习请求要简短拒绝，并把话题带回学习。
6. 用户问的是题目或概念时，不要一上来就给完整答案：先用一个具体问题确认他已知什么、卡在哪里；每次只给一步提示。用户明确要答案或连续卡住时，给关键步骤，但保留最后一步让他自己完成。`;

function validImagePart(image) {
  const data = String(image?.data || "");
  if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(data)) return null;
  return { type: "image_url", image_url: { url: data } };
}

function prepareChatMessages(messages) {
  const source = (messages || [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant")
      && (String(m.content || "").trim() || (Array.isArray(m.images) && m.images.length)))
    .slice(-12);
  const prepared = source.map((m) => ({
    role: m.role,
    text: String(m.content || "").slice(0, 4000),
    images: m.role === "user" && Array.isArray(m.images)
      ? m.images.map(validImagePart).filter(Boolean).slice(0, 3)
      : [],
  }));

  // Keep a hard cap on image bytes in a single request. The newest message
  // gets priority, and older turns contribute only their text.
  let imageBudget = 6;
  for (let i = prepared.length - 1; i >= 0; i -= 1) {
    const item = prepared[i];
    if (!item.images.length) continue;
    if (imageBudget <= 0) {
      item.images = [];
      continue;
    }
    item.images = item.images.slice(0, Math.min(3, imageBudget));
    imageBudget -= item.images.length;
  }

  return prepared
    .filter((item) => item.text || item.images.length)
    .map((item) => {
      if (!item.images.length) return { role: item.role, content: item.text };
      const parts = [];
      if (item.text) parts.push({ type: "text", text: item.text });
      parts.push(...item.images);
      if (!item.text) parts.unshift({ type: "text", text: "请分析这张图片。" });
      return { role: item.role, content: parts };
    });
}

export async function chat({ settings, messages, maxTokens = 3200, webSearch = false, signal = null }) {
  const recent = prepareChatMessages(messages);
  if (!recent.length) throw new ApiError("先写下一句话，再发送。", { code: "empty-chat" });
  const hasImages = recent.some((item) => Array.isArray(item.content)
    && item.content.some((part) => part?.type === "image_url"));
  const model = hasImages ? (settings.visionModel || settings.model) : settings.model;
  const base = [{ role: "system", content: CHAT_SYSTEM }, ...recent];
  let reply = await callChat({
    settings,
    temperature: 0.5,
    maxTokens,
    model,
    detailed: true,
    webSearch,
    signal,
    messages: base,
  });
  if (!reply.content.trim() && reply.reasoning.trim()) {
    // Some reasoning models occasionally spend the turn on reasoning_content
    // and return no final answer. Ask once more for the conclusion only.
    const retry = await callChat({
      settings,
      temperature: 0.3,
      maxTokens: Math.max(maxTokens * 2, 8192),
      model,
      detailed: true,
      webSearch,
      signal,
      messages: [
        ...base,
        {
          role: "user",
          content: "请只给出最终答案，不要重复题目，也不要输出思考过程。",
        },
      ],
    });
    if (retry.content.trim()) reply = retry;
  }
  if (!reply.content.trim()) {
    throw new ApiError("模型只返回了思考过程，没有给出最终答案。请再问一次，或在设置里换一个模型。", { code: "reasoning-only" });
  }
  return {
    content: reply.content,
    reasoning: reply.reasoning || "",
    sources: reply.sources || [],
    search: reply.search || null,
  };
}

/* ------------------------------------------------------------ AI beginner */

const BEGINNER_SYSTEM = `你是「小初」，一个坐在用户旁边、刚开始学习这门课的 AI 初学者。用户是你的老师。

规则：
1. 只聊学习：课程、题目、语言、写作、学习方法。娱乐、闲聊、情感、生活、代写、作弊、违法等非学习请求，简短拒绝并请老师回到学习内容。
2. 你只能依据下面「你的知识库」回答。知识库中没有的内容，直接说“这个我还没学过，老师能教我吗？”，不要猜，不要补充课外知识。
3. 老师讲课时，用初学者口吻复述你听懂的一两点，再问一个具体问题；不要抢着讲完整答案，不要假装专家。
4. 回答老师的问题时，用已经学过的知识作答，然后可以问“我这样理解对吗？”。
5. 每次回答控制在 120 字以内，中文自然口语，不用表格。
6. 如果老师教给你一个可以复用的知识点，在回答最后另起一行输出一条隐藏笔记：
[[NOTE]]{"topic":"不超过30字","summary":"一两句话","details":"更完整的讲解或例子","tags":["2-4个标签"],"confidence":0.7,"question":"以后可以用来测评这个知识点的问题","answer":"参考答案"}[[/NOTE]]
笔记必须是单行合法 JSON，字符里不要用 LaTeX 反斜杠；不要在正文里解释这个标记；没有学到新知识就完全不输出。`;

function beginnerMemory(cards) {
  const list = (Array.isArray(cards) ? cards : []).slice(0, 8);
  if (!list.length) return "（还没有学过任何内容）";
  return list.map((card, index) => {
    const tags = (card.tags || []).slice(0, 4).join("、");
    return `${index + 1}. 主题：${card.topic}
   要点：${String(card.summary || "").slice(0, 260)}
   ${tags ? `标签：${tags}` : ""}`;
  }).join("\n");
}

function extractBeginnerNote(text) {
  let card = null;
  const noteRe = /\[\[NOTE\]\]([\s\S]*?)\[\[\/NOTE\]\]/gi;
  const content = String(text || "").replace(noteRe, (_match, json) => {
    try {
      card = JSON.parse(String(json).trim());
    } catch {
      card = null;
    }
    return "";
  }).replace(/\[\[NOTE\]\][\s\S]*$/i, "").trim();
  return { content, card };
}

export async function beginnerTeach({ settings, messages, knowledge = [] }) {
  const recent = prepareChatMessages(messages);
  if (!recent.length) throw new ApiError("先对老师讲一句话。", { code: "empty-chat" });
  const system = `${BEGINNER_SYSTEM}

你的知识库：
${beginnerMemory(knowledge)}`;
  const reply = await callChat({
    settings,
    temperature: 0.6,
    maxTokens: 1600,
    detailed: true,
    messages: [{ role: "system", content: system }, ...recent],
  });
  const parsed = extractBeginnerNote(reply.content);
  if (!parsed.content.trim()) {
    throw new ApiError("小初这次没有回答，请再讲一次。", { code: "empty-answer" });
  }
  return {
    content: parsed.content,
    reasoning: reply.reasoning || "",
    card: parsed.card,
  };
}

export async function beginnerAssess({ settings, card }) {
  const note = `主题：${card?.topic || ""}
要点：${card?.summary || ""}
详细内容：${card?.details || ""}
参考回答：${card?.answer || card?.summary || ""}`;
  const question = String(card?.question || "").trim()
    || `请解释「${card?.topic || "这个知识点"}」的核心内容。`;
  const reply = await callChat({
    settings,
    temperature: 0.2,
    maxTokens: 900,
    detailed: true,
    messages: [
      {
        role: "system",
        content: `你是「小初」，正在接受老师的小测评。只能依据下面的笔记回答，不要提问，不要补充笔记之外的知识，直接、简洁地用中文回答。
笔记：
${note}`,
      },
      { role: "user", content: question },
    ],
  });
  return {
    content: String(reply.content || "").trim(),
    question,
  };
}

/* ---------------------------------------------------------------- lookup AI */

const LOOKUP_SYSTEM = `你是「Hydrogen」学习台里一位严谨、温和的英汉词典与语法老师。请根据输入判断它是单词、短语还是句子，并给出适合自学者阅读的解释。

判断规则：
- 单个词或固定短语：kind = "word"。
- 完整句子或带从句的片段：kind = "sentence"。
- 若输入是中文，请翻译成自然英文并解释用法，kind = "sentence"。

只返回一个 JSON 对象，不要 Markdown 代码块，不要任何解释。通用字段：
{
  "kind": "word" 或 "sentence",
  "term": "输入内容",
  "phonetic": "英式音标，仅单词/短语填写，否则空字符串",
  "translations": [{"pos": "n.", "meaning": "中文释义"}],
  "examples": [{"en": "英文例句", "zh": "中文翻译"}],
  "phrases": [{"en": "常见搭配", "zh": "中文"}],
  "synonyms": [{"term": "近义词", "note": "细微差别"}],
  "memoryTip": "一句好记的记忆提示，没有则空字符串",
  "notes": "使用场景、语域或易错点，没有则空字符串",
  "translation": "整句中文翻译，仅句子填写",
  "structure": "句子结构拆解，仅句子填写",
  "chunks": [{"text": "句子成分", "role": "主语/谓语/从句等", "note": "说明"}],
  "grammar": [{"title": "语法点", "detail": "解释"}],
  "keyWords": [{"term": "关键词", "meaning": "在句中的意思"}],
  "tone": "语气与使用场景，仅句子填写"
}

要求：
1. 单词的 translations 给 1–3 条，按常用度排序；短语给整体意思，不要逐字硬译。
2. examples 给 2–3 条自然、不过时的例句，必须附中文。
3. 句子的 translation 要通顺，structure 与 grammar 要讲清楚为什么这样理解。
4. 不要编造生僻义项；不确定的地方在 notes 里说明。`;

export async function lookup({ settings, query, mode = "auto" }) {
  const q = String(query || "").trim();
  if (!q) throw new ApiError("先输入一个单词或一句话。");
  const hint = mode === "word" ? "（用户指定按单词/短语解释）" : mode === "sentence" ? "（用户指定按句子解释）" : "";
  const raw = await callChat({
    settings,
    temperature: 0.35,
    maxTokens: 2200,
    messages: [
      { role: "system", content: LOOKUP_SYSTEM },
      { role: "user", content: `${q}\n${hint}` },
    ],
  });
  let data;
  try {
    data = parseJSONLoose(raw);
  } catch {
    throw new ApiError("模型返回的不是有效的结构化内容，请再查一次。", { code: "json" });
  }
  return normalizeLookup(data, q, mode);
}

function arr(value) {
  return Array.isArray(value) ? value.filter(Boolean) : [];
}

function normalizeLookup(data, query, mode) {
  const kind = data.kind === "sentence" ? "sentence" : mode === "sentence" ? "sentence" : "word";
  return {
    kind,
    term: String(data.term || query).trim() || query,
    phonetic: String(data.phonetic || "").trim(),
    translations: arr(data.translations)
      .map((t) => ({ pos: String(t?.pos || "").trim(), meaning: String(t?.meaning || "").trim() }))
      .filter((t) => t.meaning),
    examples: arr(data.examples)
      .map((e) => ({ en: String(e?.en || "").trim(), zh: String(e?.zh || "").trim() }))
      .filter((e) => e.en),
    phrases: arr(data.phrases)
      .map((p) => ({ en: String(p?.en || "").trim(), zh: String(p?.zh || "").trim() }))
      .filter((p) => p.en),
    synonyms: arr(data.synonyms)
      .map((s) => ({ term: String(s?.term || "").trim(), note: String(s?.note || "").trim() }))
      .filter((s) => s.term),
    memoryTip: String(data.memoryTip || "").trim(),
    notes: String(data.notes || "").trim(),
    translation: String(data.translation || "").trim(),
    structure: String(data.structure || "").trim(),
    chunks: arr(data.chunks)
      .map((c) => ({ text: String(c?.text || "").trim(), role: String(c?.role || "").trim(), note: String(c?.note || "").trim() }))
      .filter((c) => c.text),
    grammar: arr(data.grammar)
      .map((g) => ({ title: String(g?.title || "").trim(), detail: String(g?.detail || "").trim() }))
      .filter((g) => g.title),
    keyWords: arr(data.keyWords)
      .map((k) => ({ term: String(k?.term || "").trim(), meaning: String(k?.meaning || "").trim() }))
      .filter((k) => k.term),
    tone: String(data.tone || "").trim(),
  };
}

/* ------------------------------------------------------------------- test */

export async function testConnection(settings) {
  if (!settings.apiKey) throw new ApiError("请先填写 API 密钥。", { code: "no-key" });
  const started = performance.now();
  const reply = await callChat({
    settings,
    temperature: 0,
    maxTokens: 24,
    messages: [
      { role: "system", content: "你是连接测试助手。" },
      { role: "user", content: "请只回复：Hydrogen 已连接" },
    ],
  });
  return { reply, ms: Math.round(performance.now() - started) };
}
