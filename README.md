# 史鉴 FactWiki（Falsifiable Historical Fact Wiki）

[![CI](https://github.com/ping-coder/fact-wiki/actions/workflows/ci.yml/badge.svg)](https://github.com/ping-coder/fact-wiki/actions/workflows/ci.yml)
[![Deploy GitHub Pages](https://github.com/ping-coder/fact-wiki/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ping-coder/fact-wiki/actions/workflows/deploy-pages.yml)
[![Live Site](https://img.shields.io/badge/Live-GitHub%20Pages-1f6feb)](https://ping-coder.github.io/fact-wiki/)
[![License: MIT & CC BY-SA 4.0](https://img.shields.io/badge/License-MIT%20%7C%20CC%20BY--SA%204.0-emerald)](./LICENSE)

**在线体验 / Live Demo：** <https://ping-coder.github.io/fact-wiki/>  
**开源仓库 / Repository：** <https://github.com/ping-coder/fact-wiki>

---

## 核心理念 / Core Thesis

传统百科只记录「当前看起来像定论的叙述」，却往往隐去了支撑结论的具体前提；一旦某条核心史料被新发现推翻，相关条目很难系统性地同步修正。

**史鉴 FactWiki** 是一座基于 GitHub 协作的可证伪史实维基：

- **论据与结论强关联**：所有历史事件以结构化有向无环图（DAG）维护，`sources.yaml` → `evidence.yaml` → `sub_claim` → `conclusion` 环环相扣。
- **禁止硬编码结论**：`claims.yaml` 中绝不允许写死结论的状态或置信度，全部由确定性真值维护引擎（TMS）从实时图谱计算得出。
- **任一论据被推翻，即级联重算结论**：无论是前端浏览器内的 **「假设推翻」沙盒**，还是 GitHub PR 里的自动 CI **Epistemic Blast-Radius Diff**，只要推翻任一有效论据，所有可达的下游分论点与最终结论都会确定性地发生变化并输出完整传播路径。

> *Every historical conclusion is accountable to its underlying evidence. Refuting ANY evidence item deterministically propagates through the dependency graph and visibly revises every reachable sub-claim and conclusion.*

---

## 首批收录事件 / Curated Corpus

| 事件 | 目录 ID | 时间与区域 | 核心可证伪争点 |
|---|---|---|---|
| **玄武门之变** | `xuanwu-gate-626` | 626 年 7 月 2 日 · 唐长安 | 官修实录是否经过修饰？李世民蓄谋夺嫡还是被迫自卫？李渊退位是否自愿？ |
| **长平之战与「坑杀四十万赵卒」** | `changping-battle-260bce` | 公元前 260 年 · 战国秦赵 | 传世文献数字与永录尸骨坑、秦军军功体制及赵国人口后勤能否互证？ |
| **古巴导弹危机与核引爆规避** | `cuban-missile-crisis-1962` | 1962 年 10 月 · 美苏古 | 危机解除究竟是单边威慑，还是秘密交易（朱庇特导弹）与个体否决（阿尔希波夫）共同作用？ |
| **庞贝古城毁灭与维苏威喷发日期考** | `vesuvius-pompeii-79ce` | 公元 79 年 · 罗马坎帕尼亚 | 传统「8 月 24 日」与 2018 年炭笔题记、秋季植物遗存及提图斯银币如何改写喷发日期？ |

---

## 系统架构 / Architecture

FactWiki 采用 **GitHub 为单一事实来源（SSOT）+ 同构纯引擎 + 纯静态部署** 架构，零后端服务器即可提供实时推演：

```mermaid
flowchart LR
  YAML["data/events/&lt;id&gt;/*.yaml<br/>(GitHub SSOT · PR Reviewable)"] --> Schema["@factwiki/schema<br/>(Strict Zod Contracts)"]
  Schema --> Engine["@factwiki/engine<br/>(Pure Deterministic TMS Engine)"]
  Engine --> CLI["@factwiki/cli<br/>(validate · build · diff)"]
  CLI --> JSON["apps/web/public/data/*.json<br/>(Compiled Static Bundles)"]
  CLI --> PR["GitHub Actions CI<br/>(Epistemic Blast-Radius PR Comment)"]
  JSON --> Web["@factwiki/web<br/>(React + Vite + Tailwind · GitHub Pages)"]
  Engine --> Web
```

| 目录 / 包 | 职责 |
|---|---|
| `packages/schema` | 冻结的 Zod 运行时校验模式、TypeScript 类型、TMS 数学常数与静态包契约 |
| `packages/engine` | 零 DOM 的确定性真值维护引擎（拓扑求值、假设推翻模拟、波及半径、脆弱性矩阵、差异对比） |
| `packages/cli` | `factwiki validate`、`factwiki build`、`factwiki diff` 命令行工具 |
| `apps/web` | 档案 monograph 风格单页应用，内置实时沙盒、分层 SVG 论证图、时间轴与学派视角 |
| `data/events/<id>` | 每个事件 7 个严格校验的 YAML 文件（来源、论据、分论点/结论、论证边、时间轴、视角） |
| `tests/e2e` | Playwright 端到端浏览器验证与视觉检查 |

---

## 认识论传播模型 / Epistemic Propagation Model

完整数学定义见 [`docs/architecture.md`](./docs/architecture.md) §3。核心要点如下：

1. **论据有效强度**：$s(e) = m(\text{status}) \times (\text{baseConfidence} / 100)$  
   状态系数：`verified: 1.00`、`probable: 0.85`、`contested: 0.55`、`weakened: 0.30`、`refuted: 0.00`。
2. **四类有向论证边（严格分层 DAG）**：
   - `requires`（必要前提）：任一必要前提被推翻（`refuted` 或下游 `collapsed`），目标结论**立即判定为 `collapsed` 且置信度硬封顶 ≤ 15%**；未推翻前亦通过平滑幂门控 $G_{\text{req}}$ 按比例衰减。
   - `supports`（支持论据）：采用无饱和混合公式 $B_{\text{pos}}$（线性均值 60% + Michaelis-Menten 40%），确保即使有 8–10 条并行支持，推翻任一条也会严格拉低置信度。
   - `contradicts`（反驳论据）：通过 $F_{\text{defeat}} = 1 / (1 + 0.85 M_-)$ 衰减结论；当反证自身被推翻时，结论置信度会**回升 / 恢复（Reinstatement）**。
   - `qualifies`（限定条件）：对边界范围施加温和单调调节 $F_{\text{qual}}$。
3. **五档状态区间**：`established`（≥80% 且无断裂必要前提）、`probable`（60–79.99%）、`contested`（40–59.99%）、`weakened`（20–39.99%）、`collapsed`（<20% 或任一 `requires` 断裂）。
4. **严格推翻影响不变量（CI 硬门槛）**：`pnpm run validate` 会逐一模拟推翻每个非 `refuted` 的论据节点，并断言每一条可达的下游分论点/结论均出现可观测变化（`|\Delta| >= 0.01` 或状态改变），否则构建失败。

---

## 本地开发与验证 / Local Development

环境要求：**Node.js 22+**、**pnpm 12+**。

```bash
# 1. 安装工作区依赖（无需下载 Playwright 浏览器即可跑数据与单元测试）
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile

# 2. 运行类型检查、数据校验（含 DAG 与严格推翻影响不变量）和单元测试
pnpm run typecheck
pnpm run validate
pnpm test

# 3. 编译静态数据 JSON 并启动本地开发服务器
pnpm run build:data
pnpm run dev

# 4. 构建与 GitHub Pages 一致的生产包
FACTWIKI_BASE=/fact-wiki/ pnpm --filter @factwiki/web build

# 5. 对比两份事件目录的认识论波及范围差异
pnpm run diff:data <base-events-dir> <head-events-dir>
```

---

## 参与贡献 / Contributing

- 质疑或推翻已有论据：提交 **[质疑或推翻已有论据 Issue](https://github.com/ping-coder/fact-wiki/issues/new?template=challenge-evidence.yml)** 或直接发起 PR。
- 提议新增历史事件：提交 **[提议新增历史事件 Issue](https://github.com/ping-coder/fact-wiki/issues/new?template=propose-event.yml)**。
- 每次改动 `data/events/**` 的 PR 合并前，GitHub Actions CI 会自动调用 `factwiki diff` 并评论 **Epistemic Blast-Radius Diff**，逐条列出受影响的论据与结论位移。

详细规范请阅读 [`CONTRIBUTING.md`](./CONTRIBUTING.md) 与 [`docs/architecture.md`](./docs/architecture.md)。

---

## 许可协议 / License

- **源代码**（`packages/`、`apps/`、`tests/`、`.github/`）：基于 [MIT License](./LICENSE) 开源。
- **历史数据语料**（`data/`）：采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)（署名-相同方式共享 4.0 国际许可协议）。
