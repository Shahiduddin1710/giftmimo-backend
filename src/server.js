import app from './app.js';
import { env } from './config/env.js';
import { disconnectPrisma } from './config/prisma.js';

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`GiftMimo API listening on port ${env.PORT} (${env.NODE_ENV})`);
  if (!env.isGoogleAuthConfigured) {
    console.info('[Integration] Google Sign-In is not configured (placeholder client IDs).');
  }
  if (!env.isEmailConfigured) {
    console.info('[Integration] Brevo transactional email delivery is not configured.');
  }
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Received ${signal}. Closing server gracefully...`);
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
