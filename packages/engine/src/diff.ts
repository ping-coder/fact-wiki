import {
  TMS_CONSTANTS,
  type ClaimDiffItem,
  type ClaimStatus,
  type EventData,
  type EventDiffReport,
  type EvidenceDiffItem,
  type EvidenceStatus,
  type StatusChangeKind,
} from '@factwiki/schema';
import { evaluateEvent } from './evaluate.js';
import { classifyStatusChange, compareIds, round2 } from './math.js';

const CLAIM_STATUS_ZH: Record<ClaimStatus, string> = {
  established: '确凿成立',
  probable: '高度可能',
  contested: '存在争议',
  weakened: '显著动摇',
  collapsed: '结论崩塌',
};

const EVIDENCE_STATUS_ZH: Record<EvidenceStatus, string> = {
  verified: '确凿查证',
  probable: '高度可信',
  contested: '学界存疑',
  weakened: '显著削弱',
  refuted: '已被推翻',
};

function formatDelta(delta: number | null): string {
  if (delta === null) return '—';
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(2)}%`;
}

function formatClaimTransitionIcon(
  changeType: ClaimDiffItem['changeType'],
  statusChange: StatusChangeKind | null,
  delta: number | null,
): string {
  if (changeType === 'added') return '🆕 新增';
  if (changeType === 'removed') return '🗑️ 移除';
  if (statusChange === 'collapsed') return '💥 崩塌';
  if (statusChange === 'reinstated') return '🔄 恢复';
  if (statusChange === 'downgraded') return '📉 降级';
  if (statusChange === 'upgraded') return '📈 提升';
  if (delta !== null && delta < 0) return '↘️ 动摇';
  if (delta !== null && delta > 0) return '↗️ 增强';
  return '➖ 不变';
}

/**
 * Compute an Epistemic Blast-Radius Diff between two versions of an EventData
 * (base vs head, allowing either side to be null for added/removed events).
 */
export function diffEvaluations(
  baseEvent: EventData | null,
  headEvent: EventData | null,
): EventDiffReport {
  if (baseEvent === null && headEvent === null) {
    throw new Error('diffEvaluations requires at least one non-null event');
  }

  // Added event
  if (baseEvent === null && headEvent !== null) {
    const headEval = evaluateEvent(headEvent);
    const evidenceChanges: EvidenceDiffItem[] = headEvent.evidence.map((ev) => {
      const st = headEval.evidence[ev.id];
      return {
        evidenceId: ev.id,
        title: ev.title,
        changeType: 'added',
        beforeStatus: null,
        afterStatus: st?.effectiveStatus ?? ev.status,
        beforeConfidence: null,
        afterConfidence: st?.effectiveConfidence ?? ev.baseConfidence,
      };
    });

    const claimChanges: ClaimDiffItem[] = headEvent.claims.map((cl) => {
      const st = headEval.claims[cl.id];
      return {
        claimId: cl.id,
        title: cl.title,
        layer: cl.layer,
        changeType: 'added',
        beforeStatus: null,
        afterStatus: st?.status ?? 'collapsed',
        statusChange: null,
        beforeConfidence: null,
        afterConfidence: st?.effectiveConfidence ?? 0,
        confidenceDelta: null,
      };
    });

    return {
      eventId: headEvent.event.id,
      eventTitle: headEvent.event.title,
      changeType: 'added',
      evidenceChanges,
      claimChanges,
      conclusionChanges: claimChanges.filter((c) => c.layer === 'conclusion'),
    };
  }

  // Removed event
  if (baseEvent !== null && headEvent === null) {
    const baseEval = evaluateEvent(baseEvent);
    const evidenceChanges: EvidenceDiffItem[] = baseEvent.evidence.map((ev) => {
      const st = baseEval.evidence[ev.id];
      return {
        evidenceId: ev.id,
        title: ev.title,
        changeType: 'removed',
        beforeStatus: st?.effectiveStatus ?? ev.status,
        afterStatus: null,
        beforeConfidence: st?.effectiveConfidence ?? ev.baseConfidence,
        afterConfidence: null,
      };
    });

    const claimChanges: ClaimDiffItem[] = baseEvent.claims.map((cl) => {
      const st = baseEval.claims[cl.id];
      return {
        claimId: cl.id,
        title: cl.title,
        layer: cl.layer,
        changeType: 'removed',
        beforeStatus: st?.status ?? 'collapsed',
        afterStatus: null,
        statusChange: null,
        beforeConfidence: st?.effectiveConfidence ?? 0,
        afterConfidence: null,
        confidenceDelta: null,
      };
    });

    return {
      eventId: baseEvent.event.id,
      eventTitle: baseEvent.event.title,
      changeType: 'removed',
      evidenceChanges,
      claimChanges,
      conclusionChanges: claimChanges.filter((c) => c.layer === 'conclusion'),
    };
  }

  // Both baseEvent and headEvent exist
  const base = baseEvent!;
  const head = headEvent!;
  const baseEval = evaluateEvent(base);
  const headEval = evaluateEvent(head);

  const baseEvMap = new Map(base.evidence.map((e) => [e.id, e]));
  const headEvMap = new Map(head.evidence.map((e) => [e.id, e]));
  const allEvIds = [
    ...new Set([...head.evidence.map((e) => e.id), ...base.evidence.map((e) => e.id)]),
  ].sort(compareIds);

  const evidenceChanges: EvidenceDiffItem[] = [];
  for (const evId of allEvIds) {
    const bEv = baseEvMap.get(evId);
    const hEv = headEvMap.get(evId);
    const bSt = baseEval.evidence[evId];
    const hSt = headEval.evidence[evId];

    if (!bEv && hEv && hSt) {
      evidenceChanges.push({
        evidenceId: evId,
        title: hEv.title,
        changeType: 'added',
        beforeStatus: null,
        afterStatus: hSt.effectiveStatus,
        beforeConfidence: null,
        afterConfidence: hSt.effectiveConfidence,
      });
    } else if (bEv && !hEv && bSt) {
      evidenceChanges.push({
        evidenceId: evId,
        title: bEv.title,
        changeType: 'removed',
        beforeStatus: bSt.effectiveStatus,
        afterStatus: null,
        beforeConfidence: bSt.effectiveConfidence,
        afterConfidence: null,
      });
    } else if (bEv && hEv && bSt && hSt) {
      const modified =
        bSt.effectiveStatus !== hSt.effectiveStatus ||
        bSt.effectiveConfidence !== hSt.effectiveConfidence ||
        bEv.title !== hEv.title ||
        bEv.summary !== hEv.summary ||
        bEv.detail !== hEv.detail ||
        bEv.falsificationCriteria !== hEv.falsificationCriteria ||
        JSON.stringify(bEv.sourceIds) !== JSON.stringify(hEv.sourceIds);

      if (modified) {
        evidenceChanges.push({
          evidenceId: evId,
          title: hEv.title,
          changeType: 'modified',
          beforeStatus: bSt.effectiveStatus,
          afterStatus: hSt.effectiveStatus,
          beforeConfidence: bSt.effectiveConfidence,
          afterConfidence: hSt.effectiveConfidence,
        });
      }
    }
  }

  const baseClMap = new Map(base.claims.map((c) => [c.id, c]));
  const headClMap = new Map(head.claims.map((c) => [c.id, c]));
  const allClIds = [
    ...new Set([...head.claims.map((c) => c.id), ...base.claims.map((c) => c.id)]),
  ].sort(compareIds);

  const claimChanges: ClaimDiffItem[] = [];
  for (const clId of allClIds) {
    const bCl = baseClMap.get(clId);
    const hCl = headClMap.get(clId);
    const bSt = baseEval.claims[clId];
    const hSt = headEval.claims[clId];

    if (!bCl && hCl && hSt) {
      claimChanges.push({
        claimId: clId,
        title: hCl.title,
        layer: hCl.layer,
        changeType: 'added',
        beforeStatus: null,
        afterStatus: hSt.status,
        statusChange: null,
        beforeConfidence: null,
        afterConfidence: hSt.effectiveConfidence,
        confidenceDelta: null,
      });
    } else if (bCl && !hCl && bSt) {
      claimChanges.push({
        claimId: clId,
        title: bCl.title,
        layer: bCl.layer,
        changeType: 'removed',
        beforeStatus: bSt.status,
        afterStatus: null,
        statusChange: null,
        beforeConfidence: bSt.effectiveConfidence,
        afterConfidence: null,
        confidenceDelta: null,
      });
    } else if (bCl && hCl && bSt && hSt) {
      const confidenceDelta = round2(
        hSt.effectiveConfidence - bSt.effectiveConfidence,
      );
      const statusChange = classifyStatusChange(bSt.status, hSt.status);
      const epistemicallyShifted =
        Math.abs(confidenceDelta) >= TMS_CONSTANTS.MIN_VISIBLE_CONFIDENCE_DELTA ||
        statusChange !== 'unchanged';
      const textModified =
        bCl.title !== hCl.title ||
        bCl.statement !== hCl.statement ||
        bCl.detail !== hCl.detail ||
        bCl.layer !== hCl.layer;

      if (epistemicallyShifted || textModified) {
        claimChanges.push({
          claimId: clId,
          title: hCl.title,
          layer: hCl.layer,
          changeType: epistemicallyShifted ? 'shifted' : 'unchanged',
          beforeStatus: bSt.status,
          afterStatus: hSt.status,
          statusChange,
          beforeConfidence: bSt.effectiveConfidence,
          afterConfidence: hSt.effectiveConfidence,
          confidenceDelta,
        });
      }
    }
  }

  // Sort claimChanges: conclusions first, then biggest confidence drop first, then id
  claimChanges.sort((a, b) => {
    if (a.layer !== b.layer) {
      return a.layer === 'conclusion' ? -1 : 1;
    }
    const deltaA = a.confidenceDelta ?? 0;
    const deltaB = b.confidenceDelta ?? 0;
    if (Math.abs(deltaB) !== Math.abs(deltaA)) {
      return Math.abs(deltaB) - Math.abs(deltaA);
    }
    return compareIds(a.claimId, b.claimId);
  });

  const conclusionChanges = claimChanges.filter(
    (c) => c.layer === 'conclusion',
  );

  const anyStructuralDiff =
    evidenceChanges.length > 0 ||
    claimChanges.length > 0 ||
    JSON.stringify(base) !== JSON.stringify(head);

  return {
    eventId: head.event.id,
    eventTitle: head.event.title,
    changeType: anyStructuralDiff ? 'modified' : 'unchanged',
    evidenceChanges,
    claimChanges,
    conclusionChanges,
  };
}

/**
 * Format an array of EventDiffReports into a rich, deterministic Markdown
 * Epistemic Blast-Radius PR Report suitable for GitHub Actions PR comments.
 */
export function formatDiffMarkdown(reports: EventDiffReport[]): string {
  const sorted = [...reports].sort((a, b) => compareIds(a.eventId, b.eventId));
  const changedReports = sorted.filter((r) => r.changeType !== 'unchanged');

  const lines: string[] = [
    '<!-- factwiki-epistemic-diff -->',
    '## 史鉴 FactWiki · 认识论波及报告（Epistemic Blast-Radius Diff）',
    '',
  ];

  if (changedReports.length === 0) {
    lines.push(
      '> 本次变更未引起任何史料论据或史学结论的状态与置信度变动。',
    );
    return lines.join('\n');
  }

  let totalEvidenceChanged = 0;
  let newlyRefutedEvidence = 0;
  let collapsedConclusions = 0;
  let downgradedConclusions = 0;
  let upgradedOrReinstatedConclusions = 0;
  let shiftedConclusions = 0;

  for (const report of changedReports) {
    totalEvidenceChanged += report.evidenceChanges.length;
    for (const ev of report.evidenceChanges) {
      if (ev.afterStatus === 'refuted' && ev.beforeStatus !== 'refuted') {
        newlyRefutedEvidence += 1;
      }
    }
    for (const cl of report.conclusionChanges) {
      if (cl.changeType === 'shifted') shiftedConclusions += 1;
      if (cl.statusChange === 'collapsed') collapsedConclusions += 1;
      else if (cl.statusChange === 'downgraded') downgradedConclusions += 1;
      else if (
        cl.statusChange === 'reinstated' ||
        cl.statusChange === 'upgraded'
      ) {
        upgradedOrReinstatedConclusions += 1;
      }
    }
  }

  lines.push(
    `| 指标 | 数量 |`,
    `|---|---:|`,
    `| 涉及历史事件 | ${changedReports.length} |`,
    `| 论据变更（其中新增推翻） | ${totalEvidenceChanged}（${newlyRefutedEvidence}） |`,
    `| 受波及核心结论 | ${shiftedConclusions} |`,
    `| 结论崩塌 / 降级 / 恢复提升 | 💥 ${collapsedConclusions} / 📉 ${downgradedConclusions} / 📈 ${upgradedOrReinstatedConclusions} |`,
    '',
  );

  for (const report of changedReports) {
    const badge =
      report.changeType === 'added'
        ? '🆕 新增事件'
        : report.changeType === 'removed'
          ? '🗑️ 移除事件'
          : '📝 史料修订';

    lines.push(`### ${badge}：${report.eventTitle} (\`${report.eventId}\`)`, '');

    if (report.evidenceChanges.length > 0) {
      lines.push(
        '#### 论据变更（Evidence Changes）',
        '',
        '| 论据 ID | 标题 | 变更类型 | 状态变化 | 有效置信度 |',
        '|---|---|---|---|---:|',
      );
      for (const ev of report.evidenceChanges) {
        const beforeSt = ev.beforeStatus
          ? `${EVIDENCE_STATUS_ZH[ev.beforeStatus]} (\`${ev.beforeStatus}\`)`
          : '—';
        const afterSt = ev.afterStatus
          ? `${EVIDENCE_STATUS_ZH[ev.afterStatus]} (\`${ev.afterStatus}\`)`
          : '—';
        const confStr = `${ev.beforeConfidence !== null ? `${ev.beforeConfidence.toFixed(2)}%` : '—'} → ${ev.afterConfidence !== null ? `${ev.afterConfidence.toFixed(2)}%` : '—'}`;
        lines.push(
          `| \`${ev.evidenceId}\` | ${ev.title} | \`${ev.changeType}\` | ${beforeSt} → ${afterSt} | ${confStr} |`,
        );
      }
      lines.push('');
    }

    if (report.conclusionChanges.length > 0) {
      lines.push(
        '#### 核心结论波及（Conclusion Impact）',
        '',
        '| 结论 ID | 结论标题 | 变化 | 状态转移 | 置信度变化 | 净差值 |',
        '|---|---|---|---|---:|---:|',
      );
      for (const cl of report.conclusionChanges) {
        const icon = formatClaimTransitionIcon(
          cl.changeType,
          cl.statusChange,
          cl.confidenceDelta,
        );
        const beforeSt = cl.beforeStatus
          ? `${CLAIM_STATUS_ZH[cl.beforeStatus]} (\`${cl.beforeStatus}\`)`
          : '—';
        const afterSt = cl.afterStatus
          ? `${CLAIM_STATUS_ZH[cl.afterStatus]} (\`${cl.afterStatus}\`)`
          : '—';
        const confStr = `${cl.beforeConfidence !== null ? `${cl.beforeConfidence.toFixed(2)}%` : '—'} → ${cl.afterConfidence !== null ? `${cl.afterConfidence.toFixed(2)}%` : '—'}`;
        lines.push(
          `| \`${cl.claimId}\` | ${cl.title} | ${icon} | ${beforeSt} → ${afterSt} | ${confStr} | **${formatDelta(cl.confidenceDelta)}** |`,
        );
      }
      lines.push('');
    } else {
      lines.push('> 核心结论无状态或置信度变化。', '');
    }

    const subClaimChanges = report.claimChanges.filter(
      (c) => c.layer === 'sub_claim',
    );
    if (subClaimChanges.length > 0) {
      lines.push(
        '#### 中间推论波及（Sub-Claim Impact）',
        '',
        '| 推论 ID | 推论标题 | 变化 | 状态转移 | 净差值 |',
        '|---|---|---|---|---:|',
      );
      for (const sc of subClaimChanges) {
        const icon = formatClaimTransitionIcon(
          sc.changeType,
          sc.statusChange,
          sc.confidenceDelta,
        );
        const beforeSt = sc.beforeStatus ?? '—';
        const afterSt = sc.afterStatus ?? '—';
        lines.push(
          `| \`${sc.claimId}\` | ${sc.title} | ${icon} | \`${beforeSt}\` → \`${afterSt}\` | ${formatDelta(sc.confidenceDelta)} |`,
        );
      }
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}
