import type React from 'react';
import type {
  PreviewDraftBadgeProps,
  PublicRepoActionProps,
} from './PreviewControls.types';

export const IS_PREVIEW_MODE = false;

export function PreviewBanner(): React.JSX.Element | null {
  return null;
}

export function PreviewDraftBadge(
  _props: PreviewDraftBadgeProps,
): React.JSX.Element | null {
  return null;
}

export function PublicRepoAction({
  href,
  className,
  title,
  testId,
  children,
}: PublicRepoActionProps): React.JSX.Element {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      title={title}
      data-testid={testId}
    >
      {children}
    </a>
  );
}
