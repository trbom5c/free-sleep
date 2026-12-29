import express, { Request, Response } from 'express';
import { prisma } from '../../db/prisma.js';
import { hashPassword } from '../../auth/password.js';
import { revokeAllSessions } from '../../auth/sessions.js';
import { requireAuth, requireRole } from '../../auth/middleware.js';
import logger from '../../logger.js';

const router = express.Router();

function publicUser(user: { id: number; username: string; role: string; emailEndpoint: string; createdAt: Date }) {
  return { id: user.id, username: user.username, role: user.role, emailEndpoint: user.emailEndpoint, createdAt: user.createdAt };
}

const EMAIL_ENDPOINTS = ['arguello', 'cardinale'] as const;

router.get('/users', requireAuth, requireRole('owner'), async (_req: Request, res: Response) => {
  const users = await prisma.users.findMany({ orderBy: { id: 'asc' } });
  res.json(users.map(publicUser));
});

router.post('/users', requireAuth, requireRole('owner'), async (req: Request, res: Response) => {
  const { username, password, role = 'partner', emailEndpoint = 'arguello' } = req.body ?? {};
  if (typeof username !== 'string' || username.trim().length < 3 ||
      typeof password !== 'string' || password.length < 8 ||
      !['owner', 'partner'].includes(role) ||
      !EMAIL_ENDPOINTS.includes(emailEndpoint)) {
    res.status(400).json({ error: { message: 'Invalid user data: username >= 3 chars, password >= 8 chars, role owner|partner, emailEndpoint arguello|cardinale' } });
    return;
  }
  try {
    const user = await prisma.users.create({
      data: { username: username.trim(), passwordHash: await hashPassword(password), role, emailEndpoint },
    });
    res.status(201).json(publicUser(user));
  } catch (err: any) {
    if (err?.code === 'P2002') {
      res.status(409).json({ error: { message: 'Username already exists' } });
      return;
    }
    logger.error(err);
    res.status(500).json({ error: { message: 'Failed to create user' } });
  }
});

router.patch('/users/:id', requireAuth, requireRole('owner'), async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: { message: 'Invalid user id' } });
    return;
  }
  const existing = await prisma.users.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: { message: 'User not found' } });
    return;
  }
  const { username, password, role, emailEndpoint } = req.body ?? {};
  const data: Record<string, unknown> = {};
  if (username !== undefined) {
    if (typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: { message: 'Username must be at least 3 characters' } });
      return;
    }
    data.username = username.trim();
  }
  if (password !== undefined) {
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: { message: 'Password must be at least 8 characters' } });
      return;
    }
    data.passwordHash = await hashPassword(password);
  }
  if (role !== undefined) {
    if (!['owner', 'partner'].includes(role)) {
      res.status(400).json({ error: { message: 'Role must be owner or partner' } });
      return;
    }
    data.role = role;
  }
  if (emailEndpoint !== undefined) {
    if (!EMAIL_ENDPOINTS.includes(emailEndpoint)) {
      res.status(400).json({ error: { message: 'emailEndpoint must be arguello or cardinale' } });
      return;
    }
    data.emailEndpoint = emailEndpoint;
  }
  if (Object.keys(data).length === 0) {
    res.status(400).json({ error: { message: 'Nothing to update' } });
    return;
  }
  // Never demote or delete the last owner (demote guarded here, delete below).
  if (data.role === 'partner' && existing.role === 'owner') {
    const ownerCount = await prisma.users.count({ where: { role: 'owner' } });
    if (ownerCount <= 1) {
      res.status(409).json({ error: { message: 'Cannot demote the last owner' } });
      return;
    }
  }
  try {
    const user = await prisma.users.update({ where: { id }, data });
    if (data.passwordHash) await revokeAllSessions(id);
    res.json(publicUser(user));
  } catch (err: any) {
    if (err?.code === 'P2002') {
      res.status(409).json({ error: { message: 'Username already exists' } });
      return;
    }
    logger.error(err);
    res.status(500).json({ error: { message: 'Failed to update user' } });
  }
});

router.delete('/users/:id', requireAuth, requireRole('owner'), async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: { message: 'Invalid user id' } });
    return;
  }
  if (req.user && req.user.id === id) {
    res.status(409).json({ error: { message: 'Cannot delete your own account' } });
    return;
  }
  const existing = await prisma.users.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ error: { message: 'User not found' } });
    return;
  }
  if (existing.role === 'owner') {
    const ownerCount = await prisma.users.count({ where: { role: 'owner' } });
    if (ownerCount <= 1) {
      res.status(409).json({ error: { message: 'Cannot delete the last owner' } });
      return;
    }
  }
  await prisma.users.delete({ where: { id } });
  res.json({ ok: true });
});

export default router;
