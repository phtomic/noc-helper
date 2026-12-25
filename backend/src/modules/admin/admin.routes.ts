import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { generateOpaqueToken, sha256Hex } from '../../config/crypto';
import { authenticate } from '../../middlewares/authenticate';
import { requireSuperAdmin } from '../../middlewares/requirePermission';
import { validate } from '../../middlewares/validate';
import { ConflictError, NotFoundError } from '../../shared/errors';
import { recordAudit } from '../audit/audit.service';

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(150),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Use apenas letras minúsculas, números e hífen.'),
  cnpj: z.string().trim().max(20).optional(),
  asn: z.string().trim().max(20).optional(),
  rfoPrefix: z
    .string()
    .trim()
    .min(2)
    .max(15)
    .regex(/^[A-Z0-9-]+$/i)
    .transform((v) => v.toUpperCase())
    .optional(),
  ownerEmail: z.string().trim().email().transform((v) => v.toLowerCase()).optional(),
});

const updateOrgAdminSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  isActive: z.boolean().optional(),
  asn: z.string().trim().max(20).nullable().optional(),
});

const orgIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const adminRoutes = Router();

adminRoutes.use(authenticate, requireSuperAdmin);

adminRoutes.get('/organizations', async (_req, res) => {
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      slug: true,
      cnpj: true,
      asn: true,
      rfoPrefix: true,
      isActive: true,
      createdAt: true,
      _count: {
        select: {
          members: { where: { isActive: true } },
        },
      },
    },
  });

  res.json({ data: orgs });
});

adminRoutes.post('/organizations', validate({ body: createOrgSchema }), async (req, res) => {
  const existing = await prisma.organization.findUnique({ where: { slug: req.body.slug } });
  if (existing) {
    throw new ConflictError('Já existe uma empresa com esse slug.', 'SLUG_ALREADY_EXISTS');
  }

  const organization = await prisma.organization.create({
    data: {
      name: req.body.name,
      slug: req.body.slug,
      cnpj: req.body.cnpj ?? null,
      asn: req.body.asn ?? null,
      rfoPrefix: req.body.rfoPrefix ?? 'RFO',
    },
  });

  let ownerInviteUrl: string | null = null;

  if (req.body.ownerEmail) {
    const existingUser = await prisma.user.findUnique({ where: { email: req.body.ownerEmail } });
    if (existingUser) {
      await prisma.organizationMember.create({
        data: {
          organizationId: organization.id,
          userId: existingUser.id,
          role: 'OWNER',
        },
      });
    } else {
      const rawToken = generateOpaqueToken(32);
      await prisma.invitation.create({
        data: {
          organizationId: organization.id,
          email: req.body.ownerEmail,
          role: 'OWNER',
          tokenHash: sha256Hex(rawToken),
          invitedById: req.auth!.userId,
          expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
        },
      });
      ownerInviteUrl = `${env.APP_BASE_URL.replace(/\/$/, '')}/invite/${rawToken}`;
    }
  }

  await recordAudit({
    organizationId: organization.id,
    userId: req.auth!.userId,
    action: 'ORG_CREATED',
    entityType: 'Organization',
    entityId: organization.id,
    metadata: { name: organization.name, slug: organization.slug, ownerEmail: req.body.ownerEmail ?? null },
    ipAddress: req.ip ?? null,
  });

  res.status(201).json({
    data: {
      organization,
      ownerInviteUrl,
    },
  });
});

adminRoutes.patch(
  '/organizations/:id',
  validate({ params: orgIdParamSchema, body: updateOrgAdminSchema }),
  async (req, res) => {
    const existing = await prisma.organization.findFirst({
      where: { id: req.params.id as string, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundError('Empresa não encontrada.');
    }

    const updated = await prisma.organization.update({
      where: { id: existing.id },
      data: req.body,
    });

    await recordAudit({
      organizationId: updated.id,
      userId: req.auth!.userId,
      action: 'ORG_UPDATED_ADMIN',
      entityType: 'Organization',
      entityId: updated.id,
      metadata: req.body,
      ipAddress: req.ip ?? null,
    });

    res.json({ data: updated });
  },
);
