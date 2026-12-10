import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

// Neon-friendly pool settings allow idle connections to close so compute can scale to zero.
const pool =
  globalForPrisma.__giftmimoPool ??
  new pg.Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });

const adapter = new PrismaPg(pool);

export const prisma =
  globalForPrisma.__giftmimoPrisma ??
  new PrismaClient({
    adapter,
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (!env.isProduction) {
  globalForPrisma.__giftmimoPool = pool;
  globalForPrisma.__giftmimoPrisma = prisma;
}

export async function disconnectPrisma() {
  await prisma.$disconnect();
  await pool.end();
}
