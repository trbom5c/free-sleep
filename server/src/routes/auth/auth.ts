import express, { Request, Response } from 'express';
import { prisma } from '../../db/prisma.js';
import { hashPassword, verifyPassword } from '../../auth/password.js';
import { createSession, revokeSession, userCount } from '../../auth/sessions.js';
import { requireAuth } from '../../auth/middleware.js';
import logger from '../../logger.js';

const router = express.Router();

// In-memory login rate limiting: per-IP (5 attempts / 5 min) and
// per-username lockout (10 failed attempts / 15 min -> locked 15 min).
// IP alone is weak behind the Cloudflare Tunnel, so the username lockout
// is the real brute-force guard.
const ipAttempts = new Map<string, { count: number; windowStart: number }>();
const userAttempts = new Map<string, { failures: number; windowStart: number; lockedUntil: number }>();
const MAX_IP_ATTEMPTS = 5;
const IP_WINDOW_MS = 5 * 60 * 1000;
const MAX_USER_FAILURES = 10;
const USER_WINDOW_MS = 15 * 60 * 1000;
const USER_LOCKOUT_MS = 15 * 60 * 1000;

function ipRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = ipAttempts.get(ip);
  if (!entry || now - entry.windowStart > IP_WINDOW_MS) {
    ipAttempts.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_IP_ATTEMPTS;
}

function userLocked(username: string): boolean {
  const entry = userAttempts.get(username);
  return Boolean(entry && entry.lockedUntil > Date.now());
}

function recordUserFailure(username: string): void {
  const now = Date.now();
  const entry = userAttempts.get(username);
  if (!entry || now - entry.windowStart > USER_WINDOW_MS) {
    userAttempts.set(username, { failures: 1, windowStart: now, lockedUntil: 0 });
    return;
  }
  entry.failures += 1;
  if (entry.failures >= MAX_USER_FAILURES) {
    entry.lockedUntil = now + USER_LOCKOUT_MS;
  }
}

function clearUserFailures(username: string): void {
  userAttempts.delete(username);
}

function publicUser(user: { id: number; username: string; role: string; emailEndpoint: string }) {
  return { id: user.id, username: user.username, role: user.role, emailEndpoint: user.emailEndpoint };
}

router.get('/auth/setup-needed', async (_req: Request, res: Response) => {
  res.json({ setupNeeded: (await userCount()) === 0 });
});

// First-run only: creates the owner account. Closed once any user exists.
router.post('/auth/setup', async (req: Request, res: Response) => {
  if ((await userCount()) > 0) {
    res.status(409).json({ error: { message: 'Setup already completed' } });
    return;
  }
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || username.trim().length < 3 || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: { message: 'Username must be at least 3 characters and password at least 8 characters' } });
    return;
  }
  const user = await prisma.users.create({
    data: { username: username.trim(), passwordHash: await hashPassword(password), role: 'owner' },
  });
  const token = await createSession(user.id, { userAgent: req.headers['user-agent'], ip: req.ip });
  res.status(201).json({ token, user: publicUser(user) });
});

router.post('/auth/login', async (req: Request, res: Response) => {
  const ip = req.ip ?? 'unknown';
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: { message: 'Username and password required' } });
    return;
  }
  if (ipRateLimited(ip) || userLocked(username)) {
    res.status(429).json({ error: { message: 'Too many login attempts, try again later' } });
    return;
  }
  const user = await prisma.users.findUnique({ where: { username } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    recordUserFailure(username);
    logger.warn(`Failed login attempt for "${username}" from ${ip}`);
    res.status(401).json({ error: { message: 'Invalid username or password' } });
    return;
  }
  clearUserFailures(username);
  logger.debug(`Successful login for "${username}" from ${ip}`);
  const token = await createSession(user.id, { userAgent: req.headers['user-agent'], ip });
  res.json({ token, user: publicUser(user) });
});

router.post('/auth/logout', requireAuth, async (req: Request, res: Response) => {
  const token = req.headers.authorization?.slice('Bearer '.length).trim();
  if (token) await revokeSession(token);
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.user });
});

export default router;
