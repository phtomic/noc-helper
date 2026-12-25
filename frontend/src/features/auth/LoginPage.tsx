import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/app/AuthContext';
import { ApiError } from '@/lib/api';
import { AlertBox, Button, Card, Input } from '@/components/ui';

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password, rememberMe);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Não foi possível conectar ao servidor.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-noc-bg px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/25">
            <Activity className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-noc-text">NOC Hub</h1>
          <p className="mt-1 text-sm text-noc-muted">
            Plataforma Multi-tenant para Operações de Redes Telecom
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <AlertBox variant="error">{error}</AlertBox>}

            <Input
              label="E-mail"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="analista@empresa.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              label="Senha"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <label className="flex cursor-pointer items-center gap-2 text-sm text-noc-muted">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-noc-border bg-noc-bg text-sky-600 focus:ring-sky-500"
              />
              Manter conectado por 30 dias
            </label>

            <Button type="submit" className="w-full" size="lg" loading={loading}>
              Entrar no NOC
            </Button>
          </form>
        </Card>

        <div className="flex items-center justify-center gap-2 text-xs text-noc-muted">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Autenticação segura com Argon2id + Refresh Token rotativo</span>
        </div>
      </div>
    </div>
  );
}
