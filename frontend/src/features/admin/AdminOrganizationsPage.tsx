import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus } from 'lucide-react';
import { apiData, ApiError } from '@/lib/api';
import { useAuth } from '@/app/AuthContext';
import { AlertBox, Badge, Button, Card, Input, Modal, Spinner } from '@/components/ui';

interface AdminOrgItem {
  id: string;
  name: string;
  slug: string;
  cnpj: string | null;
  asn: string | null;
  rfoPrefix: string;
  isActive: boolean;
  createdAt: string;
  _count: { members: number };
}

export function AdminOrganizationsPage() {
  const queryClient = useQueryClient();
  const { switchOrganization } = useAuth();

  const { data: orgs, isLoading } = useQuery({
    queryKey: ['admin', 'organizations'],
    queryFn: () => apiData<AdminOrgItem[]>('/api/v1/admin/organizations'),
  });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [asn, setAsn] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      apiData<{ organization: AdminOrgItem; ownerInviteUrl: string | null }>('/api/v1/admin/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          slug,
          asn: asn || undefined,
          ownerEmail: ownerEmail || undefined,
        }),
      }),
    onSuccess: async (res) => {
      setInviteUrl(res.ownerInviteUrl);
      setName('');
      setSlug('');
      setAsn('');
      setOwnerEmail('');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
      if (!res.ownerInviteUrl) {
        setOpen(false);
      }
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Erro ao criar empresa.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiData(`/api/v1/admin/organizations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    createMutation.mutate();
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-noc-text">Empresas (Admin Global)</h1>
          <p className="text-sm text-noc-muted">Cadastro e controle de tenants da plataforma.</p>
        </div>
        <Button
          onClick={() => {
            setError(null);
            setInviteUrl(null);
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Nova empresa
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {(orgs ?? []).map((org) => (
          <Card key={org.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold text-noc-text">{org.name}</h2>
                <p className="text-xs text-noc-muted font-mono">
                  {org.slug} {org.asn ? `• ${org.asn}` : ''}
                </p>
              </div>
              <Badge variant={org.isActive ? 'emerald' : 'rose'}>
                {org.isActive ? 'Ativa' : 'Suspensa'}
              </Badge>
            </div>
            <p className="text-xs text-noc-muted">{org._count.members} membro(s) ativo(s)</p>
            <div className="flex flex-wrap gap-2">
              {org.isActive && (
                <Button variant="secondary" size="sm" onClick={() => void switchOrganization(org.id)}>
                  Entrar no contexto
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => toggleMutation.mutate({ id: org.id, isActive: !org.isActive })}
              >
                {org.isActive ? 'Suspender' : 'Reativar'}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={open} title="Criar nova empresa" onClose={() => setOpen(false)}>
        {inviteUrl ? (
          <div className="space-y-4">
            <AlertBox variant="success">Empresa criada! Link de convite para o OWNER inicial:</AlertBox>
            <div className="rounded-lg border border-noc-border bg-noc-bg p-3 font-mono text-xs break-all">
              {inviteUrl}
            </div>
            <Button className="w-full" onClick={() => void navigator.clipboard.writeText(inviteUrl)}>
              <Copy className="h-4 w-4" />
              Copiar link
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <AlertBox variant="error">{error}</AlertBox>}
            <Input
              label="Nome"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slug) {
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '')
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, ''),
                  );
                }
              }}
              required
            />
            <Input label="Slug único" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            <Input label="ASN (opcional)" value={asn} onChange={(e) => setAsn(e.target.value)} placeholder="AS269999" />
            <Input
              label="E-mail do OWNER inicial (opcional)"
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={createMutation.isPending}>
                Criar empresa
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
