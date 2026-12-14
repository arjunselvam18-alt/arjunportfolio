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

  const routeParam = req.query?.['...route'] ?? req.query?.route;
  if ((rawPath === '/' || rawPath === '/api' || rawPath === '/api/[...route]') && routeParam) {
    const segments = Array.isArray(routeParam) ? routeParam : [routeParam];
    const joined = segments.filter(Boolean).join('/');
    const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
    params.delete('...route');
    params.delete('route');
    const cleanedSearch = params.toString();
    req.url = `/api/${joined}${cleanedSearch ? `?${cleanedSearch}` : ''}`;
    return;
  }

  if (!rawPath.startsWith('/api')) {
    const prefixed = rawPath.startsWith('/') ? `/api${rawPath}` : `/api/${rawPath}`;
    req.url = `${prefixed}${rawSearch}`;
  }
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
