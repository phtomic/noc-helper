import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { apiData, ApiError } from '@/lib/api';
import {
  ROLE_LABELS,
  type InvitationItem,
  type OrganizationMemberItem,
  type OrganizationRole,
} from '@/types/auth';
import { formatDateTime, formatRelativeRoleBadge } from '@/lib/utils';
import { AlertBox, Badge, Button, Card, Input, Modal, Select, Spinner } from '@/components/ui';

interface MembersResponse {
  members: OrganizationMemberItem[];
  invitations: InvitationItem[];
}

const ASSIGNABLE_ROLES: OrganizationRole[] = ['OWNER', 'ADMIN', 'ANALYST_N2', 'OPERATOR_N1', 'VIEWER'];

export function MembersPage() {
  const { activeOrganization, user } = useAuth();
  const queryClient = useQueryClient();
  const isOwner = activeOrganization?.role === 'OWNER';

  const { data, isLoading } = useQuery({
    queryKey: ['organization', 'members', activeOrganization?.id],
    queryFn: () => apiData<MembersResponse>('/api/v1/organizations/current/members'),
  });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrganizationRole>('OPERATOR_N1');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiData<{ invitation: InvitationItem; inviteUrl: string }>('/api/v1/organizations/current/invitations', {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      }),
    onSuccess: async (res) => {
      setInviteLink(res.inviteUrl);
      setInviteEmail('');
      await queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao criar convite.' });
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: OrganizationRole }) =>
      apiData(`/api/v1/organizations/current/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Papel atualizado.' });
      await queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao alterar papel.' });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiData(`/api/v1/organizations/current/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Membro removido da empresa.' });
      await queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao remover membro.' });
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (id: string) =>
      apiData(`/api/v1/organizations/current/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['organization', 'members'] });
    },
  });

  const availableRoles = isOwner ? ASSIGNABLE_ROLES : ASSIGNABLE_ROLES.filter((r) => r !== 'OWNER');

  function handleInviteSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    inviteMutation.mutate();
  }

  async function copyLink() {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  const members = data?.members ?? [];
  const invitations = data?.invitations ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Usuários e Permissões</h1>
          <p className="text-sm text-noc-muted">Gerencie os membros e convites da empresa ativa.</p>
        </div>
        <Button
          onClick={() => {
            setInviteLink(null);
            setFeedback(null);
            setInviteOpen(true);
          }}
        >
          <UserPlus className="h-4 w-4" />
          Convidar usuário
        </Button>
      </div>

      {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

      {/* Desktop Table */}
      <Card className="hidden overflow-hidden p-0 md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-noc-border bg-noc-bg/60 text-xs uppercase tracking-wider text-noc-muted">
            <tr>
              <th className="px-4 py-3">Usuário</th>
              <th className="px-4 py-3">Papel</th>
              <th className="px-4 py-3">Último acesso</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-noc-border">
            {members.map((m) => {
              const canEdit = isOwner || m.role !== 'OWNER';
              const isSelf = m.user.id === user?.id;
              return (
                <tr key={m.id} className="hover:bg-noc-surfaceHover/50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-noc-text">{m.user.name}</p>
                    <p className="text-xs text-noc-muted">{m.user.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {canEdit && !isSelf ? (
                      <select
                        value={m.role}
                        onChange={(e) =>
                          roleMutation.mutate({ memberId: m.id, role: e.target.value as OrganizationRole })
                        }
                        className="h-9 rounded-lg border border-noc-border bg-noc-bg px-2.5 text-xs text-noc-text"
                      >
                        {availableRoles.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge variant={formatRelativeRoleBadge(m.role)}>{ROLE_LABELS[m.role]}</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-noc-muted">
                    {formatDateTime(m.user.lastLoginAt, activeOrganization?.timezone)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canEdit && !isSelf && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeMemberMutation.mutate(m.id)}
                        aria-label="Remover membro"
                      >
                        <Trash2 className="h-4 w-4 text-rose-400" />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {members.map((m) => {
          const canEdit = isOwner || m.role !== 'OWNER';
          const isSelf = m.user.id === user?.id;
          return (
            <Card key={m.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-noc-text">{m.user.name}</p>
                  <p className="truncate text-xs text-noc-muted">{m.user.email}</p>
                </div>
                <Badge variant={formatRelativeRoleBadge(m.role)}>{ROLE_LABELS[m.role]}</Badge>
              </div>
              {canEdit && !isSelf && (
                <div className="flex items-center gap-2">
                  <select
                    value={m.role}
                    onChange={(e) =>
                      roleMutation.mutate({ memberId: m.id, role: e.target.value as OrganizationRole })
                    }
                    className="h-10 flex-1 rounded-lg border border-noc-border bg-noc-bg px-3 text-xs text-noc-text"
                  >
                    {availableRoles.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => removeMemberMutation.mutate(m.id)}
                    aria-label="Remover"
                  >
                    <Trash2 className="h-4 w-4 text-rose-400" />
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Convites Pendentes */}
      {invitations.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold text-noc-text">Convites pendentes ({invitations.length})</h2>
          <div className="divide-y divide-noc-border">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <p className="font-medium text-noc-text">{inv.email}</p>
                  <p className="text-xs text-noc-muted">
                    {ROLE_LABELS[inv.role]} • Expira em {formatDateTime(inv.expiresAt)}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => revokeInviteMutation.mutate(inv.id)}>
                  Revogar
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal Convite */}
      <Modal
        open={inviteOpen}
        title="Convidar usuário"
        onClose={() => {
          setInviteOpen(false);
          setInviteLink(null);
        }}
      >
        {inviteLink ? (
          <div className="space-y-4">
            <AlertBox variant="success">
              Convite criado! Envie o link abaixo para o usuário (válido por 72 horas):
            </AlertBox>
            <div className="rounded-lg border border-noc-border bg-noc-bg p-3 text-xs font-mono break-all text-noc-text">
              {inviteLink}
            </div>
            <Button onClick={() => void copyLink()} className="w-full">
              <Copy className="h-4 w-4" />
              {copied ? 'Link copiado!' : 'Copiar link de convite'}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleInviteSubmit} className="space-y-4">
            <Input
              label="E-mail do convidado"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="tecnico@empresa.com.br"
              required
            />
            <Select
              label="Papel na empresa"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as OrganizationRole)}
            >
              {availableRoles.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </Select>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setInviteOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={inviteMutation.isPending}>
                Gerar convite
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
