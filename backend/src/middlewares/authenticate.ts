import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../shared/errors';
import { verifyAccessToken } from '../shared/jwt';

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Token de autenticação ausente.', 'TOKEN_MISSING');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new UnauthorizedError('Token de autenticação ausente.', 'TOKEN_MISSING');
  }

  const payload = verifyAccessToken(token);
  req.auth = {
    userId: payload.sub,
    orgId: payload.orgId,
    role: payload.role,
    isSuperAdmin: payload.isSuperAdmin,
    jti: payload.jti,
  };

  next();
}
