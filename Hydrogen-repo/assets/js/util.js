/* Shared helpers: dates, strings, images, speech, files. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function debounce(fn, wait = 240) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function dayKey(date = new Date()) {
  const d = new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function dayDiff(a, b) {
  return Math.round((startOfDay(a) - startOfDay(b)) / 86400000);
}

export function formatDate(ts, withYear = false) {
  if (!ts) return "—";
  const d = new Date(ts);
  const base = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return withYear ? `${d.getFullYear()} 年 ${base}` : base;
}

export function formatShortDate(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function formatTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function relativeDay(ts) {
  if (!ts) return "—";
  const diff = dayDiff(ts, new Date());
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff === -1) return "昨天";
  if (diff < 0) return `${Math.abs(diff)} 天前`;
  if (diff <= 7) return `${diff} 天后`;
  return formatShortDate(ts);
}

export function dueLabel(ts) {
  if (!ts) return "随时";
  const diff = dayDiff(ts, new Date());
  if (ts <= Date.now() && diff <= 0) return "现在复习";
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff < 0) return `逾期 ${Math.abs(diff)} 天`;
  if (diff <= 30) return `${diff} 天后`;
  return formatShortDate(ts);
}

export function isOverdue(ts) {
  return !!ts && ts <= Date.now();
}

export function relativeTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60e3) return "刚刚";
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)} 分钟前`;
  if (diff < 86400e3) return `${Math.floor(diff / 3600e3)} 小时前`;
  if (diff < 7 * 86400e3) return `${Math.floor(diff / 86400e3)} 天前`;
  return formatShortDate(ts);
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 13) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

export function dateLine() {
  const d = new Date();
  const week = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][d.getDay()];
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`;
}

export function truncate(text, n = 68) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function splitList(value) {
  if (Array.isArray(value)) return [...new Set(value.map((v) => String(v).trim()).filter(Boolean))];
  return [...new Set(String(value || "").split(/[,，、;；\n]/).map((v) => v.trim()).filter(Boolean))];
}

export function parseJSONLoose(text) {
  if (typeof text !== "string") return text;
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) raw = fence[1].trim();
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) raw = raw.slice(first, last + 1);
  return JSON.parse(raw);
}

export function formatBytes(bytes) {
  if (!bytes) return "0 MB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export const SUBJECT_COLORS = {
  数学: "#bf5b3b",
  语文: "#6b7d4f",
  英语: "#4d6480",
  物理: "#7a5a8e",
  化学: "#3f7a72",
  生物: "#6f8a45",
  历史: "#9a6b3f",
  地理: "#4f7d6b",
  政治: "#8a5a52",
  其他: "#7d7464",
};

export function subjectColor(subject) {
  return SUBJECT_COLORS[subject] || SUBJECT_COLORS["其他"];
}

export const SUBJECTS = Object.keys(SUBJECT_COLORS);

export const STATUS_LABELS = {
  new: "待复习",
  reviewing: "复习中",
  mastered: "已掌握",
};

export const WORD_STATUS_LABELS = {
  new: "新词",
  learning: "学习中",
  review: "复习中",
  mastered: "已掌握",
};

export function difficultyLabel(n) {
  return ["", "入门", "基础", "中等", "进阶", "挑战"][clamp(Number(n) || 3, 1, 5)];
}

/* --------------------------------------------------------------- image tools */

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("图片处理失败"))), type, quality);
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法读取这张图片，换一张试试"));
    };
    img.src = url;
  });
}

export async function compressImage(file, { max = 1800, thumbMax = 560, quality = 0.86 } = {}) {
  if (!file || !file.type?.startsWith("image/")) throw new Error("请选择图片文件");
  let source;
  let width;
  let height;
  try {
    source = await createImageBitmap(file);
    width = source.width;
    height = source.height;
  } catch {
    source = await loadImageElement(file);
    width = source.naturalWidth;
    height = source.naturalHeight;
  }
  const scale = Math.min(1, max / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fbf8f1";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);

  const thumbScale = Math.min(1, thumbMax / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * thumbScale));
  const th = Math.max(1, Math.round(h * thumbScale));
  const tCanvas = document.createElement("canvas");
  tCanvas.width = tw;
  tCanvas.height = th;
  const tCtx = tCanvas.getContext("2d");
  tCtx.fillStyle = "#fbf8f1";
  tCtx.fillRect(0, 0, tw, th);
  tCtx.imageSmoothingQuality = "high";
  tCtx.drawImage(canvas, 0, 0, tw, th);

  const [blob, thumb] = await Promise.all([
    canvasToBlob(canvas, "image/jpeg", quality),
    canvasToBlob(tCanvas, "image/jpeg", 0.82),
  ]);
  if (source.close) source.close();
  return { blob, thumb, width: w, height: h, thumbWidth: tw, thumbHeight: th };
}

export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function dataURLToBlob(dataUrl) {
  const [head, body] = dataUrl.split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "application/octet-stream";
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function downloadFile(filename, content, type = "application/json") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/* -------------------------------------------------------------------- speech */

let voicesCache = null;
function voices() {
  if (!voicesCache) voicesCache = window.speechSynthesis?.getVoices?.() || [];
  return voicesCache;
}
if (typeof window !== "undefined" && window.speechSynthesis) {
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    voicesCache = window.speechSynthesis.getVoices();
  });
}

export function speak(text, lang) {
  if (!window.speechSynthesis) return false;
  const clean = String(text || "").trim();
  if (!clean) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  const isChinese = /[\u3400-\u9fff]/.test(clean);
  utter.lang = lang || (isChinese ? "zh-CN" : "en-US");
  utter.rate = isChinese ? 0.95 : 0.86;
  const match = voices().find((v) => v.lang?.startsWith(utter.lang));
  if (match) utter.voice = match;
  window.speechSynthesis.speak(utter);
  return true;
}

/* ---------------------------------------------------------------- svg helpers */

export function icon(name, cls = "") {
  return `<svg class="ico ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function emptyArt(kind = "book") {
  if (kind === "cards") {
    return `<svg class="empty-art" viewBox="0 0 160 120" fill="none" aria-hidden="true">
      <rect x="30" y="26" width="78" height="72" rx="7" stroke="currentColor" stroke-width="1.2" transform="rotate(-7 69 62)"/>
      <rect x="49" y="30" width="78" height="72" rx="7" fill="var(--surface)" stroke="currentColor" stroke-width="1.2" transform="rotate(3 88 66)"/>
      <path d="M63 53h45M63 63h34M63 73h40" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".55"/>
      <circle cx="123" cy="34" r="10" fill="var(--accent-soft)"/>
      <path d="M119 34h8M123 30v8" stroke="var(--accent)" stroke-width="1.2" stroke-linecap="round"/>
    </svg>`;
  }
  if (kind === "search") {
    return `<svg class="empty-art" viewBox="0 0 160 120" fill="none" aria-hidden="true">
      <circle cx="70" cy="55" r="30" stroke="currentColor" stroke-width="1.3"/>
      <path d="M92 77l20 20" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M52 55h36M70 37v36" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".4"/>
      <path d="M40 27c8-6 18-9 29-9" stroke="var(--accent)" stroke-width="1.2" stroke-linecap="round" opacity=".6"/>
      <circle cx="120" cy="32" r="3" fill="var(--accent)" opacity=".5"/>
      <circle cx="32" cy="80" r="2" fill="currentColor" opacity=".35"/>
    </svg>`;
  }
  return `<svg class="empty-art" viewBox="0 0 160 120" fill="none" aria-hidden="true">
    <path d="M34 25h66a8 8 0 0 1 8 8v66H42a8 8 0 0 1-8-8z" fill="var(--surface)" stroke="currentColor" stroke-width="1.3"/>
    <path d="M108 33h18v58a8 8 0 0 1-8 8h-10" stroke="currentColor" stroke-width="1.2"/>
    <path d="M48 43h40M48 54h32M48 65h36M48 76h24" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".5"/>
    <path d="M118 33v20l-5-3-5 3V33" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.1" stroke-linejoin="round"/>
    <circle cx="39" cy="91" r="2" fill="var(--accent)" opacity=".5"/>
    <path d="M24 41h-8M20 37v8" stroke="var(--accent)" stroke-width="1.1" stroke-linecap="round" opacity=".45"/>
  </svg>`;
}
