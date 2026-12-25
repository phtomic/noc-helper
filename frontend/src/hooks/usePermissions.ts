import { useAuth } from '@/app/AuthContext';
import type { Permission } from '@/types/auth';

export function usePermissions() {
  const { permissions, activeOrganization, user } = useAuth();

  const can = (permission: Permission) => permissions.includes(permission);
  const canAny = (...list: Permission[]) => list.some((p) => permissions.includes(p));

  return {
    can,
    canAny,
    role: activeOrganization?.role ?? null,
    isSuperAdmin: Boolean(user?.isSuperAdmin),
  };
}
