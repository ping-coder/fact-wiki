import { describe, expect, it } from 'vitest';
import {
  EvaluationStateSchema,
  EventDiffReportSchema,
  FragilityMatrixSchema,
  ImpactReportSchema,
  ValidationResultSchema,
  type EventData,
} from '@factwiki/schema';
import {
  computeBlastRadius,
  computeFragilityMatrix,
  computePathPolarity,
  diffEvaluations,
  evaluateEvent,
  formatDiffMarkdown,
  simulateOverrides,
  topologicalSortEvent,
  validateGraphInvariants,
} from '../src/index.js';

function makeBaseEvent(overrides?: Partial<EventData>): EventData {
  const base: EventData = {
    event: {
      id: 'fictional-unit-event',
      title: '虚构测试事件',
      subtitle: '用于验证 TMS 认识论引擎的隔离虚构图谱',
      dateDisplay: '虚构纪年 1042 年',
      startYear: 1042,
      era: 'imperial',
      region: '虚构北境档案城',
      category: 'archaeological_dating',
      summary: '这是一份用于严格测试论据与结论强关联传播机制的标准虚构测试样本。',
      coreQuestion: '核心论据被推翻时，下游推论与结论是否必然级联重算？',
      tags: ['虚构测试'],
      lastUpdated: '2026-01-01',
    },
    sources: [
      {
        id: 'src-1',
        title: '测试一手档案甲',
        author: '史官甲',
        year: '630',
        tier: 'primary',
        archiveOrCitation: '档案卷一',
        reliability: 0.9,
        biasNote: '存在官方修史视角偏差。',
      },
      {
        id: 'src-2',
        title: '测试考古报告乙',
        author: '考古队乙',
        year: '2018',
        tier: 'archaeological',
        archiveOrCitation: '报告卷二',
        reliability: 0.95,
        biasNote: '依赖封闭地层断代。',
      },
    ],
    evidence: [
      {
        id: 'ev-1',
        title: '核心必要论据一',
        summary: '核心必要前提论据摘要。',
        detail: '核心必要前提论据的完整考证说明与文献出处分析。',
        sourceIds: ['src-1'],
        status: 'verified',
        baseConfidence: 95,
        category: 'documentary',
        falsificationCriteria: '若发现同期原始诏书证明此记载系伪造，则本论据被推翻。',
        tags: ['核心'],
      },
      {
        id: 'ev-2',
        title: '佐证论据二',
        summary: '独立交叉佐证论据摘要。',
        detail: '独立交叉佐证论据的完整考证说明与文献出处分析。',
        sourceIds: ['src-2'],
        status: 'verified',
        baseConfidence: 90,
        category: 'archaeological',
        falsificationCriteria: '若碳十四复测推翻年代归属，则本论据被推翻。',
        tags: ['佐证'],
      },
      {
        id: 'ev-3',
        title: '佐证论据三',
        summary: '第三方文献印证摘要。',
        detail: '第三方文献印证的完整考证说明与文献出处分析。',
        sourceIds: ['src-1'],
        status: 'verified',
        baseConfidence: 85,
        category: 'eyewitness',
        falsificationCriteria: '若证实该目击记录系后世补作，则本论据被推翻。',
        tags: ['目击'],
      },
    ],
    claims: [
      {
        id: 'cl-1',
        title: '核心历史结论一',
        statement: '综合必要前提与交叉佐证，核心历史命题成立。',
        detail: '该核心历史结论直接依赖于必要前提与多项独立佐证。',
        layer: 'conclusion',
        priorNote: '建立在多源互证之上。',
        tags: ['结论'],
      },
    ],
    arguments: [
      {
        id: 'arg-1',
        fromId: 'ev-1',
        toId: 'cl-1',
        relation: 'requires',
        weight: 1.0,
        warrant: '论据一是结论一不可或缺的必要前提。',
        criticality: 'keystone',
      },
      {
        id: 'arg-2',
        fromId: 'ev-2',
        toId: 'cl-1',
        relation: 'supports',
        weight: 0.8,
        warrant: '论据二从考古角度独立支持结论一。',
      },
      {
        id: 'arg-3',
        fromId: 'ev-3',
        toId: 'cl-1',
        relation: 'supports',
        weight: 0.7,
        warrant: '论据三从目击视角进一步支持结论一。',
      },
    ],
    timeline: [
      {
        id: 'tl-1',
        dateDisplay: '虚构纪年 1042 年 9 月',
        sortKey: '1042-09-01',
        title: '关键节点发生',
        summary: '由核心论据一与二共同支撑的时间轴节点。',
        phase: '核心阶段',
        evidenceIds: ['ev-1', 'ev-2'],
        claimIds: ['cl-1'],
      },
    ],
    perspectives: [
      {
        id: 'persp-1',
        school: '主流考证派',
        summary: '依托核心必要论据与交叉佐证支持核心结论。',
        proponents: ['学者甲'],
        reliesOnEvidenceIds: ['ev-1', 'ev-2'],
        challengedByEvidenceIds: [],
        supportedClaimIds: ['cl-1'],
      },
    ],
  };

  return {
    ...base,
    ...overrides,
  };
}

describe('@factwiki/engine — TMS propagation math & worked verifications', () => {
  it('matches the exact 5-band requires degradation ladder from docs/architecture.md §3.3', () => {
    const event = makeBaseEvent();

    const sVerified = evaluateEvent(event, {});
    expect(EvaluationStateSchema.parse(sVerified).claims['cl-1']?.effectiveConfidence).toBe(85.69);
    expect(sVerified.claims['cl-1']?.status).toBe('established');

    const sProbable = evaluateEvent(event, { 'ev-1': { status: 'probable' } });
    expect(sProbable.claims['cl-1']?.effectiveConfidence).toBe(74.62);
    expect(sProbable.claims['cl-1']?.status).toBe('probable');

    const sContested = evaluateEvent(event, { 'ev-1': { status: 'contested' } });
    expect(sContested.claims['cl-1']?.effectiveConfidence).toBe(53.57);
    expect(sContested.claims['cl-1']?.status).toBe('contested');

    const sWeakened = evaluateEvent(event, { 'ev-1': { status: 'weakened' } });
    expect(sWeakened.claims['cl-1']?.effectiveConfidence).toBe(36.94);
    expect(sWeakened.claims['cl-1']?.status).toBe('weakened');

    const sRefuted = evaluateEvent(event, { 'ev-1': { status: 'refuted' } });
    expect(sRefuted.claims['cl-1']?.effectiveConfidence).toBe(9.33);
    expect(sRefuted.claims['cl-1']?.status).toBe('collapsed');
    expect(sRefuted.claims['cl-1']?.brokenRequirementIds).toEqual(['ev-1']);
    expect(sRefuted.claims['cl-1']?.brokenPremiseIds).toEqual(['ev-1']);
  });

  it('prevents upward jumps and 0.00 cancellations when breaking low-strength or multiple requires edges', () => {
    // Counterexample 1 from QA audit: k: 0 -> 1 with very low requires strength (s=0.03 and s=0.003)
    for (const baseConf of [10, 1]) {
      const event = makeBaseEvent({
        evidence: [
          {
            id: 'ev-req',
            title: '极弱必要论据',
            summary: '低强度必要前提。',
            detail: '低强度必要前提用于验证无条件单调下降。',
            sourceIds: ['src-1'],
            status: 'weakened',
            baseConfidence: baseConf,
            category: 'documentary',
            falsificationCriteria: '找到直接反证即可推翻。',
            tags: [],
          },
          {
            id: 'ev-sup',
            title: '强佐证论据',
            summary: '强力支持论据。',
            detail: '强力支持论据用于检验崩塌截断不会反跳升高。',
            sourceIds: ['src-2'],
            status: 'verified',
            baseConfidence: 95,
            category: 'archaeological',
            falsificationCriteria: '地层复核推翻即可证伪。',
            tags: [],
          },
        ],
        arguments: [
          {
            id: 'arg-req',
            fromId: 'ev-req',
            toId: 'cl-1',
            relation: 'requires',
            weight: 1.0,
            warrant: '必要条件。',
          },
          {
            id: 'arg-sup',
            fromId: 'ev-sup',
            toId: 'cl-1',
            relation: 'supports',
            weight: 1.0,
            warrant: '强支持。',
          },
        ],
        timeline: [
          {
            id: 'tl-1',
            dateDisplay: '1042',
            sortKey: '1042',
            title: '节点',
            summary: '摘要说明。',
            phase: '阶段',
            evidenceIds: ['ev-req', 'ev-sup'],
            claimIds: ['cl-1'],
          },
        ],
        perspectives: [
          {
            id: 'persp-1',
            school: '学派',
            summary: '学派摘要说明。',
            proponents: ['学者'],
            reliesOnEvidenceIds: ['ev-req'],
            challengedByEvidenceIds: [],
            supportedClaimIds: ['cl-1'],
          },
        ],
      });

      const before = evaluateEvent(event, {}).claims['cl-1']!;
      const after = evaluateEvent(event, { 'ev-req': { status: 'refuted' } })
        .claims['cl-1']!;
      expect(after.effectiveStrength).toBeLessThan(before.effectiveStrength);
      expect(after.effectiveConfidence).toBeLessThan(before.effectiveConfidence);
      expect(after.status).toBe('collapsed');
      expect(after.effectiveConfidence).toBeLessThanOrEqual(15);
    }

    // Counterexample 2 from QA audit: k: 1 -> 2 with weakened 2nd requires + 3 strong supports
    const twoReqEvent = makeBaseEvent({
      evidence: [
        {
          id: 'ev-req-1',
          title: '必要前提一',
          summary: '必要前提一摘要。',
          detail: '必要前提一完整考证细节。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 90,
          category: 'documentary',
          falsificationCriteria: '推翻条件一。',
          tags: [],
        },
        {
          id: 'ev-req-2',
          title: '必要前提二',
          summary: '必要前提二摘要。',
          detail: '必要前提二完整考证细节。',
          sourceIds: ['src-1'],
          status: 'weakened',
          baseConfidence: 83, // s ~ 0.249
          category: 'documentary',
          falsificationCriteria: '推翻条件二。',
          tags: [],
        },
        {
          id: 'ev-s1',
          title: '支持一',
          summary: '支持一摘要。',
          detail: '支持一完整说明。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 95,
          category: 'archaeological',
          falsificationCriteria: '推翻条件三。',
          tags: [],
        },
        {
          id: 'ev-s2',
          title: '支持二',
          summary: '支持二摘要。',
          detail: '支持二完整说明。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 95,
          category: 'archaeological',
          falsificationCriteria: '推翻条件四。',
          tags: [],
        },
        {
          id: 'ev-s3',
          title: '支持三',
          summary: '支持三摘要。',
          detail: '支持三完整说明。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 95,
          category: 'archaeological',
          falsificationCriteria: '推翻条件五。',
          tags: [],
        },
      ],
      arguments: [
        { id: 'a1', fromId: 'ev-req-1', toId: 'cl-1', relation: 'requires', weight: 1.0, warrant: '必要前提一' },
        { id: 'a2', fromId: 'ev-req-2', toId: 'cl-1', relation: 'requires', weight: 1.0, warrant: '必要前提二' },
        { id: 'a3', fromId: 'ev-s1', toId: 'cl-1', relation: 'supports', weight: 1.0, warrant: '支持一' },
        { id: 'a4', fromId: 'ev-s2', toId: 'cl-1', relation: 'supports', weight: 1.0, warrant: '支持二' },
        { id: 'a5', fromId: 'ev-s3', toId: 'cl-1', relation: 'supports', weight: 1.0, warrant: '支持三' },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '时间节点',
          summary: '时间节点摘要。',
          phase: '阶段',
          evidenceIds: ['ev-req-1'],
          claimIds: ['cl-1'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '学派一',
          summary: '学派一摘要。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-req-1'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-1'],
        },
      ],
    });

    const k1 = evaluateEvent(twoReqEvent, {
      'ev-req-1': { status: 'refuted' },
    }).claims['cl-1']!;
    const k2 = evaluateEvent(twoReqEvent, {
      'ev-req-1': { status: 'refuted' },
      'ev-req-2': { status: 'refuted' },
    }).claims['cl-1']!;

    expect(k1.status).toBe('collapsed');
    expect(k2.status).toBe('collapsed');
    expect(k2.effectiveConfidence).toBeLessThan(k1.effectiveConfidence);
    expect(k2.effectiveStrength).toBeLessThan(k1.effectiveStrength);
    expect(k2.brokenRequirementIds).toEqual(['ev-req-1', 'ev-req-2']);
  });

  it('proves unconditional downward monotonicity across a full (s, w, k) grid for requires edges', () => {
    const strengths = [1, 5, 10, 25, 40, 60, 85, 100];
    const weights = [0.1, 0.3, 0.5, 0.8, 1.0];

    for (const w of weights) {
      for (const baseConf of strengths) {
        const event = makeBaseEvent({
          evidence: [
            {
              id: 'ev-r1',
              title: '必要前提甲',
              summary: '网格检验必要前提甲。',
              detail: '网格检验必要前提甲详细说明。',
              sourceIds: ['src-1'],
              status: 'verified',
              baseConfidence: baseConf,
              category: 'documentary',
              falsificationCriteria: '推翻条件甲。',
              tags: [],
            },
            {
              id: 'ev-r2',
              title: '必要前提乙',
              summary: '网格检验必要前提乙。',
              detail: '网格检验必要前提乙详细说明。',
              sourceIds: ['src-1'],
              status: 'verified',
              baseConfidence: baseConf,
              category: 'documentary',
              falsificationCriteria: '推翻条件乙。',
              tags: [],
            },
            {
              id: 'ev-sup',
              title: '强佐证',
              summary: '网格检验强佐证。',
              detail: '网格检验强佐证详细说明。',
              sourceIds: ['src-2'],
              status: 'verified',
              baseConfidence: 95,
              category: 'archaeological',
              falsificationCriteria: '推翻条件丙。',
              tags: [],
            },
          ],
          arguments: [
            { id: 'a-r1', fromId: 'ev-r1', toId: 'cl-1', relation: 'requires', weight: w, warrant: '必要甲' },
            { id: 'a-r2', fromId: 'ev-r2', toId: 'cl-1', relation: 'requires', weight: w, warrant: '必要乙' },
            { id: 'a-s1', fromId: 'ev-sup', toId: 'cl-1', relation: 'supports', weight: 1.0, warrant: '支持' },
          ],
          timeline: [
            {
              id: 'tl-1',
              dateDisplay: '1042',
              sortKey: '1042',
              title: '节点',
              summary: '节点摘要。',
              phase: '阶段',
              evidenceIds: ['ev-r1'],
              claimIds: ['cl-1'],
            },
          ],
          perspectives: [
            {
              id: 'persp-1',
              school: '学派',
              summary: '学派摘要。',
              proponents: ['学者'],
              reliesOnEvidenceIds: ['ev-r1'],
              challengedByEvidenceIds: [],
              supportedClaimIds: ['cl-1'],
            },
          ],
        });

        const s0 = evaluateEvent(event, {}).claims['cl-1']!;
        const s1 = evaluateEvent(event, { 'ev-r1': { status: 'refuted' } }).claims['cl-1']!;
        const s2 = evaluateEvent(event, {
          'ev-r1': { status: 'refuted' },
          'ev-r2': { status: 'refuted' },
        }).claims['cl-1']!;

        expect(s1.effectiveStrength).toBeLessThan(s0.effectiveStrength);
        expect(s2.effectiveStrength).toBeLessThan(s1.effectiveStrength);
        expect(s1.effectiveConfidence).toBeLessThanOrEqual(15);
        expect(s2.effectiveConfidence).toBeLessThanOrEqual(15);
      }
    }
  });

  it('reinstates a collapsed conclusion and repairs broken requirements when baseline-refuted evidence is restored', () => {
    const event = makeBaseEvent({
      evidence: makeBaseEvent().evidence.map((ev) =>
        ev.id === 'ev-1' ? { ...ev, status: 'refuted' as const, baseConfidence: 95 } : ev,
      ),
    });

    const baseEval = evaluateEvent(event, {});
    expect(baseEval.claims['cl-1']?.status).toBe('collapsed');
    expect(baseEval.claims['cl-1']?.brokenRequirementIds).toEqual(['ev-1']);

    const restoreReport = simulateOverrides(event, {
      'ev-1': { status: 'verified' },
    });
    const trace = restoreReport.affectedConclusions[0]!;
    expect(trace.baselineStatus).toBe('collapsed');
    expect(trace.simulatedStatus).toBe('established');
    expect(trace.statusChange).toBe('reinstated');
    expect(trace.isReinstatement).toBe(true);
    expect(trace.repairedRequirements).toEqual(['ev-1']);
    expect(trace.newlyBrokenRequirements).toEqual([]);
    expect(trace.confidenceDelta).toBe(76.36);
  });

  it('triggers downstream domino collapse when an upstream sub_claim collapses via <20% confidence (not broken requires)', () => {
    const event = makeBaseEvent({
      evidence: [
        {
          id: 'ev-weak-sup',
          title: '微弱单一佐证',
          summary: '支撑中间推论的唯一佐证。',
          detail: '被削弱后导致中间推论置信度跌破 20% 从而自然崩塌。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 85,
          category: 'documentary',
          falsificationCriteria: '推翻条件一。',
          tags: [],
        },
        {
          id: 'ev-strong-sup',
          title: '独立强佐证',
          summary: '直接支持顶层结论的强佐证。',
          detail: '尽管此佐证完好，但一旦必要中间推论跌破 20% 崩塌，顶层结论仍会级联崩塌。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 95,
          category: 'archaeological',
          falsificationCriteria: '推翻条件二。',
          tags: [],
        },
      ],
      claims: [
        {
          id: 'sc-mid',
          title: '中间推论',
          statement: '仅由单一佐证支持的中间推论。',
          detail: '当佐证被设为 weakened（基础置信度降低）时其置信度跌破 20% 并崩塌。',
          layer: 'sub_claim',
          priorNote: '中间推论说明。',
          tags: [],
        },
        {
          id: 'cl-1',
          title: '顶层核心结论',
          statement: '将中间推论作为必要前提的顶层结论。',
          detail: '测试中间推论置信度跌破 20% 后的多米诺崩塌传播。',
          layer: 'conclusion',
          priorNote: '顶层结论说明。',
          tags: [],
        },
      ],
      arguments: [
        { id: 'a1', fromId: 'ev-weak-sup', toId: 'sc-mid', relation: 'supports', weight: 0.4, warrant: '支持中间推论' },
        { id: 'a2', fromId: 'sc-mid', toId: 'cl-1', relation: 'requires', weight: 0.9, warrant: '必要中间前提' },
        { id: 'a3', fromId: 'ev-strong-sup', toId: 'cl-1', relation: 'supports', weight: 0.9, warrant: '强力支持结论' },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '节点',
          summary: '摘要说明。',
          phase: '阶段',
          evidenceIds: ['ev-weak-sup'],
          claimIds: ['cl-1'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '学派',
          summary: '摘要说明。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-weak-sup'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-1'],
        },
      ],
    });

    const report = simulateOverrides(event, {
      'ev-weak-sup': { status: 'weakened', baseConfidence: 20 }, // s = 0.06 -> sc-mid < 20% -> collapsed
    });
    expect(report.simulated.claims['sc-mid']?.status).toBe('collapsed');
    expect(report.simulated.claims['sc-mid']?.effectiveConfidence).toBeLessThan(20);
    expect(report.simulated.claims['cl-1']?.status).toBe('collapsed');
    expect(report.simulated.claims['cl-1']?.brokenRequirementIds).toEqual(['sc-mid']);
  });

  it('maintains strict monotonic degradation on high fan-in (8 supports, zero saturation)', () => {
    const evidence = Array.from({ length: 8 }, (_, idx) => ({
      id: `ev-s-${idx + 1}`,
      title: `独立支持论据 ${idx + 1}`,
      summary: '高扇入独立佐证摘要。',
      detail: '用于验证高扇入情况下绝不出现 100% 饱和掩盖推翻效应。',
      sourceIds: ['src-1'],
      status: 'verified' as const,
      baseConfidence: 90,
      category: 'documentary' as const,
      falsificationCriteria: '若发现该史料伪造则推翻。',
      tags: [],
    }));
    const args = evidence.map((ev, idx) => ({
      id: `arg-s-${idx + 1}`,
      fromId: ev.id,
      toId: 'cl-1',
      relation: 'supports' as const,
      weight: 0.8,
      warrant: '独立支持。',
    }));
    const event = makeBaseEvent({
      evidence,
      arguments: args,
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '事件',
          summary: '事件摘要。',
          phase: '阶段',
          evidenceIds: ['ev-s-1'],
          claimIds: ['cl-1'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '学派',
          summary: '学派摘要。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-s-1'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-1'],
        },
      ],
    });

    const baseline = evaluateEvent(event);
    expect(baseline.claims['cl-1']?.effectiveConfidence).toBe(91.4);
    expect(baseline.claims['cl-1']?.status).toBe('established');

    for (const ev of evidence) {
      const report = simulateOverrides(event, { [ev.id]: { status: 'refuted' } });
      expect(report.affectedConclusions).toHaveLength(1);
      expect(report.affectedConclusions[0]?.simulatedConfidence).toBe(84.31);
      expect(report.affectedConclusions[0]?.confidenceDelta).toBe(-7.09);
    }
  });

  it('supports contradicts defeat and full reinstatement when defeater is refuted', () => {
    const event = makeBaseEvent({
      evidence: [
        {
          id: 'ev-pos-1',
          title: '正面支持一',
          summary: '正面支持一摘要。',
          detail: '正面支持一完整史料考证。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 92,
          category: 'documentary',
          falsificationCriteria: '推翻正面支持一的条件。',
          tags: [],
        },
        {
          id: 'ev-pos-2',
          title: '正面支持二',
          summary: '正面支持二摘要。',
          detail: '正面支持二完整史料考证。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 88,
          category: 'archaeological',
          falsificationCriteria: '推翻正面支持二的条件。',
          tags: [],
        },
        {
          id: 'ev-defeater',
          title: '强力反驳论据',
          summary: '直接反驳核心结论的反证。',
          detail: '该反证处于 verified 状态，压低核心结论至 contested 区间。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 90,
          category: 'documentary',
          falsificationCriteria: '若证实该反证系后世窜改，则反驳失效、结论恢复。',
          tags: ['反证'],
        },
      ],
      arguments: [
        { id: 'arg-p1', fromId: 'ev-pos-1', toId: 'cl-1', relation: 'supports', weight: 0.9, warrant: '支持一' },
        { id: 'arg-p2', fromId: 'ev-pos-2', toId: 'cl-1', relation: 'supports', weight: 0.8, warrant: '支持二' },
        { id: 'arg-def', fromId: 'ev-defeater', toId: 'cl-1', relation: 'contradicts', weight: 0.9, warrant: '直接反驳结论一' },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '节点',
          summary: '时间节点摘要。',
          phase: '阶段',
          evidenceIds: ['ev-pos-1', 'ev-defeater'],
          claimIds: ['cl-1'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '正方学派',
          summary: '依托正面证据支持核心结论。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-pos-1'],
          challengedByEvidenceIds: ['ev-defeater'],
          supportedClaimIds: ['cl-1'],
        },
      ],
    });

    const report = simulateOverrides(event, {
      'ev-defeater': { status: 'refuted' },
    });
    expect(ImpactReportSchema.parse(report)).toBeTruthy();

    const trace = report.affectedConclusions[0]!;
    expect(trace.baselineStatus).toBe('contested');
    expect(trace.simulatedStatus).toBe('established');
    expect(trace.statusChange).toBe('upgraded');
    expect(trace.isReinstatement).toBe(true);
    expect(trace.confidenceDelta).toBeGreaterThan(30);
    expect(trace.propagationPaths[0]?.netPolarity).toBe('positive');
    expect(report.metrics.reinstatedOrUpgradedConclusions).toBe(1);
    expect(report.metrics.maxConfidenceGain).toBe(trace.confidenceDelta);

    // Perspective viability improves when its challenging evidence is refuted
    expect(report.affectedPerspectiveIds).toContain('persp-1');
    expect(
      report.simulated.perspectives['persp-1']!.viabilityScore,
    ).toBeGreaterThan(report.baseline.perspectives['persp-1']!.viabilityScore);
    expect(report.simulated.perspectives['persp-1']!.activeChallengeCount).toBe(0);
  });

  it('propagates multi-hop domino collapse (Evidence -> sub_claim -> sub_claim -> conclusion) and qualifies attenuation', () => {
    const event = makeBaseEvent({
      evidence: [
        {
          id: 'ev-root',
          title: '底层铭文论据',
          summary: '底层必要铭文摘要。',
          detail: '支撑一层推论的底层必要铭文详细说明。',
          sourceIds: ['src-2'],
          status: 'verified',
          baseConfidence: 94,
          category: 'archaeological',
          falsificationCriteria: '推翻铭文年代即可证伪。',
          tags: [],
        },
        {
          id: 'ev-qual',
          title: '边界限定条件',
          summary: '限定结论适用范围的证据。',
          detail: '若此限定论据被削弱或推翻，将对结论造成温和衰减。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 90,
          category: 'historiographical',
          falsificationCriteria: '推翻适用范围前提即可证伪。',
          tags: [],
        },
      ],
      claims: [
        {
          id: 'sc-hop1',
          title: '中间推论一',
          statement: '第一层中间推论陈述。',
          detail: '直接依赖底层铭文的中间推论。',
          layer: 'sub_claim',
          priorNote: '一层推论说明。',
          tags: [],
        },
        {
          id: 'sc-hop2',
          title: '中间推论二',
          statement: '第二层中间推论陈述。',
          detail: '依赖中间推论一的二层推论。',
          layer: 'sub_claim',
          priorNote: '二层推论说明。',
          tags: [],
        },
        {
          id: 'cl-top',
          title: '顶层核心结论',
          statement: '由二层推论导出的核心结论。',
          detail: '检验三跳级联崩塌与限定边衰减。',
          layer: 'conclusion',
          priorNote: '顶层结论说明。',
          tags: [],
        },
      ],
      arguments: [
        { id: 'arg-1', fromId: 'ev-root', toId: 'sc-hop1', relation: 'requires', weight: 0.95, warrant: '必要一层' },
        { id: 'arg-2', fromId: 'sc-hop1', toId: 'sc-hop2', relation: 'requires', weight: 0.9, warrant: '必要二层' },
        { id: 'arg-3', fromId: 'sc-hop2', toId: 'cl-top', relation: 'requires', weight: 0.9, warrant: '必要三层' },
        { id: 'arg-4', fromId: 'ev-qual', toId: 'cl-top', relation: 'qualifies', weight: 0.8, warrant: '限定范围' },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042-09-12',
          sortKey: '1042-09-12',
          title: '铭文题记',
          summary: '铭文留存时间点。',
          phase: '前夕',
          evidenceIds: ['ev-root'],
          claimIds: ['sc-hop1', 'cl-top'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '考古修正派',
          summary: '基于多层考古推理得出结论。',
          proponents: ['考古学家'],
          reliesOnEvidenceIds: ['ev-root'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-top'],
        },
      ],
    });

    const topo = topologicalSortEvent(event);
    expect(topo.cycle).toBeNull();
    expect(topo.order).toEqual([
      'ev-qual',
      'ev-root',
      'sc-hop1',
      'sc-hop2',
      'cl-top',
    ]);

    const dominoReport = simulateOverrides(event, {
      'ev-root': { status: 'refuted' },
    });
    expect(dominoReport.simulated.claims['sc-hop1']?.status).toBe('collapsed');
    expect(dominoReport.simulated.claims['sc-hop2']?.status).toBe('collapsed');
    expect(dominoReport.simulated.claims['cl-top']?.status).toBe('collapsed');
    expect(dominoReport.simulated.claims['cl-top']?.effectiveConfidence).toBe(0);
    expect(dominoReport.affectedTimelineIds).toEqual(['tl-1']);

    const qualReport = simulateOverrides(event, {
      'ev-qual': { status: 'refuted' },
    });
    const qualTrace = qualReport.affectedConclusions[0]!;
    expect(qualTrace.confidenceDelta).toBeLessThan(0);
    expect(Math.abs(qualTrace.confidenceDelta)).toBeGreaterThan(1);
    expect(Math.abs(qualTrace.confidenceDelta)).toBeLessThan(15);
    expect(qualTrace.propagationPaths[0]?.netPolarity).toBe('qualifying');

    // Verify netPolarity precedence rule from #72
    expect(computePathPolarity(['contradicts', 'qualifies'])).toBe('positive');
    expect(computePathPolarity(['contradicts', 'contradicts', 'qualifies'])).toBe('qualifying');
    expect(computePathPolarity(['contradicts', 'contradicts'])).toBe('negative');
    expect(computePathPolarity(['requires', 'supports'])).toBe('negative');
  });

  it('handles diamond DAGs, blast-radius computation, and deterministic keystone ranking', () => {
    const event = makeBaseEvent({
      evidence: [
        {
          id: 'ev-shared',
          title: '共享关键论据',
          summary: '同时通向两条支路的核心论据。',
          detail: '在菱形 DAG 中同时通过两条路径支撑结论。',
          sourceIds: ['src-1'],
          status: 'verified',
          baseConfidence: 92,
          category: 'documentary',
          falsificationCriteria: '证伪条件一。',
          tags: [],
        },
        {
          id: 'ev-minor',
          title: '次要辅助论据',
          summary: '弱权重辅助佐证。',
          detail: '仅通过单条低权重 supports 边支持结论。',
          sourceIds: ['src-2'],
          status: 'probable',
          baseConfidence: 70,
          category: 'historiographical',
          falsificationCriteria: '证伪条件二。',
          tags: [],
        },
      ],
      claims: [
        {
          id: 'sc-left',
          title: '左支推论',
          statement: '菱形左支推论陈述。',
          detail: '由共享论据支持的左支推论。',
          layer: 'sub_claim',
          priorNote: '左支。',
          tags: [],
        },
        {
          id: 'sc-right',
          title: '右支推论',
          statement: '菱形右支推论陈述。',
          detail: '由共享论据支持的右支推论。',
          layer: 'sub_claim',
          priorNote: '右支。',
          tags: [],
        },
        {
          id: 'cl-join',
          title: '汇合结论',
          statement: '由左右两支推论共同汇合的核心结论。',
          detail: '验证菱形 DAG 多路径追踪与脆弱度矩阵。',
          layer: 'conclusion',
          priorNote: '汇合结论。',
          tags: [],
        },
      ],
      arguments: [
        { id: 'a-1', fromId: 'ev-shared', toId: 'sc-left', relation: 'requires', weight: 0.9, warrant: '左支必要' },
        { id: 'a-2', fromId: 'ev-shared', toId: 'sc-right', relation: 'supports', weight: 0.8, warrant: '右支支持' },
        { id: 'a-3', fromId: 'sc-left', toId: 'cl-join', relation: 'requires', weight: 0.9, warrant: '左支汇合' },
        { id: 'a-4', fromId: 'sc-right', toId: 'cl-join', relation: 'supports', weight: 0.7, warrant: '右支汇合' },
        { id: 'a-5', fromId: 'ev-minor', toId: 'cl-join', relation: 'supports', weight: 0.4, warrant: '次要支持' },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '节点',
          summary: '时间轴摘要。',
          phase: '阶段',
          evidenceIds: ['ev-shared'],
          claimIds: ['cl-join'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '学派',
          summary: '学派摘要。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-shared'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-join'],
        },
      ],
    });

    const validation = validateGraphInvariants(event);
    expect(ValidationResultSchema.parse(validation).valid).toBe(true);
    expect(validation.checkedEvidenceCount).toBe(2);
    expect(validation.verifiedRefutationPairs).toBe(4); // ev-shared -> 3 claims, ev-minor -> 1 claim

    const matrix = computeFragilityMatrix(event);
    expect(FragilityMatrixSchema.parse(matrix)).toBeTruthy();
    expect(matrix.mostLethalEvidenceId).toBe('ev-shared');
    expect(matrix.keystoneRanking).toEqual(['ev-shared', 'ev-minor']);
    expect(matrix.byEvidence['ev-shared']?.isKeystone).toBe(true);
    expect(matrix.byEvidence['ev-shared']?.collapsedConclusionIds).toEqual(['cl-join']);

    // Diamond paths: ev-shared has TWO distinct simple paths to cl-join
    const joinTrace = matrix.byEvidence['ev-shared']?.impacts.find(
      (i) => i.claimId === 'cl-join',
    );
    expect(joinTrace?.propagationPaths).toHaveLength(2);

    const clVuln = matrix.byClaim['cl-join']!;
    expect(clVuln.vulnerableTo[0]?.evidenceId).toBe('ev-shared');
    expect(clVuln.vulnerableTo[0]?.causesCollapse).toBe(true);
    expect(clVuln.vulnerableTo[0]?.viaRequires).toBe(true);
    expect(clVuln.vulnerableTo[0]?.shortestPathLength).toBe(2);

    expect(() => computeBlastRadius(event, 'ev-nonexistent')).toThrow(
      /does not exist/,
    );
  });
});

describe('@factwiki/engine — Graph invariants & rejection tests', () => {
  it('rejects directed cycles with exact cycle path and throws on evaluateEvent', () => {
    const cyclic = makeBaseEvent({
      claims: [
        {
          id: 'sc-a',
          title: '循环推论甲',
          statement: '循环推论甲陈述。',
          detail: '与推论乙构成环路。',
          layer: 'sub_claim',
          priorNote: '测试环路',
          tags: [],
        },
        {
          id: 'sc-b',
          title: '循环推论乙',
          statement: '循环推论乙陈述。',
          detail: '与推论甲构成环路。',
          layer: 'sub_claim',
          priorNote: '测试环路',
          tags: [],
        },
        {
          id: 'cl-1',
          title: '结论一',
          statement: '由推论乙支持的结论。',
          detail: '结论完整说明。',
          layer: 'conclusion',
          priorNote: '测试',
          tags: [],
        },
      ],
      arguments: [
        { id: 'a1', fromId: 'ev-1', toId: 'sc-a', relation: 'supports', weight: 0.8, warrant: '证据支持甲' },
        { id: 'a2', fromId: 'sc-a', toId: 'sc-b', relation: 'supports', weight: 0.8, warrant: '甲支持乙' },
        { id: 'a3', fromId: 'sc-b', toId: 'sc-a', relation: 'supports', weight: 0.8, warrant: '乙循环支持甲' },
        { id: 'a4', fromId: 'sc-b', toId: 'cl-1', relation: 'supports', weight: 0.8, warrant: '乙支持结论' },
      ],
    });

    const topo = topologicalSortEvent(cyclic);
    expect(topo.cycle).toEqual(['sc-a', 'sc-b', 'sc-a']);
    expect(() => evaluateEvent(cyclic)).toThrow(/cyclic/i);

    const validation = validateGraphInvariants(cyclic);
    expect(validation.valid).toBe(false);
    const cycleErr = validation.errors.find((e) => e.code === 'CYCLE_DETECTED');
    expect(cycleErr).toBeDefined();
    expect(cycleErr?.path).toEqual(['sc-a', 'sc-b', 'sc-a']);
  });

  it('rejects orphan claims, dead-end evidence, invalid edge layers, duplicate IDs, missing refs, and zero positive baseline', () => {
    const broken = makeBaseEvent({
      evidence: [
        ...makeBaseEvent().evidence,
        {
          id: 'ev-dead-end',
          title: '死端孤立论据',
          summary: '没有任何连边通向结论的论据。',
          detail: '应触发 DEAD_END_EVIDENCE 错误。',
          sourceIds: ['src-missing'],
          status: 'verified',
          baseConfidence: 80,
          category: 'documentary',
          falsificationCriteria: '证伪条件有效。',
          tags: [],
        },
      ],
      claims: [
        ...makeBaseEvent().claims,
        {
          id: 'cl-orphan',
          title: '孤立结论',
          statement: '没有正面论据支撑的孤立结论。',
          detail: '应触发 ORPHAN_CLAIM 错误。',
          layer: 'conclusion',
          priorNote: '测试孤立节点。',
          tags: [],
        },
        {
          id: 'sc-dangling',
          title: '悬空中间推论',
          statement: '没有指向下游结论的悬空推论。',
          detail: '应触发 ORPHAN_CLAIM 错误。',
          layer: 'sub_claim',
          priorNote: '测试悬空节点。',
          tags: [],
        },
      ],
      arguments: [
        ...makeBaseEvent().arguments,
        {
          id: 'arg-dangling',
          fromId: 'ev-1',
          toId: 'sc-dangling',
          relation: 'supports',
          weight: 0.7,
          warrant: '指向悬空推论。',
        },
        {
          id: 'arg-bad-layer',
          fromId: 'cl-1',
          toId: 'sc-dangling',
          relation: 'supports',
          weight: 0.5,
          warrant: '非法反向边：结论指向推论。',
        },
      ],
    });

    const validation = validateGraphInvariants(broken, 'different-dir-id');
    expect(validation.valid).toBe(false);
    const codes = new Set(validation.errors.map((e) => e.code));
    expect(codes.has('EVENT_ID_MISMATCH')).toBe(true);
    expect(codes.has('MISSING_REFERENCE')).toBe(true);
    expect(codes.has('INVALID_EDGE_LAYER')).toBe(true);
    expect(codes.has('ORPHAN_CLAIM')).toBe(true);
    expect(codes.has('DEAD_END_EVIDENCE')).toBe(true);

    // Explicitly verify DUPLICATE_ID and EMPTY_FALSIFICATION_CRITERIA
    const dupAndEmpty = makeBaseEvent({
      evidence: makeBaseEvent().evidence.map((ev, i) =>
        i === 0 ? { ...ev, falsificationCriteria: '  ' } : ev,
      ),
      sources: [
        ...makeBaseEvent().sources,
        {
          ...makeBaseEvent().sources[0]!,
          id: 'ev-1', // collides with evidence ID
        },
      ],
    });
    const dupRes = validateGraphInvariants(dupAndEmpty);
    expect(dupRes.valid).toBe(false);
    expect(dupRes.errors.some((e) => e.code === 'DUPLICATE_ID')).toBe(true);
    expect(
      dupRes.errors.some((e) => e.code === 'EMPTY_FALSIFICATION_CRITERIA'),
    ).toBe(true);
  });

  it('rejects ZERO_POSITIVE_BASELINE when a claim only has a baseline-refuted positive premise', () => {
    const event = makeBaseEvent({
      evidence: [
        {
          id: 'ev-only',
          title: '基线已推翻的唯一正面论据',
          summary: '基线为 refuted 的唯一论据。',
          detail: '导致下游结论基线正面质量为 0。',
          sourceIds: ['src-1'],
          status: 'refuted',
          baseConfidence: 80,
          category: 'documentary',
          falsificationCriteria: '推翻条件。',
          tags: [],
        },
      ],
      arguments: [
        {
          id: 'arg-1',
          fromId: 'ev-only',
          toId: 'cl-1',
          relation: 'supports',
          weight: 0.8,
          warrant: '唯一正面支持。',
        },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateDisplay: '1042',
          sortKey: '1042',
          title: '节点',
          summary: '摘要说明。',
          phase: '阶段',
          evidenceIds: ['ev-only'],
          claimIds: ['cl-1'],
        },
      ],
      perspectives: [
        {
          id: 'persp-1',
          school: '学派',
          summary: '摘要说明。',
          proponents: ['学者'],
          reliesOnEvidenceIds: ['ev-only'],
          challengedByEvidenceIds: [],
          supportedClaimIds: ['cl-1'],
        },
      ],
    });

    const validation = validateGraphInvariants(event);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.code === 'ZERO_POSITIVE_BASELINE')).toBe(true);
  });

  it('detects STRICT_IMPACT_VIOLATION if opposite-polarity paths accidentally cancel to 0.00% delta', () => {
    // Craft an exact cancellation: ev-cancel simultaneously supports and contradicts cl-1
    // tuned so B_pos(with ev) * F_defeat(with ev) rounds to the exact same 2-decimal percentage as without ev.
    const baseSup = {
      id: 'ev-anchor',
      title: '基石论据',
      summary: '提供稳定基线的正面论据。',
      detail: '提供正面支持基础，用于构造对称抵消测试用例。',
      sourceIds: ['src-1'],
      status: 'verified' as const,
      baseConfidence: 90,
      category: 'documentary' as const,
      falsificationCriteria: '证伪条件。',
      tags: [],
    };
    // Find a weight pair where positive boost and defeater penalty cancel within < 0.005%
    let foundCancelEvent: EventData | null = null;
    for (let wConInt = 10; wConInt <= 100; wConInt += 1) {
      const wCon = wConInt / 100;
      const candidate = makeBaseEvent({
        evidence: [
          baseSup,
          {
            id: 'ev-cancel',
            title: '自相抵消测试论据',
            summary: '同时以支持与反驳指向同一结论的病态论据。',
            detail: '仅用于验证 STRICT_IMPACT_VIOLATION 守卫能够捕获零净变化路径。',
            sourceIds: ['src-2'],
            status: 'weakened',
            baseConfidence: 10, // s = 0.03
            category: 'historiographical',
            falsificationCriteria: '证伪条件。',
            tags: [],
          },
        ],
        arguments: [
          { id: 'a-anchor', fromId: 'ev-anchor', toId: 'cl-1', relation: 'supports', weight: 1.0, warrant: '锚定支持' },
          { id: 'a-sup', fromId: 'ev-cancel', toId: 'cl-1', relation: 'supports', weight: 0.1, warrant: '微弱支持' },
          { id: 'a-con', fromId: 'ev-cancel', toId: 'cl-1', relation: 'contradicts', weight: wCon, warrant: '对冲反驳' },
        ],
        timeline: [
          {
            id: 'tl-1',
            dateDisplay: '1042',
            sortKey: '1042',
            title: '节点',
            summary: '节点摘要。',
            phase: '阶段',
            evidenceIds: ['ev-anchor', 'ev-cancel'],
            claimIds: ['cl-1'],
          },
        ],
        perspectives: [
          {
            id: 'persp-1',
            school: '学派',
            summary: '学派摘要。',
            proponents: ['学者'],
            reliesOnEvidenceIds: ['ev-anchor'],
            challengedByEvidenceIds: [],
            supportedClaimIds: ['cl-1'],
          },
        ],
      });
      const rep = simulateOverrides(candidate, { 'ev-cancel': { status: 'refuted' } });
      const trace = rep.affectedConclusions.find((t) => t.claimId === 'cl-1');
      if (!trace || Math.abs(trace.confidenceDelta) < 0.01) {
        foundCancelEvent = candidate;
        break;
      }
    }

    expect(foundCancelEvent).not.toBeNull();
    const validation = validateGraphInvariants(foundCancelEvent!);
    expect(validation.valid).toBe(false);
    expect(
      validation.errors.some(
        (e) =>
          e.code === 'STRICT_IMPACT_VIOLATION' &&
          e.nodeIds.includes('ev-cancel') &&
          e.nodeIds.includes('cl-1'),
      ),
    ).toBe(true);
  });
});

describe('@factwiki/engine — diffEvaluations & formatDiffMarkdown', () => {
  it('computes epistemic diff & renders rich Markdown PR Blast-Radius Report', () => {
    const baseEvent = makeBaseEvent();
    const headEvent: EventData = {
      ...baseEvent,
      evidence: baseEvent.evidence.map((ev) =>
        ev.id === 'ev-1' ? { ...ev, status: 'refuted' } : ev,
      ),
    };

    const diff = diffEvaluations(baseEvent, headEvent);
    expect(EventDiffReportSchema.parse(diff)).toBeTruthy();
    expect(diff.changeType).toBe('modified');
    expect(diff.evidenceChanges).toHaveLength(1);
    expect(diff.evidenceChanges[0]).toMatchObject({
      evidenceId: 'ev-1',
      changeType: 'modified',
      beforeStatus: 'verified',
      afterStatus: 'refuted',
    });
    expect(diff.conclusionChanges).toHaveLength(1);
    expect(diff.conclusionChanges[0]).toMatchObject({
      claimId: 'cl-1',
      changeType: 'shifted',
      beforeStatus: 'established',
      afterStatus: 'collapsed',
      statusChange: 'collapsed',
      beforeConfidence: 85.69,
      afterConfidence: 9.33,
      confidenceDelta: -76.36,
    });

    const md = formatDiffMarkdown([diff]);
    expect(md).toContain('Epistemic Blast-Radius Diff');
    expect(md).toContain('`ev-1`');
    expect(md).toContain('`cl-1`');
    expect(md).toContain('💥 崩塌');
    expect(md).toContain('-76.36%');

    // Unchanged diff produces clean no-impact message
    const unchanged = diffEvaluations(baseEvent, baseEvent);
    expect(unchanged.changeType).toBe('unchanged');
    expect(unchanged.evidenceChanges).toHaveLength(0);
    expect(unchanged.conclusionChanges).toHaveLength(0);
    expect(formatDiffMarkdown([unchanged])).toContain('未引起任何史料论据或史学结论');

    // Added & removed events
    const added = diffEvaluations(null, baseEvent);
    expect(added.changeType).toBe('added');
    expect(added.conclusionChanges).toHaveLength(1);
    const removed = diffEvaluations(baseEvent, null);
    expect(removed.changeType).toBe('removed');
    expect(removed.evidenceChanges).toHaveLength(3);
  });
});
