import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/app/AuthContext';
import { apiRequest } from '@/lib/api';
import type { AuditLogItem, PaginatedResponse } from '@/types/auth';
import { formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Input, Spinner } from '@/components/ui';

export function AuditLogsPage() {
  const { activeOrganization } = useAuth();
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', activeOrganization?.id, page, actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (actionFilter.trim()) params.set('action', actionFilter.trim());
      return apiRequest<PaginatedResponse<AuditLogItem>>(`/api/v1/audit-logs?${params.toString()}`);
    },
  });

  const logs = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Trilha de Auditoria</h1>
          <p className="text-sm text-noc-muted">
            Registro de eventos críticos e alterações na empresa ativa.
          </p>
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Filtrar por ação (ex: LOGIN, MEMBER)"
            value={actionFilter}
            onChange={(e) => {
              setPage(1);
              setActionFilter(e.target.value);
            }}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : logs.length === 0 ? (
        <Card className="py-10 text-center text-sm text-noc-muted">
          Nenhum registro encontrado.
        </Card>
      ) : (
        <>
          <div className="space-y-2.5">
            {logs.map((log) => (
              <Card key={log.id} className="space-y-1.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={log.action.includes('FAIL') || log.action.includes('REUSE') ? 'rose' : 'sky'}>
                    {log.action}
                  </Badge>
                  <span className="text-xs text-noc-muted">
                    {formatDateTime(log.createdAt, activeOrganization?.timezone)}
                  </span>
                </div>
                <p className="text-sm text-noc-text">
                  {log.user ? `${log.user.name} (${log.user.email})` : 'Sistema / Não autenticado'}
                </p>
                <div className="flex flex-wrap gap-3 text-xs text-noc-muted">
                  {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                  {log.entityType && <span>Entidade: {log.entityType}</span>}
                </div>
              </Card>
            ))}
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span className="text-xs text-noc-muted">
                Página {meta.page} de {meta.totalPages} ({meta.total} registros)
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
        </>
      )}
    </div>
  );
}
