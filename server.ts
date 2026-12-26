import dotenv from 'dotenv';
dotenv.config({ override: true });
import express from 'express';
import path from 'node:path';
import { createApiApp } from './server/app.ts';
import { getDb, persistDb } from './server/store.ts';
import { hydrateStoreFromSupabase, isSupabaseServerConfigured } from './server/supabase.ts';

async function startServer() {
  const app = createApiApp({ includeWebhook: true });

  // Hydrate local dev cache when Supabase is configured (serverless routes query Supabase directly)
  if (isSupabaseServerConfigured()) {
    const db = getDb();
    const hydrated = await hydrateStoreFromSupabase(db);
    if (hydrated) {
      persistDb(db);
      console.log('[Supabase] Local dev store hydrated from database.');
    }
  }

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS (Local Dev & Preview)
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const readCliArg = (name: string): string | undefined => {
    const prefix = `--${name}=`;
    for (let i = 0; i < process.argv.length; i += 1) {
      const arg = process.argv[i];
      if (arg === `--${name}` && i + 1 < process.argv.length) {
        return process.argv[i + 1];
      }
      if (arg.startsWith(prefix)) {
        return arg.slice(prefix.length);
      }
    }
    return undefined;
  };

  const cliPort = Number(readCliArg('port'));
  const cliHost = readCliArg('host');
  const envPort = Number(process.env.PORT || 0);
  const nginxPort = Number(process.env.NGINX_PORT || 0);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT || 3000);

  const PORT =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : process.env.NODE_ENV !== 'production' && nginxPort > 0 && envPort === nginxPort
        ? defaultAppPort
        : envPort > 0
          ? envPort
          : defaultAppPort;
  const HOST = cliHost || process.env.HOST || '0.0.0.0';

  app.listen(PORT, HOST, () => {
    console.log(`Ekagra server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
