import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PREVIEW_LABEL = '私有预演模式 · 未发布草稿，仅限内部审阅';

function normalizeBase(rawBase: string | undefined): string {
  if (!rawBase || rawBase === '/') return '/';
  const withLeading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, 'VITE_');
  const rawPreviewFlag =
    process.env.VITE_FACTWIKI_PREVIEW ?? env.VITE_FACTWIKI_PREVIEW;
  const isPreviewBuild = rawPreviewFlag === '1';
  const rawPreviewLabel = (
    process.env.VITE_FACTWIKI_PREVIEW_LABEL ?? env.VITE_FACTWIKI_PREVIEW_LABEL
  )?.trim();
  const previewLabel = isPreviewBuild
    ? rawPreviewLabel || DEFAULT_PREVIEW_LABEL
    : '';

  return {
    base: normalizeBase(process.env.FACTWIKI_BASE),
    plugins: [react(), tailwindcss()],
    define: {
      __FACTWIKI_PREVIEW__: JSON.stringify(isPreviewBuild),
      __FACTWIKI_PREVIEW_LABEL__: JSON.stringify(previewLabel),
    },
    resolve: {
      alias: {
        '@preview-controls': path.resolve(
          __dirname,
          isPreviewBuild
            ? 'src/components/PreviewControls.preview.tsx'
            : 'src/components/PreviewControls.prod.tsx',
        ),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: true,
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'icons-vendor': ['lucide-react'],
          },
        },
      },
    },
  };
});
