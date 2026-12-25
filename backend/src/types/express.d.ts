import type { OrganizationRole } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        userId: string;
        orgId: string | null;
        role: OrganizationRole | null;
        isSuperAdmin: boolean;
        jti: string;
      };
      tenant?: {
        organizationId: string;
        organizationName: string;
        organizationSlug: string;
        role: OrganizationRole;
        isSuperAdminBypass: boolean;
      };
    }
  }
}

export {};
