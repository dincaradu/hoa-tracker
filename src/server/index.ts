import { existsSync } from 'node:fs';
import path from 'node:path';
import { cors } from '@elysiajs/cors';
import { Elysia } from 'elysia';
import { env } from './env';
import { HttpError } from './auth/guards';
import { authRoutes } from './routes/auth';
import { adminRoutes } from './routes/admin';
import { homeRoutes } from './routes/homes';
import { columnRoutes } from './routes/columns';
import { monthRoutes } from './routes/months';
import { documentRoutes } from './routes/documents';
import { paymentRoutes } from './routes/payments';
import { fileRoutes } from './routes/files';

export function createApp() {
  const api = new Elysia({ prefix: '/api' })
    .get('/health', () => ({ ok: true, timestamp: new Date().toISOString() }))
    .use(authRoutes)
    .use(adminRoutes)
    .use(homeRoutes)
    .use(columnRoutes)
    .use(monthRoutes)
    .use(documentRoutes)
    .use(paymentRoutes)
    .use(fileRoutes);

  const app = new Elysia()
    .use(
      cors({
        origin: true,
        credentials: true,
      }),
    )
    .onError(({ error, set }) => {
      if (error instanceof HttpError) {
        set.status = error.status;
        return { error: error.message };
      }

      const errObj = error as { status?: number; message?: string; code?: string };
      if (errObj?.code === 'VALIDATION') {
        set.status = 400;
        return { error: errObj.message || 'Validation failed' };
      }

      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      set.status = status;
      if (status >= 500) {
        console.error('Unhandled server error:', error);
      }
      return {
        error: status >= 500 ? 'Internal server error' : errObj?.message || 'Request failed',
      };
    })
    .use(api);

  const clientDistDir = path.resolve(process.cwd(), 'dist/client');
  const indexHtmlPath = path.join(clientDistDir, 'index.html');

  if (existsSync(indexHtmlPath)) {
    app.get('/*', async ({ path: reqPath, set }) => {
      if (reqPath.startsWith('/api')) {
        set.status = 404;
        return { error: 'Not found' };
      }
      const relative = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const candidate = path.resolve(clientDistDir, relative);
      if (candidate.startsWith(clientDistDir + path.sep) || candidate === indexHtmlPath) {
        const f = Bun.file(candidate);
        if (await f.exists()) {
          return new Response(f);
        }
      }
      return new Response(Bun.file(indexHtmlPath), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    });
  }

  return app;
}

if (import.meta.main) {
  const app = createApp();
  app.listen(env.PORT);
  console.log(`HOA Tracker API running at http://localhost:${env.PORT}`);
}
