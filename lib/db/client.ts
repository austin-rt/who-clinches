import { PrismaClient } from '@prisma/client';
import { withConnectionTimeouts } from '@/lib/db/connection-url';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({ datasourceUrl: withConnectionTimeouts(process.env.DATABASE_URL) });
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
