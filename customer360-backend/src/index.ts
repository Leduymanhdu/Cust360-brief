import 'dotenv/config';
import { createApp } from './app.js';
import prisma from './lib/prisma.js';

const PORT = parseInt(process.env['PORT'] ?? '5000', 10);

async function main(): Promise<void> {
  // Verify DB connection on startup
  await prisma.$connect();
  console.log('[DB] Connected to PostgreSQL via Prisma.');

  const app = createApp();

  app.listen(PORT, '0.0.0.0', () => {
    console.log('=================================================');
    console.log(' Customer 360 Backend API (TypeScript/Express)');
    console.log(` Running at: http://127.0.0.1:${PORT}`);
    console.log(` Health:     http://127.0.0.1:${PORT}/api/health`);
    console.log('=================================================');
  });
}

main().catch((err) => {
  console.error('[FATAL] Server failed to start:', err);
  process.exit(1);
});
