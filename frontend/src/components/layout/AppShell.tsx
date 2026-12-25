import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  PlugZap,
  ScrollText,
  Settings,
  Shield,
  Sun,
  Terminal,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { useTheme } from '@/app/ThemeContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useNocEvents } from '@/hooks/useNocEvents';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { ROLE_LABELS } from '@/types/auth';
import { cn, formatRelativeRoleBadge } from '@/lib/utils';
import { Badge } from '@/components/ui';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: string;
  visible?: boolean;
}

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user, activeOrganization, organizations, switchOrganization, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { can, isSuperAdmin } = usePermissions();
  const { connected: sseConnected } = useNocEvents();
  const { canInstall, promptInstall, updateAvailable, applyUpdate } = usePwaInstall();

  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [switchingOrg, setSwitchingOrg] = useState(false);

  const mainNav: NavItem[] = [
    { to: '/', label: 'Início', icon: LayoutDashboard },
    { to: '/mapa', label: 'Mapa', icon: MapPin },
    { to: '/alertas', label: 'Alertas', icon: Activity },
    { to: '/diagnosticos', label: 'Diagnósticos', icon: Terminal },
    { to: '/ia', label: 'Assistente IA', icon: Bot, visible: can('ai:use') || isSuperAdmin },
    { to: '/rfos', label: 'RFOs', icon: FileWarning },
    { to: '/integracoes', label: 'Integrações', icon: PlugZap, visible: can('integrations:manage') || can('network:write') },
  ].filter((item) => item.visible !== false);

  const settingsNav: NavItem[] = [
    { to: '/config/empresa', label: 'Empresa', icon: Building2, visible: can('org:manage') },
    { to: '/config/usuarios', label: 'Usuários', icon: Users, visible: can('members:manage') },
    { to: '/config/auditoria', label: 'Auditoria', icon: ScrollText, visible: can('audit:read') },
    { to: '/config/perfil', label: 'Meu Perfil', icon: UserCog },
    { to: '/admin/empresas', label: 'Admin Global', icon: Shield, visible: isSuperAdmin },
  ].filter((item) => item.visible !== false);

  const mobileTabs = [
    { to: '/', label: 'Início', icon: LayoutDashboard },
    { to: '/mapa', label: 'Mapa', icon: MapPin },
    { to: '/alertas', label: 'Alertas', icon: Activity },
    { to: '/ia', label: 'IA', icon: Bot },
  ];

  async function handleSwitchOrg(orgId: string) {
    if (!orgId || orgId === activeOrganization?.id) return;
    setSwitchingOrg(true);
    try {
      await switchOrganization(orgId);
      setDrawerOpen(false);
    } finally {
      setSwitchingOrg(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const renderNavLink = (item: NavItem, onClick?: () => void) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.to === '/'}
        onClick={onClick}
        className={({ isActive }) =>
          cn(
            'flex min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
            isActive
              ? 'bg-sky-500/15 text-sky-400'
              : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text',
          )
        }
      >
        <Icon className="h-5 w-5 shrink-0" />
        {!collapsed && (
          <>
            <span className="truncate">{item.label}</span>
            {item.badge && (
              <span className="ml-auto rounded bg-noc-bg px-1.5 py-0.5 text-[10px] font-semibold text-noc-muted border border-noc-border">
                {item.badge}
              </span>
            )}
          </>
        )}
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen bg-noc-bg text-noc-text">
      {/* Sidebar Desktop */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-noc-border bg-noc-surface transition-all duration-200 lg:flex',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-noc-border px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white font-bold text-sm">
                N
              </div>
              <div className="truncate">
                <p className="text-sm font-bold leading-tight text-noc-text">NOC Hub</p>
                <p className="text-[11px] text-noc-muted">Telecom Ops</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text"
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {mainNav.map((item) => renderNavLink(item))}
          <div className="my-3 border-t border-noc-border" />
          {!collapsed && (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-noc-muted">
              Administração
            </p>
          )}
          {settingsNav.map((item) => renderNavLink(item))}
        </nav>

        <div className="border-t border-noc-border p-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-noc-muted hover:bg-rose-500/10 hover:text-rose-400 transition-colors"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <div className={cn('flex min-h-screen flex-col transition-all duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-noc-border bg-noc-surface/95 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-noc-border text-noc-text lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Seletor de Empresa (Multi-tenant) */}
            {organizations.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <Building2 className="hidden h-4 w-4 shrink-0 text-sky-400 sm:block" />
                <select
                  aria-label="Empresa ativa"
                  value={activeOrganization?.id ?? ''}
                  disabled={switchingOrg}
                  onChange={(e) => void handleSwitchOrg(e.target.value)}
                  className="h-9 max-w-[180px] truncate rounded-lg border border-noc-border bg-noc-bg px-2.5 text-sm font-medium text-noc-text focus:border-sky-500 focus:outline-none sm:max-w-[260px]"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                  {activeOrganization && !organizations.some((o) => o.id === activeOrganization.id) && (
                    <option value={activeOrganization.id}>{activeOrganization.name} (Admin)</option>
                  )}
                </select>
                {activeOrganization && (
                  <Badge variant={formatRelativeRoleBadge(activeOrganization.role)} className="hidden sm:inline-flex">
                    {ROLE_LABELS[activeOrganization.role]}
                  </Badge>
                )}
              </div>
            ) : (
              <span className="text-sm font-medium text-noc-muted">Sem empresa ativa</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 text-xs font-medium text-sky-400 hover:bg-sky-500/20"
                title="Instalar app na tela inicial"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Instalar</span>
              </button>
            )}
            <span
              className={cn(
                'hidden h-2.5 w-2.5 rounded-full sm:inline-block',
                sseConnected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500',
              )}
              title={sseConnected ? 'Tempo real conectado (SSE)' : 'Tempo real desconectado'}
            />
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text"
              aria-label="Alternar tema"
              title={theme === 'dark' ? 'Modo Claro' : 'Modo Escuro'}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            <NavLink
              to="/config/perfil"
              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-noc-surfaceHover"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/20 text-xs font-bold text-sky-400">
                {user?.name?.charAt(0).toUpperCase() ?? 'U'}
              </div>
              <div className="hidden text-left sm:block">
                <p className="max-w-[140px] truncate text-xs font-semibold text-noc-text">{user?.name}</p>
                <p className="max-w-[140px] truncate text-[11px] text-noc-muted">{user?.email}</p>
              </div>
            </NavLink>
          </div>
        </header>

        {/* Aviso de nova versão do PWA */}
        {updateAvailable && (
          <div className="flex items-center justify-between gap-3 border-b border-sky-500/30 bg-sky-500/10 px-4 py-2 text-xs text-sky-200 lg:px-6">
            <span>Nova versão do NOC Hub disponível.</span>
            <button
              type="button"
              onClick={applyUpdate}
              className="rounded-md bg-sky-600 px-3 py-1 font-medium text-white hover:bg-sky-500"
            >
              Atualizar
            </button>
          </div>
        )}

        {/* Área de Páginas */}
        <main className="flex-1 p-4 pb-24 lg:p-6 lg:pb-8">{children}</main>
      </div>

      {/* Bottom Navigation Mobile */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-noc-border bg-noc-surface/95 px-2 backdrop-blur lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors',
                  isActive ? 'text-sky-400' : 'text-noc-muted',
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium text-noc-muted"
        >
          <Settings className="h-5 w-5" />
          <span>Mais</span>
        </button>
      </nav>

      {/* Drawer Mobile */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-noc-border bg-noc-surface shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-noc-border px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-sm font-bold text-white">
                  N
                </div>
                <span className="text-sm font-bold">NOC Hub</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-noc-muted hover:bg-noc-surfaceHover"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-3">
              {mainNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium',
                        isActive ? 'bg-sky-500/15 text-sky-400' : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text',
                      )
                    }
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="ml-auto rounded border border-noc-border bg-noc-bg px-1.5 py-0.5 text-[10px] font-semibold text-noc-muted">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
              <div className="my-3 border-t border-noc-border" />
              {settingsNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium',
                        isActive ? 'bg-sky-500/15 text-sky-400' : 'text-noc-muted hover:bg-noc-surfaceHover hover:text-noc-text',
                      )
                    }
                  >
                    <Icon className="h-5 w-5" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
            <div className="border-t border-noc-border p-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-rose-400 hover:bg-rose-500/10"
              >
                <LogOut className="h-5 w-5" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
