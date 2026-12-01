/* First-run lookup history. Example mistakes and words are not seeded. */

import { count, getAll, getSetting, setSetting } from "./db.js";
import { deleteMistake, saveLookup } from "./store.js";


/* Remove notebook mistakes that older builds seeded on first run. */
export async function removeDemoMistakes() {
  if (await getSetting("demoMistakesCleared", false)) return 0;
  const rows = (await getAll("mistakes")).filter((item) => item.source === "demo");
  for (const item of rows) await deleteMistake(item.id);
  await setSetting("demoMistakesCleared", true);
  return rows.length;
}

export async function seedDemo() {
  if (await getSetting("demoSeeded", false)) return false;
  if (await count("lookups") > 0) {
    await setSetting("demoSeeded", true);
    return false;
  }

  const now = Date.now();

  await saveLookup({
    query: "ephemeral",
    mode: "word",
    result: {
      kind: "word",
      term: "ephemeral",
      phonetic: "/ɪˈfemərəl/",
      translations: [{ pos: "adj.", meaning: "短暂的；转瞬即逝的" }],
      examples: [
        { en: "Fame in the internet age is often ephemeral.", zh: "互联网时代的名气往往转瞬即逝。" },
        { en: "The beauty of the sunset was ephemeral.", zh: "日落的美是转瞬即逝的。" },
      ],
      phrases: [
        { en: "ephemeral beauty", zh: "短暂的美" },
        { en: "ephemeral pleasure", zh: "短暂的快乐" },
      ],
      synonyms: [
        { term: "fleeting", note: "强调匆匆而过" },
        { term: "transient", note: "更正式，强调停留时间短" },
      ],
      memoryTip: "ephemeral 里有 hemera（一天）——只活一天的美。",
      notes: "常用来形容名声、快乐、潮流等抽象事物。",
      translation: "",
      structure: "",
      chunks: [],
      grammar: [],
      keyWords: [],
      tone: "",
    },
  });

  await saveLookup({
    query: "It was not until I read the letter that I realized the truth.",
    mode: "sentence",
    result: {
      kind: "sentence",
      term: "It was not until I read the letter that I realized the truth.",
      phonetic: "",
      translations: [],
      examples: [],
      phrases: [],
      synonyms: [],
      memoryTip: "",
      notes: "that 在这里不能换成 when；强调句去掉 It was ... that 后仍是完整句子。",
      translation: "直到读完那封信，我才明白真相。",
      structure: "It was not until + 时间状语从句 + that + 主句（正常语序）",
      chunks: [
        { text: "It was not until I read the letter", role: "被强调的时间", note: "not until 引导" },
        { text: "that I realized the truth", role: "主句", note: "that 后不倒装" },
      ],
      grammar: [
        { title: "not until 强调句", detail: "把 not until 部分放到 It was ... that 中间，用来强调“直到……才”。" },
        { title: "与倒装句的区别", detail: "Not until ... 位于句首时，主句要部分倒装：did I realize。" },
      ],
      keyWords: [
        { term: "realize", meaning: "意识到；明白" },
        { term: "truth", meaning: "真相" },
      ],
      tone: "书面叙述，略带文学感。",
    },
  });

  await setSetting("demoSeeded", true);
  return true;
}
