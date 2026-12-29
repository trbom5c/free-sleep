import { createHash, randomBytes } from 'crypto';
import { prisma } from '../db/prisma.js';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Creates a session and returns the raw token (sent to the client once;
// only its hash is stored).
export async function createSession(userId: number, meta: { userAgent?: string; ip?: string } = {}): Promise<string> {
  const token = randomBytes(32).toString('hex');
  await prisma.sessions.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      userAgent: meta.userAgent,
      ip: meta.ip,
    },
  });
  return token;
}

export async function validateSession(token: string) {
  const session = await prisma.sessions.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (session) await prisma.sessions.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  await prisma.sessions.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  return session;
}

export async function revokeSession(token: string): Promise<void> {
  await prisma.sessions.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function revokeAllSessions(userId: number): Promise<void> {
  await prisma.sessions.deleteMany({ where: { userId } });
}

export async function userCount(): Promise<number> {
  return prisma.users.count();
}
