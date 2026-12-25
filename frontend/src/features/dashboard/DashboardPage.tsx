import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Building2,
  FileWarning,
  MapPin,
  PlugZap,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, apiRequest } from '@/lib/api';
import { ROLE_LABELS, type PaginatedResponse } from '@/types/auth';
import type { IntegrationsSummary } from '@/types/integrations';
import { SEVERITY_META, type MapDataResponse, type MonitoringEventItem } from '@/types/network';
import {
  formatMinutes,
  RFO_SEVERITY_META,
  RFO_STATUS_META,
  type RfoListItem,
  type RfoSummaryStats,
} from '@/types/rfo';
import { formatDateTime } from '@/lib/utils';
import { Badge, Card } from '@/components/ui';

export function DashboardPage() {
  const { user, activeOrganization, organizations } = useAuth();
  const { can, isSuperAdmin } = usePermissions();

  const { data: mapData } = useQuery({
    queryKey: ['network', 'map', activeOrganization?.id],
    queryFn: () => apiData<MapDataResponse>('/api/v1/network/map'),
    enabled: Boolean(activeOrganization),
  });

  const { data: intSummary } = useQuery({
    queryKey: ['integrations', 'summary', activeOrganization?.id],
    queryFn: () => apiData<IntegrationsSummary>('/api/v1/integrations/summary'),
    enabled: Boolean(activeOrganization),
  });

  const { data: rfoSummary } = useQuery({
    queryKey: ['rfos', 'summary', activeOrganization?.id],
    queryFn: () => apiData<RfoSummaryStats>('/api/v1/rfos/summary'),
    enabled: Boolean(activeOrganization),
  });

  const { data: recentAlerts } = useQuery({
    queryKey: ['monitoring', 'events', activeOrganization?.id, 'dashboard'],
    queryFn: () =>
      apiRequest<PaginatedResponse<MonitoringEventItem>>('/api/v1/monitoring/events?page=1&limit=5'),
    enabled: Boolean(activeOrganization),
  });

  const { data: recentRfos } = useQuery({
    queryKey: ['rfos', 'list', activeOrganization?.id, 'dashboard'],
    queryFn: () => apiRequest<PaginatedResponse<RfoListItem>>('/api/v1/rfos?page=1&limit=5'),
    enabled: Boolean(activeOrganization),
  });

  const summary = mapData?.summary;

  const kpis = [
    {
      label: 'POPs / Recursos',
      value: summary ? `${summary.totalPops} / ${summary.totalResources}` : '—',
      hint: summary ? `${summary.up} online • ${summary.down} offline` : 'Conectando...',
      icon: MapPin,
      color: 'text-sky-400',
    },
    {
      label: 'Alertas Ativos',
      value: summary ? String(summary.activeAlerts) : '—',
      hint: summary && summary.degraded > 0 ? `${summary.degraded} degradado(s)` : 'Tempo real SSE',
      icon: Activity,
      color: summary && summary.activeAlerts > 0 ? 'text-rose-400' : 'text-emerald-400',
    },
    {
      label: 'Integrações',
      value: intSummary ? `${intSummary.active}/${intSummary.total}` : '—',
      hint: intSummary
        ? intSummary.pendingDiscoveries > 0
          ? `${intSummary.pendingDiscoveries} pendente(s)`
          : 'Zabbix / Monsta / Dude'
        : 'Conectando...',
      icon: PlugZap,
      color: intSummary && intSummary.errors > 0 ? 'text-rose-400' : 'text-amber-400',
    },
    {
      label: 'RFOs Abertos',
      value: rfoSummary ? String(rfoSummary.open) : '—',
      hint: rfoSummary ? `MTTR médio: ${formatMinutes(rfoSummary.avgMttrMinutes)}` : 'Conectando...',
      icon: FileWarning,
      color: 'text-violet-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text sm:text-2xl">
            Olá, {user?.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-noc-muted">
            {activeOrganization
              ? `Operando em ${activeOrganization.name} (${ROLE_LABELS[activeOrganization.role]})`
              : 'Nenhuma empresa ativa vinculada ao seu usuário.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="emerald">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
            v1.0 Completa
          </Badge>
          {isSuperAdmin && <Badge variant="violet">Super Admin</Badge>}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-noc-muted">{item.label}</span>
                <Icon className={`h-4 w-4 ${item.color}`} />
              </div>
              <p className="text-2xl font-bold text-noc-text">{item.value}</p>
              <p className="text-[11px] text-noc-muted">{item.hint}</p>
            </Card>
          );
        })}
      </div>

      {/* Atalhos Operacionais */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { to: '/mapa', label: 'Abrir Mapa', icon: MapPin, color: 'text-sky-400' },
          { to: '/diagnosticos', label: 'Diagnósticos', icon: Terminal, color: 'text-emerald-400' },
          { to: '/ia', label: 'Assistente IA', icon: Bot, color: 'text-violet-400' },
          { to: '/rfos', label: 'Gerenciar RFOs', icon: FileWarning, color: 'text-amber-400' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-noc-border bg-noc-surface px-3.5 text-sm font-medium text-noc-text transition-colors hover:border-sky-500/40"
            >
              <Icon className={`h-4 w-4 shrink-0 ${item.color}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Feed Operacional: Alertas & RFOs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-noc-text">Alertas Recentes</h2>
            <Link to="/alertas" className="text-xs font-medium text-sky-400 hover:underline">
              Ver todos
            </Link>
          </div>
          {(recentAlerts?.data ?? []).length === 0 ? (
            <p className="py-4 text-xs text-noc-muted">Nenhum alerta registrado.</p>
          ) : (
            <div className="divide-y divide-noc-border">
              {(recentAlerts?.data ?? []).map((ev) => (
                <div key={ev.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={SEVERITY_META[ev.severity].badge}>
                        {SEVERITY_META[ev.severity].label}
                      </Badge>
                      <span className="truncate font-medium text-noc-text">{ev.title}</span>
                    </div>
                    <p className="mt-0.5 text-noc-muted">
                      {ev.resource?.name ?? 'Não vinculado'} •{' '}
                      {formatDateTime(ev.startedAt, activeOrganization?.timezone)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-noc-text">RFOs Recentes</h2>
            <Link to="/rfos" className="text-xs font-medium text-sky-400 hover:underline">
              Ver todos
            </Link>
          </div>
          {(recentRfos?.data ?? []).length === 0 ? (
            <p className="py-4 text-xs text-noc-muted">Nenhum RFO cadastrado ainda.</p>
          ) : (
            <div className="divide-y divide-noc-border">
              {(recentRfos?.data ?? []).map((rfo) => (
                <Link
                  key={rfo.id}
                  to={`/rfos/${rfo.id}`}
                  className="flex items-start justify-between gap-2 py-2.5 text-xs hover:text-sky-400"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-sky-400">{rfo.protocolNumber}</p>
                    <p className="truncate font-medium text-noc-text">{rfo.title}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant={RFO_STATUS_META[rfo.status].badge}>
                      {RFO_STATUS_META[rfo.status].label}
                    </Badge>
                    <Badge variant={RFO_SEVERITY_META[rfo.severity].badge}>
                      {RFO_SEVERITY_META[rfo.severity].label}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Resumo da Empresa */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-4 text-xs text-noc-muted">
          <span className="inline-flex items-center gap-1.5 text-noc-text font-medium">
            <Building2 className="h-4 w-4 text-sky-400" />
            {activeOrganization?.name ?? '—'}
          </span>
          <span>Prefixo RFO: {activeOrganization?.rfoPrefix ?? '—'}</span>
          <span>Empresas acessíveis: {organizations.length}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('org:manage') && (
            <Link
              to="/config/empresa"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-noc-border bg-noc-bg px-3 text-xs font-medium text-noc-text hover:bg-noc-surfaceHover"
            >
              <Building2 className="h-3.5 w-3.5 text-sky-400" />
              Empresa
            </Link>
          )}
          {can('members:manage') && (
            <Link
              to="/config/usuarios"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-noc-border bg-noc-bg px-3 text-xs font-medium text-noc-text hover:bg-noc-surfaceHover"
            >
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              Usuários
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
