# 知识岛大冒险 · 小学全科闯关

面向 **1–6 年级 · 语文 / 数学 / 英语 · 多教材版本** 的移动端优先 H5 学习闯关游戏。
纯静态（HTML + CSS + 原生 JS，无框架、无构建依赖）+ 腾讯云 CloudBase 云函数（周排行榜）。

- 旧版 `方块团子-键鼠冒险岛.html`（4 上三科、键鼠操作、单文件）保留在本机不动，继续作为本地测试基准。
- 本新项目：引擎与内容彻底分离，内容按「知识点原子库 + 教材目录映射」管理，换教材只换内容包，引擎一行不改。

> 界面截图（7 张）保存在本地 `docs/screenshots/`；在线体验：<https://tuonbed.github.io/zhishidao/>（开启 Pages 后生效）。

## 已上线的内容（v1）

| 学科 | 版本 | 年级/册 | 单元 | 知识点 | 题目 |
|---|---|---|---|---|---|
| 语文 | 统编版 | 四年级上册 | 8 | 62 | 72 |
| 数学 | 北师版 | 四年级上册 | 8 | 51 | 76 |
| 英语 | 外研版（三起） | 四年级上册 | 6 | 259 个单词 | 259 |

> 内容从旧版游戏抽取并重新结构化，未新增未经课本核对的题目。**扩新册前请先核对实际课本目录**（2026 年秋起四年级多科已启用修订版）。

## 本地运行

直接双击 `index.html` 即可（`file://` 下所有功能可用，排行榜自动降级为「仅本机成绩」）。
也可以：

```bash
npm run serve        # http://localhost:5173
```

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run validate` | 校验 `content/` 下的知识点库与教材目录（选项重复、答案越界、知识点缺失、单元映射等） |
| `npm run build` | 校验 → 把 `content/` 组装成运行期内容包 `packs/*.js` + `packs/manifest.js` |
| `npm run smoke` | 无头浏览器（Edge）端到端冒烟：昵称 → 首页 → 地图 → 答题 → 结算 → 排行 → 报告 → 切年级 → 刷新留档 |
| `npm run test:fn` | 云函数本地单测（内存 mock CloudBase SDK，不联网） |
| `npm run extract` | 从旧版 HTML 重新抽取 4 上三科题库到 `content/`（已抽取过，一般不用再跑） |

## 目录结构

```
小学全科拓展/
├── index.html                  应用外壳
├── css/app.css                 移动端优先样式（≤560px 居中，桌面也好看）
├── js/config.js                运行时配置（CloudBase 排行榜地址等）
├── js/app.js                   引擎：首页/地图/答题/结算/排行/报告/存档
├── packs/                      ★ 运行期内容包（自动生成，别手改）
│   ├── manifest.js             内容包清单（首页据此显示哪些年级/册已开放）
│   ├── zh-tb-4a.js             语文 · 统编版 · 4 上
│   ├── math-bn-4a.js           数学 · 北师版 · 4 上
│   └── en-wy3-4a.js            英语 · 外研三起 · 4 上
├── content/                    ★ 内容源数据（维护这一层）
│   ├── knowledge/              知识点原子库（跨版本复用）
│   │   ├── zh.json / math.json / en.json
│   └── catalog/                教材目录映射（版本 × 年级 × 册 → 单元 → 知识点）
│       ├── zh-tb-4a.json / math-bn-4a.json / en-wy3-4a.json
├── cloudbase/functions/leaderboard/   周排行榜云函数（HTTP 触发）
├── tools/                      抽取 / 校验 / 打包 / 冒烟 / 云函数单测
├── docs/                       架构说明、部署步骤、截图
└── package.json                仅用于 npm scripts，运行时零依赖
```

## 怎么扩一个新册 / 新版本（3 步）

1. **加知识点**：把新题按「一个知识点（topic）挂 0..n 道题」写进 `content/knowledge/<学科>.json`。
   - 跨版本复用的知识点**沿用同一个 id**（如 `math.g4.认识更大的数.读数`），不要重复造题。
2. **加目录映射**：在 `content/catalog/` 新建 `<subject>-<version>-<grade><term>.json`，写清单元与知识点 id 的归属。
3. **打包**：`npm run build` → 生成 `packs/<id>.js` 并自动进 `manifest.js`；首页/切换年级里立刻出现。

## 部署

- 前端：GitHub Pages（`index.html` 在仓库根，开 Pages 即用）——见 [`docs/DEPLOY.md`](docs/DEPLOY.md)
- 排行榜：腾讯云 CloudBase 云函数 `leaderboard`（免费体验版即可）+ 数据库集合 `kd_leaderboard` —— 部署后把云函数 HTTP 地址填进 `js/config.js`

## 设计要点（为什么这么搭）

- **引擎/内容分离**：换教材只加减一个 `packs/*.js`，引擎零改动；`manifest.js` 决定某个年级/册「已开放 / 制作中」。
- **知识点 ID 是存档主键**：掌握度 `mastery[knowledgeId]` 挂在知识点上，不挂在关卡/题号上——以后换版本、调关卡顺序，孩子进度不丢。
- **题库字段统一**：`choice`（4 选 1）/ `input`（填空输入）/ `spell`（英语看中文拼单词，运行时生成），校验脚本卡死结构。
- **排行指标防刷**：主榜按「本周新掌握知识点数」；完成率、首次正确率只做参考列与家长看板，不做排名主指标。
- **低年级留口子**：1–2 年级无英语（三起版），引擎按「该年级/册有没有内容包」自动显示「制作中」，后续可按年级过滤题型（口算/看图/朗读）。
