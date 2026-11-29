import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './routes/authRoutes.js';
import accountRoutes from './routes/accountRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(): Application {
  const app = express();

  // ── Middleware ──────────────────────────────────────────
  app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // ── API Routes ──────────────────────────────────────────
  app.use('/api/auth', authRoutes);
  app.use('/api/accounts', accountRoutes);

  // ── Health Check ────────────────────────────────────────
  app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'healthy',
      service: 'customer360-backend',
      version: '2.0.0-typescript',
      message: 'Customer 360 Backend API (TypeScript) is running.',
    });
  });

  // ── Serve Frontend Static Files ─────────────────────────
  const frontendDir = path.resolve(
    __dirname,
    '..',
    '..',
    'customer360-frontend',
    'public'
  );

  app.use(express.static(frontendDir));

  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });

  // ── Global Error Handler ────────────────────────────────
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[SERVER ERROR]', err);
    res.status(500).json({
      success: false,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Đã xảy ra lỗi nội bộ. Vui lòng thử lại.',
    });
  });

  return app;
}
