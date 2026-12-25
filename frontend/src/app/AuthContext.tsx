import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiData, refreshAccessToken, setAccessToken, setOnSessionLost } from '@/lib/api';
import type {
  AuthSessionPayload,
  OrganizationSummary,
  Permission,
  UserProfile,
} from '@/types/auth';

interface AuthContextValue {
  isLoading: boolean;
  isAuthenticated: boolean;
  user: UserProfile | null;
  activeOrganization: OrganizationSummary | null;
  organizations: OrganizationSummary[];
  permissions: Permission[];
  applySession: (session: AuthSessionPayload) => void;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeOrganization, setActiveOrganization] = useState<OrganizationSummary | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setActiveOrganization(null);
    setOrganizations([]);
    setPermissions([]);
    queryClient.clear();
  }, [queryClient]);

  const applySession = useCallback((session: AuthSessionPayload) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    setActiveOrganization(session.activeOrganization);
    setOrganizations(session.organizations);
    setPermissions(session.permissions);
  }, []);

  useEffect(() => {
    setOnSessionLost(() => {
      clearSession();
    });
    return () => setOnSessionLost(null);
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    (async () => {
      const refreshed = await refreshAccessToken();
      if (!active) return;
      if (refreshed) {
        applySession(refreshed);
      }
      setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applySession]);

  const login = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      const session = await apiData<AuthSessionPayload>('/api/v1/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email, password, rememberMe }),
      });
      queryClient.clear();
      applySession(session);
    },
    [applySession, queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiData('/api/v1/auth/logout', { method: 'POST', skipRefreshRetry: true });
    } catch {
      // ignora erro de rede ao sair
    }
    clearSession();
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    await apiData('/api/v1/auth/logout-all', { method: 'POST' });
    clearSession();
  }, [clearSession]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const session = await apiData<AuthSessionPayload>('/api/v1/auth/switch-organization', {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      });
      queryClient.clear();
      applySession(session);
    },
    [applySession, queryClient],
  );

  const refreshProfile = useCallback(async () => {
    const me = await apiData<{
      user: UserProfile;
      activeOrganization: OrganizationSummary | null;
      permissions: Permission[];
      organizations: OrganizationSummary[];
    }>('/api/v1/auth/me');
    setUser(me.user);
    setActiveOrganization(me.activeOrganization);
    setPermissions(me.permissions);
    setOrganizations(me.organizations);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isLoading,
        isAuthenticated: Boolean(user),
        user,
        activeOrganization,
        organizations,
        permissions,
        applySession,
        login,
        logout,
        logoutAll,
        switchOrganization,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
