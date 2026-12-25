import type { OrganizationRole } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { generateOpaqueToken, sha256Hex } from '../../config/crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors';
import { canManageTargetRole } from '../../shared/permissions';
import { recordAudit } from '../audit/audit.service';

const INVITATION_TTL_HOURS = 72;

export async function getCurrentOrganization(organizationId: string) {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      cnpj: true,
      asn: true,
      logoUrl: true,
      primaryColor: true,
      timezone: true,
      rfoPrefix: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          members: { where: { isActive: true } },
        },
      },
    },
  });

  if (!org) {
    throw new NotFoundError('Empresa não encontrada.');
  }

  return org;
}

export async function updateCurrentOrganization(
  organizationId: string,
  actorUserId: string,
  data: {
    name?: string;
    cnpj?: string | null;
    asn?: string | null;
    logoUrl?: string | null;
    primaryColor?: string | null;
    timezone?: string;
    rfoPrefix?: string;
  },
  ipAddress: string | null,
) {
  const updated = await prisma.organization.update({
    where: { id: organizationId },
    data,
    select: {
      id: true,
      name: true,
      slug: true,
      cnpj: true,
      asn: true,
      logoUrl: true,
      primaryColor: true,
      timezone: true,
      rfoPrefix: true,
      isActive: true,
      updatedAt: true,
    },
  });

  await recordAudit({
    organizationId,
    userId: actorUserId,
    action: 'ORG_UPDATED',
    entityType: 'Organization',
    entityId: organizationId,
    metadata: { fields: Object.keys(data) },
    ipAddress,
  });

  return updated;
}

export async function listMembersAndInvitations(organizationId: string) {
  const [members, invitations] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            avatarUrl: true,
            isActive: true,
            lastLoginAt: true,
          },
        },
      },
      orderBy: [{ isActive: 'desc' }, { joinedAt: 'asc' }],
    }),
    prisma.invitation.findMany({
      where: {
        organizationId,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        invitedBy: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return { members, invitations };
}

export async function createInvitation(
  organizationId: string,
  actorUserId: string,
  actorRole: OrganizationRole,
  input: { email: string; role: OrganizationRole },
  ipAddress: string | null,
) {
  if (!canManageTargetRole(actorRole, input.role)) {
    throw new ForbiddenError('Você não tem permissão para convidar usuários com esse papel.', 'ROLE_FORBIDDEN');
  }

  const existingMember = await prisma.organizationMember.findFirst({
    where: {
      organizationId,
      isActive: true,
      user: { email: input.email },
    },
  });

  if (existingMember) {
    throw new ConflictError('Este e-mail já é membro ativo desta empresa.', 'ALREADY_MEMBER');
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

  // Invalida convites pendentes antigos para o mesmo email/empresa
  await prisma.invitation.deleteMany({
    where: {
      organizationId,
      email: input.email,
      acceptedAt: null,
    },
  });

  const invitation = await prisma.invitation.create({
    data: {
      organizationId,
      email: input.email,
      role: input.role,
      tokenHash,
      invitedById: actorUserId,
      expiresAt,
    },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  await recordAudit({
    organizationId,
    userId: actorUserId,
    action: 'MEMBER_INVITED',
    entityType: 'Invitation',
    entityId: invitation.id,
    metadata: { email: input.email, role: input.role },
    ipAddress,
  });

  const inviteUrl = `${env.APP_BASE_URL.replace(/\/$/, '')}/invite/${rawToken}`;

  return {
    invitation,
    inviteUrl,
  };
}

export async function revokeInvitation(
  organizationId: string,
  invitationId: string,
  actorUserId: string,
  ipAddress: string | null,
) {
  const existing = await prisma.invitation.findFirst({
    where: { id: invitationId, organizationId, acceptedAt: null },
  });

  if (!existing) {
    throw new NotFoundError('Convite não encontrado.');
  }

  await prisma.invitation.delete({ where: { id: existing.id } });

  await recordAudit({
    organizationId,
    userId: actorUserId,
    action: 'INVITATION_REVOKED',
    entityType: 'Invitation',
    entityId: existing.id,
    metadata: { email: existing.email },
    ipAddress,
  });
}

async function ensureNotLastOwner(organizationId: string, targetMemberId: string) {
  const otherActiveOwners = await prisma.organizationMember.count({
    where: {
      organizationId,
      role: 'OWNER',
      isActive: true,
      id: { not: targetMemberId },
    },
  });

  if (otherActiveOwners === 0) {
    throw new BadRequestError(
      'A empresa precisa manter pelo menos um OWNER ativo.',
      'LAST_OWNER_PROTECTED',
    );
  }
}

export async function updateMember(
  organizationId: string,
  memberId: string,
  actorUserId: string,
  actorRole: OrganizationRole,
  input: { role?: OrganizationRole; isActive?: boolean },
  ipAddress: string | null,
) {
  const member = await prisma.organizationMember.findFirst({
    where: { id: memberId, organizationId },
    include: { user: { select: { email: true } } },
  });

  if (!member) {
    throw new NotFoundError('Membro não encontrado nesta empresa.');
  }

  if (!canManageTargetRole(actorRole, member.role)) {
    throw new ForbiddenError('Você não pode alterar um membro com papel OWNER.', 'ROLE_FORBIDDEN');
  }

  if (input.role && !canManageTargetRole(actorRole, input.role)) {
    throw new ForbiddenError('Você não pode atribuir o papel OWNER.', 'ROLE_FORBIDDEN');
  }

  const demotingOwner =
    member.role === 'OWNER' &&
    member.isActive &&
    ((input.role && input.role !== 'OWNER') || input.isActive === false);

  if (demotingOwner) {
    await ensureNotLastOwner(organizationId, member.id);
  }

  const updated = await prisma.organizationMember.update({
    where: { id: member.id },
    data: {
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          lastLoginAt: true,
        },
      },
    },
  });

  await recordAudit({
    organizationId,
    userId: actorUserId,
    action: input.role && input.role !== member.role ? 'MEMBER_ROLE_CHANGED' : 'MEMBER_UPDATED',
    entityType: 'OrganizationMember',
    entityId: member.id,
    metadata: {
      email: member.user.email,
      previousRole: member.role,
      newRole: updated.role,
      previousActive: member.isActive,
      newActive: updated.isActive,
    },
    ipAddress,
  });

  return updated;
}

export async function removeMember(
  organizationId: string,
  memberId: string,
  actorUserId: string,
  actorRole: OrganizationRole,
  ipAddress: string | null,
) {
  const member = await prisma.organizationMember.findFirst({
    where: { id: memberId, organizationId },
    include: { user: { select: { email: true } } },
  });

  if (!member) {
    throw new NotFoundError('Membro não encontrado nesta empresa.');
  }

  if (!canManageTargetRole(actorRole, member.role)) {
    throw new ForbiddenError('Você não pode remover um membro com papel OWNER.', 'ROLE_FORBIDDEN');
  }

  if (member.role === 'OWNER' && member.isActive) {
    await ensureNotLastOwner(organizationId, member.id);
  }

  await prisma.organizationMember.delete({ where: { id: member.id } });

  await recordAudit({
    organizationId,
    userId: actorUserId,
    action: 'MEMBER_REMOVED',
    entityType: 'OrganizationMember',
    entityId: member.id,
    metadata: { email: member.user.email, role: member.role },
    ipAddress,
  });
}
