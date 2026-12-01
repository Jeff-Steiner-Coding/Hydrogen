/* 收录 / 编辑错题 · photo upload, AI structuring, and the form. */

import {
  deleteImage,
  getImage,
  imageBlob,
  saveImageFile,
} from "../db.js";
import { apiReady, classifyMistake } from "../api.js";
import {
  getMistake,
  listMistakes,
  loadSettings,
  saveMistake,
} from "../store.js";
import { pageHead, toast } from "../ui.js";
import {
  blobToDataURL,
  compressImage,
  difficultyLabel,
  esc,
  icon,
  splitList,
  SUBJECTS,
} from "../util.js";

export async function render(root, params = []) {
  const editing = params[1] === "edit";
  const existing = editing ? await getMistake(params[0]) : null;
  if (editing && !existing) {
    root.innerHTML = `<div class="empty"><h3>找不到这道题</h3><p>它可能已经被删除。</p><div class="actions"><a class="btn btn-soft" href="#/mistakes">${icon("arrow-left")}返回错题本</a></div></div>`;
    return;
  }

  const settings = await loadSettings();
  const ready = apiReady(settings);
  const data = existing || {
    subject: "数学",
    title: "",
    question: "",
    answer: "",
    analysis: "",
    knowledgePoints: [],
    tags: [],
    difficulty: 3,
    note: "",
    images: [],
  };

  let items = [];
  for (const id of data.images || []) {
    const rec = await getImage(id);
    if (!rec) continue;
    items.push({
      kind: "existing",
      id,
      name: rec.name || "错题图片",
      preview: URL.createObjectURL(imageBlob(rec, true)),
    });
  }
  let difficulty = data.difficulty || 3;
  let originalIds = items.map((i) => i.id);
  let busy = false;

  root.innerHTML = `
    <a class="detail-back" href="${editing ? `#/mistakes/${existing.id}` : "#/mistakes"}">${icon("arrow-left")}${editing ? "返回详情" : "返回错题本"}</a>
    ${pageHead({
      eyebrow: editing ? "EDIT PAGE" : "NEW PAGE",
      title: editing ? "编辑这道题" : "收录一道错题",
      sub: editing ? "改一改题干、答案或标签，保存后复习安排不会丢。" : "拍照、粘贴题目，或者直接手写。AI 只在你点下按钮时工作。",
    })}

    <form id="mistake-form">
      <div class="form-layout">
        <div class="form-stack" style="grid-template-columns:1fr;align-content:start">
          <div>
            <div class="upload-zone" id="upload-zone">
              ${icon("upload-cloud")}
              <strong>拖入图片，或点这里选择</strong>
              <span>手机拍的作业、试卷、板书都行<br>图片只在本机压缩与保存</span>
              <input type="file" id="image-input" accept="image/*" multiple />
            </div>
            <div class="upload-previews" id="upload-previews"></div>
          </div>

          <div class="ai-panel">
            <div class="ai-title">${icon("sparkle")}让 AI 替你先整理</div>
            <p>识别图片里的题目，自动分学科、写解析、打标签。识别结果可以直接改。</p>
            ${ready
              ? `<button class="btn btn-accent btn-sm" type="button" id="ai-fill">${icon("sparkle")}识别并填写</button>`
              : `<div class="notice" style="margin-top:8px">${icon("alert")}<span>还没接入 API。先到<a href="#/settings">设置</a>里填一个密钥，AI 识别就能用了；不接也能手动录入。</span></div>`}
            <div class="ai-steps" id="ai-steps">
              <div data-step="0">压缩图片</div>
              <div data-step="1">读取题目文字</div>
              <div data-step="2">分学科、写解析</div>
            </div>
          </div>
        </div>

        <div class="form-stack">
          <div class="field">
            <label for="f-subject">学科</label>
            <select class="select" id="f-subject" name="subject" style="width:100%;height:38px">
              ${SUBJECTS.map((s) => `<option value="${esc(s)}" ${data.subject === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>难度</label>
            <div class="difficulty" id="difficulty">
              ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${difficulty === n ? "on" : ""}" data-diff="${n}" title="${difficultyLabel(n)}">${n}</button>`).join("")}
            </div>
          </div>
          <div class="field full">
            <label for="f-title">标题 <span class="hint">一句话概括这道题</span></label>
            <input class="input" id="f-title" name="title" value="${esc(data.title || "")}" placeholder="例如：二次函数与直线的交点个数" maxlength="120" />
          </div>
          <div class="field full">
            <label for="f-question">题干 <span class="hint">可以直接粘贴原题</span></label>
            <textarea class="textarea" id="f-question" name="question" rows="5" placeholder="把题目写在这里，或让 AI 从图片里读出来…">${esc(data.question || "")}</textarea>
          </div>
          <div class="field full">
            <label for="f-answer">答案</label>
            <textarea class="textarea" id="f-answer" name="answer" rows="3" placeholder="正确答案是什么？">${esc(data.answer || "")}</textarea>
          </div>
          <div class="field full">
            <label for="f-analysis">解析 <span class="hint">为什么错，下次怎么想</span></label>
            <textarea class="textarea" id="f-analysis" name="analysis" rows="4" placeholder="写清楚关键一步，复习时会更有用。">${esc(data.analysis || "")}</textarea>
          </div>
          <div class="field">
            <label for="f-kp">知识点 <span class="hint">逗号分隔</span></label>
            <input class="input" id="f-kp" name="knowledgePoints" value="${esc((data.knowledgePoints || []).join("，"))}" placeholder="二次函数，判别式" />
          </div>
          <div class="field">
            <label for="f-tags">标签 <span class="hint">可选</span></label>
            <input class="input" id="f-tags" name="tags" value="${esc((data.tags || []).join("，"))}" placeholder="月考，易错" />
          </div>
          <div class="field full">
            <label for="f-note">我的批注 <span class="hint">可选，只给自己看</span></label>
            <textarea class="textarea" id="f-note" name="note" rows="2" placeholder="当时为什么会错？">${esc(data.note || "")}</textarea>
          </div>
        </div>
      </div>

      <div class="form-actions">
        <span class="note">${icon("check")}保存后只写入这台电脑的浏览器</span>
        <div style="display:flex;gap:8px">
          <a class="btn btn-ghost" href="${editing ? `#/mistakes/${existing.id}` : "#/mistakes"}">取消</a>
          <button class="btn btn-accent" type="submit" id="save-btn">${icon("check")}${editing ? "保存修改" : "存进错题本"}</button>
        </div>
      </div>
    </form>
  `;

  const previews = root.querySelector("#upload-previews");
  const steps = root.querySelector("#ai-steps");
  const aiBtn = root.querySelector("#ai-fill");

  function renderPreviews() {
    previews.innerHTML = items.map((it, i) => `
      <div class="upload-thumb">
        <img src="${it.preview}" alt="${esc(it.name)}" />
        <button type="button" data-remove="${i}" aria-label="移除图片">${icon("x")}</button>
      </div>
    `).join("");
  }
  renderPreviews();

  previews.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove]");
    if (!btn) return;
    const [removed] = items.splice(Number(btn.dataset.remove), 1);
    if (removed?.preview?.startsWith("blob:")) URL.revokeObjectURL(removed.preview);
    renderPreviews();
  });

  const input = root.querySelector("#image-input");
  input.addEventListener("change", async () => {
    await addFiles([...input.files]);
    input.value = "";
  });
  const zone = root.querySelector("#upload-zone");
  ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => {
    e.preventDefault();
    zone.classList.add("dragging");
  }));
  ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => {
    e.preventDefault();
    zone.classList.remove("dragging");
  }));
  zone.addEventListener("drop", async (e) => {
    const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
    await addFiles(files);
  });

  async function addFiles(files) {
    for (const file of files.slice(0, 6 - items.length)) {
      try {
        const compressed = await compressImage(file);
        items.push({
          kind: "new",
          blob: compressed.blob,
          thumb: compressed.thumb,
          name: file.name || "错题图片",
          preview: URL.createObjectURL(compressed.thumb || compressed.blob),
        });
      } catch {
        toast(`无法读取 ${file.name}`, { type: "error" });
      }
    }
    if (files.length + items.length > 6) toast("最多保存 6 张图片", { type: "info" });
    renderPreviews();
  }

  root.querySelector("#difficulty").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-diff]");
    if (!btn) return;
    difficulty = Number(btn.dataset.diff);
    root.querySelectorAll("#difficulty button").forEach((b) => b.classList.toggle("on", b === btn));
  });

  if (aiBtn) {
    aiBtn.addEventListener("click", async () => {
      if (busy) return;
      const question = root.querySelector("#f-question").value.trim();
      if (!items.length && !question) {
        toast("先放一张图片，或写一点题干", { type: "info" });
        return;
      }
      busy = true;
      aiBtn.classList.add("loading");
      aiBtn.disabled = true;
      steps.classList.add("show");
      let active = 0;
      const tick = setInterval(() => {
        steps.querySelectorAll("div").forEach((el, i) => el.classList.toggle("on", i <= active));
        active = Math.min(2, active + 1);
      }, 1100);
      try {
        const images = [];
        for (const it of items) {
          let blob = it.blob;
          if (!blob && it.kind === "existing") {
            const rec = await getImage(it.id);
            blob = rec?.blob;
          }
          if (blob) images.push(await blobToDataURL(blob));
        }
        const result = await classifyMistake({ settings, text: question, images });
        const form = root.querySelector("#mistake-form");
        const fill = (name, value) => {
          const el = form.elements[name];
          if (el && value) el.value = value;
        };
        fill("title", result.title);
        fill("question", result.question);
        fill("answer", result.answer);
        fill("analysis", result.analysis);
        fill("knowledgePoints", (result.knowledgePoints || []).join("，"));
        fill("tags", (result.tags || []).join("，"));
        if (result.subject && SUBJECTS.includes(result.subject)) {
          form.elements.subject.value = result.subject;
        }
        if (result.difficulty) {
          difficulty = Math.min(5, Math.max(1, Number(result.difficulty) || 3));
          root.querySelectorAll("#difficulty button").forEach((b) => b.classList.toggle("on", Number(b.dataset.diff) === difficulty));
        }
        if (result.notes) toast(result.notes, { type: "info", title: "AI 备注" });
        toast("题目已整理，检查一下再保存", { title: "识别完成" });
      } catch (err) {
        toast(err.message || "识别失败了", { type: "error", title: "AI 识别失败" });
      } finally {
        clearInterval(tick);
        steps.querySelectorAll("div").forEach((el) => el.classList.add("on"));
        busy = false;
        aiBtn.classList.remove("loading");
        aiBtn.disabled = false;
      }
    });
  }

  root.querySelector("#mistake-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = root.querySelector("#save-btn");
    const question = form.elements.question.value.trim();
    if (!question && !items.length) {
      toast("至少写一点题干，或者放一张图片", { type: "info" });
      form.elements.question.focus();
      return;
    }
    btn.classList.add("loading");
    try {
      const imageIds = [];
      for (const it of items) {
        if (it.kind === "existing") {
          imageIds.push(it.id);
        } else {
          const rec = await saveImageFile(new File([it.blob], it.name, { type: it.blob.type || "image/jpeg" }), it.name);
          imageIds.push(rec.id);
        }
      }
      const kept = new Set(imageIds);
      const removed = originalIds.filter((id) => !kept.has(id));
      if (removed.length) {
        const others = (await listMistakes()).filter((m) => m.id !== existing?.id);
        const used = new Set(others.flatMap((m) => m.images || []));
        for (const id of removed) {
          if (!used.has(id)) await deleteImage(id);
        }
      }
      const saved = await saveMistake({
        ...(existing || {}),
        subject: form.elements.subject.value,
        title: form.elements.title.value.trim(),
        question,
        answer: form.elements.answer.value.trim(),
        analysis: form.elements.analysis.value.trim(),
        knowledgePoints: splitList(form.elements.knowledgePoints.value),
        tags: splitList(form.elements.tags.value),
        note: form.elements.note.value.trim(),
        difficulty,
        images: imageIds,
        source: existing?.source || "manual",
      });
      toast(editing ? "修改已保存" : "已存进错题本", { type: "success" });
      location.hash = `#/mistakes/${saved.id}`;
    } catch (err) {
      toast(err.message || "保存失败，请重试", { type: "error" });
    } finally {
      btn.classList.remove("loading");
    }
  });
}
