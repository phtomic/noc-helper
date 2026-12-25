import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { ForbiddenError, UnauthorizedError } from '../shared/errors';

export async function requireTenant(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.auth) {
    throw new UnauthorizedError();
  }

  const orgId = req.auth.orgId;
  if (!orgId) {
    throw new ForbiddenError(
      'Nenhuma empresa ativa selecionada. Selecione uma empresa para continuar.',
      'TENANT_NOT_SELECTED',
    );
  }

  const organization = await prisma.organization.findFirst({
    where: {
      id: orgId,
      isActive: true,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
  });

  if (!organization) {
    throw new ForbiddenError('Empresa inativa ou indisponível.', 'TENANT_INACTIVE');
  }

  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: orgId,
        userId: req.auth.userId,
      },
    },
    select: {
      role: true,
      isActive: true,
    },
  });

  if (membership && membership.isActive) {
    req.tenant = {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      role: membership.role,
      isSuperAdminBypass: false,
    };
    return next();
  }

  if (req.auth.isSuperAdmin) {
    req.tenant = {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug,
      role: 'OWNER',
      isSuperAdminBypass: true,
    };
    return next();
  }

  throw new ForbiddenError('Você não tem acesso ativo a esta empresa.', 'TENANT_ACCESS_DENIED');
}
