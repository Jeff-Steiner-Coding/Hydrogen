/* Local Markdown + a small LaTeX-to-HTML formatter.
   Models often answer with `\(...\)`, `$...$`, fractions and Markdown.
   Everything is escaped first; only this module emits HTML. */

import { esc } from "./util.js";

const MATHBB = {
  R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ",
};
const GREEK = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", omicron: "ο", pi: "π", varpi: "ϖ",
  rho: "ρ", varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ", upsilon: "υ",
  phi: "φ", varphi: "ϕ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};
const SYMBOLS = {
  infty: "∞", neq: "≠", ne: "≠", leq: "≤", le: "≤", geq: "≥", ge: "≥",
  approx: "≈", equiv: "≡", sim: "∼", simeq: "≃", propto: "∝", ll: "≪", gg: "≫",
  times: "×", div: "÷", cdot: "·", pm: "±", mp: "∓", ast: "∗", star: "⋆",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", mapsto: "↦",
  in: "∈", notin: "∉", ni: "∋", subset: "⊂", subseteq: "⊆",
  supset: "⊃", supseteq: "⊇", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅",
  forall: "∀", exists: "∃", nexists: "∄", neg: "¬", land: "∧", lor: "∨",
  sum: "∑", prod: "∏", int: "∫", iint: "∬", oint: "∮", partial: "∂", nabla: "∇",
  angle: "∠", perp: "⊥", parallel: "∥", cong: "≅", therefore: "∴", because: "∵",
  ldots: "…", cdots: "⋯", vdots: "⋮", ddots: "⋱", degree: "°",
  quad: " ", qquad: "  ", " ": " ",
};
const FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "lim", "max", "min",
  "sup", "inf", "det", "gcd", "lcm", "bmod", "mod",
]);

function readGroup(s, i) {
  if (s[i] !== "{") return null;
  let depth = 1;
  let j = i + 1;
  while (j < s.length) {
    if (s[j] === "\\") { j += 2; continue; }
    if (s[j] === "{") depth += 1;
    else if (s[j] === "}") {
      depth -= 1;
      if (!depth) return { body: s.slice(i + 1, j), end: j + 1 };
    }
    j += 1;
  }
  return { body: s.slice(i + 1), end: s.length };
}

function readBracket(s, i) {
  if (s[i] !== "[") return null;
  const end = s.indexOf("]", i + 1);
  if (end < 0) return null;
  return { body: s.slice(i + 1, end), end: end + 1 };
}

function readAtom(s, i) {
  while (s[i] === " ") i += 1;
  if (i >= s.length) return { html: "", end: i };
  if (s[i] === "{") {
    const g = readGroup(s, i);
    return { html: renderMath(g.body), end: g.end };
  }
  if (s[i] === "\\") {
    const m = /^[A-Za-z]+/.exec(s.slice(i + 1));
    if (!m) return { html: esc(s[i + 1] || ""), end: i + 2 };
    const name = m[0];
    if (name === "circ") return { html: "°", end: i + 1 + name.length };
    if (SYMBOLS[name] || GREEK[name]) {
      return { html: SYMBOLS[name] || GREEK[name], end: i + 1 + name.length };
    }
    return { html: esc(name), end: i + 1 + name.length };
  }
  return { html: esc(s[i]), end: i + 1 };
}

function readDelimiter(s, i) {
  while (s[i] === " ") i += 1;
  if (i >= s.length) return { html: "", end: i };
  if (s[i] === "\\") {
    const next = s[i + 1];
    if (next === "{" || next === "}") return { html: esc(next), end: i + 2 };
    if (next === "|") return { html: "‖", end: i + 2 };
    return { html: "", end: i + 2 };
  }
  if (s[i] === ".") return { html: "", end: i + 1 };
  return { html: esc(s[i]), end: i + 1 };
}

export function renderMath(input) {
  const s = String(input || "");
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\") {
      const next = s[i + 1];
      if (!next) { out += "\\"; i += 1; continue; }
      if (next === "\\") { out += "<br>"; i += 2; continue; }
      if (next === " " || next === "," || next === ";" || next === ":") {
        out += " "; i += 2; continue;
      }
      if (next === "!") { i += 2; continue; }
      if ("{}_%$#&".includes(next)) { out += esc(next); i += 2; continue; }
      if (next === "|") { out += "‖"; i += 2; continue; }
      const m = /^[A-Za-z]+/.exec(s.slice(i + 1));
      if (!m) { out += esc(next); i += 2; continue; }
      const name = m[0];
      i += name.length + 1;
      if (s[i] === " ") i += 1;

      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        if (s[i] === "{") {
          const a = readGroup(s, i);
          let j = a.end;
          while (s[j] === " ") j += 1;
          const b = s[j] === "{" ? readGroup(s, j) : null;
          if (b) {
            out += `<span class="rt-frac"><span class="rt-num">${renderMath(a.body)}</span><span class="rt-den">${renderMath(b.body)}</span></span>`;
            i = b.end;
            continue;
          }
        }
        out += "⁄"; continue;
      }
      if (name === "sqrt") {
        let index = "";
        if (s[i] === "[") {
          const b = readBracket(s, i);
          if (b) { index = `<sup>${renderMath(b.body)}</sup>`; i = b.end; }
        }
        while (s[i] === " ") i += 1;
        if (s[i] === "{") {
          const g = readGroup(s, i);
          out += `${index}√<span class="rt-sqrt">${renderMath(g.body)}</span>`;
          i = g.end;
          continue;
        }
        out += `${index}√`; continue;
      }
      if (name === "text" || name === "textrm" || name === "operatorname") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") {
          const g = readGroup(s, i);
          out += `<span class="rt-text">${esc(g.body)}</span>`;
          i = g.end;
          continue;
        }
        out += esc(name); continue;
      }
      if (name === "mathbb") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") {
          const g = readGroup(s, i);
          const body = g.body.trim();
          out += MATHBB[body] || `<span class="rt-text">${esc(body)}</span>`;
          i = g.end;
          continue;
        }
        out += "ℝ"; continue;
      }
      if (name === "mathrm" || name === "mathbf" || name === "mathit" || name === "mathsf") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") {
          const g = readGroup(s, i);
          const body = renderMath(g.body);
          out += name === "mathbf" ? `<strong>${body}</strong>` : `<span class="rt-text">${body}</span>`;
          i = g.end;
          continue;
        }
        continue;
      }
      if (name === "overline" || name === "underline" || name === "bar" || name === "hat" || name === "vec") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") {
          const g = readGroup(s, i);
          out += `<span class="rt-${name}">${renderMath(g.body)}</span>`;
          i = g.end;
          continue;
        }
        continue;
      }
      if (name === "left" || name === "right") {
        const d = readDelimiter(s, i);
        out += d.html; i = d.end; continue;
      }
      if (name === "big" || name === "Big" || name === "bigg" || name === "Bigg" ||
          name === "limits" || name === "nolimits" || name === "displaystyle" ||
          name === "textstyle" || name === "scriptstyle") {
        continue;
      }
      if (name === "not") {
        if (s[i] === "=") { out += "≠"; i += 1; continue; }
        if (s.slice(i, i + 3) === "\\in") { out += "∉"; i += 3; continue; }
        if (s.slice(i, i + 8) === "\\subset") { out += "⊄"; i += 8; continue; }
        out += "¬"; continue;
      }
      if (name === "begin" || name === "end") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") { const g = readGroup(s, i); i = g.end; }
        continue;
      }
      if (name === "color") {
        while (s[i] === " ") i += 1;
        if (s[i] === "{") { const g = readGroup(s, i); i = g.end; }
        continue;
      }
      if (name === "pmod" || name === "mod" || name === "bmod") {
        out += " mod "; continue;
      }
      if (FUNCTIONS.has(name)) { out += esc(name); continue; }
      if (GREEK[name]) { out += GREEK[name]; continue; }
      if (SYMBOLS[name]) { out += SYMBOLS[name]; continue; }
      out += esc(name);
      continue;
    }

    if (ch === "{") {
      const g = readGroup(s, i);
      out += renderMath(g.body);
      i = g.end;
      continue;
    }
    if (ch === "}") { i += 1; continue; }
    if (ch === "^" || ch === "_") {
      const atom = readAtom(s, i + 1);
      const tag = ch === "^" ? "sup" : "sub";
      out += `<${tag}>${atom.html}</${tag}>`;
      i = atom.end;
      continue;
    }
    if (ch === "&") { out += " "; i += 1; continue; }
    if (ch === "~") { out += " "; i += 1; continue; }
    if (ch === "\n") { out += "<br>"; i += 1; continue; }
    out += esc(ch);
    i += 1;
  }
  return out;
}

function inlineFormat(text) {
  let out = text;
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"']+|#[^\s)"']+)\)/g,
    (_, label, url) => {
      const safe = url.replace(/&quot;/g, "%22").replace(/&#39;/g, "%27");
      return `<a href="${safe}" target="_blank" rel="noreferrer">${label}</a>`;
    });
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");
  out = out.replace(/(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/g, "<em>$1</em>");
  return out;
}

export function renderRichText(input) {
  const tokens = [];
  const stash = (html) => {
    const key = `\u0000${tokens.length}\u0000`;
    tokens.push(html);
    return key;
  };
  const tokenLine = (line) => /^\u0000\d+\u0000$/.test(line);
  let s = String(input ?? "").replace(/\r\n?/g, "\n");

  s = s.replace(/```([^\n`]*)\n?([\s\S]*?)```/g, (_, lang, code) =>
    stash(`<pre class="rt-code"${lang ? ` data-lang="${esc(lang.trim())}"` : ""}><code>${esc(code.replace(/\n$/, ""))}</code></pre>`));
  s = s.replace(/`([^`\n]+)`/g, (_, code) => stash(`<code>${esc(code)}</code>`));
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, (_, body) =>
    stash(`<div class="rt-math-block">${renderMath(body)}</div>`));
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_, body) =>
    stash(`<div class="rt-math-block">${renderMath(body)}</div>`));
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_, body) =>
    stash(`<span class="rt-math">${renderMath(body)}</span>`));
  s = s.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_, body) =>
    stash(`<span class="rt-math">${renderMath(body)}</span>`));
  s = esc(s);

  const lines = s.split("\n");
  const html = [];
  let paragraph = [];
  let listType = "";
  let listItems = [];
  let listStart = null;
  let quote = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${paragraph.map(inlineFormat).join("<br>")}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!listItems.length) return;
    const tag = listType === "ol" ? "ol" : "ul";
    const start = tag === "ol" && listStart && listStart !== 1 ? ` start="${listStart}"` : "";
    html.push(`<${tag}${start}>${listItems.map((item) => `<li>${inlineFormat(item)}</li>`).join("")}</${tag}>`);
    listItems = [];
    listType = "";
    listStart = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    html.push(`<blockquote>${quote.map(inlineFormat).join("<br>")}</blockquote>`);
    quote = [];
  };
  const flushAll = () => { flushParagraph(); flushList(); flushQuote(); };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushAll(); continue; }
    if (tokenLine(line)) { flushAll(); html.push(line); continue; }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flushAll();
      const level = Math.min(heading[1].length + 2, 5);
      html.push(`<h${level}>${inlineFormat(heading[2])}</h${level}>`);
      continue;
    }
    if (/^([-*_])\1\1+$/.test(line)) { flushAll(); html.push("<hr>"); continue; }
    if (/^>\s?/.test(line)) {
      flushParagraph(); flushList();
      quote.push(line.replace(/^>\s?/, ""));
      continue;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      flushParagraph(); flushQuote();
      if (listType && listType !== "ul") flushList();
      listType = "ul"; listItems.push(bullet[1]);
      continue;
    }
    const ordered = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (ordered) {
      flushParagraph(); flushQuote();
      if (listType && listType !== "ol") flushList();
      if (!listType) listStart = Number(ordered[1]);
      listType = "ol"; listItems.push(ordered[2]);
      continue;
    }
    flushList(); flushQuote();
    paragraph.push(line);
  }
  flushAll();

  let out = html.join("");
  out = out.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)] || "");
  return out;
}

export function stripCitationMarks(input) {
  return String(input ?? "")
    .replace(/\[\s*\]/g, "")
    .replace(/\[\s*[1-9]\d{0,2}\s*\](?!\()/g, "")
    .replace(/[ \t]+([，。；：！？,\.!?;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function richTextIsEmpty(input) {
  return !String(input ?? "").trim();
}
