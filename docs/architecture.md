# FactWiki（史鉴 · 史实维基）— Architecture & Formal Epistemic TMS Specification

> **Core Thesis:** *Every historical conclusion is accountable to its underlying evidence. Refuting ANY evidence item deterministically propagates through the dependency graph and visibly revises every reachable sub-claim and conclusion.*

This document is the canonical architectural and mathematical contract shared by `@factwiki/schema`, `@factwiki/engine`, `@factwiki/cli`, `@factwiki/web`, `data/events/`, GitHub Actions CI, and E2E verification.

---

## 1. System Overview & Monorepo Topology

FactWiki is a **GitHub-backed, statically deployable, falsifiable historical wiki**:

- **GitHub Repository (`ping-coder/fact-wiki`)** is the open, version-controlled Single Source of Truth (SSOT). All historical knowledge lives as human-readable, PR-reviewable YAML files under `data/events/<event-id>/`.
- **Same Pure Engine Everywhere (`@factwiki/engine`)**: A zero-DOM, deterministic TypeScript Truth Maintenance System (TMS) runs identically in:
  1. **Build & Validation CLI (`@factwiki/cli`)** — validates invariants, precomputes baseline states & fragility matrices, compiles static JSON into `apps/web/public/data/`, and generates PR Blast-Radius Markdown diffs.
  2. **Browser Web Application (`@factwiki/web`)** — runs live **What-If Refutation Sandboxes** directly in the user's browser with zero backend server, deployed statically to GitHub Pages (`https://ping-coder.github.io/fact-wiki/`).

```text
data/events/<event-id>/*.yaml     (GitHub SSOT — PR-reviewable historical corpus)
        │
        ▼  @factwiki/schema (Zod runtime validation + canonical TS types)
        ▼  @factwiki/engine (Deterministic Epistemic DAG & TMS evaluator)
        │
        ├──► @factwiki/cli
        │      ├── factwiki validate   (Schema + DAG + Strict Refutation Impact test)
        │      ├── factwiki build      (Compiles apps/web/public/data/index.json & events/*.json)
        │      └── factwiki diff       (PR Blast-Radius Markdown report for GitHub Actions)
        │
        └──► @factwiki/web (React + Vite + Tailwind, static GitHub Pages bundle)
               └── Live in-browser @factwiki/engine What-If Sandbox + SVG DAG + Dossier
```

### Package Ownership & Responsibilities

| Package / Directory | Name | Responsibility |
|---|---|---|
| `packages/schema` | `@factwiki/schema` | Frozen Zod schemas, TS types, YAML file layout, TMS constants, compiled JSON bundle contracts |
| `packages/engine` | `@factwiki/engine` | Pure TS deterministic DAG evaluator, What-If simulator, blast-radius & fragility matrix, graph invariant checker, diff engine |
| `packages/cli` | `@factwiki/cli` | YAML loader + CLI commands (`validate`, `build`, `diff`) |
| `apps/web` | `@factwiki/web` | Archival monograph SPA with live Refutation Sandbox, layered SVG DAG, chronology, perspectives, evidence dossier |
| `data/events/<id>` | Corpus | 7 YAML files per historical event (no hardcoded claim statuses or confidences) |
| `tests/e2e` | `@factwiki/e2e` | Playwright browser E2E & visual verification tests |

### Root Workspace Scripts

| Script | Command | Purpose |
|---|---|---|
| `pnpm run validate` | `tsx packages/cli/src/cli.ts validate --manifest data/published-manifest.json` | Validate all YAML files, DAG invariants, Strict Refutation Impact, cross-event figures/curation metadata, and strict release manifest alignment |
| `pnpm run build:data` | `tsx packages/cli/src/cli.ts build --manifest data/published-manifest.json` | Compile `apps/web/public/data/index.json` (`1.1.0`), `chronicle.json` (`1.0.0`), and `events/<id>.json` (`1.0.0`) |
| `pnpm run diff:data` | `pnpm --filter @factwiki/cli run diff` | Compute Epistemic Blast-Radius Diff between two refs/directories |
| `pnpm run build:web` | `pnpm --filter @factwiki/web run build` | Build static frontend to `apps/web/dist` (honors `FACTWIKI_BASE`) |
| `pnpm run build` | `build:data && build:web` | Full static site build |
| `pnpm test` | Unit tests across `schema`, `engine`, `cli` | Fast deterministic CI test suite |
| `pnpm run test:e2e` | `pnpm --filter @factwiki/e2e run test:e2e` | Playwright full-stack browser E2E tests |
| `pnpm run typecheck` | `pnpm -r --if-present run typecheck` | Strict TypeScript verification across all workspaces |

---

## 2. Authoring Data Model (`data/events/<event-id>/`)

Each event directory `data/events/<event-id>/` MUST contain exactly **7 YAML files**, validated strictly by `@factwiki/schema` (all schemas use `.strict()` to catch typos and forbid hardcoded computed outputs).

All IDs across the repo follow lowercase kebab-case: `^[a-z0-9]+(?:-[a-z0-9]+)*$` (length 2–80).

### 2.1 `event.yaml` (`EventMetaSchema`)

Top-level YAML object describing the historical event monograph:

```yaml
id: sample-event-1042                # Must match directory name
title: 示例史实事件标题
subtitle: 用于说明 Schema 字段结构的合成示例
englishTitle: Sample Event Schema Illustration (1042)  # optional
dateDisplay: 公元 1042 年秋
startYear: 1042                      # integer (negative for BCE, e.g., -200)
endYear: 1042                        # optional integer >= startYear
era: imperial                        # ancient | classical | imperial | early_modern | modern | contemporary
eraLabel: 示范纪元                   # optional Chinese display badge
region: 示例区域
category: archaeological_dating      # political_coup | military_campaign | diplomatic_crisis | archaeological_dating | institutional_change | social_history | party_history | revolutionary_movement | ideological_cultural | economic_policy | legal_constitutional | biographical_milestone
summary: 2–4 句史学导言……
coreQuestion: 本事件最核心的可证伪史学争点……
methodologyNote: 史料批判方法说明……  # optional
tags:
  - 示例标签
  - 史料证伪
figures:                             # optional (max 60, unique id)
  - id: sample-figure
    name: 示例人物
    role: protagonist                # protagonist | key_participant | mentioned
    roleLabel: 传主                  # optional role caption
lastUpdated: "2026-01-01"            # YYYY-MM-DD
```

> **Site-Level Optional Metadata (`data/figures.yaml` & `data/curation.yaml`)**: Independent of the per-event 7-YAML whitelist and single-event SHA-256 hash, the repository root `data/` may optionally contain `data/figures.yaml` (`FiguresRegistryFileSchema`, `schemaVersion: "1.0.0"`, storing biographical metadata such as `aliases`, `birthYear`, `deathYear`, `briefBio`, `lifeStages`) and `data/curation.yaml` (`CurationConfigFileSchema`, `schemaVersion: "1.0.0"`, storing `featuredEventIds` and optional `featuredFigureIds`). Both are validated cross-event by `factwiki validate`; unregistered event figures synthesize minimal entries automatically, and orphan registry entries warn and are excluded from `index.json`.

### 2.2 `sources.yaml` (`SourcesFileSchema`)

Top-level key `sources:` containing bibliographic/archival provenance records:

```yaml
sources:
  - id: src-archive-01
    title: 示例一手档案卷宗
    author: 示例编纂者
    year: 1043 年
    tier: primary                    # primary | contemporary | archaeological | secondary | oral
    archiveOrCitation: 示例档案馆藏卷一
    url: https://...                 # optional valid URL
    reliability: 0.78                # float 0..1
    biasNote: 说明该来源的作者立场、成书时代或馆藏局限。
    excerpt: 可选原文节录             # optional
```

### 2.3 `evidence.yaml` (`EvidenceFileSchema`)

Top-level key `evidence:` containing atomic, falsifiable evidence nodes:

```yaml
evidence:
  - id: ev-primary-record-01
    title: 示例原子化可证伪论据标题
    summary: 1–2 句精炼摘要
    detail: 详细史料考证与语境分析
    sourceIds:                       # min 1 unique source ID
      - src-archive-01
    status: verified                 # verified | probable | contested | weakened | refuted
    baseConfidence: 92               # 0..100 (MUST be >= 1 when status != 'refuted')
    category: documentary            # documentary | archaeological | quantitative | eyewitness | historiographical
    date: 1042 年                     # optional
    originalQuote: 原文引文           # optional
    modernTranslation: 白话今译       # optional
    falsificationCriteria: 明确写出何种新史料/考古发现或考证可推翻本条论据（必填！）
    tags:
      - 史料考证
```

### 2.4 `claims.yaml` (`ClaimsFileSchema`)

Top-level key `claims:` containing intermediate `sub_claim` and top-level `conclusion` propositions.

> **HARD INVARIANT:** `ClaimNodeSchema` is `.strict()` and **FORBIDS** `status`, `confidence`, `effectiveConfidence`, or any other computed field in YAML. Every claim's epistemic state is 100% derived by `@factwiki/engine`.

```yaml
claims:
  - id: sc-chronology-check
    title: 示例中间推论标题
    statement: 清晰、可证伪的史学命题陈述
    detail: 完整论证背景与推理定位
    layer: sub_claim                 # sub_claim | conclusion
    priorNote: 举证责任与适用范围说明
    consensusLabel: 学界主流共识      # optional descriptive historiography label
    tags:
      - 史料批判
```

### 2.5 `arguments.yaml` (`ArgumentsFileSchema`)

Top-level key `arguments:` containing typed directed edges forming a **strict layered DAG** (`Evidence -> sub_claim -> conclusion`, with `sub_claim -> sub_claim` permitted):

```yaml
arguments:
  - id: arg-01
    fromId: ev-primary-record-01     # MUST be an Evidence or sub_claim ID
    toId: sc-chronology-check        # MUST be a sub_claim or conclusion ID (fromId != toId)
    relation: requires               # requires | supports | contradicts | qualifies
    weight: 0.95                     # float 0.1..1.0
    warrant: 明确说明为何前件支持/必要于/反驳/限定后件
    criticality: keystone            # optional editorial hint: keystone | major | moderate | minor
```

### 2.6 `timeline.yaml` (`TimelineFileSchema`)

Top-level key `timeline:` containing chronological entries anchored to evidence & claims:

```yaml
timeline:
  - id: tl-01
    dateDisplay: 公元 1042 年 9 月
    sortKey: "1042-09-01-01"         # lexicographically sortable string
    title: 示例关键时间节点
    summary: 简明经过
    phase: 核心阶段
    scope: core                      # optional: core | context | historiography (auto-inferred if omitted)
    year: 1042                       # optional non-zero integer override when sortKey lacks year prefix
    figureIds:                       # optional subset of event.yaml figures (inherits event figures if omitted)
      - sample-figure
    evidenceIds:                     # min 1 valid evidence ID
      - ev-primary-record-01
    claimIds:                        # optional valid claim IDs (defaults to [])
      - sc-chronology-check
```

### 2.7 `perspectives.yaml` (`PerspectivesFileSchema`)

Top-level key `perspectives:` containing competing historiographical schools grounded in evidence:

```yaml
perspectives:
  - id: persp-school-a
    school: 示例史学视角甲
    summary: 概括该学派核心立场
    proponents:                      # non-empty string array
      - 示例学者甲
      - 示例学者乙
    reliesOnEvidenceIds:             # min 1 valid evidence ID
      - ev-primary-record-01
    challengedByEvidenceIds: []      # optional valid evidence IDs (defaults to [])
    supportedClaimIds:               # min 1 valid claim ID
      - cl-core-proposition
```

---

## 3. Formal Epistemic Truth Maintenance System (TMS)

All constants below are exported verbatim from `@factwiki/schema` as `TMS_CONSTANTS`.

### 3.1 Evidence Effective Strength

For every evidence node $e \in E$, given an optional sandbox override map $\Omega$ (`OverrideMap`):

$$
\text{effectiveStatus}(e) = \Omega[e].\text{status} \;\text{??}\; e.\text{status}
$$

$$
\text{effectiveBase}(e) = \Omega[e].\text{baseConfidence} \;\text{??}\; e.\text{baseConfidence}
$$

Status multipliers $m(\cdot)$:

| Status | Multiplier $m$ | Meaning |
|---|---:|---|
| `verified` | `1.00` | Independently corroborated primary/archaeological evidence |
| `probable` | `0.85` | Well-grounded evidence with minor textual or contextual uncertainty |
| `contested` | `0.55` | Active scholarly dispute or material contradiction |
| `weakened` | `0.30` | Seriously compromised reliability or contextual flaw |
| `refuted` | `0.00` | Falsified / overturned (contributes zero active strength) |

The evidence node's exact strength $s(e) \in [0, 1]$ and display confidence $c(e) \in [0, 100]$ are:

$$
s(e) = m(\text{effectiveStatus}(e)) \times \frac{\text{effectiveBase}(e)}{100}
$$

$$
c(e) = \text{round}_2(s(e) \times 100)
$$

$$
\text{isBroken}(e) \iff (\text{effectiveStatus}(e) = \texttt{refuted}) \lor (s(e) = 0)
$$

where $\text{round}_2(x) = \text{Math.round}(x \times 100) / 100$.

---

### 3.2 Topological Claim Propagation Formula

Nodes are evaluated in deterministic topological order (Kahn's algorithm with lexicographical tie-breaking by node `id`): all `Evidence` nodes first, then `sub_claim` nodes in dependency order, then `conclusion` nodes.

For any claim $c$ (`sub_claim` or `conclusion`), partition its incoming edges into four disjoint sets:

- $R(c)$: incoming `requires` edges (necessary premises)
- $S(c)$: incoming `supports` edges (corroborating premises)
- $D(c)$: incoming `contradicts` edges (defeating premises)
- $Q(c)$: incoming `qualifies` edges (scope-limiting caveats)

Let $P(c) = R(c) \cup S(c)$ be the positive premise edges. For each incoming edge $a = (u_a \to c)$ with weight $w_a \in [0.1, 1.0]$:
- If $u_a$ is an `Evidence`, $s(u_a)$ and $\text{isBroken}(u_a)$ come from §3.1.
- If $u_a$ is an already-evaluated `sub_claim`, $s(u_a) = \text{effectiveStrength}(u_a) \in [0, 1]$ (exact IEEE-754 float64, unrounded) and $\text{isBroken}(u_a) \iff \text{status}(u_a) = \texttt{collapsed}$.

#### Step 1: Positive Foundation $B_{\text{pos}}(c)$ (Zero-Saturation Blend)

$$
W_+ = \sum_{a \in P(c)} w_a, \qquad M_+ = \sum_{a \in P(c)} w_a \cdot s(u_a)
$$

$$
B_{\text{pos}}(c) =
\begin{cases}
0 & \text{if } W_+ = 0 \text{ or } M_+ = 0 \\
\alpha \cdot \dfrac{M_+}{W_+} + (1 - \alpha) \cdot \dfrac{M_+}{M_+ + K_+} & \text{otherwise}
\end{cases}
$$

with $\alpha = 0.60$ and $K_+ = 0.40$.

**Why this exact form (and NOT naive noisy-OR or flat average)?**
1. **Strict Monotonicity without Saturation:** Because $\frac{\partial}{\partial M_+}\left(\alpha \frac{M_+}{W_+} + (1-\alpha)\frac{M_+}{M_+ + K_+}\right) = \frac{\alpha}{W_+} + \frac{(1-\alpha)K_+}{(M_+ + K_+)^2} > \frac{\alpha}{W_+} > 0$ everywhere, refuting ANY active positive premise ALWAYS drops $B_{\text{pos}}(c)$ strictly—even when a claim has 8–10 corroborating supports (whereas naive noisy-OR saturates to `100.00%` and hides refutations).
2. **Sufficiency Calibration:** Unlike pure average $M_+/W_+$, the Michaelis-Menten term $\frac{M_+}{M_+ + 0.40}$ ensures a single low-weight support ($w = 0.4$) yields cautious confidence (`~65.8%`), while multi-source corroboration climbs cleanly into the `85%–93%` range.

#### Step 2: Necessary Condition Gate $G_{\text{req}}(c)$ (`requires` edges)

Split $R(c)$ into broken and intact requirements:

$$
R_{\text{broken}}(c) = \{ a \in R(c) \mid \text{isBroken}(u_a) \}, \qquad
R_{\text{intact}}(c) = R(c) \setminus R_{\text{broken}}(c), \qquad
k = |R_{\text{broken}}(c)|
$$

Over all intact `requires` edges, compute the smooth floored multiplicative gate (empty product $= 1$):

$$
g_{\text{intact}}(a) = f + (1 - f) \cdot s(u_a)^{\gamma \cdot w_a}, \qquad f = 0.25,\;\gamma = 0.80
$$

$$
G_{\text{req}}(c) = \prod_{a \in R_{\text{intact}}(c)} g_{\text{intact}}(a)
$$

**Why floored multiplicative gating ($f = 0.25 \ge \max(0.15, 0.25)$) instead of `min()` clamping or an unfloored power?**
1. A hard `min(score, s(u))` ceiling would create a flat clipping plateau where refuting an independent `supports` edge could produce `0.00` change whenever another `requires` premise was partially contested.
2. An unfloored power $s(u_a)^{\gamma w_a}$ could dip below the collapse multiplier (`0.15` or `0.25`) when $s(u_a)$ is very low, causing an upward jump when $a$ transitions from intact to broken.
3. Because $g_{\text{intact}}(a) > f = 0.25 \ge \max(C_0, C_d)$ strictly for ALL $s(u_a) \in (0, 1]$ and $w_a \in [0.1, 1.0]$, moving any `requires` edge from intact to broken ALWAYS multiplies the gate by strictly less than $1$ ($\le 0.15/0.25 = 0.60$ for $k:0\to 1$, and $< 0.25/0.25 = 1$ for $k \to k+1$) while ALSO reducing $B_{\text{pos}}$ — proving **unconditional strict downward monotonicity** across every $(s, w, k)$!

#### Step 3: Defeater Attenuation $F_{\text{defeat}}(c)$ (`contradicts` edges)

$$
M_- = \sum_{a \in D(c)} w_a \cdot s(u_a), \qquad
F_{\text{defeat}}(c) = \frac{1}{1 + \beta \cdot M_-}, \qquad \beta = 0.85
$$

- When no active defeater exists ($M_- = 0$), $F_{\text{defeat}} = 1.0$.
- Adding or strengthening a defeater strictly reduces $F_{\text{defeat}}$ without ever collapsing it to $0$ (preserving sensitivity to other edges).
- **Reinstatement:** Refuting an active `contradicts` premise drives its $w_a s(u_a) \to 0$, strictly increasing $F_{\text{defeat}} \to 1.0$ and visibly **reinstating** the claim!

#### Step 4: Scope Qualifier Factor $F_{\text{qual}}(c)$ (`qualifies` edges)

$$
F_{\text{qual}}(c) = \prod_{a \in Q(c)} \Big(1 - \lambda \cdot w_a \cdot (1 - s(u_a))\Big), \qquad \lambda = 0.12
$$

(empty product $= 1$). Because $\lambda \cdot w_a \le 0.12 < 1$, every term lies strictly in $[0.88, 1.00]$ and is strictly increasing in $s(u_a)$. When a qualifying boundary condition is weakened or refuted, it applies mild monotonic attenuation (`~1%–12%`).

#### Step 5: Raw Score, Hard Collapse Cap, & Epistemic Status Band

$$
\text{rawScore}(c) = B_{\text{pos}}(c) \cdot G_{\text{req}}(c) \cdot F_{\text{defeat}}(c) \cdot F_{\text{qual}}(c) \in [0, 1]
$$

- **If $k = |R_{\text{broken}}(c)| > 0$ (Necessary-Condition Collapse):**
  $$
  s(c) = 0.15 \cdot 0.25^{k - 1} \cdot \text{rawScore}(c) \;\le\; 0.15, \qquad c_{\text{pct}}(c) = \text{round}_2(s(c) \times 100)
  $$
  $$
  \text{status}(c) = \texttt{collapsed}
  $$
  Notice three simultaneous guarantees:
  1. Hard-capped at $\le 15\%$ (`0.15`).
  2. Strictly less than pre-refutation score for ALL $s \in (0, 1]$, $w \in [0.1, 1.0]$, and $k \ge 0$ (because $B_{\text{pos}}$ strictly drops AND the collapse transition replaces $g_{\text{intact}}(a) > 0.25$ with $0.15$ for $k:0\to 1$ or $0.25$ for $k \to k+1$, strictly shrinking the product even when pre-refutation score was already $< 15\%$ or already collapsed!).
  3. Still strictly monotonic in remaining surviving premises (`supports`, `contradicts`, `qualifies`, and remaining intact `requires`) while collapsed.
- **If $k = 0$ (All Necessary Conditions Intact):**
  $$
  s(c) = \text{rawScore}(c), \qquad c_{\text{pct}}(c) = \text{round}_2(s(c) \times 100)
  $$
  Status band from $c_{\text{pct}}(c)$:
  | Band | Condition | Chinese Label |
  |---|---|---|
  | `established` | $c_{\text{pct}} \ge 80$ and $k = 0$ | 确凿成立 |
  | `probable` | $60 \le c_{\text{pct}} < 80$ and $k = 0$ | 高度可能 |
  | `contested` | $40 \le c_{\text{pct}} < 60$ and $k = 0$ | 存在争议 |
  | `weakened` | $20 \le c_{\text{pct}} < 40$ and $k = 0$ | 显著动摇 |
  | `collapsed` | $c_{\text{pct}} < 20$ **or** $k > 0$ | 结论崩塌 |

- **Multi-Hop Domino Collapse:** Whenever a `sub_claim` reaches `status === 'collapsed'` (either via broken `requires` OR via confidence dropping below `20%`), $\text{isBroken}(\text{sub\_claim}) = \texttt{true}$, so any downstream `conclusion` that `requires` it ALSO collapses immediately!

---

### 3.3 Worked Numerical Verification

1. **Single-Claim `requires` Degradation Ladder**  
   Claim $C$ has $E_1 \xrightarrow{\text{requires } 1.0} C$ ($E_1$ base 95%), $E_2 \xrightarrow{\text{supports } 0.8} C$ ($s=0.90$), $E_3 \xrightarrow{\text{supports } 0.7} C$ ($s=0.85$):
   - $E_1$ `verified` ($s=0.95$): $B_{\text{pos}} = 0.8836$, $G_{\text{req}} = 0.9698 \implies \mathbf{85.69\%}$ (**`established`**)
   - $E_1$ `probable` ($s=0.8075$): $B_{\text{pos}} = 0.8460$, $G_{\text{req}} = 0.8821 \implies \mathbf{74.62\%}$ (**`probable`**)
   - $E_1$ `contested` ($s=0.5225$): $B_{\text{pos}} = 0.7695$, $G_{\text{req}} = 0.6962 \implies \mathbf{53.57\%}$ (**`contested`**)
   - $E_1$ `weakened` ($s=0.285$): $B_{\text{pos}} = 0.7040$, $G_{\text{req}} = 0.5247 \implies \mathbf{36.94\%}$ (**`weakened`**)
   - $E_1$ `refuted` ($s=0.00$): $k=1$, $B_{\text{pos}} = 0.6223 \implies 0.15 \times 0.6223 = \mathbf{9.33\%}$ (**`collapsed`**, $\Delta = -76.36\%$)

2. **High-Fan-In Zero-Saturation Proof**  
   Claim $C$ has 8 identical `supports` ($w=0.8, s=0.9 \implies W_+ = 6.4, M_+ = 5.76$):
   - Baseline: $B_{\text{pos}} = 0.60(0.90) + 0.40(5.76/6.16) = \mathbf{91.40\%}$ (`established`)
   - Refute any 1 of the 8 supports ($M_+ = 5.04$): $B_{\text{pos}} = 0.60(0.7875) + 0.40(5.04/5.44) = \mathbf{84.31\%}$ ($\Delta = \mathbf{-7.09\%}$)

3. **Defeater Reinstatement**  
   Claim $C$ has $B_{\text{pos}} = 0.862$ and $E_d \xrightarrow{\text{contradicts } 0.9} C$ ($E_d$ verified at 90%, $M_- = 0.81$):
   - Baseline: $F_{\text{defeat}} = \frac{1}{1 + 0.85 \times 0.81} = 0.5922 \implies \mathbf{51.05\%}$ (**`contested`**)
   - Refute $E_d$: $M_- = 0 \implies F_{\text{defeat}} = 1.00 \implies \mathbf{86.20\%}$ (**`established`**, $\Delta = \mathbf{+35.15\%}$, `isReinstatement = true`)

---

### 3.4 Perspective Viability Formula

For every `Perspective` $p$ in `perspectives.yaml`, the engine computes live viability under the active `EvaluationState`:

$$
\bar{s}_{\text{relied}} = \frac{1}{|R_p|}\sum_{e \in R_p} s(e), \quad
\bar{s}_{\text{claims}} = \frac{1}{|C_p|}\sum_{c \in C_p} s(c), \quad
\bar{s}_{\text{chal}} = \begin{cases} 0 & \text{if } H_p = \emptyset \\ \frac{1}{|H_p|}\sum_{e \in H_p} s(e) & \text{otherwise} \end{cases}
$$

$$
\text{viabilityScore}(p) = \text{round}_2\!\left(\frac{0.45\,\bar{s}_{\text{relied}} + 0.55\,\bar{s}_{\text{claims}}}{1 + 0.35\,\bar{s}_{\text{chal}}} \times 100\right)
$$

Status bands: `dominant` ($\ge 72$), `viable` ($50\text{–}71.99$), `pressured` ($28\text{–}49.99$), `undermined` ($< 28$).

---

### 3.5 Impact Tracing, Blast Radius, and Fragility Matrix

#### Status Change Classification (`StatusChangeKind`)
Given `CLAIM_STATUS_RANK` (`collapsed: 0 < weakened: 1 < contested: 2 < probable: 3 < established: 4`):
- `baseline !== 'collapsed' && simulated === 'collapsed'` $\implies$ `'collapsed'`
- `baseline === 'collapsed' && simulated !== 'collapsed'` $\implies$ `'reinstated'`
- `rank(simulated) < rank(baseline)` $\implies$ `'downgraded'`
- `rank(simulated) > rank(baseline)` $\implies$ `'upgraded'`
- `simulated === baseline` $\implies$ `'unchanged'`

Additionally, `isReinstatement` is `true` whenever `confidenceDelta >= 0.01` AND at least one propagation path from a weakened/refuted evidence item to the claim has `netPolarity === 'positive'` (i.e., passed through an odd number of `contradicts` edges, lifting the target via defeater neutralization) OR `statusChange === 'reinstated'`.

#### Propagation Path Polarity (Exact Precedence)
For any simple directed path $e \xrightarrow{r_1} v_1 \xrightarrow{r_2} \dots \xrightarrow{r_m} c$ from an overridden evidence node $e$ to a claim $c$, count the number of `contradicts` edges $n_{\text{contra}}$:
1. If $n_{\text{contra}}$ is **odd** (`1, 3, ...`) $\implies$ `netPolarity = 'positive'` (refuting $e$ weakens a defeater, helping/reinstating $c$).
2. Else ($n_{\text{contra}}$ is **even**: `0, 2, ...`) and the path contains at least one `qualifies` edge $\implies$ `netPolarity = 'qualifying'`.
3. Else ($n_{\text{contra}}$ is **even** and no `qualifies` edges) $\implies$ `netPolarity = 'negative'` (refuting $e$ hurts $c$).

#### Keystone Definition & Ranking (`FragilityMatrix`)
For every evidence node $e \in E$, `computeBlastRadius(event, e.id, 'refuted')` evaluates `simulateOverrides(event, { [e.id]: { status: 'refuted' } })`.
- **Metric Scope (`EvidenceBlastRadius` & `ImpactMetrics`)**: `maxConfidenceDrop`, `maxConfidenceGain`, and `totalAbsoluteDelta` are computed over **`conclusion`-layer claims (`layer === 'conclusion'`)**, while `affectedClaimIds`, `affectedClaims`, and `impacts` include both `sub_claim` and `conclusion` layers.
- `isKeystone = (collapsedConclusionIds.length >= 1) || (maxConfidenceDrop >= 15)`.
- `keystoneRanking`: evidence IDs sorted descending by tuple:
  1. `collapsedConclusionIds.length` (desc)
  2. `maxConfidenceDrop` (desc)
  3. `totalAbsoluteDelta` (desc)
  4. `affectedConclusionIds.length` (desc)
  5. `evidenceId` (asc lexicographical tie-breaker)
- `mostLethalEvidenceId = keystoneRanking[0] ?? null`.

---

## 4. Graph Integrity & Strict Refutation Impact Invariants

`validateGraphInvariants(event)` in `@factwiki/engine` MUST enforce ALL of the following as hard validation errors (`valid === false` if any error exists):

1. **Global ID Uniqueness (`DUPLICATE_ID`)**: Every `source`, `evidence`, `claim`, `argument`, `timeline`, and `perspective` ID within an event is unique.
2. **Referential Integrity (`MISSING_REFERENCE`)**: Every `sourceIds`, `fromId`, `toId`, `evidenceIds`, `claimIds`, `reliesOnEvidenceIds`, `challengedByEvidenceIds`, and `supportedClaimIds` resolves to an existing entity of the correct kind.
3. **Layered Graph Discipline (`INVALID_EDGE_LAYER`)**: For every argument edge:
   - `fromId` MUST be an `evidence` or `sub_claim` node (conclusions cannot feed backward into premises).
   - `toId` MUST be a `sub_claim` or `conclusion` node (arguments cannot target evidence nodes).
4. **Strict DAG / Cycle Rejection (`CYCLE_DETECTED`)**: Zero directed cycles anywhere in the graph; any cycle reports the exact node cycle path `[v1, v2, ..., v1]`.
5. **Zero Orphan Claims (`ORPHAN_CLAIM`)**: Every `sub_claim` and `conclusion` MUST have at least one incoming positive (`requires` or `supports`) edge. Every `sub_claim` MUST also have at least one outgoing edge toward another claim so no intermediate claim is a dangling dead-end.
6. **Non-Zero Positive Baseline (`ZERO_POSITIVE_BASELINE`)**: Every claim MUST have `baseline.positiveMass > 0` (at least one non-refuted positive premise in baseline) so defeaters and qualifiers cannot be masked by an identically-zero product.
7. **Zero Dead-End Evidence (`DEAD_END_EVIDENCE`)**: Every `evidence` item MUST have at least one directed path to at least one `conclusion`.
8. **Strict Refutation Impact Invariant (`STRICT_IMPACT_VIOLATION`)**:
   - For **every** evidence item $e$ whose baseline status is NOT `'refuted'` (so baseline $s(e) > 0$):
   - Find every claim $c$ (`sub_claim` or `conclusion`) reachable from $e$ via a directed path of edges in `{requires, supports, contradicts, qualifies}` (specifically checking all `requires`/`supports`/`contradicts` paths, and `qualifies` paths too since $F_{\text{qual}}$ is strictly monotonic).
   - Run `simulateOverrides(event, { [e.id]: { status: 'refuted' } })`.
   - Assert for every such reachable claim $c$ that:
     $$|\text{confidenceDelta}(c)| \ge 0.01 \quad \lor \quad \text{statusChange}(c) \neq \texttt{unchanged}$$
   - If any reachable claim shows zero visible change (for example due to an accidental opposite-polarity diamond cancellation or ultra-attenuated 4-hop chain), emit `STRICT_IMPACT_VIOLATION` with the exact `[e.id, c.id]` pair and paths!

---

## 5. Engine Public API Contract (`@factwiki/engine`)

`@factwiki/engine` MUST export the following pure, deterministic, zero-DOM functions (all inputs/outputs typed by `@factwiki/schema`):

```ts
export function topologicalSortEvent(event: EventData): {
  order: string[];
  cycle: string[] | null;
};

export function evaluateEvent(
  event: EventData,
  overrides?: OverrideMap,
): EvaluationState;

export function simulateOverrides(
  event: EventData,
  overrides: OverrideMap,
): ImpactReport;

export function computeBlastRadius(
  event: EventData,
  evidenceId: string,
  targetStatus?: EvidenceStatus, // default: 'refuted'
): EvidenceBlastRadius;

export function computeFragilityMatrix(event: EventData): FragilityMatrix;

export function validateGraphInvariants(event: EventData): ValidationResult;

export function diffEvaluations(
  baseEvent: EventData | null,
  headEvent: EventData | null,
): EventDiffReport;

export function formatDiffMarkdown(reports: EventDiffReport[]): string;
```

---

## 6. Compiled Static JSON Contract & Deployment

`@factwiki/cli` compiles all validated events in `data/events/*/` into `apps/web/public/data/` (gitignored; built cleanly during local dev and CI/CD):

- `apps/web/public/data/index.json` — conforms strictly to `CompiledSiteIndexSchema` (`schemaVersion: "1.1.0"`), containing 8-metric `stats` (including `totalFigures`), top-level `yearRange`, `events[]` (with deterministic TMS Epistemic Heat Index `hotnessScore`/`hotnessBreakdown`/`hotReason`, `publishedAt`, `revision`, `isPreviewDraft`, `figures`, `coreYears`), active `figures[]`, and `yearStats[]`
- `apps/web/public/data/chronicle.json` — lazy-loaded cross-event timeline index conforming strictly to `CompiledChronicleSchema` (`schemaVersion: "1.0.0"`), pre-sorted by `compareChronicleSortKeys` (supporting BCE negative years) with resolved `year`, `scope`, and `figureIds`/`figuresInherited`
- `apps/web/public/data/events/<event-id>.json` — conforms strictly to `CompiledEventSchema` (`schemaVersion: "1.0.0"`)

### Base-Path & GitHub Pages Routing Strategy

- `apps/web/vite.config.ts` reads `base: normalizeBase(process.env.FACTWIKI_BASE)` (default `'/'`; GitHub Pages sets `FACTWIKI_BASE=/fact-wiki/`).
- The web app fetches data using `${import.meta.env.BASE_URL}data/index.json`, `${import.meta.env.BASE_URL}data/chronicle.json` (lazy-loaded on biographical detail and chronicle views), and `${import.meta.env.BASE_URL}data/events/${id}.json`, guaranteeing identical behavior at `/` and `/fact-wiki/`.
- Client-side routes use **HashRouter**:
  - `#/` — Editorial Home showcase (6-tile live metrics, dual-system quick guide, deduplicated hot/latest showcase)
  - `#/archive` — Full Archive Catalog (search including figure names/aliases, era/12-category/status filters, 5 sort modes, grid/compact toggle)
  - `#/archive/figures` & `#/archive/figures/:figureId` — Biographical Guide (《史记》体例: tiered protagonist/related directory, sticky age-annotated left timeline axis, single-year focus & ScrollSpy full-bio modes)
  - `#/archive/chronicle` & `#/archive/chronicle/:year` — Chronicle Guide (《资治通鉴》体例: normalized non-zero year slugs incl. BCE, era/century/decade heat axis, event-grouped & cross-event chronicle stream views, `historiography`/`context` isolation toggle)
  - `#/event/:id` — Monograph page supporting deep links `?tab=conclusions|graph|timeline|perspectives|evidence&entry=<tl-id>&node=<node-id>`
  - `#/methodology` — Formal TMS formula & live playground

### Published Release Manifest (`data/published-manifest.json`) & Anti-Bypass Gate

- Public releases are gated by `data/published-manifest.json` (`{ "schemaVersion": "1.0.0", "events": [...] }`), validated strictly by `PublishedManifestSchema` (`.strict()`, unique `eventId`, 64-char lowercase hex `contentSha256`, ISO-8601 `approvedAt`, optional positive integer `revision`; zero private draft/review/path fields permitted).
- `contentSha256` is computed deterministically over the 7 canonical YAML files in ascending filename order (`SORTED_EVENT_YAML_FILES`), normalizing `\r\n` and `\r` to `\n`, framed with explicit byte-length file boundaries (`computeEventBundleContentSha256` in `@factwiki/schema`, `computeEventContentSha256` in `@factwiki/cli`), while rejecting any extra non-7-YAML or sidecar files in the event directory.
- `factwiki validate --data-dir <dir>` validates staging directories without requiring a manifest (and accepts optional `--figures <path>` / `--curation <path>` or auto-discovers sibling files); passing `--manifest <path>` enforces strict 1-to-1 alignment between `data/events/`, `published-manifest.json`, and `contentSha256`. `factwiki build` additionally supports `--generated-at <iso>` and `--preview-manifest <path>` (mutually exclusive with `--manifest`, marking unpublished or modified drafts with `isPreviewDraft: true`). `verify:dist` verifies that `<dataOutDir>/` contains strictly `index.json`, `chronicle.json`, and `events/*.json`, aligned 1-to-1 with the manifest, zero `isPreviewDraft: true`, zero orphan figures, and zero fictional-fixture or preview leakage.

### Local Private Preview Mode (`VITE_FACTWIKI_PREVIEW=1`)

- Setting `VITE_FACTWIKI_PREVIEW=1` (with optional `VITE_FACTWIKI_PREVIEW_LABEL`, defaulting to `私有预演模式 · 未发布草稿，仅限内部审阅`) builds `@factwiki/web` with a sticky top preview banner, renders `PreviewDraftBadge` on unpublished draft cards, and neutralizes all external write/jump links targeting `ping-coder/fact-wiki` into non-destructive disabled preview controls.
- When `VITE_FACTWIKI_PREVIEW` is unset (default production / GitHub Pages build), Vite aliases `@preview-controls` to the production no-op module (`PreviewBanner` and `PreviewDraftBadge` both return `null`) so zero preview markup or copy is bundled into `apps/web/dist/`.
