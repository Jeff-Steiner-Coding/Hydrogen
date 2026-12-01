/* Bundled, offline wordbooks. Data lives in /assets/data/wordbooks/*.json. */

export const WORDBOOKS = [
  {
    id: "gaokao",
    name: "高考新课标",
    short: "高考",
    en: "GAOKAO",
    count: 3854,
    note: "高中课标 3500 词表，覆盖阅读、完形与写作的高频词。",
    color: "#5d785f",
    soft: "#e9f0e6",
  },
  {
    id: "cet4",
    name: "大学英语四级",
    short: "四级",
    en: "CET-4",
    count: 2605,
    note: "四级核心词汇，听力与阅读的基础底盘。",
    color: "#4f6b8f",
    soft: "#e8eef6",
  },
  {
    id: "cet6",
    name: "大学英语六级",
    short: "六级",
    en: "CET-6",
    count: 2342,
    note: "六级核心词汇，进阶阅读、写作与翻译。",
    color: "#6b5c86",
    soft: "#efeaf5",
  },
  {
    id: "toefl",
    name: "托福核心",
    short: "托福",
    en: "TOEFL",
    count: 3550,
    note: "张红岩托福核心词汇，学术阅读与听力的高频词。",
    color: "#a76743",
    soft: "#f6e9df",
  },
  {
    id: "general",
    name: "综合词库",
    short: "综合",
    en: "COCA",
    count: 17629,
    note: "COCA 两万高频词中可用的 17,629 个词条，补足课标之外的常用词。",
    color: "#6f6a5e",
    soft: "#f0ece2",
  },
];

const cache = new Map();

export function bookById(id) {
  return WORDBOOKS.find((b) => b.id === id) || null;
}

export async function loadWordbook(id) {
  const book = bookById(id);
  if (!book) throw new Error("没有这本词库");
  if (cache.has(id)) return cache.get(id);
  const url = new URL(`../data/wordbooks/${book.id}.json`, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`词库文件读取失败（${res.status}）`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("词库格式不正确");
  cache.set(id, rows);
  return rows;
}
