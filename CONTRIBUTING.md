# 贡献指南 / Contributing to FactWiki（史鉴）

感谢你为 **史鉴 FactWiki** 贡献一手史料、考古证据、反驳考证或工程改进！本指南说明如何以可核查、可证伪、通过 CI 自动校验的方式提交修改。

---

## 1. 史料与学术诚信原则

1. **严禁编造引文或链接**：每一条 `source` 必须指向真实存在的历史文献、档案馆藏、考古报告或权威研究；无法核实的二手传闻不得录入为 `verified`。
2. **显式记录偏见（`biasNote`）**：史料无绝对中立，必须在 `sources.yaml` 中说明作者立场、成书时代、馆藏局限或胜者书写风险。
3. **必填可证伪条件（`falsificationCriteria`）**：每一条 `evidence` 都必须明确写出「出现何种新材料、考古发现或文本考证即可推翻本条论据」。
4. **禁止硬编码结论**：`claims.yaml` 中的 `sub_claim` 和 `conclusion` **不得**包含 `status`、`confidence` 等计算字段（会被 `.strict()` 校验直接拒绝）。

---

## 2. 常见贡献流程

### A. 新增史料来源与论据（Add Source / Evidence）

1. 在 `data/events/<event-id>/sources.yaml` 中追加来源记录，ID 使用小写 kebab-case（如 `src-archive-01`）。
2. 在 `data/events/<event-id>/evidence.yaml` 中追加原子化论据记录，填写：
   - `sourceIds`（至少引用 1 条有效来源 ID）
   - `status`（`verified | probable | contested | weakened | refuted`）
   - `baseConfidence`（`0..100`；非 `refuted` 状态必须 `>= 1`）
   - `falsificationCriteria`（必填）
   - 尽量附 `originalQuote` 与 `modernTranslation`
3. 在 `data/events/<event-id>/arguments.yaml` 中建立有向边连接到至少一个 `sub_claim` 或 `conclusion`（确保无孤立论据、无死胡同、无环路），并填写 `warrant` 说明推理依据。
4. 如有必要，同步更新 `timeline.yaml` 与 `perspectives.yaml`。

### B. 质疑或推翻已有论据（Refute / Revise Evidence）

若你发现了更可靠的一手材料或考古报告，足以动摇既有论据：

- **方式一（无代码门槛）**：提交 [质疑或推翻已有论据 Issue](https://github.com/ping-coder/fact-wiki/issues/new?template=challenge-evidence.yml)，附上来源与反证逻辑。
- **方式二（直接提 PR）**：
  1. 将对应论据的 `status` 调整为 `contested`、`weakened` 或 `refuted`（若为 `refuted`，置信度将归零并保留该节点记录以供审计追溯，**请勿直接删除已被引用的历史论据节点**）。
  2. 在 `detail` 中补充推翻依据与新引用来源（同步新增至 `sources.yaml`）。
  3. 不要手动修改 `claims.yaml` 来「伪造」结论变动——让引擎自动重算！
  4. 提交 PR 后，CI 会自动运行 `factwiki diff` 并在 PR 评论区贴出 **Epistemic Blast-Radius Diff**，直观展示哪些下游结论出现崩塌、降级或反向恢复（Reinstatement）。

### C. 新增历史事件（New Event）

在 `data/events/<event-id>/` 下创建全部 7 个 YAML 文件（字段定义详见 [`docs/architecture.md`](./docs/architecture.md) §2）：

1. `event.yaml` — 事件元数据与核心争点（`id` 必须与目录名完全一致）
2. `sources.yaml` — 来源书目与偏见说明
3. `evidence.yaml` — 原子化可证伪论据
4. `claims.yaml` — `sub_claim` 与 `conclusion`（形成 2–3 跳论证链）
5. `arguments.yaml` — 类型化有向边（`requires` / `supports` / `contradicts` / `qualifies`）
6. `timeline.yaml` — 按 `sortKey` 排序的关键时间节点
7. `perspectives.yaml` — 相互竞争的史学流派与证据支撑映射

---

## 3. 提交 PR 前的本地校验

```bash
# 依赖安装（推荐 Node 22 + pnpm 12）
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install --frozen-lockfile

# 类型检查
pnpm run typecheck

# 校验 Schema、引用完整性、DAG 无环、无孤儿节点及「严格推翻影响不变量」
pnpm run validate

# 单元测试
pnpm test

# 构建静态 JSON 与前端产物（验证 GitHub Pages 子路径）
pnpm run build:data
FACTWIKI_BASE=/fact-wiki/ pnpm --filter @factwiki/web build

# 可选：预览你的分支相对于 origin/main 的波及范围差异报告
git worktree add --detach /tmp/fw-base origin/main
pnpm run diff:data /tmp/fw-base/data/events ./data/events
git worktree remove /tmp/fw-base
```

> 所有 `ERROR` 级校验问题（包括 `CYCLE_DETECTED`、`ORPHAN_CLAIM`、`DEAD_END_EVIDENCE` 与 `STRICT_IMPACT_VIOLATION`）都会阻断 CI 合并。

---

## 4. 协议说明

提交工程代码即表示你同意其按 [MIT License](./LICENSE) 授权；向 `data/` 提交的历史数据语料按 **CC BY-SA 4.0** 授权。
