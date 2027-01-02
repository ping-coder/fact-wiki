import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, Lock, X } from 'lucide-react';
import type {
  PreviewDraftBadgeProps,
  PublicRepoActionKind,
  PublicRepoActionProps,
} from './PreviewControls.types';

const PREVIEW_BLOCKED_EVENT = 'factwiki:preview-action-blocked';

const PREVIEW_ACTION_COPY: Record<
  PublicRepoActionKind,
  { shortLabel: string; tooltip: string; notice: string }
> = {
  repo: {
    shortLabel: '预演禁用 · 公开仓',
    tooltip: '私有预演模式已禁用指向公开仓 ping-coder/fact-wiki 的外部跳转',
    notice:
      '当前处于私有预演模式，已禁用前往公开仓的外部跳转，防止误将未发布草稿提交至公开站。',
  },
  'edit-pr': {
    shortLabel: '预演模式 · 已禁用公开仓 PR',
    tooltip: '私有预演模式已禁用向公开仓提交修订 PR，请在私有仓审阅流程中修改草稿',
    notice:
      '当前处于私有预演模式，已禁用向公开仓发起修订 PR。请在本地私有审阅流程中修订草稿，经签发后再发布。',
  },
  challenge: {
    shortLabel: '质疑此论据（预演已禁用）',
    tooltip: '私有预演模式已禁用向公开仓提交质疑 Issue',
    notice:
      '当前处于私有预演模式，已禁用向公开仓提交质疑 Issue。请在私有审阅清单中记录复核意见。',
  },
};

export const IS_PREVIEW_MODE = __FACTWIKI_PREVIEW__;

export function PreviewBanner(): React.JSX.Element | null {
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = bannerRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty(
        '--fw-preview-banner-height',
        `${h}px`,
      );
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    window.addEventListener('resize', updateHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateHeight);
      document.documentElement.style.removeProperty(
        '--fw-preview-banner-height',
      );
    };
  }, [blockedNotice]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) {
        setBlockedNotice(detail.message);
      }
    };
    window.addEventListener(PREVIEW_BLOCKED_EVENT, handler);
    return () => window.removeEventListener(PREVIEW_BLOCKED_EVENT, handler);
  }, []);

  const label = __FACTWIKI_PREVIEW_LABEL__;

  return (
    <div
      ref={bannerRef}
      data-testid="preview-mode-banner"
      role="status"
      aria-live="polite"
      className="w-full bg-[#92400E] dark:bg-[#78350F] text-[#FEF3C7] border-b border-[#B45309] dark:border-[#F59E0B]/45"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Eye className="w-3.5 h-3.5 shrink-0 text-[#FDE68A]" aria-hidden="true" />
          <span className="font-mono-tabular uppercase tracking-wider text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#78350F] dark:bg-[#451A03] text-[#FDE68A] border border-[#F59E0B]/40 shrink-0">
            PREVIEW
          </span>
          <span className="font-medium leading-snug break-words min-w-0">
            {label}
          </span>
        </div>
        <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-[#FDE68A]/90 shrink-0">
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>公开仓外部写入跳转已禁用</span>
        </span>
      </div>

      {blockedNotice && (
        <div
          data-testid="preview-action-notice"
          className="border-t border-[#F59E0B]/30 bg-[#78350F]/95 dark:bg-[#451A03]/95"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex items-center justify-between gap-2 text-[11px] text-[#FEF3C7]">
            <span className="leading-snug break-words">{blockedNotice}</span>
            <button
              type="button"
              onClick={() => setBlockedNotice(null)}
              aria-label="关闭预演提示"
              className="p-0.5 rounded hover:bg-[#92400E] text-[#FDE68A] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function PublicRepoAction({
  actionKind,
  className,
  testId,
}: PublicRepoActionProps): React.JSX.Element {
  const copy = PREVIEW_ACTION_COPY[actionKind];

  const handleBlockedClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    window.dispatchEvent(
      new CustomEvent(PREVIEW_BLOCKED_EVENT, {
        detail: { message: copy.notice },
      }),
    );
  };

  return (
    <button
      type="button"
      aria-disabled="true"
      data-preview-disabled="true"
      data-preview-action-kind={actionKind}
      data-testid={testId}
      title={copy.tooltip}
      onClick={handleBlockedClick}
      className={`${className ?? ''} opacity-80 border-dashed cursor-not-allowed`}
    >
      <Lock className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
      <span>{copy.shortLabel}</span>
    </button>
  );
}

export function PreviewDraftBadge({
  isDraft,
  className,
}: PreviewDraftBadgeProps): React.JSX.Element | null {
  if (!isDraft) return null;
  return (
    <span
      data-testid="preview-draft-badge"
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] dark:bg-[#B45309]/28 text-[#92400E] dark:text-[#FDE68A] border border-[#F59E0B]/55 ${className ?? ''}`}
    >
      <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>预演草稿</span>
    </span>
  );
}
