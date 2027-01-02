import { useEffect, useState } from 'react';
import { NavLink, Outlet, useOutletContext } from 'react-router-dom';
import { Archive, CalendarClock, ShieldCheck, Users } from 'lucide-react';
import { formatYearShort, type CompiledSiteIndex } from '@factwiki/schema';
import { fetchSiteIndex } from '../lib/data';

export interface ArchiveOutletContext {
  siteIndex: CompiledSiteIndex | null;
  error: string | null;
}

export function useArchiveContext(): ArchiveOutletContext {
  return useOutletContext<ArchiveOutletContext>();
}

export function ArchiveLayout() {
  const [siteIndex, setSiteIndex] = useState<CompiledSiteIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchSiteIndex()
      .then((data) => {
        if (active) setSiteIndex(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : '加载史实档案馆失败');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="pb-12">
      {/* Compact Archival Masthead & Mode Switcher */}
      <section className="border-b border-[var(--fw-border)] bg-[var(--fw-surface)]/85">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-mono-tabular uppercase tracking-[0.16em] text-[#991B1B] dark:text-[#FCA5A5]">
                FactWiki Archival Reading Room
              </div>
              <h1 className="font-serif-editorial text-2xl sm:text-3xl font-bold text-[var(--fw-ink)]">
                史实档案馆
              </h1>
            </div>

            {siteIndex && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular text-[var(--fw-ink-muted)]">
                <span className="inline-flex items-center gap-1 text-[var(--fw-ink-secondary)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1E5631] dark:text-[#4ADE80]" />
                  <span>{siteIndex.stats.totalEvents} 件档案</span>
                </span>
                <span>·</span>
                <span>{siteIndex.stats.totalFigures} 位人物</span>
                <span>·</span>
                <span>{siteIndex.stats.totalEvidence} 条论据</span>
                {siteIndex.yearRange && (
                  <>
                    <span>·</span>
                    <span>
                      {formatYearShort(siteIndex.yearRange.minYear)}—
                      {formatYearShort(siteIndex.yearRange.maxYear)}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 3-System Bookmark Navigation Bar */}
          <nav
            aria-label="档案馆体例切换"
            data-testid="archive-mode-switcher"
            className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-[var(--fw-paper)] border border-[var(--fw-border)]"
          >
            <NavLink
              to="/archive"
              end
              data-testid="archive-tab-all"
              className={({ isActive }) =>
                `inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#991B1B] text-[#FAF7F2] shadow-xs font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]'
                }`
              }
            >
              <Archive className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span>全部档案</span>
            </NavLink>

            <NavLink
              to="/archive/figures"
              data-testid="archive-tab-figures"
              className={({ isActive }) =>
                `inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#991B1B] text-[#FAF7F2] shadow-xs font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]'
                }`
              }
            >
              <Users className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span>
                纪传体<span className="hidden sm:inline"> · 人物</span>
              </span>
            </NavLink>

            <NavLink
              to="/archive/chronicle"
              data-testid="archive-tab-chronicle"
              className={({ isActive }) =>
                `inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#991B1B] text-[#FAF7F2] shadow-xs font-semibold'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]'
                }`
              }
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
              <span>
                编年体<span className="hidden sm:inline"> · 通鉴</span>
              </span>
            </NavLink>
          </nav>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <Outlet context={{ siteIndex, error }} />
      </div>
    </div>
  );
}
