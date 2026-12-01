/* Local-first lookup and a small rule-based sentence translator.
   The result intentionally mirrors the AI lookup shape so the same renderer
   can display it. Returns null when nothing local can be produced. */

import { WORDBOOKS, loadWordbook } from "./wordbooks.js";
import { getLexicon } from "./store.js";

const ALPHABET = {
  a: { ipa: "/eɪ/", index: 1, extra: [{ pos: "art.", meaning: "一（个）；每一（个）" }] },
  b: { ipa: "/biː/", index: 2, extra: [{ pos: "n.", meaning: "B 级；音乐音名 B；化学元素硼（B）" }] },
  c: { ipa: "/siː/", index: 3, extra: [{ pos: "n.", meaning: "C 级；罗马数字 100；化学元素碳（C）；摄氏（C）" }] },
  d: { ipa: "/diː/", index: 4, extra: [{ pos: "n.", meaning: "D 级；罗马数字 500；音乐音名 D" }] },
  e: { ipa: "/iː/", index: 5, extra: [{ pos: "n.", meaning: "E 级；音乐音名 E；数学常数 e" }] },
  f: { ipa: "/ef/", index: 6, extra: [{ pos: "n.", meaning: "F 级；音乐音名 F；化学元素氟（F）" }] },
  g: { ipa: "/dʒiː/", index: 7, extra: [{ pos: "n.", meaning: "G 级；音乐音名 G；重力加速度 g" }] },
  h: { ipa: "/eɪtʃ/", index: 8, extra: [{ pos: "n.", meaning: "H 级；化学元素氢（H）；音乐音名 H" }] },
  i: { ipa: "/aɪ/", index: 9, extra: [{ pos: "pron.", meaning: "我；罗马数字 1；电流符号 I" }] },
  j: { ipa: "/dʒeɪ/", index: 10, extra: [{ pos: "n.", meaning: "J 级；能量单位焦耳（J）" }] },
  k: { ipa: "/keɪ/", index: 11, extra: [{ pos: "n.", meaning: "K 级；化学元素钾（K）；千（k）" }] },
  l: { ipa: "/el/", index: 12, extra: [{ pos: "n.", meaning: "L 级；升（L）；罗马数字 50" }] },
  m: { ipa: "/em/", index: 13, extra: [{ pos: "n.", meaning: "M 级；罗马数字 1000；米（m）" }] },
  n: { ipa: "/en/", index: 14, extra: [{ pos: "n.", meaning: "N 级；牛顿（N）；化学元素氮（N）" }] },
  o: { ipa: "/oʊ/", index: 15, extra: [{ pos: "n.", meaning: "O 型；化学元素氧（O）；感叹词“哦”" }] },
  p: { ipa: "/piː/", index: 16, extra: [{ pos: "n.", meaning: "P 级；化学元素磷（P）；页（p.）" }] },
  q: { ipa: "/kjuː/", index: 17, extra: [{ pos: "n.", meaning: "Q 级；电荷量符号 Q" }] },
  r: { ipa: "/ɑːr/", index: 18, extra: [{ pos: "n.", meaning: "R 级；电阻（R）；半径（r）" }] },
  s: { ipa: "/es/", index: 19, extra: [{ pos: "n.", meaning: "S 级；化学元素硫（S）；秒（s）" }] },
  t: { ipa: "/tiː/", index: 20, extra: [{ pos: "n.", meaning: "T 级；吨（t）；温度（T）" }] },
  u: { ipa: "/juː/", index: 21, extra: [{ pos: "n.", meaning: "U 级；化学元素铀（U）；短信里的“你”" }] },
  v: { ipa: "/viː/", index: 22, extra: [{ pos: "n.", meaning: "V 级；伏特（V）；罗马数字 5" }] },
  w: { ipa: "/ˈdʌbəljuː/", index: 23, extra: [{ pos: "n.", meaning: "W 级；瓦特（W）；西（W）" }] },
  x: { ipa: "/eks/", index: 24, extra: [{ pos: "n.", meaning: "X 级；未知数 x；罗马数字 10" }] },
  y: { ipa: "/waɪ/", index: 25, extra: [{ pos: "n.", meaning: "Y 级；化学元素钇（Y）" }] },
  z: { ipa: "/ziː/", index: 26, extra: [{ pos: "n.", meaning: "Z 级；原子序数符号 Z" }] },
};

const FUNCTION_WORDS = {
  a: "一", an: "一", the: "",
  i: "我", you: "你", he: "他", she: "她", it: "它", we: "我们", they: "他们",
  me: "我", him: "他", her: "她", us: "我们", them: "他们",
  am: "是", is: "是", are: "是", was: "是", were: "是", be: "是", been: "是", being: "是",
  do: "", does: "", did: "", have: "有", has: "有", had: "有",
  will: "将", would: "会", can: "能", could: "能", may: "可能", might: "可能",
  must: "必须", should: "应该", shall: "将",
  not: "不", no: "不", never: "从不",
  and: "和", but: "但是", or: "或者", so: "所以", because: "因为",
  if: "如果", when: "当", while: "当", although: "虽然", though: "虽然",
  that: "", which: "", who: "", whom: "", whose: "", where: "哪里", why: "为什么",
  how: "怎么", what: "什么",
  in: "在", on: "在", at: "在", to: "到", for: "为了", with: "和", from: "从",
  of: "的", by: "通过", about: "关于", under: "在下面", over: "在上方",
  after: "在之后", before: "在之前", between: "之间", into: "进入",
  through: "通过", during: "在期间", without: "没有", as: "作为", than: "比", like: "像",
  this: "这个", these: "这些", those: "那些", my: "我的", your: "你的",
  his: "他的", our: "我们的", their: "他们的", its: "它的",
  there: "那里", here: "这里", now: "现在", then: "然后",
  today: "今天", yesterday: "昨天", tomorrow: "明天",
  very: "很", more: "更", most: "最", also: "也", only: "只",
  just: "刚刚", still: "仍然", already: "已经", again: "再次", too: "也",
  all: "全部", both: "两者都", each: "每个", every: "每个",
  some: "一些", any: "任何", many: "很多", much: "很多",
  few: "很少", little: "很少", other: "其他", another: "另一个",
  such: "这样的", own: "自己的", same: "相同的", different: "不同的",
  "don't": "不", "doesn't": "不", "didn't": "没有",
  "isn't": "不是", "aren't": "不是", "wasn't": "不是", "weren't": "不是",
  "can't": "不能", "cannot": "不能", "won't": "不会",
  "haven't": "没有", "hasn't": "没有", "hadn't": "没有",
  "it's": "它是", "that's": "那是", "there's": "有",
};

const PHRASE_REPLACEMENTS = [
  [/\btake (?:it|this|that|things?) for granted\b/gi, "认为这是理所当然的"],
  [/\bbe going to\b/gi, "将要"],
  [/\b(?:am|is|are|was|were) going to\b/gi, "将要"],
  [/\bwould like to\b/gi, "想要"],
  [/\bin order to\b/gi, "为了"],
  [/\bused to\b/gi, "过去常常"],
  [/\bhave to\b/gi, "必须"],
  [/\ba lot of\b/gi, "很多"],
  [/\bat least\b/gi, "至少"],
  [/\bof course\b/gi, "当然"],
  [/\bas if\b/gi, "好像"],
  [/\bso that\b/gi, "以便"],
  [/\bbecause of\b/gi, "因为"],
];

const COMMON_SENTENCES = new Map([
  ["it has been a long day", "今天真是漫长的一天"],
  ["what is your name", "你叫什么名字"],
  ["how are you", "你好吗"],
  ["where are you from", "你来自哪里"],
  ["nice to meet you", "很高兴认识你"],
  ["thank you", "谢谢你"],
  ["see you", "再见"],
  ["how much is it", "多少钱"],
  ["what time is it", "几点了"],
  ["i love you", "我爱你"],
]);

const PUNCT = { ".": "。", ",": "，", "?": "？", "!": "！", ";": "；", ":": "：", "。": "。", "，": "，", "？": "？", "！": "！" };

function normalizeTerm(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[\s"'“”‘’.,!?;:]+|[\s"'“”‘’.,!?;:]+$/g, "")
    .trim();
}

/* Common inflections. Exact matches are always tried before these; this is
   only here so looking up "studies" or "running" still lands on the
   dictionary headword instead of falling through to the model. */
function termVariants(key) {
  const out = [];
  const add = (value) => {
    const v = normalizeTerm(value);
    if (v && v !== key && !out.includes(v)) out.push(v);
  };

  if (key.endsWith("'s")) add(key.slice(0, -2));

  if (key.endsWith("ies")) add(key.slice(0, -3) + "y");
  else if (key.endsWith("es")) add(key.slice(0, -2));
  if (key.endsWith("s") && !key.endsWith("ss")) add(key.slice(0, -1));

  if (key.endsWith("ied")) add(key.slice(0, -3) + "y");
  else if (key.endsWith("ed")) {
    add(key.slice(0, -1));
    add(key.slice(0, -2));
    const stem = key.slice(0, -2);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) add(stem.slice(0, -1));
  }

  if (key.endsWith("ing")) {
    const base = key.slice(0, -3);
    add(base + "e");
    add(base);
    if (base.length > 2 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
  }

  if (key.endsWith("ier")) add(key.slice(0, -3) + "y");
  else if (key.endsWith("er")) {
    const base = key.slice(0, -2);
    add(base + "e");
    add(base);
    if (base.length > 2 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
  }

  if (key.endsWith("iest")) add(key.slice(0, -4) + "y");
  else if (key.endsWith("est")) {
    const base = key.slice(0, -3);
    add(base + "e");
    add(base);
    if (base.length > 2 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
  }

  if (key.endsWith("ily")) add(key.slice(0, -3) + "y");
  else if (key.endsWith("ly")) add(key.slice(0, -2));

  return out;
}

function splitMeaning(meaning) {
  const text = String(meaning || "").trim();
  if (!text) return { pos: "", meaning: "" };
  const match = text.match(/^([A-Za-z][A-Za-z.&/ ]{0,14}\.)\s*(.+)$/s);
  return match ? { pos: match[1].trim(), meaning: match[2].trim() } : { pos: "", meaning: text };
}

function cleanMeaning(meaning) {
  let text = String(meaning || "").trim();
  text = text.replace(/^[A-Za-z][A-Za-z.&/ ]{0,14}\.\s*/, "");
  text = text.replace(/[（(][^）)]*[）)]/g, "");
  text = text.split(/[；;]/)[0].split(/[，,]/)[0].trim();
  return text;
}

function fromBookRows(hits, query) {
  const first = hits[0];
  const parsed = splitMeaning(first.row[2]);
  const labels = [...new Set(hits.map((hit) => hit.book.short))];
  const base = String(first.row[0] || query).trim();
  const restored = normalizeTerm(query) !== normalizeTerm(base)
    ? `按词形「${query.trim()}」找到 ${base}。`
    : "";
  return {
    kind: "word",
    term: base,
    phonetic: String(first.row[1] || "").trim(),
    translations: parsed.meaning ? [parsed] : [],
    examples: [],
    phrases: [],
    synonyms: [],
    memoryTip: "",
    notes: `${restored}来自内置词库（${labels.join("、")}）。这里只给核心释义；需要例句、搭配和用法时，可以再用 AI 查。`,
    translation: "",
    structure: "",
    chunks: [],
    grammar: [],
    keyWords: [],
    tone: "",
    origin: "local",
    localSource: "wordbook",
    localBooks: labels,
    localBookIds: [...new Set(hits.map((hit) => hit.book.id))],
  };
}

function fromLexicon(entry) {
  const notes = String(entry.notes || "")
    .replace(/来自你收藏的词库。?/g, "")
    .trim();
  return {
    kind: "word",
    term: entry.term,
    phonetic: entry.phonetic || "",
    translations: Array.isArray(entry.translations) ? entry.translations : [],
    examples: Array.isArray(entry.examples) ? entry.examples : [],
    phrases: Array.isArray(entry.phrases) ? entry.phrases : [],
    synonyms: Array.isArray(entry.synonyms) ? entry.synonyms : [],
    memoryTip: entry.memoryTip || "",
    notes: notes ? `${notes}\n来自你收藏的词库。` : "来自你收藏的词库。",
    translation: "",
    structure: "",
    chunks: [],
    grammar: [],
    keyWords: [],
    tone: "",
    origin: "local",
    localSource: "lexicon",
    localBooks: ["我的词库"],
    localBookIds: ["lexicon"],
  };
}

function letterResult(key) {
  const upper = key.toUpperCase();
  const item = ALPHABET[key];
  const translations = [
    { pos: "n.", meaning: `英语字母表第 ${item.index} 个字母 ${upper}` },
    ...item.extra,
  ];
  return {
    kind: "word",
    term: upper,
    phonetic: item.ipa,
    translations,
    examples: [],
    phrases: [],
    synonyms: [],
    memoryTip: "",
    notes: "字母条目由本地生成；单字母也可以直接查。",
    translation: "",
    structure: "",
    chunks: [],
    grammar: [],
    keyWords: [],
    tone: "",
    origin: "local",
    localSource: "alphabet",
    localBooks: ["字母表"],
    localBookIds: ["alphabet"],
  };
}

let indexPromise = null;

async function loadIndex() {
  if (!indexPromise) {
    indexPromise = (async () => {
      const loaded = await Promise.all(
        WORDBOOKS.map(async (book) => {
          try {
            return { book, rows: await loadWordbook(book.id) };
          } catch {
            return null;
          }
        })
      );
      const books = loaded.filter(Boolean);
      const index = new Map();
      books.forEach(({ book, rows }) => {
        rows.forEach((row) => {
          const key = normalizeTerm(row?.[0]);
          if (!key) return;
          const list = index.get(key);
          if (list) list.push({ book, row });
          else index.set(key, [{ book, row }]);
        });
      });
      return { books, index };
    })();
  }
  return indexPromise;
}

function findEntry(index, word) {
  const key = normalizeTerm(word);
  if (!key) return null;
  const exact = index.get(key);
  if (exact && exact.length) return exact[0];
  for (const variant of termVariants(key)) {
    const hits = index.get(variant);
    if (hits && hits.length) return hits[0];
  }
  return null;
}

function isSentenceLike(text) {
  const trimmed = text.trim();
  return /\s/.test(trimmed) || /[.?!;:]$/.test(trimmed);
}

function replacePhrases(text) {
  let out = text;
  PHRASE_REPLACEMENTS.forEach(([pattern, replacement]) => {
    out = out.replace(pattern, replacement);
  });
  return out;
}

function wordByWord(text, index) {
  const tokens = text.match(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:[.,]\d+)?|[\u4e00-\u9fff]+|[.,!?;:]/g) || [];
  let output = "";
  let known = 0;
  const unknown = [];
  const keys = [];
  const seen = new Set();

  tokens.forEach((token) => {
    if (/^[\u4e00-\u9fff]+$/.test(token)) {
      output += token;
      known += 1;
      return;
    }
    if (PUNCT[token]) {
      output += PUNCT[token];
      return;
    }
    if (/^\d+(?:[.,]\d+)?$/.test(token)) {
      output += token;
      return;
    }
    const lower = token.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(FUNCTION_WORDS, lower)) {
      output += FUNCTION_WORDS[lower];
      return;
    }
    const hit = findEntry(index, lower);
    if (hit) {
      const meaning = cleanMeaning(hit.row[2]);
      output += meaning;
      known += 1;
      if (!seen.has(hit.row[0])) {
        seen.add(hit.row[0]);
        keys.push({ term: hit.row[0], meaning });
      }
    } else {
      output += `〔${token}〕`;
      unknown.push(token);
    }
  });

  return { text: output, known, unknown, keys };
}

/* ----------------------------------------------------------------- grammar */
const BE_WORDS = new Set(["am", "is", "are", "was", "were", "be", "been", "being"]);
const HAVE_WORDS = new Set(["have", "has", "had"]);
const POSSESSIVES = {
  my: "我的", your: "你的", his: "他的", her: "她的",
  our: "我们的", their: "他们的", its: "它的",
};
const QUANTIFIERS = {
  some: "一些", any: "任何", many: "很多", much: "很多",
  few: "很少", little: "很少", all: "全部", both: "两者都",
  each: "每个", every: "每个", another: "另一个", other: "其他",
};
const MEASURES = {
  book: "本", letter: "封", apple: "个", table: "张", desk: "张",
  chair: "把", car: "辆", bus: "辆", train: "列", plane: "架",
  teacher: "位", student: "名", person: "个", man: "个", woman: "位",
  room: "间", house: "座", city: "座", country: "个", dog: "只",
  cat: "只", bird: "只", tree: "棵", flower: "朵", pen: "支",
  pencil: "支", bottle: "瓶", cup: "杯", glass: "杯", piece: "块",
  paper: "张", picture: "幅", photo: "张", film: "部", song: "首",
};
const UNCOUNTABLE = new Set([
  "homework", "information", "advice", "news", "water", "milk", "tea",
  "coffee", "music", "money", "time", "work", "research", "knowledge",
  "english", "chinese", "math", "science", "weather", "food", "bread",
]);
const IRREGULAR = {
  went: "go", gone: "go", did: "do", done: "do", had: "have",
  was: "be", were: "be", been: "be", saw: "see", seen: "see",
  wrote: "write", written: "write", made: "make", took: "take",
  taken: "take", came: "come", got: "get", gave: "give", given: "give",
  found: "find", told: "tell", said: "say", thought: "think",
  knew: "know", known: "know", ran: "run", ate: "eat", eaten: "eat",
  drank: "drink", drunk: "drink", spoke: "speak", spoken: "speak",
  broke: "break", broken: "break", began: "begin", begun: "begin",
  brought: "bring", bought: "buy", caught: "catch", taught: "teach",
  felt: "feel", kept: "keep", left: "leave", met: "meet",
  paid: "pay", sent: "send", built: "build", chose: "choose",
  chosen: "choose", drove: "drive", driven: "drive", fell: "fall",
  fallen: "fall", flew: "fly", flown: "fly", forgot: "forget",
  forgotten: "forget", grew: "grow", grown: "grow", heard: "hear",
  held: "hold", lost: "lose", meant: "mean", rode: "ride",
  ridden: "ride", rose: "rise", risen: "rise", sang: "sing",
  sung: "sing", sold: "sell", spent: "spend", stood: "stand",
  swam: "swim", swum: "swim", threw: "throw", thrown: "throw",
  understood: "understand", wore: "wear", worn: "wear", won: "win",
  became: "become", become: "become", read: "read",
};
const PARTICIPLES = new Set([
  "done", "gone", "seen", "written", "made", "taken", "given", "known",
  "eaten", "drunk", "spoken", "broken", "begun", "brought", "bought",
  "caught", "taught", "felt", "kept", "left", "met", "paid", "sent",
  "built", "chosen", "driven", "fallen", "flown", "forgotten", "grown",
  "heard", "held", "lost", "meant", "ridden", "risen", "sung", "sold",
  "spent", "stood", "swum", "thrown", "understood", "worn", "won",
  "read", "come", "become", "run",
]);
const TIME_TAILS = [
  [/\s+(every day|every morning|every night|every week|every month|every year)\s*$/i, "每天"],
  [/\s+(today|yesterday|tomorrow|tonight|now)\s*$/i, "今天"],
  [/\s+(at night|in the morning|in the afternoon|in the evening)\s*$/i, "晚上"],
  [/\s+(last night|last week|last month|last year)\s*$/i, "昨晚"],
  [/\s+(next week|next month|next year)\s*$/i, "下周"],
  [/\s+on\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s*$/i, "周日"],
];
const TIME_WORDS = {
  "every day": "每天", "every morning": "每天早上", "every night": "每天晚上",
  "every week": "每周", "every month": "每月", "every year": "每年",
  today: "今天", yesterday: "昨天", tomorrow: "明天", tonight: "今晚", now: "现在",
  "at night": "晚上", "in the morning": "早上", "in the afternoon": "下午",
  "in the evening": "晚上", "last night": "昨晚", "last week": "上周",
  "last month": "上个月", "last year": "去年", "next week": "下周",
  "next month": "下个月", "next year": "明年",
  sunday: "周日", monday: "周一", tuesday: "周二", wednesday: "周三",
  thursday: "周四", friday: "周五", saturday: "周六",
};

function wordsOf(text) {
  return String(text || "").match(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:[.,]\d+)?/g) || [];
}

function irWord(word) {
  const key = normalizeTerm(word);
  return IRREGULAR[key] || key;
}

function wordEntry(word, index) {
  const key = normalizeTerm(word);
  const base = IRREGULAR[key] || key;
  const direct = findEntry(index, base) || findEntry(index, key);
  if (direct) return direct;
  const candidates = [];
  if (key.endsWith("ing")) {
    const stem = key.slice(0, -3);
    candidates.push(stem, `${stem}e`, stem.slice(0, -1));
  }
  if (key.endsWith("ied")) candidates.push(`${key.slice(0, -3)}y`);
  if (key.endsWith("ed")) {
    const stem = key.slice(0, -2);
    candidates.push(stem, `${stem}e`, stem.slice(0, -1));
  }
  if (key.endsWith("ies")) candidates.push(`${key.slice(0, -3)}y`);
  if (key.endsWith("es")) candidates.push(key.slice(0, -2));
  if (key.endsWith("s")) candidates.push(key.slice(0, -1));
  for (const candidate of candidates) {
    if (!candidate || candidate === key) continue;
    const found = findEntry(index, candidate);
    if (found) return found;
  }
  return null;
}

const POS_RE = /^(?:n|vt|vi|v|adj|adv|prep|conj|pron|art|num|int|aux|modal|abbr|a|ad)\.(?:\s*&\s*(?:vt|vi|v)\.)?/i;

function normalizePos(pos) {
  const p = String(pos || "").toLowerCase().replace(/\s+/g, "");
  if (p === "a." || p === "adj.") return "adj.";
  if (p === "ad." || p === "adv.") return "adv.";
  if (/^(?:v|vt|vi)\./.test(p)) return "v.";
  return p;
}

function parseSenses(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  const marks = [];
  for (let i = 0; i < text.length; i += 1) {
    if (i > 0 && /[A-Za-z]/.test(text[i - 1])) continue;
    const m = text.slice(i).match(POS_RE);
    if (!m) continue;
    marks.push({ index: i, end: i + m[0].length, pos: normalizePos(m[0]) });
    i += m[0].length - 1;
  }
  if (!marks.length) return [{ pos: "", meaning: cleanMeaning(text) }];
  const senses = marks.map((mark, i) => {
    const next = marks[i + 1] ? marks[i + 1].index : text.length;
    const meaning = cleanMeaning(text.slice(mark.end, next).replace(/^[\s,，;；、&]+|[\s,，;；、&]+$/g, ""));
    return { pos: mark.pos, meaning };
  }).filter((sense) => sense.meaning && !/^[A-Za-z]{1,4}\.$/.test(sense.meaning));
  return senses.length ? senses : [{ pos: "", meaning: cleanMeaning(text) }];
}

function hasPos(entry, want) {
  if (!entry) return false;
  const pos = String(want || "").toLowerCase().replace(/\s+/g, "");
  return parseSenses(entry.row?.[2]).some((sense) => {
    if (pos === "v") return sense.pos === "v.";
    return sense.pos === `${pos}.`;
  });
}

function senseFor(entry, want) {
  if (!entry) return "";
  const senses = parseSenses(entry.row?.[2]);
  const pos = String(want || "").toLowerCase().replace(/\s+/g, "");
  const hit = senses.find((sense) => (pos === "v" ? sense.pos === "v." : sense.pos === `${pos}.`));
  const raw = hit ? hit.meaning : senses[0]?.meaning || entry.row?.[2] || "";
  return cleanMeaning(raw);
}

const VERB_HINTS = {
  go: "去", come: "来", read: "读", write: "写", finish: "完成", learn: "学习",
  help: "帮助", like: "喜欢", want: "想要", have: "有", be: "是", put: "放",
  live: "住", get: "得到", know: "知道", think: "认为", say: "说", tell: "告诉",
  leave: "离开", open: "打开", close: "关", start: "开始", stop: "停止",
  need: "需要", use: "使用", study: "学习", buy: "买", sell: "卖", travel: "旅行",
  visit: "拜访", watch: "看", listen: "听", run: "跑", take: "拿", give: "给",
  see: "看见", find: "发现", make: "做", do: "做", ask: "问", answer: "回答",
};

function verbBaseKey(word) {
  const key = normalizeTerm(word);
  if (IRREGULAR[key]) return IRREGULAR[key];
  if (key.endsWith("ing")) {
    const stem = key.slice(0, -3);
    for (const candidate of [stem, `${stem}e`, stem.slice(0, -1)]) {
      if (candidate && VERB_HINTS[candidate]) return candidate;
    }
    return stem;
  }
  if (key.endsWith("ied")) return `${key.slice(0, -3)}y`;
  if (key.endsWith("ed")) return key.slice(0, -2);
  if (key.endsWith("ies")) return `${key.slice(0, -3)}y`;
  if (key.endsWith("es")) return key.slice(0, -2);
  if (key.endsWith("s")) return key.slice(0, -1);
  return key;
}

function verbEntry(word, index) {
  const direct = wordEntry(word, index);
  if (hasPos(direct, "v")) return direct;
  if (hasPos(direct, "adj")) return null;
  const base = verbBaseKey(word);
  const candidates = [base];
  if (base.endsWith("e")) candidates.push(base.slice(0, -1));
  for (const candidate of candidates) {
    const found = findEntry(index, candidate);
    if (hasPos(found, "v")) return found;
  }
  return null;
}

function verbMeaning(word, index) {
  const entry = verbEntry(word, index) || wordEntry(word, index);
  const hinted = VERB_HINTS[verbBaseKey(word)] || VERB_HINTS[normalizeTerm(entry?.row?.[0] || "")];
  if (hinted) return hinted;
  return senseFor(entry, "v") || cleanMeaning(entry?.row?.[2] || word);
}

function adjMeaning(word, index) {
  const key = normalizeTerm(word);
  const hinted = ADJ_HINTS[key] || ADJ_HINTS[adjBase(key, index)];
  if (hinted) return hinted;
  const entry = wordEntry(word, index);
  return (senseFor(entry, "adj") || cleanMeaning(entry?.row?.[2] || word)).replace(/的$/, "");
}

const ADJ_HINTS = {
  happy: "高兴", glad: "高兴", sad: "难过", angry: "生气", tired: "累", hungry: "饿",
  busy: "忙", late: "迟到", ready: "准备好", sure: "确定", right: "对", wrong: "错",
  important: "重要", difficult: "难", hard: "难", easy: "容易", interesting: "有趣",
  beautiful: "漂亮", tall: "高", young: "年轻", old: "老", big: "大", small: "小",
  good: "好", bad: "坏", cold: "冷", hot: "热", warm: "暖", new: "新",
  expensive: "贵", cheap: "便宜", fast: "快", slow: "慢", safe: "安全", afraid: "害怕",
  free: "有空", full: "满", quiet: "安静", clean: "干净", dirty: "脏", strong: "强壮",
  weak: "虚弱", rich: "富", poor: "穷", kind: "善良", friendly: "友好", famous: "有名",
  popular: "受欢迎", delicious: "好吃", boring: "无聊", exciting: "令人兴奋",
  surprised: "惊讶", worried: "担心", sorry: "抱歉", proud: "自豪", lucky: "幸运",
  careful: "小心", dangerous: "危险", necessary: "必要", possible: "可能",
  different: "不同", same: "相同", long: "长", short: "短", high: "高", low: "低",
  heavy: "重", light: "轻", great: "很棒", nice: "好", fine: "好", terrible: "糟糕",
  wonderful: "精彩", perfect: "完美", true: "真", false: "假", healthy: "健康", sick: "生病",
};
const NOUN_HINTS = {
  teacher: "老师", meeting: "会议", student: "学生", school: "学校", book: "书",
  letter: "信", homework: "家庭作业", table: "桌子", desk: "书桌", park: "公园",
  city: "城市", country: "国家", apple: "苹果", friend: "朋友", family: "家庭",
  mother: "妈妈", father: "爸爸", parent: "父母", child: "孩子", man: "男人", woman: "女人",
  day: "天", morning: "早上", afternoon: "下午", evening: "晚上", night: "晚上",
  question: "问题", answer: "答案", idea: "主意", plan: "计划", world: "世界",
  water: "水", food: "食物", music: "音乐", film: "电影", story: "故事",
  car: "汽车", bus: "公共汽车", train: "火车", plane: "飞机", bike: "自行车",
  road: "路", street: "街道", room: "房间", house: "房子", home: "家",
};
const PLACE_NAMES = {
  beijing: "北京", shanghai: "上海", china: "中国", japan: "日本", korea: "韩国",
  london: "伦敦", paris: "巴黎", "new york": "纽约", america: "美国", england: "英国",
  canada: "加拿大", australia: "澳大利亚", germany: "德国", france: "法国",
};

function translateNP(text, index) {
  const raw = wordsOf(text);
  if (!raw.length) return "";
  if (raw.length === 1) {
    const place = PLACE_NAMES[normalizeTerm(raw[0])];
    if (place) return place;
  }
  const infos = raw.map((word) => {
    const lower = word.toLowerCase();
    const entry = wordEntry(word, index);
    return { word, lower, entry };
  });
  let headIdx = -1;
  for (let i = infos.length - 1; i >= 0; i -= 1) {
    if (hasPos(infos[i].entry, "n")) { headIdx = i; break; }
  }
  if (headIdx < 0) {
    const info = infos[infos.length - 1];
    if (Object.prototype.hasOwnProperty.call(FUNCTION_WORDS, info.lower)) return FUNCTION_WORDS[info.lower];
    return wordByWord(text, index).text;
  }
  const head = infos[headIdx];
  const headKey = normalizeTerm(head.entry?.row?.[0] || head.word);
  const headNoun = NOUN_HINTS[headKey] || senseFor(head.entry, "n") || cleanMeaning(head.entry.row?.[2] || head.word);
  if (!headNoun) return wordByWord(text, index).text;

  let count = null;
  let determiner = "";
  let quantifier = "";
  const adjectives = [];

  for (let i = 0; i < headIdx; i += 1) {
    const { lower, word, entry } = infos[i];
    if (/^\d+(?:[.,]\d+)?$/.test(lower)) { count = lower.replace(/,/g, ""); continue; }
    if (lower === "a" || lower === "an") { count = count || "一"; continue; }
    if (lower === "the") { determiner = /s$/i.test(head.word) ? "这些" : "这"; continue; }
    if (["this", "that"].includes(lower)) { determiner = lower === "this" ? "这" : "那"; continue; }
    if (["these", "those"].includes(lower)) { determiner = lower === "these" ? "这些" : "那些"; continue; }
    if (Object.prototype.hasOwnProperty.call(POSSESSIVES, lower)) { determiner = POSSESSIVES[lower]; continue; }
    if (Object.prototype.hasOwnProperty.call(QUANTIFIERS, lower)) { quantifier = QUANTIFIERS[lower]; continue; }
    if (hasPos(entry, "adj")) { adjectives.push(adjMeaning(word, index)); continue; }
  }

  const uncountable = UNCOUNTABLE.has(headKey);
  let out = headNoun;
  const adjText = adjectives.join("");
  if (adjText) out = `${adjText}${out}`;
  if (count && !uncountable) {
    const measure = MEASURES[headKey] || "个";
    out = `${count}${measure}${out}`;
  } else if (count) {
    out = `${count}${out}`;
  } else if (determiner && /^[这那]$/.test(determiner) && !uncountable) {
    const measure = MEASURES[headKey] || "个";
    out = `${determiner}${measure}${out}`;
  } else if (determiner) {
    out = `${determiner}${out}`;
  }
  if (quantifier) out = `${quantifier}${out}`;
  return out;
}

function translateTime(text) {
  const lower = normalizeTerm(text);
  if (TIME_WORDS[lower]) return TIME_WORDS[lower];
  const m = lower.match(/^on\s+(\w+)$/);
  if (m && TIME_WORDS[m[1]]) return TIME_WORDS[m[1]];
  return "";
}

function takeDuration(text) {
  const m = String(text || "").match(/\s+for\s+(\d+)\s+(years?|months?|weeks?|days?|hours?)\s*$/i);
  if (!m) return null;
  const unit = m[2].toLowerCase();
  const zh = /^year/.test(unit) ? "年" : /^month/.test(unit) ? "个月" : /^week/.test(unit) ? "周" : /^day/.test(unit) ? "天" : "小时";
  return { rest: text.slice(0, m.index).trim(), duration: `${m[1]}${zh}` };
}

function takeTime(text) {
  const direct = translateTime(text.trim());
  if (direct) return { rest: "", time: direct };
  for (const [pattern, fallback] of TIME_TAILS) {
    const m = text.match(pattern);
    if (m) {
      const phrase = m[1] || fallback;
      return { rest: text.slice(0, m.index).trim(), time: translateTime(phrase) || fallback };
    }
  }
  return { rest: text.trim(), time: "" };
}

function translatePlacePhrase(text, index) {
  const m = text.match(/^(in|on|at|under|behind|near|next\s+to)\s+(.+)$/i);
  if (!m) return "";
  const prep = m[1].toLowerCase();
  const np = translateNP(m[2], index);
  const head = m[2].trim().replace(/^(the|a|an|my|his|her|their|our)\s+/i, "");
  const suffixMap = { in: "里", on: "上", at: "", under: "下面", behind: "后面", near: "附近", "next to": "旁边" };
  let suffix = suffixMap[prep] || "";
  if (prep === "in" && /^(school|home|beijing|china|shanghai|class|bed|work)$/i.test(head)) suffix = "";
  if (prep === "at" && /^(home|school|work)$/i.test(head)) suffix = "";
  return `在${np}${suffix}`;
}

function translateObject(text, index) {
  let value = String(text || "").trim();
  if (/^to\s+/i.test(value)) value = value.replace(/^to\s+/i, "");
  return translateNP(value, index);
}

function collectKeys(text, index) {
  const seen = new Set();
  const keys = [];
  wordsOf(text).forEach((word) => {
    const lower = normalizeTerm(word);
    if (!lower || Object.prototype.hasOwnProperty.call(FUNCTION_WORDS, lower)) return;
    const entry = wordEntry(lower, index);
    if (!entry || seen.has(entry.row[0])) return;
    seen.add(entry.row[0]);
    const meaning = senseFor(entry, "n") || verbMeaning(lower, index) || cleanMeaning(entry.row[2]);
    if (meaning) keys.push({ term: entry.row[0], meaning });
  });
  return keys.slice(0, 8);
}

function packSentence(text, pattern, source, index) {
  return { text, pattern, known: 1, unknown: [], keys: collectKeys(source, index) };
}

function isParticiple(word) {
  const key = normalizeTerm(word);
  return /(?:ed|en)$/.test(key) || PARTICIPLES.has(key);
}

function adjBase(word, index) {
  const key = normalizeTerm(word);
  if (key.startsWith("more ")) return key.slice(5);
  if (key.endsWith("ier")) return `${key.slice(0, -3)}y`;
  if (key.endsWith("est")) return key.slice(0, -3);
  if (key.endsWith("er")) {
    const stem = key.slice(0, -2);
    const candidates = [stem, `${stem}e`, stem.slice(0, -1)];
    const hit = candidates.find((candidate) => hasPos(wordEntry(candidate, index), "adj"));
    return hit || stem;
  }
  return key;
}

function splitSimpleClause(text, index) {
  const words = wordsOf(text);
  for (let i = 1; i < words.length; i += 1) {
    const lower = words[i].toLowerCase();
    if (BE_WORDS.has(lower)) continue;
    if (HAVE_WORDS.has(lower)) {
      const next = words[i + 1];
      if (next && isParticiple(next)) continue;
    }
    const entry = verbEntry(words[i], index) || (HAVE_WORDS.has(lower) ? wordEntry(words[i], index) : null);
    if (entry && hasPos(entry, "v")) {
      return {
        subject: words.slice(0, i).join(" "),
        verb: words[i],
        object: words.slice(i + 1).join(" "),
      };
    }
  }
  return null;
}

function sentenceEnd(text) {
  if (/[?？]\s*$/.test(text)) return "？";
  if (/[!！]\s*$/.test(text)) return "！";
  return "。";
}

function translateSentence(text, index) {
  const normalized = text
    .replace(/\bI['’]m\b/gi, "I am")
    .replace(/\bI['’]ve\b/gi, "I have")
    .replace(/\bI['’]ll\b/gi, "I will")
    .replace(/\bI['’]d\b/gi, "I would")
    .replace(/\byou['’]re\b/gi, "you are")
    .replace(/\b(he|she)['’]s\s+(finished|done|gone|been|seen|written|read|eaten|taken|made|known|given|found|left|come|become|begun|broken|chosen|driven|spoken|stolen|worn|torn)\b/gi, "$1 has $2")
    .replace(/\bit['’]s\s+been\b/gi, "it has been")
    .replace(/\bhe['’]s\b/gi, "he is")
    .replace(/\bshe['’]s\b/gi, "she is")
    .replace(/\bwe['’]re\b/gi, "we are")
    .replace(/\bthey['’]re\b/gi, "they are")
    .replace(/\bit['’]s\b/gi, "it is")
    .replace(/\bthat['’]s\b/gi, "that is")
    .replace(/\bwhat['’]s\b/gi, "what is")
    .replace(/\bthere['’]s\b/gi, "there is")
    .replace(/\bwon['’]t\b/gi, "will not")
    .replace(/\bcan['’]t\b/gi, "cannot")
    .replace(/\s+/g, " ")
    .trim();
  const bare = normalized.replace(/[.?!。？！]+\s*$/, "");
  const end = sentenceEnd(normalized);
  const lower = normalizeTerm(bare);

  const common = COMMON_SENTENCES.get(lower);
  if (common) {
    return { text: common + end, pattern: "common", known: 1, unknown: [], keys: [] };
  }

  /* not until 强调句 */
  const notUntil = bare.match(/^it\s+was\s+not\s+until\s+(.+?)\s+that\s+(.+)$/i);
  if (notUntil) {
    const first = wordByWord(replacePhrases(notUntil[1]), index);
    const second = wordByWord(replacePhrases(notUntil[2]), index);
    const tail = /^我/.test(second.text) ? second.text.replace(/^我/, "我才") : `才${second.text}`;
    return packSentence(`直到${first.text}，${tail}${end}`, "notUntil", bare, index);
  }

  /* It is + adj + to do */
  const itTo = bare.match(/^it\s+(?:is|was)\s+(.+?)\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (itTo) {
    const adj = wordByWord(itTo[1], index).text.replace(/的$/, "");
    const verb = verbMeaning(itTo[2], index);
    const obj = translateObject(itTo[3], index);
    return packSentence(`${verb}${obj}很${adj}${end}`, "itTo", bare, index);
  }

  /* find it + adj + to do */
  const findIt = bare.match(/^(.+?)\s+(?:find|finds|found)\s+it\s+(.+?)\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (findIt) {
    const subject = translateNP(findIt[1], index);
    const adj = wordByWord(findIt[2], index).text.replace(/的$/, "");
    const verb = verbMeaning(findIt[3], index);
    const obj = translateObject(findIt[4], index);
    return packSentence(`${subject}发现${verb}${obj}很${adj}${end}`, "findIt", bare, index);
  }

  /* there be */
  const there = bare.match(/^there\s+(?:is|are|was|were)\s+(.+)$/i);
  if (there) {
    const body = there[1];
    const place = body.match(/^(.+?)\s+(on|in|at|under|near|behind)\s+(.+)$/i);
    if (place) {
      const np = translateNP(place[1], index);
      const placeText = translatePlacePhrase(`${place[2]} ${place[3]}`, index).replace(/^在/, "");
      return packSentence(`${placeText}有${np}${end}`, "there", bare, index);
    }
    return packSentence(`有${translateNP(body, index)}${end}`, "there", bare, index);
  }

  /* do/does/did + not + verb */
  const doNeg = bare.match(/^(.+?)\s+(do\s+not|does\s+not|did\s+not|don['’]t|doesn['’]t|didn['’]t)\s+([A-Za-z]+)\s*(.*)$/i);
  if (doNeg) {
    const subject = translateNP(doNeg[1], index);
    const aux = doNeg[2].toLowerCase();
    const negative = /^did/.test(aux) ? "没" : "不";
    const verb = /^(have|has|had)$/i.test(doNeg[3]) ? "有" : verbMeaning(doNeg[3], index);
    const tail = takeTime(doNeg[4]);
    const obj = translateObject(tail.rest, index);
    const neg = /^(have|has|had)$/i.test(doNeg[3]) ? "没" : negative;
    return packSentence(`${subject}${tail.time}${neg}${verb}${obj}${end}`, "negDo", bare, index);
  }

  /* have/has/had + not + past participle */
  const haveNeg = bare.match(/^(.+?)\s+(have|has|had)\s+not\s+([A-Za-z]+)\s*(.*)$/i) ||
    bare.match(/^(.+?)\s+(haven['’]t|hasn['’]t|hadn['’]t)\s+([A-Za-z]+)\s*(.*)$/i);
  if (haveNeg && isParticiple(haveNeg[3])) {
    const subject = translateNP(haveNeg[1], index);
    const verb = verbMeaning(haveNeg[3], index);
    const tail = takeTime(haveNeg[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}还没有${verb}${obj}${obj ? "了" : ""}${end}`, "negPerfect", bare, index);
  }

  /* be + not + predicate */
  const beNeg = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+not\s+(.+)$/i) ||
    bare.match(/^(.+?)\s+(isn['’]t|aren['’]t|wasn['’]t|weren['’]t)\s+(.+)$/i);
  if (beNeg) {
    const subject = translateNP(beNeg[1], index);
    const predicate = beNeg[3].trim();
    const first = wordsOf(predicate)[0] || "";
    if (hasPos(wordEntry(first, index), "adj")) {
      return packSentence(`${subject}不${adjMeaning(first, index)}${end}`, "negBe", bare, index);
    }
    return packSentence(`${subject}不是${translateNP(predicate, index)}${end}`, "negBe", bare, index);
  }

  /* be + V-ing */
  const progressive = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+([A-Za-z]+ing)\s*(.*)$/i);
  const progEntry = progressive ? verbEntry(progressive[3], index) : null;
  if (progressive && progEntry) {
    const subject = translateNP(progressive[1], index);
    const verb = verbMeaning(progressive[3], index);
    const tail = takeTime(progressive[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}正在${verb}${obj}${end}`, "progressive", bare, index);
  }

  /* have/has/had been to */
  const beenTo = bare.match(/^(.+?)\s+(have|has|had)\s+been\s+to\s+(.+)$/i);
  if (beenTo) {
    const subject = translateNP(beenTo[1], index);
    return packSentence(`${subject}去过${translateNP(beenTo[3], index)}${end}`, "perfect", bare, index);
  }

  /* have to = must */
  const haveTo = bare.match(/^(.+?)\s+(have|has|had)\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (haveTo) {
    const subject = translateNP(haveTo[1], index);
    const verb = verbMeaning(haveTo[3], index);
    const tail = takeTime(haveTo[4]);
    const obj = translateObject(tail.rest, index);
    const tone = /^had$/i.test(haveTo[2]) ? "不得不" : "必须";
    return packSentence(`${subject}${tail.time}${tone}${verb}${obj}${end}`, "modal", bare, index);
  }

  /* have/has/had as main verb + object */
  const haveMain = bare.match(/^(.+?)\s+(have|has|had)\s+(.+)$/i);
  if (haveMain) {
    const firstWord = wordsOf(haveMain[3])[0] || "";
    if (!isParticiple(firstWord)) {
      const subject = translateNP(haveMain[1], index);
      const tail = takeTime(haveMain[3]);
      const no = tail.rest.match(/^no\s+(.+)$/i);
      if (no) return packSentence(`${subject}${tail.time}没有${translateNP(no[1], index)}${end}`, "have", bare, index);
      return packSentence(`${subject}${tail.time}有${translateNP(tail.rest, index)}${end}`, "have", bare, index);
    }
  }

  /* have/has/had + past participle */
  const perfect = bare.match(/^(.+?)\s+(have|has|had)\s+([A-Za-z]+)\s*(.*)$/i);
  if (perfect && isParticiple(perfect[3])) {
    const subject = translateNP(perfect[1], index);
    const verb = verbMeaning(perfect[3], index);
    const duration = takeDuration(perfect[4]);
    const tail = duration || takeTime(perfect[4]);
    const obj = translateObject(tail.rest, index);
    const suffix = duration ? `${duration.duration}了` : (obj ? "了" : "");
    return packSentence(`${subject}已经${verb}${obj}${suffix}${end}`, "perfect", bare, index);
  }

  /* will not + verb */
  const futureNeg = bare.match(/^(.+?)\s+(will|shall)\s+not\s+([A-Za-z]+)\s*(.*)$/i);
  if (futureNeg) {
    const subject = translateNP(futureNeg[1], index);
    const verb = verbMeaning(futureNeg[3], index);
    const tail = takeTime(futureNeg[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}不会${verb}${obj}${end}`, "future", bare, index);
  }

  /* be going to / will */
  const goingTo = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+going\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (goingTo) {
    const subject = translateNP(goingTo[1], index);
    const verb = verbMeaning(goingTo[3], index);
    const tail = takeTime(goingTo[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}会${verb}${obj}${end}`, "future", bare, index);
  }
  const future = bare.match(/^(.+?)\s+(will|shall)\s+([A-Za-z]+)\s*(.*)$/i);
  if (future) {
    const subject = translateNP(future[1], index);
    const verb = verbMeaning(future[3], index);
    const tail = takeTime(future[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}会${verb}${obj}${end}`, "future", bare, index);
  }

  /* be + past participle (+ by agent) */
  const passive = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+([A-Za-z]+)\s*(?:by\s+(.+))?$/i);
  if (passive && isParticiple(passive[3]) && hasPos(verbEntry(passive[3], index), "v")) {
    const subject = translateNP(passive[1], index);
    const verb = verbMeaning(passive[3], index);
    const agent = passive[4] ? translateNP(passive[4], index) : "";
    return packSentence(`${subject}被${agent}${verb}了${end}`, "passive", bare, index);
  }

  /* comparative: A is taller than B */
  const comparative = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+(more\s+[A-Za-z]+|[A-Za-z]+er)\s+than\s+(.+)$/i);
  if (comparative) {
    const subject = translateNP(comparative[1], index);
    const adj = adjMeaning(adjBase(comparative[3], index), index);
    const object = translateNP(comparative[4], index);
    return packSentence(`${subject}比${object}${adj}${end}`, "comparative", bare, index);
  }

  /* want/hope/plan + to do */
  const wantTo = bare.match(/^(.+?)\s+(want|wants|wanted|hope|hopes|hoped|plan|plans|planned|would\s+like)\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (wantTo) {
    const subject = translateNP(wantTo[1], index);
    const verbMap = { want: "想", wants: "想", wanted: "想", hope: "希望", hopes: "希望", hoped: "希望", plan: "计划", plans: "计划", planned: "计划", "would like": "想" };
    const verb = verbMap[wantTo[2].toLowerCase()] || "想";
    const action = verbMeaning(wantTo[3], index);
    const obj = translateObject(wantTo[4], index);
    return packSentence(`${subject}${verb}${action}${obj}${end}`, "wantTo", bare, index);
  }

  /* ask/tell/want somebody to do */
  const askTo = bare.match(/^(.+?)\s+(ask|asked|tell|told|want|wanted|invite|invited|allow|allowed)\s+(.+?)\s+to\s+([A-Za-z]+)\s*(.*)$/i);
  if (askTo) {
    const subject = translateNP(askTo[1], index);
    const map = { ask: "请", asked: "请", tell: "让", told: "让", want: "想让", wanted: "想让", invite: "邀请", invited: "邀请", allow: "允许", allowed: "允许" };
    const verb = map[askTo[2].toLowerCase()] || "让";
    const object = translateNP(askTo[3], index);
    const action = verbMeaning(askTo[4], index);
    const obj2 = translateObject(askTo[5], index);
    return packSentence(`${subject}${verb}${object}${action}${obj2}${end}`, "askTo", bare, index);
  }

  /* go/come to a place by transport */
  const goBy = bare.match(/^(.+?)\s+(go|goes|went|come|comes|came)\s+to\s+(.+?)\s+by\s+(.+)$/i);
  if (goBy) {
    const subject = translateNP(goBy[1], index);
    const verb = /come/i.test(goBy[2]) ? "来" : "去";
    const place = translateNP(goBy[3], index);
    const transport = translateNP(goBy[4], index);
    return packSentence(`${subject}坐${transport}${verb}${place}${end}`, "goBy", bare, index);
  }
  const goFoot = bare.match(/^(.+?)\s+(go|goes|went|come|comes|came)\s+to\s+(.+?)\s+on\s+foot$/i);
  if (goFoot) {
    const subject = translateNP(goFoot[1], index);
    const verb = /come/i.test(goFoot[2]) ? "来" : "去";
    return packSentence(`${subject}步行${verb}${translateNP(goFoot[3], index)}${end}`, "goBy", bare, index);
  }

  /* put something somewhere */
  const put = bare.match(/^(.+?)\s+(put|puts|putting)\s+(.+?)\s+(on|in|at|under)\s+(.+)$/i);
  if (put) {
    const subject = translateNP(put[1], index);
    const object = translateNP(put[3], index);
    const place = translatePlacePhrase(`${put[4]} ${put[5]}`, index);
    return packSentence(`${subject}把${object}放在${place.replace(/^在/, "")}${end}`, "put", bare, index);
  }

  /* the book is on the table */
  const locative = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+(on|in|at|under|behind|near|next\s+to)\s+(.+)$/i);
  if (locative) {
    const subject = translateNP(locative[1], index);
    const place = translatePlacePhrase(`${locative[3]} ${locative[4]}`, index);
    return packSentence(`${subject}${place}${end}`, "locative", bare, index);
  }

  /* wh- questions */
  const wh = bare.match(/^(what|where|when|why|how|who)\s+(do|does|did)\s+(.+?)\s+([A-Za-z]+)\s*(.*)$/i);
  if (wh) {
    const subject = translateNP(wh[3], index);
    const verb = verbMeaning(wh[4], index);
    const obj = translateObject(wh[5], index);
    const whMap = { what: "什么", where: "哪里", when: "什么时候", why: "为什么", how: "怎么", who: "谁" };
    const word = whMap[wh[1].toLowerCase()];
    if (["what", "who"].includes(wh[1].toLowerCase())) {
      return packSentence(`${subject}${verb}${obj}${word}？`, "question", bare, index);
    }
    return packSentence(`${subject}${word}${verb}${obj}？`, "question", bare, index);
  }

  /* what are you doing */
  const whDoing = bare.match(/^what\s+(?:am|is|are|was|were)\s+(.+?)\s+doing$/i);
  if (whDoing) {
    return packSentence(`${translateNP(whDoing[1], index)}在做什么？`, "question", bare, index);
  }

  /* why + be + subject + predicate */
  const whyBe = bare.match(/^why\s+(am|is|are|was|were)\s+(.+?)\s+(.+)$/i);
  if (whyBe) {
    const subject = translateNP(whyBe[2], index);
    const pred = translateNP(whyBe[3], index);
    if (/^(?:here|there)$/i.test(whyBe[3].trim())) return packSentence(`${subject}为什么在${pred}？`, "question", bare, index);
    return packSentence(`${subject}为什么${pred}？`, "question", bare, index);
  }

  /* what/who/how/when + be */
  const whBe = bare.match(/^(what|who|how|when)\s+(am|is|are|was|were)\s+(.+)$/i);
  if (whBe) {
    const rawSubject = whBe[3].trim();
    const subject = /^this$/i.test(rawSubject) ? "这" : /^that$/i.test(rawSubject) ? "那" : translateNP(rawSubject, index);
    const key = whBe[1].toLowerCase();
    if (key === "what") return packSentence(`${subject}是什么？`, "question", bare, index);
    if (key === "who") return packSentence(`${subject}是谁？`, "question", bare, index);
    if (key === "how") return packSentence(`${subject}好吗？`, "question", bare, index);
    return packSentence(`${subject}是什么时候？`, "question", bare, index);
  }

  /* where is the book */
  const whereBe = bare.match(/^where\s+(is|are|was|were)\s+(.+)$/i);
  if (whereBe) {
    const subject = translateNP(whereBe[2], index);
    return packSentence(`${subject}在哪里？`, "question", bare, index);
  }

  /* do/does/did question */
  const doQ = bare.match(/^(do|does|did)\s+(.+?)\s+([A-Za-z]+)\s*(.*)$/i);
  if (doQ) {
    const subject = translateNP(doQ[2], index);
    const verb = verbMeaning(doQ[3], index);
    const obj = translateObject(doQ[4], index);
    return packSentence(`${subject}${verb}${obj}吗？`, "question", bare, index);
  }

  /* be question */
  const beQ = bare.match(/^(am|is|are|was|were)\s+(.+?)\s+(.+)$/i);
  if (beQ) {
    const subject = translateNP(beQ[2], index);
    const predicate = beQ[3].trim();
    const first = wordsOf(predicate)[0] || "";
    if (hasPos(wordEntry(first, index), "adj")) {
      return packSentence(`${subject}${adjMeaning(first, index)}吗？`, "question", bare, index);
    }
    return packSentence(`${subject}是${translateNP(predicate, index)}吗？`, "question", bare, index);
  }

  /* subject + be + predicate */
  const copula = bare.match(/^(.+?)\s+(am|is|are|was|were)\s+(.+)$/i);
  if (copula) {
    const rawSubject = copula[1].trim();
    const subject = /^this$/i.test(rawSubject) ? "这" : /^that$/i.test(rawSubject) ? "那" : translateNP(rawSubject, index);
    const predicate = copula[3].trim();
    const from = predicate.match(/^from\s+(.+)$/i);
    if (from) return packSentence(`${subject}来自${translateNP(from[1], index)}${end}`, "copula", bare, index);
    const first = wordsOf(predicate)[0] || "";
    if (hasPos(wordEntry(first, index), "adj")) {
      return packSentence(`${subject}很${adjMeaning(first, index)}${end}`, "copula", bare, index);
    }
    return packSentence(`${subject}是${translateNP(predicate, index)}${end}`, "copula", bare, index);
  }

  /* would like + object */
  const wouldLike = bare.match(/^(.+?)\s+would\s+like\s+(.+)$/i);
  if (wouldLike) {
    const subject = translateNP(wouldLike[1], index);
    return packSentence(`${subject}想要${translateNP(wouldLike[2], index)}${end}`, "wantTo", bare, index);
  }

  /* modal + verb */
  const modal = bare.match(/^(.+?)\s+(can|could|may|might|must|should|would)\s+([A-Za-z]+)\s*(.*)$/i);
  if (modal) {
    const subject = translateNP(modal[1], index);
    const tone = { can: "能", could: "能", may: "可以", might: "可能", must: "必须", should: "应该", would: "会" }[modal[2].toLowerCase()] || "";
    const verb = verbMeaning(modal[3], index);
    const tail = takeTime(modal[4]);
    const obj = translateObject(tail.rest, index);
    return packSentence(`${subject}${tail.time}${tone}${verb}${obj}${end}`, "modal", bare, index);
  }

  /* general subject + verb + object, with time/place reordering */
  const timed = takeTime(bare);
  const clause = splitSimpleClause(timed.rest, index);
  if (clause) {
    const subject = translateNP(clause.subject, index);
    const verb = verbMeaning(clause.verb, index);
    const base = irWord(clause.verb);
    const object = clause.object.trim();
    const place = object.match(/^(.*?)\s*(in|on|at|under|behind|near|next\s+to)\s+(.+)$/i);
    if (place && (!place[1] || hasPos(wordEntry(place[1].split(/\s+/).pop(), index), "n"))) {
      const placeText = translatePlacePhrase(`${place[2]} ${place[3]}`, index);
      const obj = translateNP(place[1], index);
      if (base === "live") return packSentence(`${subject}住${placeText}${end}`, "locative", bare, index);
      return packSentence(`${subject}${timed.time}${placeText}${verb}${obj}${end}`, "svo", bare, index);
    }
    const obj = translateObject(object, index);
    if (base === "go" && /^home$/i.test(object)) {
      return packSentence(`${subject}${timed.time}回家${end}`, "svo", bare, index);
    }
    return packSentence(`${subject}${timed.time}${verb}${obj}${end}`, "svo", bare, index);
  }

  const body = wordByWord(replacePhrases(normalized), index);
  return { ...body, pattern: "fallback", text: body.text.replace(/[.?!。？！]+$/, "") + end };
}

function sentenceMeta(text, translation, pattern = "svo") {
  const question = /[?？]\s*$/.test(text);
  const exclamation = /[!！]\s*$/.test(text);
  const imperative = /^please\b/i.test(text.trim()) || /!\s*$/.test(text) && !question;
  const type = question ? "疑问句" : exclamation ? "感叹句" : imperative ? "祈使句" : "陈述句";
  const grammar = [];

  if (/\bnot\s+until\b/i.test(text)) {
    grammar.push({ title: "强调", detail: "not until 强调时间，常译为“直到……才……”。" });
  }
  if (/\bnot\b|n't\b/i.test(text)) grammar.push({ title: "否定", detail: "not 通常放在助动词或 be 动词后，构成否定。" });
  if (question) grammar.push({ title: "疑问", detail: "疑问句常把助动词或 be 动词提到主语前，句末用问号。" });
  if (pattern === "progressive") grammar.push({ title: "进行时", detail: "be + 现在分词，表示动作正在发生。" });
  if (pattern === "perfect") grammar.push({ title: "完成时", detail: "have/has/had + 过去分词，表示动作已经完成。" });
  if (pattern === "future") grammar.push({ title: "将来", detail: "will / be going to + 动词原形，表示将来。" });
  if (pattern === "passive") grammar.push({ title: "被动", detail: "be + 过去分词，表示主语承受动作。" });
  if (pattern === "comparative") grammar.push({ title: "比较级", detail: "A be adj-er than B → A 比 B 更……" });
  if (pattern === "there") grammar.push({ title: "存在句", detail: "There be + 名词 + 地点，表示某处有某物。" });
  if (pattern === "itTo") grammar.push({ title: "形式主语", detail: "it 是形式主语，真正的主语是后面的 to do。" });
  if (pattern === "findIt") grammar.push({ title: "形式宾语", detail: "find + it + adj + to do，it 是形式宾语。" });
  if (pattern === "wantTo") grammar.push({ title: "不定式", detail: "want/hope/plan + to do，to do 作宾语。" });
  if (pattern === "askTo") grammar.push({ title: "不定式", detail: "ask/tell sb to do，to do 作宾语补足语。" });
  if (pattern === "goBy") grammar.push({ title: "方式状语", detail: "by + 交通工具，表示出行方式。" });
  if (/\b(?:am|is|are|was|were)\s+\w+(?:ed|en)\b/i.test(text) && pattern !== "passive") {
    grammar.push({ title: "被动", detail: "be + 过去分词，常表示被动。" });
  }
  if (/\b(?:have|has|had)\s+\w+(?:ed|en)\b/i.test(text) && pattern !== "perfect") {
    grammar.push({ title: "完成时", detail: "have/has/had + 过去分词，表示已经发生或完成。" });
  }
  if (/\bwill\b|\bgoing to\b/i.test(text) && pattern !== "future") {
    grammar.push({ title: "将来", detail: "will / be going to + 动词原形，表示将来。" });
  }
  if (/\b(?:that|which|who|because|if|when|although)\b/i.test(text)) {
    grammar.push({ title: "从句", detail: "句中含有连接词或关系词，注意从句的边界。" });
  }

  const labels = {
    common: "常用句", notUntil: "强调句 · not until",
    itTo: "形式主语 · It is + adj + to do", findIt: "复合宾语 · find it + adj + to do",
    there: "There be 句型", negDo: "否定句 · 助动词", negPerfect: "否定句 · 完成时",
    negBe: "否定句 · be", progressive: "现在进行时 · 主谓宾",
    perfect: "现在完成时 · 主谓宾", future: "一般将来时 · 主谓宾",
    passive: "被动语态", comparative: "比较级 · A 比 B",
    wantTo: "动词不定式 · want to", askTo: "动词不定式 · ask sb to",
    goBy: "方式状语 · by + 交通工具", put: "把字句 · put",
    locative: "主系表 · 方位", question: "疑问句", copula: "主系表",
    svo: "主谓宾", fallback: "逐词规则",
  };
  const structure = `${labels[pattern] || "主谓宾"} · 本地语法`;
  const pieces = translation.split(/[，。？！；]/).map((piece) => piece.trim()).filter(Boolean);

  return {
    structure,
    grammar: grammar.slice(0, 4),
    tone: type,
    chunks: pieces.length > 1
      ? pieces.map((piece, i) => ({ text: piece, role: i === 0 ? "主句" : "从句", note: "" }))
      : translation ? [{ text: text.trim(), role: "整句", note: translation }] : [],
  };
}

function localSentence(text, index) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const translated = translateSentence(trimmed, index);
  if (!translated || !translated.known) return null;
  const meta = sentenceMeta(trimmed, translated.text, translated.pattern);
  return {
    kind: "sentence",
    term: trimmed,
    phonetic: "",
    translations: [],
    examples: [],
    phrases: [],
    synonyms: [],
    memoryTip: "",
    notes: "这是本地语法规则翻译：先判断句型、时态和词性，再按中文语序生成译文。固定搭配和复杂从句仍可能不够自然；需要精修时可以在 AI 对话里继续问。",
    translation: translated.text,
    structure: meta.structure,
    chunks: meta.chunks,
    grammar: meta.grammar,
    keyWords: translated.keys.slice(0, 8),
    tone: meta.tone,
    origin: "local",
    localSource: "sentence",
    localBooks: ["规则翻译"],
    localBookIds: [],
  };
}

/**
 * @param {string} query
 * @param {{mode?: string}} options
 * @returns {Promise<object|null>} normalized lookup result or null
 */
export async function localLookup(query, { mode = "auto" } = {}) {
  const key = normalizeTerm(query);
  if (!key) return null;

  if (mode !== "sentence" && /^[a-z]$/.test(key)) return letterResult(key);

  if (mode !== "sentence") {
    const saved = await getLexicon(query);
    if (saved) return fromLexicon(saved);
  }

  const { index } = await loadIndex();

  if (mode !== "sentence") {
    const exact = index.get(key);
    if (exact && exact.length) return fromBookRows(exact, query);
  }

  const wantsSentence = mode === "sentence" || (mode === "auto" && isSentenceLike(query));
  if (wantsSentence) {
    const sentence = localSentence(query, index);
    if (sentence) return sentence;
    if (mode === "sentence") return null;
  }

  for (const variant of termVariants(key)) {
    if (mode !== "sentence") {
      const saved = await getLexicon(variant);
      if (saved) return fromLexicon(saved);
    }
    const hits = index.get(variant);
    if (hits && hits.length) return fromBookRows(hits, query);
  }

  return null;
}
