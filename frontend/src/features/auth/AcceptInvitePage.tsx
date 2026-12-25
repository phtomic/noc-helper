import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { apiData, ApiError } from '@/lib/api';
import { ROLE_LABELS, type AuthSessionPayload, type OrganizationRole } from '@/types/auth';
import { AlertBox, Badge, Button, Card, Input, Spinner } from '@/components/ui';

interface InviteInfo {
  email: string;
  role: OrganizationRole;
  organizationName: string;
  invitedByName: string;
  expiresAt: string;
  accountExists: boolean;
}

export function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { applySession } = useAuth();

  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const data = await apiData<InviteInfo>(`/api/v1/auth/invitations/${token}`, {
          skipAuth: true,
        });
        setInfo(data);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Convite inválido ou expirado.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  async function handleAccept(e: FormEvent) {
    e.preventDefault();
    if (!token || !info) return;
    setError(null);
    setSubmitting(true);
    try {
      const session = await apiData<AuthSessionPayload>(`/api/v1/auth/invitations/${token}/accept`, {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          ...(info.accountExists ? {} : { name, phone: phone || undefined }),
          password,
        }),
      });
      applySession(session);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao aceitar convite.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-noc-bg px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-600 text-white">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-noc-text">Aceitar Convite</h1>
        </div>

        <Card className="p-6">
          {loading ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : !info ? (
            <div className="space-y-4">
              <AlertBox variant="error">{error ?? 'Convite inválido.'}</AlertBox>
              <Link to="/login" className="block">
                <Button variant="secondary" className="w-full">
                  Voltar para o login
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleAccept} className="space-y-4">
              <div className="rounded-lg border border-noc-border bg-noc-bg p-3.5 text-sm">
                <p className="text-noc-muted">Você foi convidado por <strong className="text-noc-text">{info.invitedByName}</strong> para ingressar em:</p>
                <p className="mt-1 text-base font-semibold text-noc-text">{info.organizationName}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant="sky">{ROLE_LABELS[info.role]}</Badge>
                  <span className="text-xs text-noc-muted">{info.email}</span>
                </div>
              </div>

              {error && <AlertBox variant="error">{error}</AlertBox>}

              {!info.accountExists && (
                <>
                  <Input
                    label="Nome completo"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                  <Input
                    label="Telefone / WhatsApp (opcional)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                  />
                </>
              )}

              <Input
                label={info.accountExists ? 'Confirme sua senha atual' : 'Crie uma senha (mín. 10 caracteres)'}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              <Button type="submit" className="w-full" loading={submitting}>
                {info.accountExists ? 'Vincular conta e entrar' : 'Criar conta e entrar'}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
