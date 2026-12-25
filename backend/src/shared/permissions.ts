import type { OrganizationRole } from '@prisma/client';

export type Permission =
  | 'org:manage'
  | 'members:manage'
  | 'audit:read'
  | 'ai:provider_org_manage'
  | 'ai:use'
  | 'network:read'
  | 'network:write'
  | 'integrations:manage'
  | 'monitoring:local_manage'
  | 'diagnostics:run'
  | 'events:ack'
  | 'rfo:read_published'
  | 'rfo:read_drafts'
  | 'rfo:write_draft'
  | 'rfo:submit_review'
  | 'rfo:approve_publish';

export const ROLE_PERMISSIONS: Record<OrganizationRole, readonly Permission[]> = {
  OWNER: [
    'org:manage',
    'members:manage',
    'audit:read',
    'ai:provider_org_manage',
    'ai:use',
    'network:read',
    'network:write',
    'integrations:manage',
    'monitoring:local_manage',
    'diagnostics:run',
    'events:ack',
    'rfo:read_published',
    'rfo:read_drafts',
    'rfo:write_draft',
    'rfo:submit_review',
    'rfo:approve_publish',
  ],
  ADMIN: [
    'org:manage',
    'members:manage',
    'audit:read',
    'ai:provider_org_manage',
    'ai:use',
    'network:read',
    'network:write',
    'integrations:manage',
    'monitoring:local_manage',
    'diagnostics:run',
    'events:ack',
    'rfo:read_published',
    'rfo:read_drafts',
    'rfo:write_draft',
    'rfo:submit_review',
    'rfo:approve_publish',
  ],
  ANALYST_N2: [
    'ai:use',
    'network:read',
    'network:write',
    'monitoring:local_manage',
    'diagnostics:run',
    'events:ack',
    'rfo:read_published',
    'rfo:read_drafts',
    'rfo:write_draft',
    'rfo:submit_review',
    'rfo:approve_publish',
  ],
  OPERATOR_N1: [
    'ai:use',
    'network:read',
    'diagnostics:run',
    'events:ack',
    'rfo:read_published',
    'rfo:read_drafts',
    'rfo:write_draft',
    'rfo:submit_review',
  ],
  VIEWER: ['network:read', 'rfo:read_published'],
};

export function hasPermission(role: OrganizationRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * ADMIN não pode gerenciar/atribuir papel OWNER. Apenas OWNER gerencia outros OWNERs.
 */
export function canManageTargetRole(actorRole: OrganizationRole, targetRole: OrganizationRole): boolean {
  if (actorRole === 'OWNER') {
    return true;
  }
  if (actorRole === 'ADMIN') {
    return targetRole !== 'OWNER';
  }
  return false;
}
