# Hydrogen · 本地 AI 学习台 / A Local AI Study Desk

[中文](#zh) · [English](#en)

<a id="zh"></a>

## 中文

一束只留在自己电脑里的光。

**Hydrogen** 是一个本地优先的 AI 学习工具：今日概览、AI 对话、AI 初学者、错题整理、查词句。  

> 首次启动只会写入两条查词记录，不会写入示例错题；旧版本留下的示例错题会在升级后首次打开时自动清理，你自己录入的内容不受影响。
所有笔记、图片和复习进度都保存在浏览器的 IndexedDB 里；API 密钥和模型名保存在项目根目录的 `config.local.json`（仅本机，权限 600）。不需要账号，也不上传到任何自建服务器。  
AI 能力由你自己的 OpenAI 兼容 API 密钥提供。


## 快速开始

> 项目文件夹名为 **Hydrogen**；IndexedDB 数据库仍沿用旧名 `dengxia-db`，用于保留已有本地数据。

需要 **Python 3.9+**，不需要安装 Node.js、数据库或任何第三方 Python 包。

### macOS（推荐：独立窗口）

双击项目里的 **`Hydrogen.app`**。

- 它会在后台启动本地服务，然后打开一个**独立窗口**，不再跳进浏览器。
- 再次双击时，如果服务已经在运行，会直接复用原地址，不会另起一个端口。
- 独立窗口使用 macOS 的 WebKit 存储，和 Safari 的浏览记录/错题数据是分开的；API 配置会从项目根目录的 `config.local.json` 自动读取。
- 想保留旧浏览器里的错题、复习和查词记录：先在旧浏览器「设置 → 导出备份」，再在独立窗口里「设置 → 导入备份」。
- 如果 macOS 提示无法打开，右键 App →「打开」一次即可。
- 想换电脑或移动项目，请把 `Hydrogen.app`、`server.py` 和 `assets/` 放在同一个项目文件夹里；也可以设置环境变量 `HYDROGEN_HOME` 指向项目路径。

### 终端

```bash
cd Hydrogen
python3 server.py --open
```

macOS 仍保留 `start.command` 作为终端启动的备用方式。

Hydrogen 固定使用 `http://127.0.0.1:4173/`。如果这个端口被别的程序占用，程序会明确提示，而不是自动换到 4174、4175——因为浏览器会按“协议 + 域名 + 端口”分别保存学习数据，换端口会让你看起来像丢失了错题和查询记录。API 密钥现在保存在项目文件里，不受端口影响。

学习数据不会随服务停止而消失。API 设置也会写入项目根目录的 `config.local.json`，重启服务或浏览器后仍会保留。

## 从 GitHub 克隆

仓库只包含程序源码、默认可用的空配置示例和截图，**不包含你的 `config.local.json`**，也不会包含任何 API 密钥。

```bash
git clone <你的仓库地址> Hydrogen
cd Hydrogen
open Hydrogen.app          # macOS 独立窗口
# 或者
python3 server.py --open   # 用浏览器打开
```

> 推荐用 GitHub Desktop 或命令行上传/克隆，以保留 `Hydrogen.app` 的可执行权限。通过网页拖拽上传时，可执行位可能丢失；如果下载后 App 无法启动，执行 `chmod +x Hydrogen.app/Contents/MacOS/Hydrogen start.command`。
>
> 当前 `Hydrogen.app` 是 Apple Silicon 构建；Intel Mac 可用 `python3 server.py --open` 运行。

首次保存 API 设置后，程序会在项目根目录生成 `config.local.json`（权限 600）。这个文件已在 `.gitignore` 中，提交前请确认：

```bash
git status --ignored | grep config.local.json
```

不要执行 `git add -f config.local.json`。如果只是想参考格式，可以复制 `config.example.json`，再填入自己的地址、模型和密钥；不要提交填好的版本。

### API 设置保存在哪里

第一次在设置里点「保存设置」时，Hydrogen 会在项目根目录生成：

```text
config.local.json
```

文件按厂商分别保存 API 地址、密钥、文本模型和视觉模型，并记录当前使用哪一家。它有三个限制：

- 权限固定为 `600`（只有当前用户可读写），并已加入 `.gitignore`。
- 明文保存，不会自动加密；不要把项目文件夹或这个文件上传网盘、发给别人或提交到仓库。
- 不参与「导出备份」，也不会被打进分发包。换电脑时需要重新填写密钥。

浏览器的 IndexedDB 里也会缓存一份设置供界面使用；如果 `config.local.json` 里有当前厂商，启动时以文件为准。删掉文件后，下一次在设置里保存会重新生成。

## 功能

### 今日

一页看完今天要做什么：到期错题、今日已复习、已掌握数量、连续学习天数、近七天活动、最近收录和最近查过。

首页不放对话窗口，AI 对话从左侧栏的「AI 对话」进入独立页面。

### AI 对话

- 左侧边栏的「AI 对话」会切换到独立页面，左侧导航和顶部栏一直保留；不是全屏浮层，也没有关闭按钮。
- 可以随时问题目、拆句子，或复盘自己卡住的那一步。
- 支持多轮上下文、快捷提问、复制回复和一键清空；按 Enter 发送，Shift + Enter 换行。
- 回答在后台继续：发完消息切换页面不会中断，回来时还在等待或直接看到结果。
- AI 默认先问你的思路、一次给一步提示，不直接甩完整答案；只聊学习，非学习请求会简短拒绝。
- 默认只显示最终结论；模型返回的思考过程折叠在回答下方，需要时点开「查看思考过程」。
- 生成过程中可以点「停止生成」中断这次请求；当前不是逐字流式输出，停止后不会显示半截回答，可以重新生成。
- 输入框下方的「图片」支持一次最多 3 张图片；图片在本机压缩后随消息存入 IndexedDB，并使用设置里的视觉模型。
- 如果模型只返回思考过程、没有结论，会自动再询问一次最终答案；仍失败会明确报错。
- 智谱模型可以使用右上角「联网」开关（默认开启，偏好记在本机）。它复用当前的智谱 API Key 调用联网搜索，把网页摘要交给模型并在回答下列出来源；正文不显示 `[1]` 这类编号，不会额外要求搜索 API Key。
- 联网搜索只对智谱模型开放；换到其他模型时开关会禁用。关闭后恢复纯模型回答，问题和回答仍只保存在本机。
- 智谱 GLM-5.3 系列强制思考，会自动使用低推理强度；其他推理模型若只返回思考过程，会自动扩大预算重试，仍为空则明确报错而不是把思考当答案。
- 回答中的 Markdown 标题、列表、粗体和 LaTeX 数学公式会在本地渲染；分数、上下标、根号、集合符号等常见写法都能直接看清。
- 对话只写入本机 IndexedDB，刷新或重新打开后仍在。
- 未接入 API 时面板会保留并展示历史，但新消息需要先在设置里接入模型。


### AI 初学者

- 新标签页「AI 初学者」里，AI 叫「小初」，由你来当老师。
- 你讲一段知识，小初用自己的话复述、追问；听懂的内容会整理成一张知识卡，存进右侧知识库。
- 之后你问它问题，它只允许用知识库里的卡片回答；没有学过的内容会直接说“还没学过”，不会偷偷联网补课。
- 卡片可以逐条删除，也可以清空；知识库最多保留 120 个知识点，重复主题会合并更新。
- 点「测评小初」会从最近 4 个知识点里抽题，让它作答，再用本地算法按关键点覆盖、复述完整度、主题匹配和语义相似度打分；**100 分制，75 分才算掌握，100 分要求几乎无遗漏**。
- 测评报告给出掌握度、已掌握/薄弱/没学会的知识点和下一步建议。它是学习反馈，不是正式考试，也不代表模型真实智力。
- 桌面端整页压在一屏内：左侧对话、右侧知识库和报告，报告过长时只在报告卡片内部滚动，页面本身不出现页面滚动条。
- 没有接入 API 时，小初仍能用本地规则接收课程并生成覆盖度报告；接入模型后，讲解和测评更自然。
- 小初的对话、知识库和报告只写入本机 IndexedDB；使用模型时，相关卡片和对话会通过本机代理发给当前服务商。

### 错题本

- 上传作业、试卷、板书照片，或直接粘贴/手写题目。
- 点「识别并填写」，让视觉模型自动分学科、抄题干、写答案与解析、提知识点和标签。
- 图片在本机压缩后存入 IndexedDB；可多图、可预览、可移除。
- 每道题有独立的复习安排：忘了 / 有点难 / 记得 / 很熟，按 SM-2 简化算法安排下一次复习。
- 支持搜索、按学科筛选、按状态和到期时间排序，以及网格/列表两种视图。


### 查词句

- 输入单词、单个字母、短语或整句，自动判断类型。
- **先查本地**：五本内置词库中的词条会直接返回核心释义，不消耗 API，也不需要密钥；会顺手识别 studies、running 这类常见词形变化。
- **字母表也能查**：A–Z 任意单字母会返回字母名称、读音、字母表序号和常见含义（如 A 级、音乐音名、化学元素符号）。
- **整句默认交给 AI**：接入模型后，完整句子直接请求 AI 翻译、结构拆解和语法说明，不再先用本地规则硬译；结果标注「SENTENCE」。
- **本地语法只是兜底**：没有接入 API 时，句子才退回本地规则翻译，并标注「LOCAL · 规则翻译」；覆盖常见时态、否定、疑问、被动、比较、there be、形式主语、祈使及位置/时间状语等。
- 单词和短语仍先查本地；本地未收录的单个词接入模型后会自动 AI 查询，结果标注「AI 查询」。
- 单词结果含音标、释义、例句、搭配、近义词和记忆提示；句子结果含翻译、结构、意群、语法点、关键词和语气。
- 查询历史保存在本机；查词句只负责查，不再提供记忆训练。
- 查询中的请求会继续跑，切换页面再回来仍在；完成后的结果会保留在当前页面状态里。
- 查过的单词可以点「存入词库」，以后会优先从「我的词库」返回，不会再次请求 API。
- 未接入 API 时，本地词条、字母和句子规则翻译仍可查；未收录的单个词会提示先接入模型。


#### 本地词库

查词句自带五本离线词库，只用于查询，不提供记忆训练：

| 词库 | 词数 | 说明 |
| --- | ---: | --- |
| 高考新课标 | 3,854 | 高中课标 3500 词，覆盖阅读、完形与写作 |
| 大学英语四级 | 2,605 | 四级核心词汇 |
| 大学英语六级 | 2,342 | 六级核心词汇 |
| 托福核心 | 3,550 | 张红岩托福核心，学术阅读与听力高频词 |
| 综合词库 | 17,629 | COCA 两万高频词中可用的词条，补足课标之外的常用词 |

词库 JSON 随项目离线存放在 `assets/data/wordbooks/`，查词时按需加载，不会联网下载。

「我的词库」只保存你在查词结果里收藏的词条，保存在浏览器 IndexedDB 中；查询时优先于内置词库。收藏词条会随「导出备份」一起保存。

此外内置 A–Z 26 个字母条目，单字母查询会给出字母名称、音标、序号与常见含义。

词库数据来自 [qwerty-learner](https://github.com/RealKai42/qwerty-learner)（MIT License），托福词表采用其中的张红岩核心词表，综合词库取自其 COCA 两万高频词表。释义仅供本地个人学习使用；如需公开再分发，请先确认词表与释义的授权，或替换为你自己的数据。

### 设置与数据

- 支持 OpenAI、DeepSeek、阿里百炼、智谱 GLM、Kimi / 月之暗面、硅基流动，以及任意 OpenAI 兼容接口。
- 分别填写文本模型和视觉模型；图片识别使用视觉模型。
- 导出 JSON 备份（默认不包含 API 密钥），导入时按 id 合并。

### 外观

在「设置 → 外观」里调一张顺眼的纸：

- 六套主题：**深序**（中性 · 蓝调）、**宣纸**（暖白 · 柿红）、**月白**（雾蓝 · 青灰）、**青瓷**（豆青 · 松绿）、**暮粉**（藕粉 · 陶红）、**龙族**（夜幕 · 金赤）。
- **深序**是新的默认外观：保留 Claude 同款的 Anthropic Sans / Serif 本地字体，配合紧凑侧栏、中性色卡片、留白边界和少量蓝色交互色，参考 DeepSeek Harness 的视觉语言；内容页不铺装饰图，阅读更安静。
- 六套主题共用同一套页面结构（侧栏、页头、卡片、对话与按钮尺寸一致），只更换配色、背景和字体气质；切主题不会再改变布局。
- **龙族**仍保留：以你提供的插画铺满背景与首页主视觉，卡片为半透明暗面，输入框、按钮、图表和标签统一为暗金与赤色；随时可以在设置里换回。
- 每套主题都有浅色和深色两种明暗；背景、卡片、文字、强调色、图表和按钮会一起换。
- 旧版本升级后会在一台电脑上启用一次深序主题；如果换回其他主题，之后不会再自动覆盖。
- 选择即时生效并保存在本机，下次打开仍是上次的纸色；顶栏的月亮按钮仍可快速切换明暗。
- 同一页还能查看存储占用、申请持久化存储，以及导出/导入 JSON 备份。


## 接入模型

1. 打开「设置」。
2. 选择服务商，或选「自定义」。
3. 填写 API 地址、API 密钥、文本模型、视觉模型。
4. 点「测试连接」；成功后保存。

API 地址填到版本根路径即可，例如：

| 服务商 | API 地址 | 文本模型示例 | 视觉模型示例 |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-6-luna` | `gpt-6-luna` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` | 需另配支持图片的模型 |
| 阿里百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3.7-flash` | `qwen3.7-flash` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.3-flash` | `glm-5.3-flash` |
| Kimi | `https://api.moonshot.cn/v1` | `kimi-k3` | `kimi-k3` |
| 硅基流动 | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V4-Flash` | `Qwen/Qwen3.5-35B-A3B` |

> 模型名称会随服务商调整，请以你控制台里的实际模型名为准。  
> 只做文字整理时，视觉模型可以留空，会回退到文本模型。

本地代理会尽量兼容不同服务商：自动去掉误粘贴的 `Bearer ` 前缀；遇到只接受 `max_completion_tokens`、或拒绝 `temperature` 的推理模型时，会自动改用兼容字段重试；只返回 `reasoning_content` 的响应也会转成可读回复。

## 数据与隐私

- 数据只存在当前浏览器的 **IndexedDB** 数据库 `dengxia-db` 中（沿用旧库名，以保留已有数据），包括错题、图片、复习记录、查询历史、收藏词条、AI 对话、AI 初学者的知识库/对话/测评报告和主题偏好。旧版本留下的单词训练数据仍保存在本机，但界面不再展示。开启「联网」时，问题会发送给当前智谱搜索服务；关闭后不发送。
- **API 密钥和模型名保存在项目根目录的 `config.local.json`**（权限 600，已被 `.gitignore` 忽略），浏览器 IndexedDB 里另有缓存；两者都不参与默认备份。
- 只有在你点击「识别并填写」「查一下」「发送」「测试连接」时，相关内容才会通过本机服务转发给你配置的模型服务商；本地词库命中时不会发出请求。
- 本机服务只监听 `127.0.0.1`，不对局域网开放。
- 没有账号、没有同步、没有统计埋点，也不请求远程字体、脚本或图片；字体和龙族背景图都随项目存放在本地。
- `config.local.json` 是明文文件，只适合留在本机；不要随项目压缩包分发。
- 清理浏览器站点数据会删除学习记录；建议定期在「设置 → 导出备份」保存 JSON。

## 文件结构

```text
Hydrogen/
├── index.html              页面骨架与图标 sprite
├── server.py               静态文件服务 + 本地 AI 代理
├── Hydrogen.app            macOS 原生独立窗口（不打开浏览器）
├── app/HydrogenApp.swift   AppKit + WKWebView 窗口与本地服务启停
├── start.command           macOS 终端启动备用方式
├── config.local.json       API 密钥与模型（首次保存生成，已被 gitignore）
├── config.example.json     不含密钥的配置示例
├── assets/
│   ├── css/app.css         主题系统、深序/龙族视觉与响应式布局
│   ├── fonts/              Anthropic Sans / Serif 本地字体
│   ├── img/dragon-raja.jpg 龙族主题背景（用户提供素材）
│   ├── data/wordbooks/     五本内置词库 JSON
│   ├── js/
│   │   ├── app.js          路由、主题、搜索面板、外壳状态
│   │   ├── api.js          OpenAI 兼容调用与结构化解析
│   │   ├── beginner.js     知识卡、检索、评分与能力报告算法
│   │   ├── config.js       服务商、学科与常量
│   │   ├── db.js           IndexedDB、图片、导入导出
│   │   ├── demo.js         首次启动查词记录与旧示例清理
│   │   ├── local-lookup.js 内置词库、字母、本地句子规则与收藏词库
│   │   ├── store.js        业务数据、复习算法、统计、对话记录
│   │   ├── theme.js        明暗模式、主题的应用与持久化
│   │   ├── ui.js           弹窗、提示、空状态
│   │   ├── util.js         日期、文本、图片、语音工具
│   │   ├── wordbooks.js    内置词库清单、按需加载
│   │   └── views/          今日、AI 页面、AI 初学者、错题、复习、查词、设置
├── docs/                   README 截图
├── tools/
│   ├── build-app.sh        重新编译并签名 Hydrogen.app
│   └── build_wordbooks.py  从公开词表生成内置查词词库（需联网，可选）
└── README.md               中英双语说明

## 打包与分发

没有构建步骤。推荐从项目上一级目录打包，并排除本机密钥：

```bash
cd ..
zip -r Hydrogen.zip Hydrogen \
  -x 'Hydrogen/config.local.json*' 'Hydrogen/tools/build_wordbooks.py' 'Hydrogen/.git/*' \
     'Hydrogen/.DS_Store' 'Hydrogen/.tmp/*' 'Hydrogen/Hydrogen.zip'
```

压缩包会生成在 `Hydrogen/` 的上一级。可以整个拷走；解压后双击 `Hydrogen.app` 即可。不要在压缩包里放入 `config.local.json`，否则别人拿到压缩包就等于拿到你的密钥。`docs/` 是 README 截图，保留或删除都不影响运行。

## 常见问题

**打不开 / 一直转圈？**  
先再双击一次 `Hydrogen.app`；它会复用或重新启动后台服务。不要直接双击 `index.html`，因为 AI 代理需要本地服务。如果仍打不开，双击 `start.command` 查看终端提示。

**提示「连不上本地服务」？**  
服务可能已经停止。双击 `Hydrogen.app` 重新启动；地址应始终是 `http://127.0.0.1:4173/`。

**图片识别报「当前模型不支持图片输入」？**  
在设置里换一个视觉模型，例如 `gpt-6-luna`、`qwen3.7-flash`、`glm-5.3-flash`。

**Safari 无痕窗口里数据丢了？**  
无痕模式不会长期保存 IndexedDB。请使用普通窗口，并在设置里点「申请持久存储」。

**想重新看示例数据？**  
只有两条查词记录会在第一次启动时写入；示例错题已经取消。清空学习数据后不会再次写入。如需重新体验，可在浏览器开发者工具中删除本站点数据，再刷新页面。

**端口被占用？**  
关闭占用 4173 的程序后重新打开 `Hydrogen.app`。Hydrogen 不会自动改端口，以免浏览器把 API 设置存到另一个地址；如果你确实要长期换端口，请用同一个 `--port` 值启动，并在设置里重新填入密钥。

**重启后 API 设置不见了？**  
现在密钥和模型名写在项目根目录的 `config.local.json`，重启服务或浏览器后仍会保留。若刚从旧版本升级，旧密钥可能还在旧端口对应的浏览器站点里；在设置里重新填一次即可，之后会写入文件。 


**`config.local.json` 能删吗？**  
可以。删掉后下次在设置里保存会重新生成；删除前请确认不再需要里面的密钥。不要把这个文件发给别人。 

**后台服务怎么停？**  
日常不需要停，关掉浏览器不会丢数据；再次双击 `Hydrogen.app` 会复用服务。如果更新了 `server.py` 想重启，打开「活动监视器」搜索 `python3`，结束 Hydrogen 的进程后再打开 App；重启电脑也会停止。

## 开发说明

- 纯原生 HTML / CSS / ES Modules，无构建步骤、无前端依赖。
- 本地服务只使用 Python 标准库，无第三方依赖。
- 路由为 hash 路由，新增页面时在 `assets/js/app.js` 的 `MODULES` 和 `#/...` 判断中注册。
- 视图统一导出 `render(root, params)`；需要清理副作用的视图可导出 `cleanup()`。
- 界面排版使用 Claude 官网同款的 Anthropic Serif Display / Anthropic Sans：标题用衬线，正文用无衬线；字体文件位于 `assets/fonts/`，运行时完全本地加载。字体版权归 Anthropic 所有，请勿单独再分发字体文件。

---

愿每次坐下，都能把没弄懂的地方，慢慢弄懂。

---

<a id="en"></a>

## English

A small light that stays on your own computer.

**Hydrogen** is a local-first AI study tool: a daily overview, AI chat, an AI beginner you teach, a mistake notebook, and a lookup desk.

> On first launch, Hydrogen writes only two lookup-history entries and no sample mistakes. Example mistakes left by older versions are cleaned up on the first launch after upgrading; your own data is untouched.
>
> Notes, images, review progress, chats, and the AI beginner's knowledge base live in IndexedDB in the browser/app. API keys and model names live in `config.local.json` at the project root (local only, mode 600). There is no account and no self-hosted cloud. AI features use your own OpenAI-compatible API key.


## Quick Start

> The project folder is named **Hydrogen**. The IndexedDB database keeps its historical name `dengxia-db` so existing local data survives.

Requirements: **Python 3.9+**. No Node.js, database, or third-party Python package is required.

### macOS (recommended: a real app window)

Double-click **`Hydrogen.app`** in the project folder.

- It starts the local server in the background and opens a standalone macOS window, not a browser tab.
- If the server is already running, opening it again reuses the same address instead of starting another port.
- The app window uses WebKit storage that is separate from Safari. Your API configuration is read from `config.local.json` at the project root.
- To keep old mistakes, reviews, and lookup history from Safari: use **Settings → Export backup** in Safari, then **Settings → Import backup** in the app.
- If macOS refuses to open the app, right-click it and choose **Open** once.
- To move the project, keep `Hydrogen.app`, `server.py`, and `assets/` together. You can also set `HYDROGEN_HOME` to the project path.

### Terminal

```bash
cd Hydrogen
python3 server.py --open
```

`start.command` is still available as a terminal fallback on macOS.

Hydrogen always uses `http://127.0.0.1:4173/`. If that port is occupied, it reports a clear error instead of silently switching to 4174/4175, because browser storage is scoped to protocol + host + port; changing ports would look like lost data. The API key file is independent of the port.

Stopping the server does not delete study data. API settings are written to `config.local.json` and survive restarts.

## Clone from GitHub

This repository contains source code, a key-free example config, and screenshots. It does **not** contain your `config.local.json` or any API key.

```bash
git clone <your-repo-url> Hydrogen
cd Hydrogen
open Hydrogen.app          # macOS standalone window
# or
python3 server.py --open   # browser mode
```

> Prefer GitHub Desktop or the command line so the executable bits on `Hydrogen.app` are preserved. A web drag-and-drop upload may lose them; if the downloaded app will not launch, run `chmod +x Hydrogen.app/Contents/MacOS/Hydrogen start.command`.
>
> The bundled `Hydrogen.app` is an Apple Silicon build. On Intel Macs, use `python3 server.py --open`.

After you save API settings for the first time, Hydrogen creates `config.local.json` at the project root (mode 600). It is already listed in `.gitignore`. Before committing, check:

```bash
git status --ignored | grep config.local.json
```

Never run `git add -f config.local.json`. To see the format without exposing a key, copy `config.example.json` and fill in your own endpoint, models, and key locally — never commit the filled file.

### Where API settings are stored

The first time you click **Save settings**, Hydrogen creates:

```text
config.local.json
```

It stores the base URL, API key, text model, and vision model per provider, plus the active provider. Important properties:

- File mode is `600` (current user only) and the file is gitignored.
- It is **plain text**, not encrypted. Do not sync it to cloud storage, send it to anyone, or commit it.
- It is omitted from JSON backups and distribution zips. You must re-enter keys on a new machine.
- IndexedDB also caches a copy for the UI; on startup the file wins when it contains the active provider. Deleting the file is safe — the next save recreates it.

## Features

### Today

One screen for the day: due mistakes, reviews completed today, mastered items, study streak, seven-day activity, recent mistakes, and recent lookups.

There is no chat box on the home page. AI chat lives in its own page under **AI Chat** in the sidebar.

### AI Chat

- A full page with the sidebar and topbar always visible. It is not a modal and has no close button.
- Ask questions, break down sentences, or revisit the step where you got stuck.
- Multi-turn context, starter prompts, copy, clear conversation. Enter sends; Shift+Enter adds a newline.
- Answers keep running in the background when you switch pages; returning shows the waiting state or the finished answer.
- The AI is Socratic by default: it asks for your reasoning first and gives one hint at a time. It refuses non-study requests briefly.
- Only the final answer is shown by default. Model reasoning is collapsed under **View reasoning**.
- **Stop generation** aborts the current request. Hydrogen is **not** token-streaming: no partial answer is kept, and you can regenerate.
- The **Image** button accepts up to 3 images at once. Images are compressed locally, stored with the message in IndexedDB, and sent to the configured vision model.
- If a model returns only reasoning with no final answer, Hydrogen retries once with a larger output budget. If it still fails, you get a clear error instead of reasoning being presented as the answer.
- For Zhipu models, the **Web** toggle (on by default, remembered locally) calls Zhipu's native web search with the same API key, adds source snippets to the prompt, and lists sources under the answer. No extra search API key is needed. Inline `[1]`-style citation markers are stripped; legal intervals such as `[0,1]` are preserved.
- Web search is Zhipu-only. Other models disable the toggle. With search off, chat is pure model output and still stays local.
- GLM-5.3 models use forced thinking; Hydrogen automatically uses low reasoning effort. Other reasoning models get an enlarged retry budget if content is empty.
- Markdown headings, lists, bold, code, and common LaTeX math (fractions, superscripts, roots, set symbols, Greek letters) render locally.
- Chat history is stored in IndexedDB and survives refresh/reopen.
- Without an API key, the page still shows history but new messages require configuring a model.


### AI Beginner

- A dedicated **AI Beginner** tab: the AI is a student named **小初** (Xiao Chu), and you are the teacher.
- Explain a topic; 小初 restates it in its own words and asks a follow-up. What it understands becomes a knowledge card in the right-hand knowledge base.
- Later questions are answered **only from those cards**. If something was never taught, it says so instead of quietly looking it up.
- Cards can be deleted individually or cleared. The knowledge base keeps up to 120 topics and merges cards with the same normalized topic.
- **Assess 小初** samples up to 4 recent cards, asks 小初 to answer, and scores the answer locally on key-point coverage, completeness, topic match, and semantic similarity. It is a 100-point scale: **75+ counts as mastered**; 100 requires a near-complete answer.
- The report lists mastery, mastered/weak/missing topics, and next-step suggestions. It is learning feedback, not a formal exam or a claim about the model's real intelligence.
- On desktop the page fits one screen: chat on the left, knowledge base and report on the right. Only the report card scrolls internally.
- Without an API key, 小初 still accepts lessons and produces a coverage-only report using local rules. With a model, teaching and assessment are more natural.
- Beginner chat, knowledge cards, and reports are stored locally in IndexedDB. When a model is used, the relevant cards and messages pass through the local proxy to your provider.

### Mistake Notebook

- Upload photos of homework, tests, or blackboards, or paste/type a question.
- **Recognize and fill** asks the vision model to infer the subject, transcribe the question, write an answer and analysis, and suggest topics/tags.
- Images are compressed locally, stored in IndexedDB, and can be previewed or removed.
- Each question has its own schedule: Forgot / Hard / Good / Easy, using a simplified SM-2 algorithm.
- Search, filter by subject, sort by status/due date, and switch between grid and list views.


### Lookup

- Type a word, a single letter, a phrase, or a full sentence; Hydrogen classifies it automatically.
- **Local first for words**: entries in the five offline dictionaries return core meanings without an API call or key. Common inflections such as `studies` and `running` are recognized.
- **Letters work too**: A–Z returns the letter name, pronunciation, alphabet position, and common meanings (grade A, musical note, chemical symbol, etc.).
- **Sentences go to AI by default**: with a model configured, full sentences are sent to AI for translation, structure, and grammar notes, labeled `SENTENCE`.
- **Local grammar is the fallback**: without an API key, sentences fall back to local rules, labeled `LOCAL · Rule translation`. It covers common tenses, negation, questions, passive voice, comparisons, `there be`, formal subjects, imperatives, and place/time adverbials.
- Unknown single words automatically use AI when a model is configured, labeled `AI lookup`.
- Word results include phonetics, meanings, examples, collocations, synonyms, and memory hints. Sentence results include translation, structure, chunks, grammar, keywords, and tone.
- Lookup history stays local. This page is for looking things up; it no longer provides vocabulary drilling.
- In-flight lookups continue when you switch pages and are still there when you return.
- **Save to my dictionary** makes the word return from *My dictionary* first and avoids repeated API calls.
- Without an API key, local entries, letters, and rule-based sentence translation still work; unknown words prompt you to connect a model.


#### Offline dictionaries

Five dictionaries ship with the app. They are for lookup only, not memorization drills:

| Dictionary | Entries | Notes |
| --- | ---: | --- |
| Gaokao New Curriculum | 3,854 | High-school 3,500-word list plus reading/cloze/writing coverage |
| CET-4 | 2,605 | Core College English Test Band 4 vocabulary |
| CET-6 | 2,342 | Core CET-6 vocabulary |
| TOEFL Core | 3,550 | Zhang Hongyan TOEFL core, academic reading/listening frequency |
| Comprehensive | 17,629 | Usable entries from the COCA 20k list, beyond the school lists |

The JSON files live in `assets/data/wordbooks/` and load on demand; nothing is downloaded at runtime.

*My dictionary* stores only words you explicitly save and takes priority over the bundled dictionaries. Saved words are included in JSON export/backup.

There are also 26 A–Z letter entries.

Dictionary data comes from [qwerty-learner](https://github.com/RealKai42/qwerty-learner) (MIT License). The TOEFL list uses its Zhang Hongyan core list; the comprehensive list is derived from its COCA 20k data. Definitions are for personal local study. Before redistributing, verify the dictionary/definition licenses or replace them with your own data.

### Settings and Data

- Supports OpenAI, DeepSeek, Alibaba DashScope, Zhipu GLM, Kimi/Moonshot, SiliconFlow, and any OpenAI-compatible endpoint.
- Configure text and vision models separately; image recognition uses the vision model.
- Export a JSON backup (API keys are not included by default). Import merges by record id.
- Storage usage, persistent-storage request, and backup import/export are on the same page.

### Appearance

Open **Settings → Appearance**:

- Six themes: **深序 / DSH** (neutral blue), **宣纸 / Paper** (warm white, persimmon), **月白 / Moonlight** (mist blue, slate), **青瓷 / Celadon** (bean green, pine), **暮粉 / Blush** (lotus pink, clay), **龙族 / Dragon Raja** (night, gold/red).
- **DSH** is the new default: it keeps the local Anthropic Sans/Serif typefaces used by Claude, with a compact sidebar, neutral cards, quiet borders, and a small amount of blue for interaction. It is inspired by the DeepSeek Harness visual language; content pages avoid decorative imagery.
- All six themes share the same layout skeleton (sidebar, page header, cards, chat, button sizes). Switching themes changes colors, background, and typography character, not structure.
- **Dragon Raja** remains: the supplied illustration fills the background and home hero, cards are translucent dark surfaces, and inputs/buttons/charts/tags use dark gold and red. You can switch back at any time.
- Every theme has light and dark modes. Background, cards, text, accent, charts, and buttons switch together.
- A one-time migration enables DSH on existing installations. If you choose another theme afterward, it will not overwrite your choice.
- Changes apply immediately and persist locally. The moon button in the topbar still toggles light/dark.
- The same page shows storage usage, persistent-storage request, and JSON export/import.


## Connecting a Model

1. Open **Settings**.
2. Choose a provider, or **Custom**.
3. Fill in API base URL, API key, text model, and vision model.
4. Click **Test connection**, then **Save settings**.

Use the version root as the base URL, for example:

| Provider | Base URL | Text model example | Vision model example |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-6-luna` | `gpt-6-luna` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-flash` | Use a separate image-capable model |
| Alibaba DashScope | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3.7-flash` | `qwen3.7-flash` |
| Zhipu GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.3-flash` | `glm-5.3-flash` |
| Kimi | `https://api.moonshot.cn/v1` | `kimi-k3` | `kimi-k3` |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V4-Flash` | `Qwen/Qwen3.5-35B-A3B` |

> Model IDs change over time. Always use the exact ID shown in your provider console.
> Leave the vision model empty if you only need text; it falls back to the text model.

The local proxy is tolerant of provider differences: it strips a pasted `Bearer ` prefix, retries with `max_completion_tokens` or without `temperature` when a reasoning model rejects them, and normalizes `reasoning_content` into a readable answer/reasoning pair.

## Data and Privacy

- Data lives in the current browser/app **IndexedDB** database `dengxia-db` (historical name kept for compatibility): mistakes, images, reviews, lookup history, saved words, AI chats, AI beginner knowledge/chats/reports, and theme preferences. Old vocabulary-drill data remains on disk but is no longer shown. With **Web** enabled, your question is sent to the configured Zhipu search service; with it off, no search request is made.
- **API keys and model names live in `config.local.json`** at the project root (mode 600, gitignored). IndexedDB also caches a UI copy. Neither is included in default backups.
- Content is sent to your model provider only when you click **Recognize and fill**, **Look up**, **Send**, or **Test connection**. Local dictionary hits do not make a request.
- The local service binds only to `127.0.0.1` and is not exposed to the LAN.
- No accounts, sync, analytics, remote fonts, remote scripts, or remote images. Fonts and the Dragon Raja background are stored locally.
- `config.local.json` is plain text and belongs on this machine only. Do not distribute it.
- Clearing browser site data deletes study records. Export a JSON backup regularly from **Settings**.

## File Structure

```text
Hydrogen/
├── index.html              page shell and icon sprite
├── server.py               static server + local AI proxy
├── Hydrogen.app            native macOS standalone window
├── app/HydrogenApp.swift   AppKit + WKWebView window and server lifecycle
├── start.command           macOS terminal fallback
├── config.local.json       API keys/models (created on first save, gitignored)
├── config.example.json     key-free example
├── README.md               Bilingual README (Chinese + English)
├── assets/
│   ├── css/app.css         theme system, DSH/Dragon, responsive layout
│   ├── fonts/              local Anthropic Sans/Serif
│   ├── img/dragon-raja.jpg Dragon Raja background (user-provided)
│   ├── data/wordbooks/     five local dictionary JSON files
│   └── js/
│       ├── app.js          routing, themes, search palette, shell state
│       ├── api.js          OpenAI-compatible calls and structured parsing
│       ├── beginner.js     knowledge cards, retrieval, scoring, reports
│       ├── config.js       providers, subjects, constants
│       ├── db.js           IndexedDB, images, import/export
│       ├── demo.js         first-run lookup history and legacy cleanup
│       ├── local-lookup.js dictionaries, letters, local sentence rules
│       ├── store.js        study data, review algorithm, stats, chats
│       ├── theme.js        light/dark and theme persistence
│       ├── ui.js           dialogs, toasts, empty states
│       ├── util.js         date/text/image/audio helpers
│       ├── wordbooks.js    dictionary manifest and lazy loading
│       └── views/          today, AI, beginner, mistakes, review, lookup, settings
├── docs/                   README screenshots
└── tools/
    ├── build-app.sh        rebuild/sign Hydrogen.app
    └── build_wordbooks.py  regenerate dictionaries (needs network, optional)
```

## Packaging and Distribution

There is no build step. Build the archive from the parent folder, excluding local keys:

```bash
cd ..
zip -r Hydrogen.zip Hydrogen \
  -x 'Hydrogen/config.local.json*' 'Hydrogen/tools/build_wordbooks.py' 'Hydrogen/.git/*' \
     'Hydrogen/.DS_Store' 'Hydrogen/.tmp/*' 'Hydrogen/Hydrogen.zip'
```

The archive is created next to the project. Unzip it and double-click `Hydrogen.app`. Never include `config.local.json`; anyone with the archive would otherwise get your key. `docs/` contains README screenshots and can be kept or removed.

## FAQ

**App won't open / spinner forever?**  
Double-click `Hydrogen.app` again; it reuses or restarts the local server. Do not double-click `index.html`; the AI proxy needs the local service. If it still fails, run `start.command` to see terminal output.

**"Cannot reach the local service"?**  
The server probably stopped. Double-click `Hydrogen.app`; the address should stay `http://127.0.0.1:4173/`.

**"The current model does not support image input"?**  
Choose a vision model in Settings, for example `gpt-6-luna`, `qwen3.7-flash`, or `glm-5.3-flash`.

**Data disappeared in a Safari private window?**  
Private mode does not persist IndexedDB. Use a normal window and click **Request persistent storage** in Settings.

**Can I see the sample data again?**  
Only two lookup entries are written on first launch; sample mistakes are no longer seeded. Clearing learning data will not recreate them. To start over, delete site data in the browser and refresh.

**Port 4173 is occupied?**  
Close the process using it and reopen `Hydrogen.app`. Hydrogen deliberately does not switch ports, so browser storage stays attached to the same origin. If you must change ports, start with the same `--port` value and re-enter the key in Settings.

**API settings disappeared after restart?**  
They now live in `config.local.json` and survive server/browser restarts. After upgrading, the old key may still be stored under the old port; enter it once in Settings and it will be written to the file.

**Can I delete `config.local.json`?**  
Yes. The next save recreates it. Confirm you no longer need the key first, and never send the file to anyone.

**How do I stop the background server?**  
You normally don't need to. Closing the browser does not lose data; reopening `Hydrogen.app` reuses the server. To restart after editing `server.py`, quit Hydrogen (or find its `python3` in Activity Monitor) and reopen the app. A reboot also stops it.

## Development Notes

- Vanilla HTML/CSS/ES Modules. No build step, no frontend dependencies.
- The local server uses only the Python standard library.
- Hash routing. Register a new page in `MODULES` and the `#/...` branch in `assets/js/app.js`.
- Views export `render(root, params)`; optional `cleanup()` for side effects.
- Typography uses Anthropic Serif Display / Anthropic Sans, loaded from `assets/fonts/` at runtime. Fonts are Anthropic's copyrighted assets; do not redistribute them separately.

---

May every sitting end with one more thing understood.
