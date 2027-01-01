/// <reference types="vite/client" />

declare const __FACTWIKI_PREVIEW__: boolean;
declare const __FACTWIKI_PREVIEW_LABEL__: string;

interface ImportMetaEnv {
  readonly VITE_FACTWIKI_PREVIEW?: string;
  readonly VITE_FACTWIKI_PREVIEW_LABEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
