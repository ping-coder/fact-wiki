import type React from 'react';

export type PublicRepoActionKind = 'repo' | 'edit-pr' | 'challenge';

export interface PublicRepoActionProps {
  href: string;
  actionKind: PublicRepoActionKind;
  className?: string;
  title?: string;
  testId?: string;
  children: React.ReactNode;
}

export interface PreviewDraftBadgeProps {
  isDraft: boolean;
  className?: string;
}
