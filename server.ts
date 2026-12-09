import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { db } from './server/db.ts';
import activityLogRoutes from './server/routes/activityLogRoutes.ts';
import allocationRoutes from './server/routes/allocationRoutes.ts';
import assetRoutes from './server/routes/assetRoutes.ts';
import authRoutes from './server/routes/authRoutes.ts';
import companyRoutes from './server/routes/companyRoutes.ts';
import dashboardRoutes from './server/routes/dashboardRoutes.ts';
import maintenanceRoutes from './server/routes/maintenanceRoutes.ts';
import mastersRoutes from './server/routes/mastersRoutes.ts';
import procurementRoutes from './server/routes/procurementRoutes.ts';
import reportsRoutes from './server/routes/reportsRoutes.ts';
import userManagementRoutes from './server/routes/userManagementRoutes.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

async function startServer() {
  await db.init();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  // API Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'AssetCore ITAM',
      persistence: db.getPersistenceMode(),
    });
  });

  // Domain API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/companies', companyRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/assets', assetRoutes);
  app.use('/api/allocations', allocationRoutes);
  app.use('/api/maintenance', maintenanceRoutes);
  app.use('/api/procurement', procurementRoutes);
  app.use('/api/masters', mastersRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/user-management', userManagementRoutes);
  app.use('/api', activityLogRoutes);

  // Unknown API route JSON 404
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(
      `[AssetCore ITAM] Server listening on http://${HOST}:${PORT} (persistence: ${db.getPersistenceMode()})`
    );
  });
}

startServer().catch((err) => {
  console.error('[AssetCore ITAM] Fatal startup error:', err);
  process.exit(1);
});
