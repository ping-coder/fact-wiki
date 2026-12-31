## 变更摘要 / Summary

<!-- 请简述本次 PR 修改的内容、史学依据或工程动机。 -->

## 变更类型 / Change Type

- [ ] 新增历史事件图谱（`data/events/<event-id>/`）
- [ ] 新增或补充来源 / 论据（`sources.yaml` / `evidence.yaml`）
- [ ] 修订或推翻已有论据状态（如 `verified` → `weakened` / `refuted`）
- [ ] 调整论证边 / 时间轴 / 学派视角（`arguments.yaml` / `timeline.yaml` / `perspectives.yaml`）
- [ ] 引擎 / CLI / Schema 变更（`packages/`）
- [ ] 前端页面变更（`apps/web/`）
- [ ] CI / 文档 / 测试变更

## 受影响的事件与论据（若涉及 `data/events/`）

- 事件 ID：`<!-- 例如 vesuvius-pompeii-79ce -->`
- 变更的 Source / Evidence / Claim ID：`<!-- 例如 ev-regio-v-charcoal-graffito -->`
- 史料出处与 `falsificationCriteria` 说明：
  <!-- 请说明新增或修改依据如何满足可核查、可证伪原则；严禁虚构出处。 -->

> **提示**：若本 PR 改动了 `data/events/**`，CI 会自动运行 `factwiki diff` 并在本 PR 下发布或更新 **Epistemic Blast-Radius Diff** 评论，展示所有受影响的下游分论点与结论变化。

## 本地验证清单 / Verification Checklist

- [ ] 未在 `claims.yaml` 中硬编码 `status` 或 `confidence`
- [ ] 新增或修改的史料引文真实可查，已填写 `biasNote` 与 `falsificationCriteria`
- [ ] 已运行 `pnpm run typecheck`
- [ ] 已运行 `pnpm run validate`（Schema + DAG + 严格推翻影响不变量全部通过）
- [ ] 已运行 `pnpm test`
- [ ] 若涉及前端或数据构建，已运行 `pnpm run build:data && FACTWIKI_BASE=/fact-wiki/ pnpm --filter @factwiki/web build`
