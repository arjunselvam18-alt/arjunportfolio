import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../lib/server/app.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

type VercelLikeRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  _body?: boolean;
};

function normalizeApiUrl(req: VercelLikeRequest): void {
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const rawSearch = qIdx >= 0 ? rawUrl.slice(qIdx) : '';
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);

  const rewrittenPathParam =
    params.get('__vercel_path') ??
    (typeof req.query?.__vercel_path === 'string'
      ? req.query.__vercel_path
      : Array.isArray(req.query?.__vercel_path)
        ? req.query.__vercel_path.join('/')
        : null);

  params.delete('__vercel_path');
  const cleanedSearch = params.toString();
  const suffix = cleanedSearch ? `?${cleanedSearch}` : '';

  if (
    (rawPath === '/' || rawPath === '/api' || rawPath === '/api/index') &&
    rewrittenPathParam !== null
  ) {
    const cleanSubpath = rewrittenPathParam.replace(/^\/+/, '');
    req.url = cleanSubpath ? `/api/${cleanSubpath}${suffix}` : `/api${suffix}`;
    return;
  }

  if (!rawPath.startsWith('/api')) {
    const prefixed = rawPath.startsWith('/') ? `/api${rawPath}` : `/api/${rawPath}`;
    req.url = `${prefixed}${suffix}`;
    return;
  }

  req.url = `${rawPath}${suffix}`;
}

export default function handler(req: VercelLikeRequest, res: ServerResponse): Promise<void> {
  normalizeApiUrl(req);
  if (req.body !== undefined && req.readableEnded && !req._body) {
    req._body = true;
  }
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once('finish', done);
    res.once('close', done);
    try {
      app(req as never, res as never);
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
}
