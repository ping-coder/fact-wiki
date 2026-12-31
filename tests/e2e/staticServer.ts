import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

export interface StaticServerHandle {
  url: string;
  basePath: string;
  close: () => Promise<void>;
}

function normalizeBasePath(raw: string): string {
  if (!raw || raw === '/') return '/';
  const lead = raw.startsWith('/') ? raw : `/${raw}`;
  return lead.endsWith('/') ? lead : `${lead}/`;
}

/**
 * Serves a built static Vite directory strictly mounted at `basePath` (e.g. `/` or `/fact-wiki/`).
 * Any request outside `basePath` or for a non-existent asset returns a real HTTP 404
 * (except missing HTML page paths under basePath, which mirror GitHub Pages' 404.html behavior).
 */
export async function startStaticServer(
  distDir: string,
  rawBasePath = '/',
): Promise<StaticServerHandle> {
  const resolvedDist = path.resolve(distDir);
  if (!fs.existsSync(path.join(resolvedDist, 'index.html'))) {
    throw new Error(
      `Built static bundle not found at ${resolvedDist}. Run build:data and build:web first.`,
    );
  }
  const basePath = normalizeBasePath(rawBasePath);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(reqUrl.pathname);

    // Redirect /fact-wiki -> /fact-wiki/ like GitHub Pages does
    if (basePath !== '/' && pathname === basePath.slice(0, -1)) {
      res.writeHead(301, { Location: basePath });
      res.end();
      return;
    }

    if (!pathname.startsWith(basePath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not Found (outside basePath ${basePath}): ${pathname}`);
      return;
    }

    const relPath = pathname.slice(basePath.length);
    const targetRel = relPath === '' || relPath.endsWith('/') ? `${relPath}index.html` : relPath;
    const candidate = path.resolve(resolvedDist, targetRel);

    if (!candidate.startsWith(resolvedDist)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(candidate).pipe(res);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Not Found: ${pathname}`);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${addr.port}${basePath}`;

  return {
    url,
    basePath,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
