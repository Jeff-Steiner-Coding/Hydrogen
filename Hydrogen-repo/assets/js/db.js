/* Local-first storage. Everything lives in this browser's IndexedDB. */

import { blobToDataURL, compressImage, dataURLToBlob, uid } from "./util.js";

const DB_NAME = "dengxia-db"; // keep legacy name so existing local data survives the rename
const DB_VERSION = 2;
export const STORES = ["settings", "mistakes", "words", "images", "reviews", "lookups", "lexicon"];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
      if (!db.objectStoreNames.contains("mistakes")) {
        const s = db.createObjectStore("mistakes", { keyPath: "id" });
        s.createIndex("createdAt", "createdAt");
        s.createIndex("subject", "subject");
        s.createIndex("status", "status");
      }
      if (!db.objectStoreNames.contains("words")) {
        const s = db.createObjectStore("words", { keyPath: "id" });
        s.createIndex("createdAt", "createdAt");
        s.createIndex("dueAt", "dueAt");
        s.createIndex("status", "status");
      }
      if (!db.objectStoreNames.contains("images")) db.createObjectStore("images", { keyPath: "id" });
      if (!db.objectStoreNames.contains("reviews")) {
        const s = db.createObjectStore("reviews", { keyPath: "id" });
        s.createIndex("at", "at");
        s.createIndex("kind", "kind");
      }
      if (!db.objectStoreNames.contains("lookups")) {
        const s = db.createObjectStore("lookups", { keyPath: "id" });
        s.createIndex("createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains("lexicon")) {
        const s = db.createObjectStore("lexicon", { keyPath: "id" });
        s.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("无法打开本地数据库"));
    request.onblocked = () => reject(new Error("数据库被另一个标签页占用，请关闭其他 Hydrogen 页面"));
  });
  return dbPromise;
}

async function tx(store, mode) {
  const db = await openDB();
  return db.transaction(store, mode).objectStore(store);
}

export async function getAll(store) {
  const s = await tx(store, "readonly");
  return new Promise((resolve, reject) => {
    const req = s.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function get(store, key) {
  const s = await tx(store, "readonly");
  return new Promise((resolve, reject) => {
    const req = s.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function put(store, value) {
  const s = await tx(store, "readwrite");
  return new Promise((resolve, reject) => {
    const req = s.put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function bulkPut(store, values) {
  if (!values.length) return;
  const s = await tx(store, "readwrite");
  return new Promise((resolve, reject) => {
    for (const value of values) s.put(value);
    const done = s.transaction;
    done.oncomplete = () => resolve();
    done.onerror = () => reject(done.error);
  });
}

export async function del(store, key) {
  const s = await tx(store, "readwrite");
  return new Promise((resolve, reject) => {
    const req = s.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearStore(store) {
  const s = await tx(store, "readwrite");
  return new Promise((resolve, reject) => {
    const req = s.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function count(store) {
  const s = await tx(store, "readonly");
  return new Promise((resolve, reject) => {
    const req = s.count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* ------------------------------------------------------------------ settings */

export async function getSetting(key, fallback = null) {
  const row = await get("settings", key);
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  return put("settings", { key, value });
}

/* -------------------------------------------------------------------- images */

const imageURLs = new Map();

async function toBuffer(value) {
  if (!value) return null;
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  if (typeof value.arrayBuffer === "function") return value.arrayBuffer();
  return null;
}

export function imageBlob(record, preferThumb = true) {
  if (!record) return null;
  const data = preferThumb && record.thumb ? record.thumb : record.blob;
  if (!data) return null;
  if (data instanceof Blob) return data;
  const type = (preferThumb && record.thumb ? record.thumbType : record.blobType) || "image/jpeg";
  return new Blob([data], { type });
}

export async function imageDataURL(record, preferThumb = false) {
  const blob = imageBlob(record, preferThumb);
  return blob ? blobToDataURL(blob) : null;
}

export async function saveImageFile(file, name = "") {
  const processed = await compressImage(file);
  const record = await saveImageRecord({
    blob: processed.blob,
    thumb: processed.thumb,
    width: processed.width,
    height: processed.height,
    name: name || file.name || "image",
  });
  return { record, id: record.id };
}

export async function saveImageRecord({ blob, thumb, width, height, name = "image" }) {
  const id = uid("img");
  const record = {
    id,
    blob: await toBuffer(blob),
    thumb: await toBuffer(thumb),
    blobType: blob?.type || "image/jpeg",
    thumbType: thumb?.type || "image/jpeg",
    width,
    height,
    name,
    createdAt: Date.now(),
  };
  await put("images", record);
  return record;
}

export async function getImage(id) {
  return get("images", id);
}

export async function getImageURL(id, preferThumb = true) {
  if (!id) return null;
  const key = `${id}:${preferThumb ? "t" : "f"}`;
  if (imageURLs.has(key)) return imageURLs.get(key);
  const record = await get("images", id);
  if (!record) return null;
  const blob = imageBlob(record, preferThumb);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  imageURLs.set(key, url);
  return url;
}

export async function deleteImage(id) {
  for (const suffix of ["t", "f"]) {
    const key = `${id}:${suffix}`;
    const url = imageURLs.get(key);
    if (url) {
      URL.revokeObjectURL(url);
      imageURLs.delete(key);
    }
  }
  return del("images", id);
}

/* ---------------------------------------------------------------- export/import */

export async function exportAll({ includeKey = false } = {}) {
  const [mistakes, words, reviews, lookups, lexicon, imageRows, settingRows] = await Promise.all([
    getAll("mistakes"),
    getAll("words"),
    getAll("reviews"),
    getAll("lookups"),
    getAll("lexicon"),
    getAll("images"),
    getAll("settings"),
  ]);
  const images = [];
  for (const row of imageRows) {
    images.push({
      id: row.id,
      name: row.name,
      width: row.width,
      height: row.height,
      createdAt: row.createdAt,
      data: await imageDataURL(row, false),
      thumb: row.thumb ? await imageDataURL(row, true) : null,
    });
  }
  const settings = {};
  for (const row of settingRows) {
    if (row.key === "apiKey" || row.key === "settings") {
      const value = { ...(row.value || {}) };
      if (!includeKey) delete value.apiKey;
      settings[row.key] = value;
    } else {
      settings[row.key] = row.value;
    }
  }
  return {
    app: "hydrogen",
    schema: 2,
    version: "1.0.0",
    exportedAt: new Date().toISOString(),
    settings,
    mistakes,
    words,
    reviews,
    lookups,
    lexicon,
    images,
  };
}

export async function importAll(payload, { merge = true } = {}) {
  if (!payload || !["hydrogen", "dengxia"].includes(payload.app) || !Array.isArray(payload.mistakes) || !Array.isArray(payload.words)) {
    throw new Error("这不是一份有效的 Hydrogen 备份文件");
  }
  if (!merge) {
    for (const store of ["mistakes", "words", "images", "reviews", "lookups", "lexicon"]) await clearStore(store);
  }
  const existing = new Set();
  for (const store of ["mistakes", "words", "images", "reviews", "lookups", "lexicon"]) {
    if (merge) {
      const rows = await getAll(store);
      for (const row of rows) existing.add(`${store}:${row.id}`);
    }
  }
  const skip = (store, id) => merge && existing.has(`${store}:${id}`);

  const images = [];
  for (const img of payload.images || []) {
    if (!img?.id || !img.data || skip("images", img.id)) continue;
    const blob = dataURLToBlob(img.data);
    const thumb = img.thumb ? dataURLToBlob(img.thumb) : null;
    images.push({
      id: img.id,
      blob: await toBuffer(blob),
      thumb: await toBuffer(thumb),
      blobType: blob.type || "image/jpeg",
      thumbType: thumb?.type || "image/jpeg",
      width: img.width,
      height: img.height,
      name: img.name || "image",
      createdAt: img.createdAt || Date.now(),
    });
  }
  await bulkPut("images", images);

  await bulkPut("mistakes", (payload.mistakes || []).filter((m) => m?.id && !skip("mistakes", m.id)));
  await bulkPut("words", (payload.words || []).filter((w) => w?.id && !skip("words", w.id)));
  await bulkPut("reviews", (payload.reviews || []).filter((r) => r?.id && !skip("reviews", r.id)));
  await bulkPut("lookups", (payload.lookups || []).filter((r) => r?.id && !skip("lookups", r.id)));
  await bulkPut("lexicon", (payload.lexicon || []).filter((r) => r?.id && !skip("lexicon", r.id)));

  if (payload.settings && typeof payload.settings === "object") {
    for (const [key, value] of Object.entries(payload.settings)) {
      if (key === "apiKey") continue;
      if (merge && (await getSetting(key, null)) !== null) continue;
      await setSetting(key, value);
    }
  }
  return {
    images: images.length,
    mistakes: (payload.mistakes || []).length,
    words: (payload.words || []).length,
    lexicon: (payload.lexicon || []).length,
  };
}

export async function clearLearningData() {
  for (const store of ["mistakes", "words", "images", "reviews", "lookups", "lexicon"]) await clearStore(store);
  await del("settings", "beginnerKnowledge");
  await del("settings", "beginnerChat");
  await del("settings", "beginnerReport");
  for (const [key, url] of imageURLs) {
    URL.revokeObjectURL(url);
    imageURLs.delete(key);
  }
}

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0 };
  try {
    return await navigator.storage.estimate();
  } catch {
    return { usage: 0, quota: 0 };
  }
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    return false;
  }
  return false;
}
