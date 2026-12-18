import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { ensurePlatformSeedData } from './src/db/seed.ts';
import { startExpiringSubscriptionReminderScheduler } from './src/server/services/subscription-reminders.ts';
import { attachOptionalAuth } from './src/middleware/auth.ts';
import accountRoutes from './src/server/routes/account.ts';
import authRoutes from './src/server/routes/auth.ts';
import gymFinanceRoutes from './src/server/routes/gym-finance.ts';
import gymOperationsRoutes from './src/server/routes/gym-operations.ts';
import gymOwnerRoutes from './src/server/routes/gym-owner.ts';
import memberAppRoutes from './src/server/routes/member-app.ts';
import notificationsSupportRoutes from './src/server/routes/notifications-support.ts';
import platformBillingRoutes from './src/server/routes/platform-billing.ts';
import publicRoutes from './src/server/routes/public.ts';
import rbacRoutes from './src/server/routes/rbac.ts';
import superAdminRoutes from './src/server/routes/super-admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));

  const allowedOrigins = new Set<string>([
    'https://localhost',
    'capacitor://localhost',
    'http://localhost',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  const addConfiguredOrigin = (raw: string | undefined) => {
    if (!raw) return;
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        allowedOrigins.add(new URL(trimmed).origin);
      } catch {
        // ignore invalid configured origin
      }
    }
  };
  addConfiguredOrigin(process.env['APP_URL']);
  addConfiguredOrigin(process.env['CAPACITOR_ALLOWED_ORIGINS']);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const isAllowedOrigin = Boolean(origin && allowedOrigins.has(origin));
    if (isAllowedOrigin && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Requested-With');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {
      if (!origin || isAllowedOrigin) {
        res.status(204).end();
      } else {
        res.status(403).json({ error: 'CORS origin not allowed.' });
      }
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'gym-manager-api' });
  });

  // Attach user context when valid cookie or Bearer token exists
  app.use('/api', attachOptionalAuth);

  // API Routes
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/rbac', rbacRoutes);
  app.use('/api/super-admin', superAdminRoutes);
  app.use('/api/platform-billing', platformBillingRoutes);
  app.use('/api/gym', gymOwnerRoutes);
  app.use('/api', gymOperationsRoutes);
  app.use('/api', gymFinanceRoutes);
  app.use('/api/member', memberAppRoutes);
  app.use('/api', notificationsSupportRoutes);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(
            result.code
              .replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket disabled */',
              )
              .replace(
                'else throw new SendBeforeConnectError("send was called before connect");',
                'else return;',
              ),
          );
          return;
        }
      } catch {
        // fall through to vite.middlewares
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gym Manager server running on http://0.0.0.0:${PORT}`);
    // Non-blocking idempotent seed verification and expiry scheduler startup
    void ensurePlatformSeedData();
    startExpiringSubscriptionReminderScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start Gym Manager server:', err);
  process.exit(1);
});
