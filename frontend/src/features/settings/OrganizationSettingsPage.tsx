import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/app/AuthContext';
import { apiData, ApiError } from '@/lib/api';
import type { OrganizationDetails } from '@/types/auth';
import { AlertBox, Button, Card, Input, Spinner } from '@/components/ui';

export function OrganizationSettingsPage() {
  const { refreshProfile, activeOrganization } = useAuth();
  const queryClient = useQueryClient();

  const { data: org, isLoading } = useQuery({
    queryKey: ['organization', 'current', activeOrganization?.id],
    queryFn: () => apiData<OrganizationDetails>('/api/v1/organizations/current'),
  });

  const [name, setName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [asn, setAsn] = useState('');
  const [rfoPrefix, setRfoPrefix] = useState('RFO');
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0ea5e9');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    if (!org) return;
    setName(org.name);
    setCnpj(org.cnpj ?? '');
    setAsn(org.asn ?? '');
    setRfoPrefix(org.rfoPrefix);
    setTimezone(org.timezone);
    setLogoUrl(org.logoUrl ?? '');
    setPrimaryColor(org.primaryColor ?? '#0ea5e9');
  }, [org]);

  const mutation = useMutation({
    mutationFn: () =>
      apiData<OrganizationDetails>('/api/v1/organizations/current', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          cnpj: cnpj || null,
          asn: asn || null,
          rfoPrefix,
          timezone,
          logoUrl: logoUrl || null,
          primaryColor: primaryColor || null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Configurações da empresa atualizadas com sucesso.' });
      await queryClient.invalidateQueries({ queryKey: ['organization', 'current'] });
      await refreshProfile();
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Erro ao salvar configurações.',
      });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    mutation.mutate();
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-noc-text">Configurações da Empresa</h1>
        <p className="text-sm text-noc-muted">
          Dados operacionais e identidade visual usada nos relatórios e PDFs de RFO.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          {feedback && <AlertBox variant={feedback.type}>{feedback.msg}</AlertBox>}

          <Input label="Nome da empresa" value={name} onChange={(e) => setName(e.target.value)} required />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="CNPJ" value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="00.000.000/0001-00" />
            <Input label="ASN" value={asn} onChange={(e) => setAsn(e.target.value)} placeholder="AS269999" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Prefixo de protocolo RFO"
              value={rfoPrefix}
              onChange={(e) => setRfoPrefix(e.target.value.toUpperCase())}
              hint="Ex: RFO gera RFO-2026-0001"
              required
            />
            <Input
              label="Fuso horário"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="America/Sao_Paulo"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Input
              label="URL da Logo (para PDF de RFO)"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://..."
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-noc-text">Cor principal</label>
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="h-11 w-full cursor-pointer rounded-lg border border-noc-border bg-noc-bg p-1"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" loading={mutation.isPending}>
              Salvar alterações
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
