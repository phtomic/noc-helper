import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../shared/errors';
import { hasPermission, type Permission } from '../shared/permissions';

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.tenant) {
      throw new ForbiddenError('Contexto de empresa não encontrado.', 'TENANT_REQUIRED');
    }
    if (!hasPermission(req.tenant.role, permission)) {
      throw new ForbiddenError('Você não possui permissão para realizar esta ação.', 'PERMISSION_DENIED', {
        requiredPermission: permission,
      });
    }
    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    throw new UnauthorizedError();
  }
  if (!req.auth.isSuperAdmin) {
    throw new ForbiddenError('Acesso restrito a administradores da plataforma.', 'SUPER_ADMIN_REQUIRED');
  }
  next();
}
