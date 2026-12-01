/* Small UI kit: modals, toasts, confirmations, lightbox, page fragments. */

import { $, esc, icon, subjectColor } from "./util.js";

const overlayRoot = () => document.getElementById("overlay-root");
let lockCount = 0;

function lockScroll() {
  lockCount += 1;
  document.body.style.overflow = "hidden";
}
function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (!lockCount) document.body.style.overflow = "";
}

/* -------------------------------------------------------------------- toast */

export function toast(message, { type = "success", title = "", duration = 3400 } = {}) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const name = type === "error" ? "alert" : type === "info" ? "book-open" : "check-circle";
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `
    ${icon(name)}
    <div class="body">${title ? `<b>${esc(title)}</b>` : ""}<span>${esc(message)}</span></div>
  `;
  root.appendChild(el);
  const remove = () => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 260);
  };
  const timer = setTimeout(remove, duration);
  el.addEventListener("click", () => {
    clearTimeout(timer);
    remove();
  });
}

/* -------------------------------------------------------------------- modal */

export function openModal({
  title = "",
  subtitle = "",
  body = "",
  footer = "",
  size = "",
  className = "",
  closeOnBackdrop = true,
  onMount = null,
  onClose = null,
} = {}) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <section class="modal ${size} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title || "对话框")}">
      <header class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ""}
        </div>
        <button class="icon-btn" type="button" data-close aria-label="关闭">${icon("x")}</button>
      </header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ""}
    </section>
  `;
  const modal = backdrop.querySelector(".modal");
  const bodyEl = backdrop.querySelector(".modal-body");
  const footEl = backdrop.querySelector(".modal-foot");
  overlayRoot().appendChild(backdrop);
  lockScroll();

  const previouslyFocused = document.activeElement;
  let closed = false;

  function close(result) {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey);
    unlockScroll();
    backdrop.style.animation = "fade 0.16s reverse";
    setTimeout(() => backdrop.remove(), 130);
    if (previouslyFocused?.focus) previouslyFocused.focus();
    onClose?.(result);
  }

  function onKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const focusables = Array.from(
      modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  backdrop.addEventListener("click", (e) => {
    if (closeOnBackdrop && e.target === backdrop) close();
  });
  backdrop.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => close()));
  document.addEventListener("keydown", onKey);

  onMount?.(bodyEl, footEl, close, modal);
  setTimeout(() => {
    const target = modal.querySelector("[autofocus], input:not([type=file]), textarea, select, button.btn-primary");
    target?.focus?.();
  }, 80);

  return { close, modal, body: bodyEl, footer: footEl, backdrop };
}

export function confirmDialog({
  title = "确认操作",
  message = "",
  confirmText = "确定",
  cancelText = "取消",
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    let decided = false;
    const { close } = openModal({
      title,
      size: "narrow",
      body: `<p class="prose-note" style="font-size:12px;line-height:1.8">${message}</p>`,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>${esc(cancelText)}</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" type="button" data-confirm>${esc(confirmText)}</button>
      `,
      onMount(body, foot, closeModal) {
        foot.querySelector("[data-confirm]").addEventListener("click", () => {
          decided = true;
          closeModal();
          resolve(true);
        });
        foot.querySelector("[data-cancel]").addEventListener("click", () => closeModal());
      },
      onClose() {
        if (!decided) resolve(false);
      },
    });
    close;
  });
}

/* ----------------------------------------------------------------- lightbox */

export function openLightbox(url) {
  if (!url) return;
  const el = document.createElement("div");
  el.className = "lightbox";
  el.innerHTML = `<img src="${url}" alt="错题原图" /><button class="icon-btn close" type="button" aria-label="关闭">${icon("x")}</button>`;
  document.body.appendChild(el);
  lockScroll();
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  function close() {
    document.removeEventListener("keydown", onKey);
    unlockScroll();
    el.remove();
  }
  el.addEventListener("click", (e) => {
    if (e.target === el || e.target.closest(".close")) close();
  });
  document.addEventListener("keydown", onKey);
}

/* -------------------------------------------------------------- fragments */

export function pageHead({ eyebrow = "", title = "", sub = "", actions = "" }) {
  return `
    <header class="page-head">
      <div>
        ${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ""}
        <h1>${title}</h1>
        ${sub ? `<p class="sub">${sub}</p>` : ""}
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </header>
  `;
}

export function emptyState({ kind = "book", title = "这里还是空的", text = "", actions = "", small = false }) {
  return `
    <div class="empty ${small ? "small" : ""}">
      ${emptyArtMarkup(kind)}
      <h3>${esc(title)}</h3>
      ${text ? `<p>${text}</p>` : ""}
      ${actions ? `<div class="actions">${actions}</div>` : ""}
    </div>
  `;
}

function emptyArtMarkup(kind) {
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

export function subjectStyle(subject) {
  return `--subj:${subjectColor(subject)}`;
}

export function closeAllModals() {
  document.querySelectorAll(".modal-backdrop").forEach((el) => el.remove());
  lockCount = 0;
  document.body.style.overflow = "";
}
