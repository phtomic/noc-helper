import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, LogOut, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/app/AuthContext';
import { apiData, ApiError } from '@/lib/api';
import type { ActiveSession } from '@/types/auth';
import { formatDateTime } from '@/lib/utils';
import { AlertBox, Button, Card, Input, Spinner } from '@/components/ui';

export function ProfileSessionsPage() {
  const { user, logoutAll } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const { data: sessions, isLoading } = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: () => apiData<ActiveSession[]>('/api/v1/auth/sessions'),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiData('/api/v1/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword, revokeOtherSessions: true }),
      }),
    onSuccess: async () => {
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ type: 'success', msg: 'Senha atualizada e outras sessões encerradas.' });
      await queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    },
    onError: (err) => {
      setFeedback({ type: 'error', msg: err instanceof ApiError ? err.message : 'Erro ao alterar senha.' });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => apiData(`/api/v1/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    },
  });

  async function handleLogoutAll() {
    await logoutAll();
    navigate('/login', { replace: true });
  }

  function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    passwordMutation.mutate();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-noc-text">Meu Perfil e Sessões</h1>
        <p className="text-sm text-noc-muted">
          {user?.name} • {user?.email}
        </p>
      </div>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-noc-text">Alterar senha</h2>
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}
          <Input
            label="Senha atual"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <Input
            label="Nova senha"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            hint="Mínimo de 10 caracteres."
            required
          />
          <Button type="submit" loading={passwordMutation.isPending}>
            Atualizar senha
          </Button>
        </form>
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-noc-text">Sessões ativas</h2>
          <Button variant="danger" size="sm" onClick={() => void handleLogoutAll()}>
            <LogOut className="h-4 w-4" />
            Sair de todos
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : (
          <div className="divide-y divide-noc-border">
            {(sessions ?? []).map((s) => (
              <div key={s.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="flex items-start gap-3 min-w-0">
                  <Laptop className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-noc-text">{s.userAgent ?? 'Dispositivo desconhecido'}</p>
                    <p className="text-xs text-noc-muted">
                      IP: {s.ipAddress ?? '—'} • Criada em {formatDateTime(s.createdAt)}
                    </p>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => revokeMutation.mutate(s.id)} aria-label="Revogar sessão">
                  <Trash2 className="h-4 w-4 text-rose-400" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
