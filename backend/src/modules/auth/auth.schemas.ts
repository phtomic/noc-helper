import { z } from 'zod';

export const passwordSchema = z
  .string()
  .min(10, 'A senha deve ter pelo menos 10 caracteres.')
  .max(128, 'A senha deve ter no máximo 128 caracteres.');

export const loginSchema = z.object({
  email: z.string().trim().email('E-mail inválido.').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Informe a senha.'),
  rememberMe: z.boolean().optional().default(false),
});

export const switchOrganizationSchema = z.object({
  organizationId: z.string().uuid('ID de empresa inválido.'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: passwordSchema,
  revokeOtherSessions: z.boolean().optional().default(true),
});

export const acceptInviteSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome completo.').max(120).optional(),
  password: passwordSchema.optional(),
  phone: z.string().trim().max(30).optional(),
});

export const uuidParamSchema = z.object({
  id: z.string().uuid('ID inválido.'),
});

export const tokenParamSchema = z.object({
  token: z.string().trim().min(16, 'Token inválido.'),
});
