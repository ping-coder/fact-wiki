import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Archive,
  BookOpen,
  ExternalLink,
  GitBranch,
  Moon,
  Sun,
} from 'lucide-react';
import { TMS_CONSTANTS } from '@factwiki/schema';
import { PreviewBanner, PublicRepoAction } from '@preview-controls';
import { useTheme } from '../lib/theme';

export function Layout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--fw-paper)] text-[var(--fw-ink)] transition-colors duration-200">
      {/* Top archival header */}
      <header className="sticky top-0 z-40 border-b border-[var(--fw-border)] bg-[var(--fw-paper)]/95 backdrop-blur-md">
        <PreviewBanner />
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand Seal & Title */}
          <Link
            to="/"
            className="flex items-center gap-2 sm:gap-3 group shrink-0 focus:outline-none"
          >
            <span
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-[5px] bg-[#991B1B] text-[#FAF7F2] flex items-center justify-center relative shadow-sm shrink-0 group-hover:scale-[1.03] transition-transform"
              aria-hidden="true"
            >
              <span className="absolute inset-[3px] border border-[#FAF7F2]/65 rounded-[3px]" />
              <span className="font-serif-editorial text-base sm:text-lg font-bold leading-none select-none">
                史
              </span>
            </span>
            <div className="leading-tight">
              <div className="flex items-baseline gap-2">
                <span className="font-serif-editorial text-lg sm:text-xl font-bold tracking-wide text-[var(--fw-ink)]">
                  史鉴
                </span>
                <span className="font-mono-tabular text-[11px] uppercase tracking-[0.18em] text-[var(--fw-ink-muted)] hidden sm:inline">
                  FactWiki
                </span>
              </div>
              <p className="text-[11px] text-[var(--fw-ink-muted)] hidden md:block">
                可证伪史实维基 · 论据驱动真理维护系统
              </p>
            </div>
          </Link>

          {/* Navigation */}
          <nav
            aria-label="主导航"
            className="flex items-center gap-1 sm:gap-1.5 min-w-0"
          >
            <NavLink
              to="/"
              end
              data-testid="nav-home"
              className={({ isActive }) =>
                `px-2 sm:px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] border border-[var(--fw-border-strong)]'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]/70'
                }`
              }
            >
              首页
            </NavLink>

            <NavLink
              to="/archive"
              data-testid="nav-archive"
              className={({ isActive }) =>
                `px-2 sm:px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] border border-[var(--fw-border-strong)]'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]/70'
                }`
              }
            >
              <Archive className="w-3.5 h-3.5 hidden sm:inline" />
              <span>档案馆</span>
            </NavLink>

            <NavLink
              to="/methodology"
              data-testid="nav-methodology"
              className={({ isActive }) =>
                `px-2 sm:px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--fw-surface-alt)] text-[var(--fw-ink)] border border-[var(--fw-border-strong)]'
                    : 'text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]/70'
                }`
              }
            >
              <BookOpen className="w-3.5 h-3.5 hidden sm:inline" />
              <span>
                方法论<span className="hidden md:inline">与演算</span>
              </span>
            </NavLink>

            <PublicRepoAction
              href={TMS_CONSTANTS.REPO_URL}
              actionKind="repo"
              testId="header-repo-link"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] hover:bg-[var(--fw-surface-alt)]/70 transition-colors whitespace-nowrap shrink-0"
              title="在 GitHub 上查看原始 YAML 史料库并提交修订 PR"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>GitHub 史料库</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </PublicRepoAction>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              data-testid="theme-toggle"
              aria-label={
                theme === 'dark' ? '切换为宣纸浅色主题' : '切换为松烟暗色主题'
              }
              title={
                theme === 'dark' ? '切换为宣纸浅色模式' : '切换为松烟暗色模式'
              }
              className="ml-0.5 sm:ml-1 inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md border border-[var(--fw-border)] bg-[var(--fw-surface)] hover:bg-[var(--fw-surface-alt)] text-[var(--fw-ink-secondary)] hover:text-[var(--fw-ink)] text-xs font-medium transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FBBF24]" />
                  <span className="hidden sm:inline">宣纸</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#57534E]" />
                  <span className="hidden sm:inline">松烟</span>
                </>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full">{children}</main>

      {/* Archival Footer */}
      <footer className="mt-16 border-t border-[var(--fw-border)] bg-[var(--fw-surface)]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--fw-ink-muted)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[var(--fw-ink-secondary)] font-medium">
              <span className="font-serif-editorial text-sm font-bold">
                史鉴 FactWiki
              </span>
              <span>·</span>
              <span>
                以开源史料图谱与确定性真理维护系统（TMS）检验每一条历史结论
              </span>
            </div>
            <p>
              所有结论均由浏览器内实时运行{' '}
              <code className="font-mono-tabular px-1 py-0.5 rounded bg-[var(--fw-surface-alt)]">
                @factwiki/engine
              </code>{' '}
              根据上游论据动态推演，YAML 档案禁止硬编码结论状态。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              to="/archive"
              className="hover:text-[var(--fw-ink)] underline underline-offset-4"
            >
              史实档案馆
            </Link>
            <Link
              to="/archive/figures"
              className="hover:text-[var(--fw-ink)] underline underline-offset-4"
            >
              纪传体
            </Link>
            <Link
              to="/archive/chronicle"
              className="hover:text-[var(--fw-ink)] underline underline-offset-4"
            >
              编年体
            </Link>
            <Link
              to="/methodology"
              className="hover:text-[var(--fw-ink)] underline underline-offset-4"
            >
              传播数学公式
            </Link>
            <PublicRepoAction
              href={TMS_CONSTANTS.REPO_URL}
              actionKind="repo"
              testId="footer-repo-link"
              className="hover:text-[var(--fw-ink)] underline underline-offset-4 inline-flex items-center gap-1"
            >
              <span>GitHub 开源修订</span>
              <ExternalLink className="w-3 h-3" />
            </PublicRepoAction>
            <span className="font-mono-tabular">
              代码 MIT · 史料 CC BY-SA 4.0
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
