import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { ensureSystemTaxonomy } from './src/db/seed.ts';
import {
  ADMIN_FIREBASE_CONFIG_SOURCE,
  ADMIN_FIREBASE_PROJECT_ID,
  HAS_COMPLETE_FIREBASE_ENV,
} from './src/lib/firebase-admin.ts';
import { getEmailConfigSummary } from './src/services/email.ts';
import { collegesRouter } from './src/routes/colleges.ts';
import { eventsAndOperationsRouter } from './src/routes/eventsAndOperations.ts';
import { volunteersAndCertificatesRouter } from './src/routes/volunteersAndCertificates.ts';
import { workspaceRouter } from './src/routes/workspace.ts';
import { adminRouter } from './src/routes/admin.ts';
import { facultyRouter } from './src/routes/faculty.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

// Health check (strictly non-secret operational flags only)
app.get('/api/health', (_req, res) => {
  const email = getEmailConfigSummary();
  res.json({
    ok: true,
    service: 'CampusForge API',
    firebase: {
      projectId: ADMIN_FIREBASE_PROJECT_ID,
      configuredFrom: ADMIN_FIREBASE_CONFIG_SOURCE,
      completeEnvConfig: HAS_COMPLETE_FIREBASE_ENV,
      authEmailProvider: 'Firebase Authentication (HTTPS)',
    },
    email: {
      provider: email.provider,
      transportMode: email.transportMode,
      configured: email.configured,
      verified: email.verified,
      status: email.status,
      port: email.port,
      secureMode: email.secureMode,
      message: email.message,
    },
  });
});

// Modular API routers
app.use(collegesRouter);
app.use(eventsAndOperationsRouter);
app.use(volunteersAndCertificatesRouter);
app.use(workspaceRouter);
app.use(adminRouter);
app.use(facultyRouter);

async function startServer() {
  // Run idempotent PostgreSQL schema sync (when DB is configured) & static system taxonomy
  try {
    await ensureSystemTaxonomy();
  } catch (err) {
    console.error('Startup database initialization warning:', err);
  }

  const httpServer = http.createServer(app);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    // Attach Vite HMR WebSocket server to httpServer so reverse-proxied Cloud Run / nginx
    // connections share port 3000 instead of trying to open an unexposed port 24678.
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env['DISABLE_HMR'] !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found' });
    });
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusForge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
