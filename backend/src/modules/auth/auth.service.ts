import crypto from 'node:crypto';
import type { OrganizationRole } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../config/crypto';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors';
import { signAccessToken } from '../../shared/jwt';
import { ROLE_PERMISSIONS } from '../../shared/permissions';
import { recordAudit } from '../audit/audit.service';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
  rfoPrefix: string;
  timezone: string;
  role: OrganizationRole;
}

async function getUserOrganizations(userId: string): Promise<OrganizationSummary[]> {
  const memberships = await prisma.organizationMember.findMany({
    where: {
      userId,
      isActive: true,
      organization: {
        isActive: true,
        deletedAt: null,
      },
    },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          primaryColor: true,
          rfoPrefix: true,
          timezone: true,
        },
      },
    },
    orderBy: {
      organization: {
        name: 'asc',
      },
    },
  });

  return memberships.map((m) => ({
    ...m.organization,
    role: m.role,
  }));
}

async function issueRefreshToken(
  userId: string,
  meta: RequestMeta,
  options?: { familyId?: string; rememberMe?: boolean },
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const familyId = options?.familyId ?? crypto.randomUUID();
  const ttlDays = options?.rememberMe ? env.REFRESH_TOKEN_REMEMBER_TTL_DAYS : env.REFRESH_TOKEN_TTL_DAYS;
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

function buildAuthResponse(
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    isSuperAdmin: boolean;
  },
  organizations: OrganizationSummary[],
  preferredOrgId?: string | null,
) {
  const activeOrganization =
    (preferredOrgId ? organizations.find((org) => org.id === preferredOrgId) : undefined) ??
    organizations[0] ??
    null;

  const accessToken = signAccessToken({
    sub: user.id,
    orgId: activeOrganization?.id ?? null,
    role: activeOrganization?.role ?? null,
    isSuperAdmin: user.isSuperAdmin,
  });

  return {
    accessToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      isSuperAdmin: user.isSuperAdmin,
    },
    activeOrganization,
    permissions: activeOrganization ? ROLE_PERMISSIONS[activeOrganization.role] : [],
    organizations,
  };
}

export async function login(
  input: { email: string; password: string; rememberMe: boolean },
  meta: RequestMeta,
) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user || !user.isActive) {
    await recordAudit({
      userId: user?.id ?? null,
      action: 'LOGIN_FAILED',
      metadata: { email: input.email, reason: 'user_not_found_or_inactive' },
      ipAddress: meta.ipAddress,
    });
    throw new UnauthorizedError('E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordAudit({
      userId: user.id,
      action: 'LOGIN_BLOCKED_LOCKOUT',
      ipAddress: meta.ipAddress,
    });
    throw new UnauthorizedError(
      'Conta temporariamente bloqueada por tentativas inválidas. Tente novamente em alguns minutos.',
      'ACCOUNT_LOCKED',
    );
  }

  const validPassword = await verifyPassword(input.password, user.passwordHash);

  if (!validPassword) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000)
          : null,
      },
    });

    await recordAudit({
      userId: user.id,
      action: 'LOGIN_FAILED',
      metadata: { attempts: nextAttempts, locked: shouldLock },
      ipAddress: meta.ipAddress,
    });

    throw new UnauthorizedError('E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  const organizations = await getUserOrganizations(user.id);
  const refresh = await issueRefreshToken(user.id, meta, { rememberMe: input.rememberMe });
  const payload = buildAuthResponse(user, organizations);

  await recordAudit({
    organizationId: payload.activeOrganization?.id ?? null,
    userId: user.id,
    action: 'LOGIN_SUCCESS',
    ipAddress: meta.ipAddress,
  });

  return { payload, refresh };
}

export async function refreshSession(rawToken: string | undefined, meta: RequestMeta) {
  if (!rawToken) {
    throw new UnauthorizedError('Sessão ausente.', 'REFRESH_TOKEN_MISSING');
  }

  const tokenHash = sha256Hex(rawToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!stored) {
    throw new UnauthorizedError('Sessão inválida.', 'REFRESH_TOKEN_INVALID');
  }

  // Detecção de reuso de Refresh Token já rotacionado/revogado
  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: stored.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await recordAudit({
      userId: stored.userId,
      action: 'REFRESH_REUSE_DETECTED',
      metadata: { familyId: stored.familyId },
      ipAddress: meta.ipAddress,
    });

    throw new UnauthorizedError(
      'Sessão revogada por segurança. Faça login novamente.',
      'SESSION_REVOKED',
    );
  }

  if (stored.expiresAt <= new Date() || !stored.user.isActive) {
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError('Sessão expirada.', 'REFRESH_TOKEN_EXPIRED');
  }

  // Revoga o token atual e emite novo na mesma família
  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const rememberMe = stored.expiresAt.getTime() - stored.createdAt.getTime() > env.REFRESH_TOKEN_TTL_DAYS * 86400_000 + 3600_000;
  const nextRefresh = await issueRefreshToken(stored.userId, meta, {
    familyId: stored.familyId,
    rememberMe,
  });

  const organizations = await getUserOrganizations(stored.userId);
  const payload = buildAuthResponse(stored.user, organizations);

  return { payload, refresh: nextRefresh };
}

export async function logout(rawToken: string | undefined, userId: string | undefined, meta: RequestMeta) {
  if (rawToken) {
    const tokenHash = sha256Hex(rawToken);
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  if (userId) {
    await recordAudit({
      userId,
      action: 'LOGOUT',
      ipAddress: meta.ipAddress,
    });
  }
}

export async function logoutAll(userId: string, meta: RequestMeta) {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await recordAudit({
    userId,
    action: 'LOGOUT_ALL',
    ipAddress: meta.ipAddress,
  });
}

export async function getMe(userId: string, currentOrgId: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatarUrl: true,
      isSuperAdmin: true,
      lastLoginAt: true,
    },
  });

  if (!user) {
    throw new UnauthorizedError('Usuário não encontrado.');
  }

  const organizations = await getUserOrganizations(user.id);
  let activeOrganization =
    (currentOrgId ? organizations.find((org) => org.id === currentOrgId) : undefined) ??
    organizations[0] ??
    null;

  // Se SUPER_ADMIN entrou no contexto de uma empresa onde não é membro direto
  if (!activeOrganization && currentOrgId && user.isSuperAdmin) {
    const org = await prisma.organization.findFirst({
      where: { id: currentOrgId, isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        primaryColor: true,
        rfoPrefix: true,
        timezone: true,
      },
    });
    if (org) {
      activeOrganization = { ...org, role: 'OWNER' };
    }
  }

  return {
    user,
    activeOrganization,
    permissions: activeOrganization ? ROLE_PERMISSIONS[activeOrganization.role] : [],
    organizations,
  };
}

export async function switchOrganization(userId: string, targetOrgId: string, isSuperAdmin: boolean, meta: RequestMeta) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatarUrl: true,
      isSuperAdmin: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }

  const organizations = await getUserOrganizations(userId);
  const targetFromMember = organizations.find((org) => org.id === targetOrgId);

  if (targetFromMember) {
    return buildAuthResponse(user, organizations, targetFromMember.id);
  }

  if (isSuperAdmin) {
    const org = await prisma.organization.findFirst({
      where: { id: targetOrgId, isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        primaryColor: true,
        rfoPrefix: true,
        timezone: true,
      },
    });

    if (!org) {
      throw new NotFoundError('Empresa não encontrada ou inativa.');
    }

    const activeOrganization: OrganizationSummary = { ...org, role: 'OWNER' };

    await recordAudit({
      organizationId: org.id,
      userId: user.id,
      action: 'ORG_SWITCHED_SUPER_ADMIN',
      ipAddress: meta.ipAddress,
    });

    const accessToken = signAccessToken({
      sub: user.id,
      orgId: org.id,
      role: 'OWNER',
      isSuperAdmin: true,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        isSuperAdmin: user.isSuperAdmin,
      },
      activeOrganization,
      permissions: ROLE_PERMISSIONS.OWNER,
      organizations,
    };
  }

  throw new ForbiddenError('Você não pertence à empresa selecionada.', 'TENANT_ACCESS_DENIED');
}

export async function listActiveSessions(userId: string) {
  return prisma.refreshToken.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function revokeSession(userId: string, sessionId: string) {
  const session = await prisma.refreshToken.findFirst({
    where: { id: sessionId, userId, revokedAt: null },
  });

  if (!session) {
    throw new NotFoundError('Sessão não encontrada.');
  }

  await prisma.refreshToken.update({
    where: { id: session.id },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string; revokeOtherSessions: boolean },
  currentRefreshToken: string | undefined,
  meta: RequestMeta,
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new NotFoundError('Usuário não encontrado.');
  }

  const valid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new BadRequestError('A senha atual está incorreta.', 'INVALID_CURRENT_PASSWORD');
  }

  const newHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: newHash },
  });

  if (input.revokeOtherSessions) {
    const currentHash = currentRefreshToken ? sha256Hex(currentRefreshToken) : undefined;
    await prisma.refreshToken.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
        ...(currentHash ? { tokenHash: { not: currentHash } } : {}),
      },
      data: { revokedAt: new Date() },
    });
  }

  await recordAudit({
    userId: user.id,
    action: 'PASSWORD_CHANGED',
    ipAddress: meta.ipAddress,
  });
}

export async function getInvitationInfo(rawToken: string) {
  const tokenHash = sha256Hex(rawToken);
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash },
    include: {
      organization: {
        select: { id: true, name: true, slug: true, isActive: true, deletedAt: true },
      },
      invitedBy: {
        select: { name: true },
      },
    },
  });

  if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
    throw new NotFoundError('Convite inválido ou expirado.', 'INVITATION_INVALID');
  }

  if (!invitation.organization.isActive || invitation.organization.deletedAt) {
    throw new NotFoundError('Empresa do convite indisponível.', 'TENANT_INACTIVE');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { id: true },
  });

  return {
    email: invitation.email,
    role: invitation.role,
    organizationName: invitation.organization.name,
    invitedByName: invitation.invitedBy.name,
    expiresAt: invitation.expiresAt,
    accountExists: Boolean(existingUser),
  };
}

export async function acceptInvitation(
  rawToken: string,
  input: { name?: string; password?: string; phone?: string },
  meta: RequestMeta,
) {
  const tokenHash = sha256Hex(rawToken);
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash },
    include: {
      organization: true,
    },
  });

  if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
    throw new NotFoundError('Convite inválido ou expirado.', 'INVITATION_INVALID');
  }

  if (!invitation.organization.isActive || invitation.organization.deletedAt) {
    throw new BadRequestError('Empresa indisponível.', 'TENANT_INACTIVE');
  }

  let user = await prisma.user.findUnique({ where: { email: invitation.email } });

  if (!user) {
    if (!input.name || !input.password) {
      throw new BadRequestError(
        'Informe nome completo e senha para criar sua conta.',
        'ACCOUNT_DATA_REQUIRED',
      );
    }

    const passwordHash = await hashPassword(input.password);
    user = await prisma.user.create({
      data: {
        name: input.name,
        email: invitation.email,
        phone: input.phone ?? null,
        passwordHash,
      },
    });
  } else {
    if (!input.password) {
      throw new BadRequestError(
        'Confirme sua senha atual para vincular sua conta à nova empresa.',
        'PASSWORD_REQUIRED',
      );
    }
    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Senha incorreta para a conta existente.', 'INVALID_CREDENTIALS');
    }
  }

  await prisma.$transaction([
    prisma.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId: invitation.organizationId,
          userId: user.id,
        },
      },
      update: {
        role: invitation.role,
        isActive: true,
      },
      create: {
        organizationId: invitation.organizationId,
        userId: user.id,
        role: invitation.role,
        isActive: true,
      },
    }),
    prisma.invitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
    }),
  ]);

  const organizations = await getUserOrganizations(user.id);
  const refresh = await issueRefreshToken(user.id, meta);
  const payload = buildAuthResponse(user, organizations, invitation.organizationId);

  await recordAudit({
    organizationId: invitation.organizationId,
    userId: user.id,
    action: 'INVITATION_ACCEPTED',
    entityType: 'Invitation',
    entityId: invitation.id,
    metadata: { role: invitation.role },
    ipAddress: meta.ipAddress,
  });

  return { payload, refresh };
}
