/* Static configuration: providers, defaults, and small offline delights. */

export const PROVIDERS = [
  {
    id: "openai",
    name: "OpenAI",
    note: "GPT-6 Luna",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-6-luna",
    visionModel: "gpt-6-luna",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    note: "V4 Flash · 文本",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-flash",
    visionModel: "",
  },
  {
    id: "dashscope",
    name: "阿里百炼",
    note: "通义千问 / VL",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen3.7-flash",
    visionModel: "qwen3.7-flash",
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    note: "GLM-5.3 系列",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-5.3-flash",
    visionModel: "glm-5.3-flash",
  },
  {
    id: "moonshot",
    name: "Kimi / 月之暗面",
    note: "K3 系列 · 多模态",
    baseUrl: "https://api.moonshot.cn/v1",
    model: "kimi-k3",
    visionModel: "kimi-k3",
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    note: "多模型聚合",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "deepseek-ai/DeepSeek-V4-Flash",
    visionModel: "Qwen/Qwen3.5-35B-A3B",
  },
  {
    id: "custom",
    name: "自定义",
    note: "OpenAI 兼容接口",
    baseUrl: "",
    model: "",
    visionModel: "",
  },
];

export const DEFAULT_SETTINGS = {
  provider: "openai",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-6-luna",
  visionModel: "gpt-6-luna",
  temperature: 0.3,
};

export const SKINS = [
  { id: "paper", name: "宣纸", en: "PAPER", note: "暖白 · 柿红" },
  { id: "mist", name: "月白", en: "MIST", note: "雾蓝 · 青灰" },
  { id: "celadon", name: "青瓷", en: "CELADON", note: "豆青 · 松绿" },
  { id: "blush", name: "暮粉", en: "BLUSH", note: "藕粉 · 陶红" },
  { id: "dragon", name: "龙族", en: "DRAGON", note: "夜幕 · 金赤" },
  { id: "dsh", name: "深序", en: "DSH", note: "中性 · 蓝调" },
];

export const DEFAULT_PREFS = {
  theme: "dark",
  skin: "dsh",
  dailyWords: 20,
  dailyMistakes: 5,
  name: "",
};

export const SUBJECTS = ["数学", "语文", "英语", "物理", "化学", "生物", "历史", "地理", "政治", "其他"];

export const SAMPLE_QUERIES = ["ephemeral", "take it for granted", "as if 的虚拟语气"];
