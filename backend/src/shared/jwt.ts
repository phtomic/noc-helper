import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { OrganizationRole } from '@prisma/client';
import { env } from '../config/env';
import { UnauthorizedError } from './errors';

export interface AccessTokenPayload {
  sub: string;
  orgId: string | null;
  role: OrganizationRole | null;
  isSuperAdmin: boolean;
  jti: string;
}

export function signAccessToken(input: Omit<AccessTokenPayload, 'jti'>): string {
  const payload: AccessTokenPayload = {
    ...input,
    jti: crypto.randomUUID(),
  };

  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    algorithm: 'HS256',
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as jwt.JwtPayload & Partial<AccessTokenPayload>;

    if (!decoded.sub || typeof decoded.isSuperAdmin !== 'boolean' || !decoded.jti) {
      throw new UnauthorizedError('Token de acesso inválido.', 'TOKEN_INVALID');
    }

    return {
      sub: decoded.sub,
      orgId: decoded.orgId ?? null,
      role: decoded.role ?? null,
      isSuperAdmin: decoded.isSuperAdmin,
      jti: decoded.jti,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Token de acesso expirado.', 'TOKEN_EXPIRED');
    }
    throw new UnauthorizedError('Token de acesso inválido.', 'TOKEN_INVALID');
  }
}
