export type OrganizationRole = 'OWNER' | 'ADMIN' | 'ANALYST_N2' | 'OPERATOR_N1' | 'VIEWER';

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

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
  lastLoginAt?: string | null;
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

export interface AuthSessionPayload {
  accessToken: string;
  user: UserProfile;
  activeOrganization: OrganizationSummary | null;
  permissions: Permission[];
  organizations: OrganizationSummary[];
}

export interface MeResponse {
  user: UserProfile;
  activeOrganization: OrganizationSummary | null;
  permissions: Permission[];
  organizations: OrganizationSummary[];
}

export interface ActiveSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface OrganizationDetails {
  id: string;
  name: string;
  slug: string;
  cnpj: string | null;
  asn: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  timezone: string;
  rfoPrefix: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { members: number };
}

export interface OrganizationMemberItem {
  id: string;
  role: OrganizationRole;
  isActive: boolean;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    avatarUrl: string | null;
    isActive: boolean;
    lastLoginAt: string | null;
  };
}

export interface InvitationItem {
  id: string;
  email: string;
  role: OrganizationRole;
  expiresAt: string;
  createdAt: string;
  invitedBy: { id: string; name: string };
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadataJson: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string } | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const ROLE_LABELS: Record<OrganizationRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  ANALYST_N2: 'Analista N2/N3',
  OPERATOR_N1: 'Operador N1',
  VIEWER: 'Visualizador',
};
