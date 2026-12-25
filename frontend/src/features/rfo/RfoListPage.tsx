import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FileWarning, Plus, Search } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { apiData, apiRequest, ApiError } from '@/lib/api';
import type { PaginatedResponse } from '@/types/auth';
import {
  formatMinutes,
  RFO_ROOT_CAUSE_LABELS,
  RFO_SEVERITY_META,
  RFO_STATUS_META,
  type RfoDetail,
  type RfoListItem,
  type RfoSeverity,
  type RfoStatus,
} from '@/types/rfo';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Badge, Button, Card, Input, Modal, Select, Spinner } from '@/components/ui';

export function RfoListPage() {
  const navigate = useNavigate();
  const { activeOrganization } = useAuth();
  const { can } = usePermissions();
  const canCreate = can('rfo:write_draft');

  const [statusFilter, setStatusFilter] = useState<RfoStatus | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTicket, setNewTicket] = useState('');
  const [newSeverity, setNewSeverity] = useState<RfoSeverity>('HIGH');
  const [createError, setCreateError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['rfos', 'list', activeOrganization?.id, statusFilter, search, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PaginatedResponse<RfoListItem>>(`/api/v1/rfos?${params.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiData<RfoDetail>('/api/v1/rfos', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          externalTicket: newTicket || null,
          severity: newSeverity,
        }),
      }),
    onSuccess: (created) => {
      setCreateOpen(false);
      navigate(`/rfos/${created.id}`);
    },
    onError: (err) => {
      setCreateError(err instanceof ApiError ? err.message : 'Erro ao criar RFO.');
    },
  });

  const items = data?.data ?? [];
  const meta = data?.meta;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Auxiliador de RFO</h1>
          <p className="text-sm text-noc-muted">
            Gestão de Reason for Outage com linha do tempo, MTTR, IA e exportação PDF/WhatsApp.
          </p>
        </div>
        {canCreate && (
          <Button
            onClick={() => {
              setCreateError(null);
              setNewTitle('');
              setNewTicket('');
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Novo RFO
          </Button>
        )}
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-noc-muted" />
          <input
            type="text"
            placeholder="Buscar por protocolo, título ou ticket..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="h-11 w-full rounded-lg border border-noc-border bg-noc-surface pl-9 pr-3 text-sm text-noc-text placeholder:text-noc-muted/70 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filtrar status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as RfoStatus | 'ALL');
          }}
          className="h-11 rounded-lg border border-noc-border bg-noc-surface px-3 text-sm text-noc-text"
        >
          <option value="ALL">Todos os status</option>
          <option value="DRAFT">Rascunho</option>
          <option value="IN_REVIEW">Em Revisão</option>
          <option value="APPROVED">Aprovado</option>
          <option value="PUBLISHED">Publicado</option>
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <Card className="py-12 text-center space-y-2">
          <FileWarning className="mx-auto h-8 w-8 text-noc-muted" />
          <p className="text-sm font-medium text-noc-text">Nenhum RFO encontrado.</p>
          <p className="text-xs text-noc-muted">
            Crie um RFO manualmente ou use o botão &ldquo;Abrir RFO&rdquo; direto no Mapa ou nos Alertas.
          </p>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden overflow-hidden p-0 md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-noc-border bg-noc-bg/60 text-xs uppercase tracking-wider text-noc-muted">
                <tr>
                  <th className="px-4 py-3">Protocolo / Título</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Severidade</th>
                  <th className="px-4 py-3">Duração / MTTR</th>
                  <th className="px-4 py-3">Causa Raiz</th>
                  <th className="px-4 py-3">Criado em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-noc-border">
                {items.map((rfo) => (
                  <tr
                    key={rfo.id}
                    className="cursor-pointer hover:bg-noc-surfaceHover/60"
                    onClick={() => navigate(`/rfos/${rfo.id}`)}
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-sky-400">
                        {rfo.protocolNumber}
                        {rfo.externalTicket ? ` • ${rfo.externalTicket}` : ''}
                      </p>
                      <p className="font-medium text-noc-text">{rfo.title}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={RFO_STATUS_META[rfo.status].badge}>
                        {RFO_STATUS_META[rfo.status].label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={RFO_SEVERITY_META[rfo.severity].badge}>
                        {RFO_SEVERITY_META[rfo.severity].label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-noc-muted">
                      {formatMinutes(rfo.durationMinutes)} / {formatMinutes(rfo.mttrMinutes)}
                    </td>
                    <td className="px-4 py-3 text-xs text-noc-muted">
                      {rfo.rootCauseCategory ? RFO_ROOT_CAUSE_LABELS[rfo.rootCauseCategory] : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-noc-muted">
                      {formatDateTime(rfo.createdAt, activeOrganization?.timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.map((rfo) => (
              <Link key={rfo.id} to={`/rfos/${rfo.id}`} className="block">
                <Card className="space-y-2 p-4 hover:border-sky-500/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-sky-400">
                      {rfo.protocolNumber}
                    </span>
                    <div className="flex gap-1.5">
                      <Badge variant={RFO_SEVERITY_META[rfo.severity].badge}>
                        {RFO_SEVERITY_META[rfo.severity].label}
                      </Badge>
                      <Badge variant={RFO_STATUS_META[rfo.status].badge}>
                        {RFO_STATUS_META[rfo.status].label}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-sm font-medium text-noc-text">{rfo.title}</p>
                  <p className="text-xs text-noc-muted">
                    MTTR: {formatMinutes(rfo.mttrMinutes)} • {formatDateTime(rfo.createdAt)}
                  </p>
                </Card>
              </Link>
            ))}
          </div>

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
        </>
      )}

      <Modal open={createOpen} title="Novo RFO" onClose={() => setCreateOpen(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setCreateError(null);
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          {createError && <AlertBox variant="error">{createError}</AlertBox>}
          <Input
            label="Título do incidente"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Ex: Queda de link óptico POP Centro - Zona Sul"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Ticket externo (opcional)"
              value={newTicket}
              onChange={(e) => setNewTicket(e.target.value)}
              placeholder="CH-12345"
            />
            <Select
              label="Severidade"
              value={newSeverity}
              onChange={(e) => setNewSeverity(e.target.value as RfoSeverity)}
            >
              <option value="CRITICAL">Crítico</option>
              <option value="HIGH">Alto</option>
              <option value="MEDIUM">Médio</option>
              <option value="LOW">Baixo</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Criar rascunho
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
