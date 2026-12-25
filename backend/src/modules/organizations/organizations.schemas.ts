import { OrganizationRole } from '@prisma/client';
import { z } from 'zod';

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  cnpj: z.string().trim().max(20).nullable().optional(),
  asn: z.string().trim().max(20).nullable().optional(),
  logoUrl: z.string().trim().url('URL de logo inválida.').nullable().optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use uma cor hexadecimal válida (ex: #0ea5e9).')
    .nullable()
    .optional(),
  timezone: z.string().trim().min(3).max(50).optional(),
  rfoPrefix: z
    .string()
    .trim()
    .min(2)
    .max(15)
    .regex(/^[A-Z0-9-]+$/i, 'Use apenas letras, números e hífen.')
    .transform((v) => v.toUpperCase())
    .optional(),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email('E-mail inválido.').transform((v) => v.toLowerCase()),
  role: z.nativeEnum(OrganizationRole),
});

export const updateMemberSchema = z.object({
  role: z.nativeEnum(OrganizationRole).optional(),
  isActive: z.boolean().optional(),
});

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid('ID de membro inválido.'),
});

export const invitationIdParamSchema = z.object({
  id: z.string().uuid('ID de convite inválido.'),
});
