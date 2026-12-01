/* AI conversation as a normal page, not an overlay. */

import { mountHomeChat } from "./home-chat.js";
import { icon } from "../util.js";

let detach = null;

export async function render(root) {
  root.innerHTML = `
    <div class="page-head chat-page-head">
      <div>
        <h1>把卡住的地方，说出来。</h1>
        <p class="sub">题目、句子、思路卡点，都可以直接说。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost btn-sm chat-web" type="button" data-chat-web aria-pressed="true" title="联网搜索">${icon("search")}联网</button>
        <button class="btn btn-ghost btn-sm" type="button" data-chat-clear>${icon("trash")}清空对话</button>
      </div>
    </div>
    <section class="card chat-card chat-card--page" id="home-chat"></section>`;

  detach = await mountHomeChat(root, { page: true });
}

export function cleanup() {
  detach?.();
  detach = null;
}
