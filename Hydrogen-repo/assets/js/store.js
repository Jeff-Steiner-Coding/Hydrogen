/* Domain logic: settings, CRUD, spaced repetition, and dashboard stats. */

import {
  bulkPut,
  del,
  getAll,
  get,
  getImage,
  imageBlob,
  getSetting,
  put,
  setSetting,
} from "./db.js";
import { DEFAULT_PREFS, DEFAULT_SETTINGS } from "./config.js";
import { loadServerConfig, saveServerConfig } from "./api.js";
import {
  dayKey,
  endOfDay,
  startOfDay,
  uid,
} from "./util.js";

const DAY = 86400000;
const MINUTE = 60000;

let settingsCache = null;
let prefsCache = null;

export async function loadSettings(force = false) {
  if (settingsCache && !force) return settingsCache;
  const saved = await getSetting("settings", null);
  settingsCache = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  try {
    const file = await loadServerConfig();
    const active = file.providers[file.active] ? file.active : settingsCache.provider;
    const entry = file.providers[active];
    if (entry) {
      settingsCache = {
        ...settingsCache,
        provider: active,
        baseUrl: entry.baseUrl || settingsCache.baseUrl,
        apiKey: entry.apiKey || settingsCache.apiKey,
        model: entry.model || settingsCache.model,
        visionModel: entry.visionModel !== undefined ? entry.visionModel : settingsCache.visionModel,
      };
      await setSetting("settings", settingsCache);
    } else if (settingsCache.apiKey) {
      // First run after the file-backed settings feature: keep the key the
      // user already has and create the project file from it.
      await saveServerConfig(settingsCache);
    }
  } catch (err) {
    console.warn("项目配置文件读取失败", err);
  }
  return settingsCache;
}

export async function saveSettings(patch) {
  const current = await loadSettings();
  settingsCache = { ...current, ...patch };
  await setSetting("settings", settingsCache);
  try {
    await saveServerConfig(settingsCache);
  } catch (err) {
    throw new Error("设置已保存在浏览器，但写入 config.local.json 失败：" + (err.message || err));
  }
  return settingsCache;
}

export async function loadPrefs(force = false) {
  if (prefsCache && !force) return prefsCache;
  const saved = await getSetting("prefs", null);
  prefsCache = { ...DEFAULT_PREFS, ...(saved || {}) };
  return prefsCache;
}

export async function savePrefs(patch) {
  const current = await loadPrefs();
  prefsCache = { ...current, ...patch };
  await setSetting("prefs", prefsCache);
  return prefsCache;
}

/* ----------------------------------------------------------------- mistakes */

export function blankMistake(overrides = {}) {
  const now = Date.now();
  return {
    id: uid("m"),
    subject: "其他",
    title: "",
    question: "",
    answer: "",
    analysis: "",
    knowledgePoints: [],
    tags: [],
    difficulty: 3,
    images: [],
    note: "",
    source: "manual",
    aiNotes: "",
    confidence: null,
    status: "new",
    review: { reps: 0, lapses: 0, interval: 0, ease: 2.4, lastAt: null, nextAt: now },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function prepareMistake(data) {
  const now = Date.now();
  return {
    ...blankMistake(),
    ...data,
    id: data.id || uid("m"),
    createdAt: data.createdAt || now,
    updatedAt: now,
    review: {
      reps: 0,
      lapses: 0,
      interval: 0,
      ease: 2.4,
      lastAt: null,
      nextAt: data.createdAt || now,
      ...(data.review || {}),
    },
  };
}

export async function listMistakes() {
  const rows = await getAll("mistakes");
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getMistake(id) {
  const rows = await getAll("mistakes");
  return rows.find((m) => m.id === id) || null;
}

export async function saveMistake(data) {
  const record = prepareMistake(data);
  await put("mistakes", record);
  return record;
}

export async function deleteMistake(id) {
  const mistake = await getMistake(id);
  if (mistake?.images?.length) {
    const others = (await getAll("mistakes")).filter((m) => m.id !== id);
    const used = new Set(others.flatMap((m) => m.images || []));
    for (const imageId of mistake.images) {
      if (!used.has(imageId)) await del("images", imageId);
    }
  }
  await del("mistakes", id);
  const reviews = (await getAll("reviews")).filter((r) => r.kind === "mistake" && r.itemId === id);
  for (const r of reviews) await del("reviews", r.id);
}

export function scheduleMistake(current, rating) {
  const now = Date.now();
  let { interval = 0, ease = 2.4, reps = 0, lapses = 0 } = current || {};
  let nextAt = now;
  let status = "reviewing";
  if (rating === "again") {
    interval = 0;
    ease = Math.max(1.3, ease - 0.2);
    reps = 0;
    lapses += 1;
    nextAt = now + 15 * MINUTE;
    status = "reviewing";
  } else if (rating === "hard") {
    interval = Math.max(1, Math.round((interval || 1) * 1.2));
    ease = Math.max(1.3, ease - 0.05);
    reps += 1;
    nextAt = startOfDay(now).getTime() + interval * DAY + 9 * 3600000;
    status = interval >= 21 ? "mastered" : "reviewing";
  } else if (rating === "good") {
    interval = interval ? Math.round(interval * ease) : 2;
    reps += 1;
    nextAt = startOfDay(now).getTime() + interval * DAY + 9 * 3600000;
    status = interval >= 21 && reps >= 3 ? "mastered" : "reviewing";
  } else {
    interval = interval ? Math.round(interval * ease * 1.3) : 4;
    ease = Math.min(3, ease + 0.1);
    reps += 1;
    nextAt = startOfDay(now).getTime() + interval * DAY + 9 * 3600000;
    status = interval >= 14 ? "mastered" : "reviewing";
  }
  return { reps, lapses, interval, ease, lastAt: now, nextAt, status };
}

export function mistakeIntervalLabel(rating, review = {}) {
  if (rating === "again") return "15 分钟";
  let interval = review.interval || 0;
  if (rating === "hard") interval = Math.max(1, Math.round((interval || 1) * 1.2));
  if (rating === "good") interval = interval ? Math.round(interval * (review.ease || 2.4)) : 2;
  if (rating === "easy") interval = interval ? Math.round(interval * (review.ease || 2.4) * 1.3) : 4;
  return interval >= 30 ? `${Math.round(interval / 30)} 个月` : `${interval} 天`;
}

export async function rateMistake(id, rating) {
  const mistake = await getMistake(id);
  if (!mistake) return null;
  const next = scheduleMistake(mistake.review, rating);
  const updated = {
    ...mistake,
    review: next,
    status: next.status,
    updatedAt: Date.now(),
  };
  await put("mistakes", updated);
  await recordReview("mistake", id, rating);
  return updated;
}

export async function resetMistake(id) {
  const mistake = await getMistake(id);
  if (!mistake) return null;
  const updated = {
    ...mistake,
    status: "reviewing",
    review: { ...mistake.review, interval: 0, reps: 0, nextAt: Date.now() },
    updatedAt: Date.now(),
  };
  await put("mistakes", updated);
  return updated;
}

export async function dueMistakes(now = Date.now()) {
  const mistakes = await listMistakes();
  return mistakes
    .filter((m) => m.status !== "mastered" && (m.review?.nextAt || 0) <= endOfDay(now).getTime())
    .sort((a, b) => (a.review?.nextAt || 0) - (b.review?.nextAt || 0));
}

/* -------------------------------------------------------------------- words */

export function blankWord(overrides = {}) {
  const now = Date.now();
  return {
    id: uid("w"),
    term: "",
    phonetic: "",
    pos: "",
    meaning: "",
    example: "",
    exampleZh: "",
    tags: [],
    books: [],
    source: "manual",
    status: "new",
    ease: 2.5,
    interval: 0,
    reps: 0,
    lapses: 0,
    dueAt: now,
    createdAt: now,
    updatedAt: now,
    lastReviewedAt: null,
    ...overrides,
  };
}

export function prepareWord(data) {
  const now = Date.now();
  return {
    ...blankWord(),
    ...data,
    id: data.id || uid("w"),
    term: String(data.term || "").trim(),
    meaning: String(data.meaning || "").trim(),
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
}

export async function listWords() {
  const rows = await getAll("words");
  return rows.sort((a, b) => a.term.localeCompare(b.term, "en"));
}

export async function getWord(id) {
  const rows = await getAll("words");
  return rows.find((w) => w.id === id) || null;
}

export async function findWord(term) {
  const key = String(term || "").trim().toLowerCase();
  if (!key) return null;
  const rows = await getAll("words");
  return rows.find((w) => w.term.trim().toLowerCase() === key) || null;
}

export async function saveWord(data) {
  const record = prepareWord(data);
  await put("words", record);
  return record;
}

export async function deleteWord(id) {
  await del("words", id);
  const reviews = (await getAll("reviews")).filter((r) => r.kind === "word" && r.itemId === id);
  for (const r of reviews) await del("reviews", r.id);
}

export function scheduleWord(current, rating) {
  const now = Date.now();
  let { ease = 2.5, interval = 0, reps = 0, lapses = 0 } = current || {};
  let dueAt = now;
  let status = "review";
  if (rating === "again") {
    interval = 0;
    ease = Math.max(1.3, ease - 0.15);
    lapses += 1;
    dueAt = now + 10 * MINUTE;
    status = "learning";
  } else if (rating === "hard") {
    interval = interval ? Math.max(1, Math.round(interval * 1.2)) : 1;
    ease = Math.max(1.3, ease - 0.05);
    reps += 1;
    dueAt = startOfDay(now).getTime() + interval * DAY + 8 * 3600000;
    status = reps >= 3 ? "review" : "learning";
  } else if (rating === "good") {
    interval = interval ? Math.max(1, Math.round(interval * ease)) : 2;
    reps += 1;
    dueAt = startOfDay(now).getTime() + interval * DAY + 8 * 3600000;
    status = interval >= 30 ? "mastered" : "review";
  } else {
    interval = interval ? Math.max(2, Math.round(interval * ease * 1.3)) : 4;
    ease = Math.min(3.1, ease + 0.1);
    reps += 1;
    dueAt = startOfDay(now).getTime() + interval * DAY + 8 * 3600000;
    status = interval >= 30 ? "mastered" : "review";
  }
  return { ease, interval, reps, lapses, dueAt, status, lastReviewedAt: now };
}

export function wordIntervalLabel(word, rating) {
  if (rating === "again") return "10 分钟";
  let interval = word.interval || 0;
  if (rating === "hard") interval = interval ? Math.max(1, Math.round(interval * 1.2)) : 1;
  if (rating === "good") interval = interval ? Math.max(1, Math.round(interval * (word.ease || 2.5))) : 2;
  if (rating === "easy") interval = interval ? Math.max(2, Math.round(interval * (word.ease || 2.5) * 1.3)) : 4;
  if (interval >= 30) return `${Math.round(interval / 30)} 个月`;
  return `${interval} 天`;
}

export async function rateWord(id, rating) {
  const word = await getWord(id);
  if (!word) return null;
  const next = scheduleWord(word, rating);
  const updated = { ...word, ...next, updatedAt: Date.now() };
  await put("words", updated);
  await recordReview("word", id, rating);
  return updated;
}

export async function dueWords(now = Date.now()) {
  const words = await listWords();
  return words
    .filter((w) => (w.dueAt || 0) <= endOfDay(now).getTime())
    .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
}

function normalizeTerm(term) {
  return String(term || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Merge one bundled book into the local shelf without losing any SRS progress.
 * Existing terms gain the book id; brand-new terms start due immediately.
 */
export async function importWordbook(book, rows) {
  if (!book?.id || !Array.isArray(rows)) throw new Error("词库数据不完整");
  const existing = await getAll("words");
  const byTerm = new Map(existing.map((w) => [normalizeTerm(w.term), w]));
  const changed = [];
  let added = 0;
  let linked = 0;
  let skipped = 0;

  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [rawTerm, phonetic = "", meaning = ""] = row;
    const term = String(rawTerm || "").trim();
    const key = normalizeTerm(term);
    if (!key) continue;
    const current = byTerm.get(key);
    if (current) {
      const books = new Set(Array.isArray(current.books) ? current.books : []);
      if (books.has(book.id)) {
        skipped += 1;
        continue;
      }
      books.add(book.id);
      current.books = [...books];
      if (!current.phonetic) current.phonetic = String(phonetic || "");
      if (!current.meaning) current.meaning = String(meaning || "");
      current.updatedAt = Date.now();
      changed.push(current);
      linked += 1;
      continue;
    }
    const word = prepareWord({
      term,
      phonetic: String(phonetic || "").trim(),
      meaning: String(meaning || "").trim(),
      books: [book.id],
      tags: [book.short],
      source: "wordbook",
    });
    changed.push(word);
    byTerm.set(key, word);
    added += 1;
  }

  if (changed.length) await bulkPut("words", changed);
  return { added, linked, skipped, total: added + linked };
}

export async function importWords(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const existing = new Set((await getAll("words")).map((w) => w.term.trim().toLowerCase()));
  const records = [];
  let skipped = 0;
  for (const line of lines) {
    const parts = line.split(/\t|,|，|\s+[-—–]\s+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) {
      skipped += 1;
      continue;
    }
    const [term, ...rest] = parts;
    const key = term.toLowerCase();
    if (existing.has(key) || term.length > 80) {
      skipped += 1;
      continue;
    }
    existing.add(key);
    records.push(
      prepareWord({
        term,
        meaning: rest.join(" "),
        source: "import",
      }),
    );
  }
  await bulkPut("words", records);
  return { added: records.length, skipped };
}

/* ------------------------------------------------------------------- reviews */

export async function recordReview(kind, itemId, rating) {
  const record = { id: uid("r"), kind, itemId, rating, at: Date.now() };
  await put("reviews", record);
  return record;
}

export async function listReviews() {
  return getAll("reviews");
}

/* ------------------------------------------------------------------- lookups */

export async function saveLookup({ query, mode, result }) {
  const record = {
    id: uid("l"),
    query: String(query).trim(),
    mode: mode || "auto",
    result,
    createdAt: Date.now(),
  };
  await put("lookups", record);
  return record;
}

export async function listLookups(limit = 40) {
  const rows = await getAll("lookups");
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

export async function deleteLookup(id) {
  return del("lookups", id);
}

export async function findLookup(query) {
  const key = String(query || "").trim().toLowerCase();
  const rows = await getAll("lookups");
  return rows.filter((r) => r.query.toLowerCase() === key).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
}

/* ------------------------------------------------------------- personal lexicon */

function lexiconKey(term) {
  return String(term || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[\s"'“”‘’.,!?;:]+|[\s"'“”‘’.,!?;:]+$/g, "")
    .trim();
}

export async function listLexicon(limit = 200) {
  const rows = await getAll("lexicon");
  return rows.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}

export async function getLexicon(term) {
  const key = lexiconKey(term);
  return key ? get("lexicon", key) : null;
}

export async function isLexiconSaved(term) {
  return Boolean(await getLexicon(term));
}

export async function saveLexicon(data = {}) {
  const term = String(data.term || "").trim();
  const key = lexiconKey(term);
  if (!key) throw new Error("没有可保存的词");
  const existing = await get("lexicon", key);
  const cleanList = (value, mapper) => (Array.isArray(value) ? value.map(mapper).filter(Boolean) : []);
  const entry = {
    ...existing,
    id: key,
    term,
    phonetic: String(data.phonetic || existing?.phonetic || "").trim(),
    translations: cleanList(data.translations, (item) => {
      if (!item) return null;
      if (typeof item === "string") return { pos: "", meaning: item };
      return { pos: String(item.pos || ""), meaning: String(item.meaning || "").trim() };
    }),
    examples: cleanList(data.examples, (item) => (item && item.en ? { en: String(item.en), zh: String(item.zh || "") } : null)),
    phrases: cleanList(data.phrases, (item) => (item && item.en ? { en: String(item.en), zh: String(item.zh || "") } : null)),
    synonyms: cleanList(data.synonyms, (item) => (item && (item.term || item.word) ? { term: String(item.term || item.word), note: String(item.note || "") } : null)),
    memoryTip: String(data.memoryTip || existing?.memoryTip || ""),
    notes: String(data.notes || existing?.notes || ""),
    source: data.source || existing?.source || "lookup",
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
  await put("lexicon", entry);
  return entry;
}

export async function deleteLexicon(term) {
  const key = lexiconKey(term);
  return key ? del("lexicon", key) : false;
}

/* -------------------------------------------------------------- home chat */

const CHAT_KEY = "homeChat";

function cleanChatImages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 3)
    .map((image) => ({
      data: String(image?.data || "").slice(0, 1_800_000),
      thumb: String(image?.thumb || "").slice(0, 500_000),
      name: String(image?.name || "图片").slice(0, 80),
    }))
    .filter((image) => /^data:image\//i.test(image.data));
}

function cleanChatMessages(value) {
  if (!Array.isArray(value)) return [];
  const sliced = value
    .filter((m) => m && (m.role === "user" || m.role === "assistant")
      && (String(m.content || "").trim() || (Array.isArray(m.images) && m.images.length)))
    .slice(-80);
  const imageStart = Math.max(0, sliced.length - 12);
  return sliced.map((m, index) => ({
    id: m.id || uid("c"),
    role: m.role,
    content: String(m.content || "").slice(0, 8000),
    reasoning: m.role === "assistant" ? String(m.reasoning || "").slice(0, 12000) : "",
    images: m.role === "user" && index >= imageStart ? cleanChatImages(m.images) : [],
    at: Number(m.at) || Date.now(),
  }));
}

export async function loadChat() {
  const saved = await getSetting(CHAT_KEY, null);
  return {
    messages: cleanChatMessages(saved?.messages),
    updatedAt: Number(saved?.updatedAt) || 0,
  };
}

export async function saveChat(messages) {
  const payload = {
    messages: cleanChatMessages(messages),
    updatedAt: Date.now(),
  };
  await setSetting(CHAT_KEY, payload);
  return payload;
}

export async function clearChat() {
  await setSetting(CHAT_KEY, { messages: [], updatedAt: Date.now() });
}

/* ---------------------------------------------------------- AI beginner */
// The beginner is a small, local "student": its whole memory is this list of
// cards. Keeping it in settings means the existing backup/export format
// carries the knowledge base without a database migration.

const BEGINNER_KB_KEY = "beginnerKnowledge";
const BEGINNER_CHAT_KEY = "beginnerChat";
const BEGINNER_REPORT_KEY = "beginnerReport";

function cleanBeginnerCard(card) {
  const topic = String(card?.topic || "").trim().slice(0, 80);
  if (!topic) return null;
  const tags = Array.isArray(card.tags)
    ? card.tags.map((tag) => String(tag || "").trim()).filter(Boolean).slice(0, 6)
    : [];
  return {
    id: String(card.id || uid("kb")),
    topic,
    summary: String(card.summary || "").trim().slice(0, 900),
    details: String(card.details || "").trim().slice(0, 2400),
    tags,
    confidence: Math.min(1, Math.max(0, Number(card.confidence) || 0.55)),
    question: String(card.question || "").trim().slice(0, 300),
    answer: String(card.answer || "").trim().slice(0, 1200),
    source: String(card.source || "user-teaching").slice(0, 40),
    createdAt: Number(card.createdAt) || Date.now(),
    updatedAt: Date.now(),
  };
}

function cleanBeginnerMessages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && String(m.content || "").trim())
    .slice(-80)
    .map((m) => ({
      id: m.id || uid("b"),
      role: m.role,
      content: String(m.content || "").slice(0, 8000),
      learned: m.role === "assistant" && m.learned ? String(m.learned).slice(0, 80) : "",
      at: Number(m.at) || Date.now(),
    }));
}

export async function loadBeginnerKnowledge() {
  const saved = await getSetting(BEGINNER_KB_KEY, null);
  if (!Array.isArray(saved)) return [];
  return saved.map(cleanBeginnerCard).filter(Boolean).slice(-120);
}

export async function saveBeginnerKnowledge(cards) {
  const clean = (Array.isArray(cards) ? cards : [])
    .map(cleanBeginnerCard)
    .filter(Boolean)
    .slice(-120);
  await setSetting(BEGINNER_KB_KEY, clean);
  return clean;
}

export async function upsertBeginnerKnowledge(incoming) {
  const cards = await loadBeginnerKnowledge();
  let added = 0;
  let updated = 0;
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const card = cleanBeginnerCard(raw);
    if (!card) continue;
    const key = card.topic.toLowerCase().replace(/\s+/g, "");
    const index = cards.findIndex((item) => item.topic.toLowerCase().replace(/\s+/g, "") === key);
    if (index >= 0) {
      cards[index] = {
        ...cards[index],
        ...card,
        id: cards[index].id,
        createdAt: cards[index].createdAt,
      };
      updated += 1;
    } else {
      cards.push(card);
      added += 1;
    }
  }
  const clean = await saveBeginnerKnowledge(cards);
  return { cards: clean, added, updated };
}

export async function deleteBeginnerKnowledge(id) {
  const cards = await loadBeginnerKnowledge();
  return saveBeginnerKnowledge(cards.filter((card) => card.id !== id));
}

export async function clearBeginnerKnowledge() {
  await setSetting(BEGINNER_KB_KEY, []);
}

export async function loadBeginnerChat() {
  const saved = await getSetting(BEGINNER_CHAT_KEY, null);
  return {
    messages: cleanBeginnerMessages(saved?.messages),
    updatedAt: Number(saved?.updatedAt) || 0,
  };
}

export async function saveBeginnerChat(messages) {
  const payload = {
    messages: cleanBeginnerMessages(messages),
    updatedAt: Date.now(),
  };
  await setSetting(BEGINNER_CHAT_KEY, payload);
  return payload;
}

export async function clearBeginnerChat() {
  await setSetting(BEGINNER_CHAT_KEY, { messages: [], updatedAt: Date.now() });
}

export async function loadBeginnerReport() {
  const saved = await getSetting(BEGINNER_REPORT_KEY, null);
  return saved && typeof saved === "object" ? saved : null;
}

export async function saveBeginnerReport(report) {
  await setSetting(BEGINNER_REPORT_KEY, report || null);
  return report;
}

/* --------------------------------------------------------------- dashboard */

export function computeStreak(events) {
  const dates = new Set(events.map((ts) => dayKey(new Date(ts))));
  const today = new Date();
  let cursor = new Date(today);
  if (!dates.has(dayKey(today))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!dates.has(dayKey(cursor))) return 0;
  }
  let streak = 0;
  while (dates.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function activitySeries({ reviews, mistakes, words, lookups }, days = 7) {
  const counts = new Map();
  const bump = (ts) => {
    if (!ts) return;
    counts.set(dayKey(new Date(ts)), (counts.get(dayKey(new Date(ts))) || 0) + 1);
  };
  reviews.forEach((r) => bump(r.at));
  mistakes.forEach((m) => bump(m.createdAt));
  words.forEach((w) => bump(w.createdAt));
  lookups.forEach((l) => bump(l.createdAt));

  const today = startOfDay();
  const out = [];
  const labels = ["日", "一", "二", "三", "四", "五", "六"];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    out.push({
      key: dayKey(d),
      label: i === 0 ? "今天" : `周${labels[d.getDay()]}`,
      short: i === 0 ? "今" : labels[d.getDay()],
      count: counts.get(dayKey(d)) || 0,
      isToday: i === 0,
    });
  }
  return out;
}

export async function getOverview() {
  const [mistakes, words, reviews, lookups, prefs] = await Promise.all([
    listMistakes(),
    listWords(),
    listReviews(),
    listLookups(200),
    loadPrefs(),
  ]);
  const now = Date.now();
  const todayStart = startOfDay().getTime();
  const dueW = words
    .filter((w) => (w.dueAt || 0) <= endOfDay(now).getTime())
    .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
  const dueM = mistakes
    .filter((m) => m.status !== "mastered" && (m.review?.nextAt || 0) <= endOfDay(now).getTime())
    .sort((a, b) => (a.review?.nextAt || 0) - (b.review?.nextAt || 0));

  const todayReviews = reviews.filter((r) => r.at >= todayStart);
  const wordsDone = new Set(todayReviews.filter((r) => r.kind === "word").map((r) => r.itemId)).size;
  const mistakesDone = new Set(todayReviews.filter((r) => r.kind === "mistake").map((r) => r.itemId)).size;
  const masteredWords = words.filter((w) => w.status === "mastered").length;
  const masteredMistakes = mistakes.filter((m) => m.status === "mastered").length;

  const targetWords = Math.max(1, prefs.dailyWords || 20);
  const targetMistakes = Math.max(1, prefs.dailyMistakes || 5);
  const mistakePct = Math.min(1, mistakesDone / targetMistakes);
  const progress = Math.round(mistakePct * 100);
  const learningReviews = reviews.filter((r) => r.kind !== "word");

  const events = [
    ...learningReviews.map((r) => r.at),
    ...mistakes.map((m) => m.createdAt),
    ...lookups.map((l) => l.createdAt),
  ];

  return {
    mistakes,
    words,
    reviews,
    lookups,
    prefs,
    dueWords: dueW,
    dueMistakes: dueM,
    wordsDone,
    mistakesDone,
    masteredWords,
    masteredMistakes,
    progress,
    targetWords,
    targetMistakes,
    streak: computeStreak(events),
    activity: activitySeries({ reviews: learningReviews, mistakes, words: [], lookups }, 7),
    totalActivity: learningReviews.length + mistakes.length + lookups.length,
  };
}

export async function searchAll(query, limit = 6) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return { mistakes: [], lookups: [] };
  const [mistakes, lookups] = await Promise.all([listMistakes(), listLookups(100)]);
  const hit = (text) => String(text || "").toLowerCase().includes(q);
  return {
    mistakes: mistakes
      .filter((m) => hit(m.title) || hit(m.question) || (m.tags || []).some(hit) || (m.knowledgePoints || []).some(hit))
      .slice(0, limit),
    lookups: lookups.filter((l) => hit(l.query) || hit(l.result?.term)).slice(0, limit),
  };
}

export async function getStorageSummary() {
  const [mistakes, words, images, lookups, lexicon] = await Promise.all([
    getAll("mistakes"),
    getAll("words"),
    getAll("images"),
    getAll("lookups"),
    getAll("lexicon"),
  ]);
  return { mistakes: mistakes.length, words: words.length, images: images.length, lookups: lookups.length, lexicon: lexicon.length };
}

export async function getImageBlob(id) {
  const rec = await getImage(id);
  return rec ? imageBlob(rec, false) : null;
}
