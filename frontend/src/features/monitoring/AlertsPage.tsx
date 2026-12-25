import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, FileWarning, MapPin } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, apiRequest } from '@/lib/api';
import type { PaginatedResponse } from '@/types/auth';
import {
  SEVERITY_META,
  type MonitoringEventItem,
  type MonitoringEventStatus,
} from '@/types/network';
import { formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Spinner } from '@/components/ui';

export function AlertsPage() {
  const navigate = useNavigate();
  const { activeOrganization } = useAuth();
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const canAck = can('events:ack');
  const canWriteRfo = can('rfo:write_draft');

  const [statusFilter, setStatusFilter] = useState<MonitoringEventStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['monitoring', 'events', activeOrganization?.id, statusFilter, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      return apiRequest<PaginatedResponse<MonitoringEventItem>>(`/api/v1/monitoring/events?${params.toString()}`);
    },
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/monitoring/events/${id}/ack`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['monitoring', 'events'] });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/monitoring/events/${id}/resolve`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['monitoring', 'events'] });
      await queryClient.invalidateQueries({ queryKey: ['network', 'map'] });
    },
  });

  const openRfoMutation = useMutation({
    mutationFn: (eventId: string) =>
      apiData<{ id: string }>('/api/v1/rfos', {
        method: 'POST',
        body: JSON.stringify({ sourceEventId: eventId }),
      }),
    onSuccess: (rfo) => {
      navigate(`/rfos/${rfo.id}`);
    },
  });

  const events = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Alertas e Eventos</h1>
          <p className="text-sm text-noc-muted">
            Ocorrências geradas pelo monitoramento local e integrações externas.
          </p>
        </div>

        <select
          aria-label="Filtrar status de alertas"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as MonitoringEventStatus | 'ALL');
          }}
          className="h-10 rounded-lg border border-noc-border bg-noc-surface px-3 text-sm text-noc-text"
        >
          <option value="ALL">Todos</option>
          <option value="ACTIVE">Ativos</option>
          <option value="ACKNOWLEDGED">Reconhecidos</option>
          <option value="RESOLVED">Resolvidos</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : events.length === 0 ? (
        <Card className="py-12 text-center text-sm text-noc-muted">
          Nenhum alerta encontrado para o filtro selecionado.
        </Card>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => (
            <Card key={ev.id} className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={SEVERITY_META[ev.severity].badge}>{SEVERITY_META[ev.severity].label}</Badge>
                    <Badge
                      variant={
                        ev.status === 'ACTIVE' ? 'rose' : ev.status === 'ACKNOWLEDGED' ? 'amber' : 'emerald'
                      }
                    >
                      {ev.status === 'ACTIVE'
                        ? 'Ativo'
                        : ev.status === 'ACKNOWLEDGED'
                          ? 'Reconhecido'
                          : 'Resolvido'}
                    </Badge>
                  </div>
                  <h2 className="text-sm font-semibold text-noc-text">{ev.title}</h2>
                  {ev.description && <p className="text-xs text-noc-muted">{ev.description}</p>}
                </div>
                <span className="text-xs text-noc-muted">
                  {formatDateTime(ev.startedAt, activeOrganization?.timezone)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-noc-border/60 pt-2.5 text-xs">
                <div className="text-noc-muted">
                  {ev.resource?.name ?? 'Recurso não vinculado'}
                  {ev.resource?.pop ? ` • ${ev.resource.pop.name}` : ''}
                  {ev.acknowledgedBy ? ` • ACK: ${ev.acknowledgedBy.name}` : ''}
                </div>
                <div className="flex flex-wrap gap-2">
                  {ev.resource && (
                    <Link to={`/mapa?resourceId=${ev.resource.id}`}>
                      <Button variant="ghost" size="sm">
                        <MapPin className="h-3.5 w-3.5" />
                        Mapa
                      </Button>
                    </Link>
                  )}
                  {canWriteRfo && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={openRfoMutation.isPending}
                      onClick={() => openRfoMutation.mutate(ev.id)}
                    >
                      <FileWarning className="h-3.5 w-3.5" />
                      Abrir RFO
                    </Button>
                  )}
                  {canAck && ev.status === 'ACTIVE' && (
                    <Button variant="secondary" size="sm" onClick={() => ackMutation.mutate(ev.id)}>
                      <Check className="h-3.5 w-3.5" />
                      ACK
                    </Button>
                  )}
                  {canAck && ev.status !== 'RESOLVED' && (
                    <Button variant="ghost" size="sm" onClick={() => resolveMutation.mutate(ev.id)}>
                      <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                      Resolver
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span className="text-xs text-noc-muted">
                Página {meta.page} de {meta.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
