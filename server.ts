import dotenv from 'dotenv';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { createApiApp } from './lib/server/app.js';

// Load optional .env.local first, then .env without overriding host env vars
dotenv.config({ path: '.env.local', override: false });
dotenv.config({ override: false });

const PORT = Number(process.env.PORT) || 3000;

async function startLocalServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portfolio server running on http://0.0.0.0:${PORT}`);
  });
}

void startLocalServer();
