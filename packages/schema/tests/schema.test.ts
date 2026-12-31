import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  ArgumentsFileSchema,
  ClaimNodeSchema,
  ClaimsFileSchema,
  CompiledEventSchema,
  CompiledSiteIndexSchema,
  EventDataSchema,
  EventMetaSchema,
  EvidenceFileSchema,
  EvidenceItemSchema,
  PerspectivesFileSchema,
  SourcesFileSchema,
  TMS_CONSTANTS,
  TimelineFileSchema,
} from '../src/index.js';

const SAMPLE_EVENT_YAML = `
id: vesuvius-pompeii-79ce
title: 庞贝古城毁灭与维苏威火山喷发日期考
subtitle: 传世书信与 2018 年炭笔题记之间的可证伪史实博弈
englishTitle: Eruption of Mount Vesuvius and Pompeii Dating (79 CE)
dateDisplay: 公元 79 年秋（传统说 8 月 24 日，考古修正倾向 10 月下旬）
startYear: 79
era: classical
eraLabel: 罗马帝国早期
region: 意大利 · 坎帕尼亚
category: archaeological_dating
summary: 围绕维苏威火山摧毁庞贝的具体月份，小普林尼书信抄本传统与近代植物学、钱币学及 2018 年第五区炭笔铭文构成经典可证伪史学案例。
coreQuestion: 维苏威火山毁灭庞贝究竟发生在公元 79 年 8 月 24 日，还是 10 月下旬？
methodologyNote: 兼顾拉丁语写本谱系批判与庞贝第五区最新发掘地层学证据。
tags:
  - 罗马史
  - 考古断代
  - 史料证伪
lastUpdated: "2026-01-01"
`;

const SAMPLE_SOURCES_YAML = `
sources:
  - id: src-pliny-letters
    title: 小普林尼书信集（卷六第 16、20 封）
    author: 小普林尼（Pliny the Younger）
    year: 约 106–107 年
    tier: contemporary
    archiveOrCitation: Epistulae VI.16, VI.20（中世纪抄本谱系存在异文）
    reliability: 0.78
    biasNote: 事后约二十五年应塔西佗之请追忆叔父遇难经过，日期受中世纪抄写传讹影响显著。
  - id: src-regio-v-2018
    title: 庞贝第五区“带花园之家”炭笔铭文考古简报
    author: Massimo Osanna 等（庞贝考古公园）
    year: "2018"
    tier: archaeological
    archiveOrCitation: Parco Archeologico di Pompei, Regio V Insula 5 发掘报告（2018 年 10 月公布）
    reliability: 0.94
    biasNote: 炭笔题记无年份署款，其归属公元 79 年依赖封闭火山灰层位与屋主修缮工期判断。
`;

const SAMPLE_EVIDENCE_YAML = `
evidence:
  - id: ev-charcoal-graffito
    title: 第五区炭笔铭文标明“十一月朔日前第十六日”（10 月 17 日）
    summary: 庞贝第五区一座正在粉刷修缮的房屋墙面发现脆弱炭笔题记 XVI K NOV，对应公历 10 月 17 日。
    detail: 2018 年发掘于封闭火山浮石堆积层之下的灰泥墙面，炭笔字迹极易磨损，按拉丁历法记为 10 月 17 日，若属公元 79 年，则火山喷发不可能早于该日。
    sourceIds:
      - src-regio-v-2018
    status: verified
    baseConfidence: 92
    category: archaeological
    date: "79-10-17"
    originalQuote: "XVI K NOV in[d]ulsit pro masumis esurit[ioni]"
    modernTranslation: "十月十七日，他纵情大吃了一顿。"
    falsificationCriteria: 若地层复核或微痕测年证明该炭笔铭文书于公元 78 年或更早且在粉刷前保存逾一年，或证明该墙面非 79 年封存层，则此论据被推翻。
    tags:
      - 铭文
      - 关键论据
`;

const SAMPLE_CLAIMS_YAML = `
claims:
  - id: sc-mid-october-terminus
    title: 庞贝城在公元 79 年 10 月 17 日仍处于正常生活状态
    statement: 至少截至公元 79 年 10 月 17 日，庞贝第五区居民仍在进行室内修缮与日常活动。
    detail: 易损炭笔题记留存于未完工修缮墙面，为火山喷发提供了明确的最早时间下限（terminus post quem）。
    layer: sub_claim
    priorNote: 依赖封闭地层与炭笔保存周期判断。
    tags:
      - 时间下限
  - id: cl-autumn-eruption
    title: 维苏威火山毁灭庞贝发生于公元 79 年秋季（10 月下旬）而非 8 月 24 日
    statement: 综合炭笔铭文与秋季物候证据，毁灭庞贝的喷发更可能发生于公元 79 年 10 月下旬。
    detail: 只要 10 月 17 日的 79 年断代成立，传统 8 月 24 日说即无法维系。
    layer: conclusion
    priorNote: 需同时对照小普林尼书信抄本异文进行综合评估。
    consensusLabel: 近年学界主流倾向
    tags:
      - 核心结论
`;

const SAMPLE_ARGUMENTS_YAML = `
arguments:
  - id: arg-01
    fromId: ev-charcoal-graffito
    toId: sc-mid-october-terminus
    relation: requires
    weight: 0.95
    warrant: 10 月 17 日炭笔铭文是证明庞贝于该日仍有人活动的直接必要前提。
    criticality: keystone
  - id: arg-02
    fromId: sc-mid-october-terminus
    toId: cl-autumn-eruption
    relation: requires
    weight: 0.9
    warrant: 若庞贝在 10 月 17 日仍正常运转，则毁灭性喷发必然晚于该日。
    criticality: keystone
`;

const SAMPLE_TIMELINE_YAML = `
timeline:
  - id: tl-graffito-written
    dateDisplay: 公元 79 年 10 月 17 日
    sortKey: "0079-10-17-01"
    title: 第五区修缮工匠或住户留下炭笔题记
    summary: 墙面留下标明 XVI K NOV 的炭笔涂鸦，旋即被数日后的火山浮石永久封存。
    phase: 喷发前夕
    evidenceIds:
      - ev-charcoal-graffito
    claimIds:
      - sc-mid-october-terminus
`;

const SAMPLE_PERSPECTIVES_YAML = `
perspectives:
  - id: persp-autumn-revision
    school: 现代考古秋季喷发说（10 月下旬）
    summary: 综合铭文、钱币、物候与风向，主张喷发晚于 10 月 17 日。
    proponents:
      - Massimo Osanna
      - Grete Stefani
    reliesOnEvidenceIds:
      - ev-charcoal-graffito
    challengedByEvidenceIds: []
    supportedClaimIds:
      - cl-autumn-eruption
`;

describe('@factwiki/schema', () => {
  it('parses a complete set of 7 valid event YAML files into EventData', () => {
    const event = EventMetaSchema.parse(parseYaml(SAMPLE_EVENT_YAML));
    const { sources } = SourcesFileSchema.parse(parseYaml(SAMPLE_SOURCES_YAML));
    const { evidence } = EvidenceFileSchema.parse(
      parseYaml(SAMPLE_EVIDENCE_YAML),
    );
    const { claims } = ClaimsFileSchema.parse(parseYaml(SAMPLE_CLAIMS_YAML));
    const { arguments: args } = ArgumentsFileSchema.parse(
      parseYaml(SAMPLE_ARGUMENTS_YAML),
    );
    const { timeline } = TimelineFileSchema.parse(
      parseYaml(SAMPLE_TIMELINE_YAML),
    );
    const { perspectives } = PerspectivesFileSchema.parse(
      parseYaml(SAMPLE_PERSPECTIVES_YAML),
    );

    const assembled = EventDataSchema.parse({
      event,
      sources,
      evidence,
      claims,
      arguments: args,
      timeline,
      perspectives,
    });

    expect(assembled.event.id).toBe('vesuvius-pompeii-79ce');
    expect(assembled.evidence).toHaveLength(1);
    expect(assembled.claims).toHaveLength(2);
    expect(assembled.arguments).toHaveLength(2);
  });

  it('strictly rejects hardcoded status or confidence fields in claims.yaml', () => {
    const badClaimWithStatus = {
      id: 'cl-bad',
      title: '非法硬编码状态',
      statement: '结论不允许在 YAML 中手写状态或置信度。',
      detail: '状态必须完全由 TMS 引擎从证据图谱动态计算得出。',
      layer: 'conclusion',
      priorNote: '测试约束',
      status: 'established',
    };
    expect(() => ClaimNodeSchema.parse(badClaimWithStatus)).toThrow();

    const badClaimWithConfidence = {
      id: 'cl-bad-2',
      title: '非法硬编码置信度',
      statement: '结论不允许手写 confidence 字段。',
      detail: '状态必须完全由 TMS 引擎从证据图谱动态计算得出。',
      layer: 'sub_claim',
      priorNote: '测试约束',
      confidence: 95,
    };
    expect(() => ClaimNodeSchema.parse(badClaimWithConfidence)).toThrow();
  });

  it('rejects non-refuted evidence with baseConfidence < 1 or missing falsificationCriteria', () => {
    const zeroConfEvidence = {
      id: 'ev-zero',
      title: '零置信度未推翻论据',
      summary: '非 refuted 论据不可设置 baseConfidence 为 0。',
      detail: '如果未推翻前有效强度已为 0，推翻它不会产生任何变化。',
      sourceIds: ['src-1'],
      status: 'verified',
      baseConfidence: 0,
      category: 'documentary',
      falsificationCriteria: '找到反证即可推翻。',
    };
    expect(() => EvidenceItemSchema.parse(zeroConfEvidence)).toThrow();

    const missingFalsification = {
      ...zeroConfEvidence,
      baseConfidence: 80,
      falsificationCriteria: '',
    };
    expect(() => EvidenceItemSchema.parse(missingFalsification)).toThrow();

    // Refuted evidence is allowed to have baseConfidence = 0
    const refutedEvidence = {
      ...zeroConfEvidence,
      status: 'refuted',
      baseConfidence: 0,
    };
    expect(() => EvidenceItemSchema.parse(refutedEvidence)).not.toThrow();
  });

  it('rejects self-loops, out-of-range weights, invalid IDs, and endYear < startYear', () => {
    expect(() =>
      ArgumentsFileSchema.parse({
        arguments: [
          {
            id: 'arg-self',
            fromId: 'sc-1',
            toId: 'sc-1',
            relation: 'supports',
            weight: 0.5,
            warrant: '自环应当被拒绝',
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      ArgumentsFileSchema.parse({
        arguments: [
          {
            id: 'arg-low-weight',
            fromId: 'ev-1',
            toId: 'cl-1',
            relation: 'supports',
            weight: 0.05,
            warrant: '权重低于 0.1 应当被拒绝',
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      EventMetaSchema.parse({
        ...parseYaml(SAMPLE_EVENT_YAML),
        startYear: 626,
        endYear: 620,
      }),
    ).toThrow();

    expect(() =>
      EventMetaSchema.parse({
        ...parseYaml(SAMPLE_EVENT_YAML),
        id: 'Invalid_Upper_ID',
      }),
    ).toThrow();
  });

  it('validates CompiledEvent and CompiledSiteIndex bundle schemas', () => {
    const event = EventMetaSchema.parse(parseYaml(SAMPLE_EVENT_YAML));
    const { sources } = SourcesFileSchema.parse(parseYaml(SAMPLE_SOURCES_YAML));
    const { evidence } = EvidenceFileSchema.parse(
      parseYaml(SAMPLE_EVIDENCE_YAML),
    );
    const { claims } = ClaimsFileSchema.parse(parseYaml(SAMPLE_CLAIMS_YAML));
    const { arguments: args } = ArgumentsFileSchema.parse(
      parseYaml(SAMPLE_ARGUMENTS_YAML),
    );
    const { timeline } = TimelineFileSchema.parse(
      parseYaml(SAMPLE_TIMELINE_YAML),
    );
    const { perspectives } = PerspectivesFileSchema.parse(
      parseYaml(SAMPLE_PERSPECTIVES_YAML),
    );

    const compiledEvent = CompiledEventSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt: '2026-01-01T00:00:00.000Z',
      event,
      sources,
      evidence,
      claims,
      arguments: args,
      timeline,
      perspectives,
      baseline: {
        eventId: event.id,
        overrides: {},
        evidence: {
          'ev-charcoal-graffito': {
            id: 'ev-charcoal-graffito',
            originalStatus: 'verified',
            effectiveStatus: 'verified',
            originalBaseConfidence: 92,
            effectiveBaseConfidence: 92,
            effectiveStrength: 0.92,
            effectiveConfidence: 92,
            isOverridden: false,
            isBroken: false,
          },
        },
        claims: {
          'sc-mid-october-terminus': {
            id: 'sc-mid-october-terminus',
            layer: 'sub_claim',
            status: 'established',
            effectiveStrength: 0.805,
            effectiveConfidence: 80.5,
            positiveMass: 0.874,
            maxPositiveMass: 0.95,
            positiveScore: 0.826,
            requiresGate: 0.957,
            defeaterMass: 0,
            defeaterFactor: 1,
            qualifierFactor: 1,
            brokenRequirementIds: [],
            brokenPremiseIds: [],
            incomingContributions: [
              {
                argumentId: 'arg-01',
                fromId: 'ev-charcoal-graffito',
                toId: 'sc-mid-october-terminus',
                relation: 'requires',
                weight: 0.95,
                premiseStrength: 0.92,
                premiseBroken: false,
                effectiveImpact: 0.874,
              },
            ],
          },
          'cl-autumn-eruption': {
            id: 'cl-autumn-eruption',
            layer: 'conclusion',
            status: 'probable',
            effectiveStrength: 0.72,
            effectiveConfidence: 72,
            positiveMass: 0.7245,
            maxPositiveMass: 0.9,
            positiveScore: 0.74,
            requiresGate: 0.9,
            defeaterMass: 0,
            defeaterFactor: 1,
            qualifierFactor: 1,
            brokenRequirementIds: [],
            brokenPremiseIds: [],
            incomingContributions: [
              {
                argumentId: 'arg-02',
                fromId: 'sc-mid-october-terminus',
                toId: 'cl-autumn-eruption',
                relation: 'requires',
                weight: 0.9,
                premiseStrength: 0.805,
                premiseBroken: false,
                effectiveImpact: 0.7245,
              },
            ],
          },
        },
        perspectives: {
          'persp-autumn-revision': {
            id: 'persp-autumn-revision',
            viabilityScore: 81,
            intactReliedCount: 1,
            refutedReliedCount: 0,
            activeChallengeCount: 0,
            avgSupportedClaimConfidence: 72,
            status: 'dominant',
          },
        },
        summary: {
          totalEvidence: 1,
          refutedEvidenceCount: 0,
          overriddenEvidenceCount: 0,
          totalClaims: 2,
          totalConclusions: 1,
          conclusionStatusCounts: {
            established: 0,
            probable: 1,
            contested: 0,
            weakened: 0,
            collapsed: 0,
          },
          avgConclusionConfidence: 72,
        },
      },
      fragility: {
        eventId: event.id,
        byEvidence: {
          'ev-charcoal-graffito': {
            evidenceId: 'ev-charcoal-graffito',
            targetStatus: 'refuted',
            affectedClaimIds: [
              'sc-mid-october-terminus',
              'cl-autumn-eruption',
            ],
            affectedConclusionIds: ['cl-autumn-eruption'],
            collapsedConclusionIds: ['cl-autumn-eruption'],
            downgradedConclusionIds: [],
            reinstatedConclusionIds: [],
            maxConfidenceDrop: 72,
            maxConfidenceGain: 0,
            totalAbsoluteDelta: 72,
            isKeystone: true,
            impacts: [],
          },
        },
        byClaim: {
          'cl-autumn-eruption': {
            claimId: 'cl-autumn-eruption',
            layer: 'conclusion',
            vulnerableTo: [
              {
                evidenceId: 'ev-charcoal-graffito',
                confidenceDelta: -72,
                baselineStatus: 'probable',
                simulatedStatus: 'collapsed',
                statusChange: 'collapsed',
                causesCollapse: true,
                viaRequires: true,
                shortestPathLength: 2,
              },
            ],
          },
        },
        keystoneRanking: ['ev-charcoal-graffito'],
        mostLethalEvidenceId: 'ev-charcoal-graffito',
      },
      topologicalOrder: [
        'ev-charcoal-graffito',
        'sc-mid-october-terminus',
        'cl-autumn-eruption',
      ],
      layers: {
        evidenceIds: ['ev-charcoal-graffito'],
        subClaimIds: ['sc-mid-october-terminus'],
        conclusionIds: ['cl-autumn-eruption'],
      },
    });

    expect(compiledEvent.fragility.mostLethalEvidenceId).toBe(
      'ev-charcoal-graffito',
    );

    const index = CompiledSiteIndexSchema.parse({
      schemaVersion: TMS_CONSTANTS.SCHEMA_VERSION,
      generatedAt: '2026-01-01T00:00:00.000Z',
      repoUrl: TMS_CONSTANTS.REPO_URL,
      stats: {
        totalEvents: 1,
        totalSources: 2,
        totalEvidence: 1,
        totalSubClaims: 1,
        totalConclusions: 1,
        totalArguments: 2,
        totalKeystones: 1,
      },
      events: [
        {
          id: event.id,
          title: event.title,
          subtitle: event.subtitle,
          englishTitle: event.englishTitle,
          dateDisplay: event.dateDisplay,
          startYear: event.startYear,
          era: event.era,
          eraLabel: event.eraLabel,
          region: event.region,
          category: event.category,
          summary: event.summary,
          coreQuestion: event.coreQuestion,
          tags: event.tags,
          lastUpdated: event.lastUpdated,
          counts: {
            sources: 2,
            evidence: 1,
            subClaims: 1,
            conclusions: 1,
            arguments: 2,
            keystones: 1,
          },
          statusBreakdown: {
            established: 0,
            probable: 1,
            contested: 0,
            weakened: 0,
            collapsed: 0,
          },
          avgConclusionConfidence: 72,
          conclusionHighlights: [
            {
              id: 'cl-autumn-eruption',
              title: '维苏威火山毁灭庞贝发生于公元 79 年秋季（10 月下旬）而非 8 月 24 日',
              status: 'probable',
              effectiveConfidence: 72,
            },
          ],
          topKeystone: {
            evidenceId: 'ev-charcoal-graffito',
            title: '第五区炭笔铭文标明“十一月朔日前第十六日”（10 月 17 日）',
            affectedConclusions: 1,
            collapsedConclusions: 1,
            maxConfidenceDrop: 72,
          },
        },
      ],
    });

    expect(index.events).toHaveLength(1);
    expect(TMS_CONSTANTS.STATUS_MULTIPLIER.refuted).toBe(0);
    expect(TMS_CONSTANTS.REQUIRES_INTACT_FLOOR).toBeGreaterThanOrEqual(
      TMS_CONSTANTS.COLLAPSE_CAP,
    );
    expect(TMS_CONSTANTS.REQUIRES_INTACT_FLOOR).toBeGreaterThanOrEqual(
      TMS_CONSTANTS.COLLAPSE_ADDITIONAL_DECAY,
    );
  });
});
