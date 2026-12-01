/* AI 初学者 · local knowledge helpers.

   The beginner is deliberately simple: everything it "knows" is a card the
   user taught it. These helpers decide what to save, what to retrieve, and how
   to turn a small oral assessment into a report. No network calls here. */

import { uid } from "./util.js";

const STOP_LESSON_PREFIX = /^(我来教你|我教你|教你一下|我讲一下|我来讲|今天学|今天教你|记住|记一下|笔记[:：]?|这节课学|这一课学)\s*[:：，,、\s]*/i;

export function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\s\r\n\t，。；：、,.!?！？；：（）()【】\[\]"“”'’‘`~～]/g, "");
}

function pieces(text) {
  const source = String(text || "").toLowerCase();
  const latin = source.match(/[a-z0-9]+/g) || [];
  const cjk = source.replace(/[^\u4e00-\u9fff]/g, "");
  const grams = [];
  for (let i = 0; i < cjk.length - 1; i += 1) grams.push(cjk.slice(i, i + 2));
  if (cjk.length === 1) grams.push(cjk);
  return new Set([...latin, ...grams]);
}

export function similarity(a, b) {
  const left = pieces(a);
  const right = pieces(b);
  if (!left.size || !right.size) return 0;
  let overlap = 0;
  for (const item of left) if (right.has(item)) overlap += 1;
  return overlap / (left.size + right.size - overlap);
}

export function deriveTopic(text) {
  const first = String(text || "").split(/[。！？!?\n]/)[0].trim();
  let topic = first.replace(STOP_LESSON_PREFIX, "").trim();
  topic = topic.replace(/^(什么是|如何|怎么|为什么|请问|关于)\s*/i, "").replace(/[：:，,].*$/, "").trim();
  if (!topic) topic = first;
  return topic.slice(0, 30) || "这节课";
}

export function isQuestion(text) {
  const raw = String(text || "").trim();
  if (!raw) return false;
  if (/[?？]\s*$/.test(raw)) return true;
  return /^(什么是|为什么|怎么|如何|请解释|解释一下|那|所以|是不是|能不能|可以吗|有没有|定义域|值域|求|计算|证明)/.test(raw);
}

export function isLesson(text) {
  const raw = String(text || "").trim();
  if (!raw) return false;
  if (/我(来)?教你|我讲一下|你记住|记住这|这节课|这一课|定义是|公式是|要点是|你先记住/.test(raw)) return true;
  return !isQuestion(raw) && raw.length >= 28;
}

function cleanCard(raw, fallbackText = "") {
  const topic = String(raw?.topic || deriveTopic(fallbackText) || "").trim().slice(0, 80);
  if (!topic) return null;
  const summary = String(raw?.summary || fallbackText || "").trim().slice(0, 900);
  return {
    id: String(raw?.id || uid("kb")),
    topic,
    summary,
    details: String(raw?.details || fallbackText || "").trim().slice(0, 2400),
    tags: Array.isArray(raw?.tags)
      ? raw.tags.map((tag) => String(tag || "").trim()).filter(Boolean).slice(0, 6)
      : [],
    confidence: Math.min(1, Math.max(0, Number(raw?.confidence) || 0.55)),
    question: String(raw?.question || "").trim().slice(0, 300),
    answer: String(raw?.answer || "").trim().slice(0, 1200),
    source: "user-teaching",
    createdAt: Number(raw?.createdAt) || Date.now(),
    updatedAt: Date.now(),
  };
}

export function cardFromText(text) {
  const topic = deriveTopic(text);
  const summary = String(text || "").trim().slice(0, 280);
  return cleanCard({
    topic,
    summary,
    details: text,
    tags: [],
    confidence: 0.45,
    question: `请解释「${topic}」的核心内容。`,
    answer: summary,
  }, text);
}

export function normalizeCard(raw, fallbackText = "") {
  return cleanCard(raw, fallbackText);
}

export function matchKnowledge(query, cards, limit = 4) {
  const q = String(query || "").trim();
  const normalized = normalizeText(q);
  if (!q || !normalized) return [];
  const scored = (Array.isArray(cards) ? cards : []).map((card) => {
    const topic = String(card.topic || "");
    const topicNorm = normalizeText(topic);
    const topicHit = topicNorm.length >= 2
      && (normalized.includes(topicNorm) || topicNorm.includes(normalized));
    const tagHit = (card.tags || []).some((tag) => {
      const t = normalizeText(tag);
      return t.length >= 2 && normalized.includes(t);
    });
    const topicScore = similarity(q, `${topic} ${card.tags?.join(" ") || ""}`);
    const detailScore = similarity(q, `${card.summary || ""} ${card.details || ""}`);
    const score = (topicHit ? 1 : 0) * 0.7 + (tagHit ? 0.15 : 0) + topicScore * 0.1 + detailScore * 0.05;
    return { card, score, topicHit };
  }).filter((item) => item.score >= 0.12 || item.topicHit)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored;
}

function termsFor(card) {
  const raw = [
    card.topic,
    ...(card.tags || []),
    ...String(card.summary || "").split(/[，。；：、,.!?！？;:\n]/),
  ];
  const seen = new Set();
  const terms = [];
  for (const item of raw) {
    const clean = String(item || "").replace(/^(什么是|如何|怎么|请解释)\s*/, "").trim();
    if (clean.length < 2 || clean.length > 28) continue;
    const key = normalizeText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    terms.push(clean);
  }
  return terms.slice(0, 12);
}

export function scoreAnswer(answer, card) {
  const text = String(answer || "").trim();
  if (!text) return 0;
  if (/我(还)?没学过|没有学过|不知道|无法回答|笔记里没有|知识库里没有/.test(text) && text.length < 80) return 0;
  const reference = `${card.answer || ""} ${card.summary || ""} ${card.details || ""}`;
  const expected = String(card.answer || card.summary || reference).trim();
  const answerNorm = normalizeText(text);
  const topicNorm = normalizeText(card.topic);
  const topicHit = topicNorm.length >= 2 && answerNorm.includes(topicNorm) ? 1 : 0;
  const refScore = similarity(text, `${expected} ${card.details || ""}`);
  const expectedTerms = termsFor({
    topic: card.topic,
    tags: card.tags,
    summary: `${expected} ${card.details || ""}`,
  });
  const coverage = expectedTerms.length
    ? expectedTerms.filter((term) => answerNorm.includes(normalizeText(term))).length / expectedTerms.length
    : 0;
  const targetLength = Math.max(24, normalizeText(`${expected} ${card.details || ""}`).length * 0.7);
  const elaboration = Math.min(1, answerNorm.length / targetLength);
  const composite = Math.min(1, Math.max(
    0,
    coverage * 0.4 + refScore * 0.3 + topicHit * 0.12 + elaboration * 0.18,
  ));
  return Math.round(Math.pow(composite, 1.2) * 100);
}

export function buildReport(results, knowledge, { sampled = 0, coverageOnly = false } = {}) {
  const items = Array.isArray(results) ? results : [];
  const total = Array.isArray(knowledge) ? knowledge.length : 0;
  const average = items.length ? Math.round(items.reduce((sum, item) => sum + item.score, 0) / items.length) : 0;
  const mastered = items.filter((item) => item.score >= 75);
  const weak = items.filter((item) => item.score >= 50 && item.score < 75);
  const missing = items.filter((item) => item.score < 50);
  const testedShare = items.length ? Math.round((mastered.length / items.length) * 100) : 0;
  const ability = coverageOnly
    ? Math.round(items.reduce((sum, item) => sum + Number(item.score || 0), 0) / Math.max(1, items.length))
    : average;
  const level = ability >= 85 ? "熟练" : ability >= 70 ? "基础" : ability >= 45 ? "入门" : "刚起步";
  const suggestions = [];
  if (!items.length) suggestions.push("先教小初一个知识点，再来测评。");
  if (missing.length) suggestions.push(`重新教一遍：${missing.map((item) => item.topic).slice(0, 3).join("、")}`);
  if (weak.length) suggestions.push(`换个例子再讲一次：${weak.map((item) => item.topic).slice(0, 3).join("、")}`);
  if (!weak.length && !missing.length && items.length) suggestions.push("它已经能复述这些内容了；想拿更高的分，要补上例子、条件和反例。");
  if (total > items.length) suggestions.push(`这次抽查了 ${items.length}/${total} 个知识点，正式报告可继续补测其余内容。`);
  return {
    at: Date.now(),
    total,
    sampled: sampled || items.length,
    coverageOnly: !!coverageOnly,
    average,
    ability,
    level,
    testedShare,
    mastered: mastered.map((item) => ({ id: item.id, topic: item.topic, score: item.score })),
    weak: weak.map((item) => ({ id: item.id, topic: item.topic, score: item.score })),
    missing: missing.map((item) => ({ id: item.id, topic: item.topic, score: item.score })),
    details: items.map((item) => ({
      id: item.id,
      topic: item.topic,
      question: item.question,
      answer: item.answer,
      score: item.score,
    })),
    suggestions: suggestions.slice(0, 4),
  };
}

export function assessmentQuestion(card) {
  return String(card?.question || "").trim() || `请解释「${card?.topic || "这个知识点"}」的核心内容。`;
}
