import { NextFunction, Request, Response } from 'express';
import { validateSession } from './sessions.js';

export type Role = 'owner' | 'partner';

export interface AuthUser {
  id: number;
  username: string;
  role: Role;
  emailEndpoint: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : undefined;
  if (!token) {
    res.status(401).json({ error: { message: 'Authentication required' } });
    return;
  }
  const session = await validateSession(token);
  if (!session) {
    res.status(401).json({ error: { message: 'Invalid or expired session' } });
    return;
  }
  req.user = {
    id: session.user.id,
    username: session.user.username,
    role: session.user.role as Role,
    emailEndpoint: session.user.emailEndpoint,
  };
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: { message: 'Forbidden' } });
      return;
    }
    next();
  };
}
