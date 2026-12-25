import { useState, type FormEvent } from 'react';
import { Calculator, Copy, Globe, Network, Radio, Terminal } from 'lucide-react';
import { apiData, ApiError } from '@/lib/api';
import { calculateCidr } from '@/lib/cidr';
import { AlertBox, Button, Card, Input, Select } from '@/components/ui';

type DiagTab = 'ping' | 'traceroute' | 'dns' | 'tcp' | 'rdap' | 'cidr';

export function DiagnosticsPage() {
  const [tab, setTab] = useState<DiagTab>('ping');
  const [target, setTarget] = useState('');
  const [port, setPort] = useState('443');
  const [count, setCount] = useState('4');
  const [recordType, setRecordType] = useState('A');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const tabs: Array<{ id: DiagTab; label: string; icon: typeof Terminal }> = [
    { id: 'ping', label: 'Ping', icon: Radio },
    { id: 'traceroute', label: 'Traceroute', icon: Network },
    { id: 'dns', label: 'DNS', icon: Globe },
    { id: 'tcp', label: 'Porta TCP', icon: Terminal },
    { id: 'rdap', label: 'IP / ASN', icon: Globe },
    { id: 'cidr', label: 'CIDR', icon: Calculator },
  ];

  async function handleRun(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setOutput(null);

    if (tab === 'cidr') {
      const res = calculateCidr(target);
      if ('error' in res) {
        setError(res.error);
      } else {
        setOutput(JSON.stringify(res, null, 2));
      }
      return;
    }

    setLoading(true);
    try {
      let data: unknown;
      if (tab === 'ping') {
        const res = await apiData<{ rawOutput: string; alive: boolean; avgMs: number | null; packetLossPct: number }>(
          '/api/v1/network/diagnostics/ping',
          {
            method: 'POST',
            body: JSON.stringify({ target, count: Number(count) }),
          },
        );
        data = `${res.alive ? '[OK]' : '[OFFLINE]'} Perda: ${res.packetLossPct}% | Média: ${res.avgMs ?? '—'} ms\n\n${res.rawOutput}`;
      } else if (tab === 'traceroute') {
        const res = await apiData<{ rawOutput: string; durationMs: number }>(
          '/api/v1/network/diagnostics/traceroute',
          {
            method: 'POST',
            body: JSON.stringify({ target }),
          },
        );
        data = `Concluído em ${(res.durationMs / 1000).toFixed(1)}s\n\n${res.rawOutput}`;
      } else if (tab === 'tcp') {
        const res = await apiData<{ open: boolean; latencyMs: number | null; error?: string }>(
          '/api/v1/network/diagnostics/tcp',
          {
            method: 'POST',
            body: JSON.stringify({ target, port: Number(port) }),
          },
        );
        data = JSON.stringify(res, null, 2);
      } else if (tab === 'dns') {
        const res = await apiData('/api/v1/network/diagnostics/dns', {
          method: 'POST',
          body: JSON.stringify({ host: target, recordType }),
        });
        data = JSON.stringify(res, null, 2);
      } else if (tab === 'rdap') {
        const res = await apiData('/api/v1/network/diagnostics/rdap', {
          method: 'POST',
          body: JSON.stringify({ query: target }),
        });
        data = JSON.stringify(res, null, 2);
      }
      setOutput(typeof data === 'string' ? data : JSON.stringify(data, null, 2));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao executar diagnóstico.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-noc-text">Diagnósticos de Rede</h1>
        <p className="text-sm text-noc-muted">
          Ferramentas executadas diretamente pelo servidor NOC (exceto Calculadora CIDR, que é local).
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
                setOutput(null);
              }}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-sky-500/15 text-sky-400 border border-sky-500/40'
                  : 'border border-noc-border bg-noc-surface text-noc-muted hover:text-noc-text'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <Card>
        <form onSubmit={(e) => void handleRun(e)} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <Input
              label={
                tab === 'cidr'
                  ? 'Bloco CIDR (IPv4 ou IPv6)'
                  : tab === 'rdap'
                    ? 'IP ou ASN (ex: AS15169)'
                    : 'IP ou Hostname'
              }
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={
                tab === 'cidr' ? '192.168.10.0/24' : tab === 'rdap' ? '8.8.8.8 ou AS15169' : '1.1.1.1'
              }
              required
            />
            {tab === 'ping' && (
              <Input
                label="Pacotes"
                type="number"
                min="1"
                max="10"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            )}
            {tab === 'tcp' && (
              <Input
                label="Porta"
                type="number"
                min="1"
                max="65535"
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            )}
            {tab === 'dns' && (
              <Select label="Tipo" value={recordType} onChange={(e) => setRecordType(e.target.value)}>
                {['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'PTR'].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <Button type="submit" loading={loading}>
            Executar
          </Button>
        </form>
      </Card>

      {error && <AlertBox variant="error">{error}</AlertBox>}

      {output && (
        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-noc-border bg-noc-bg/60 px-4 py-2">
            <span className="font-mono text-xs uppercase text-noc-muted">Saída</span>
            <Button variant="ghost" size="sm" onClick={() => void handleCopy()}>
              <Copy className="h-3.5 w-3.5" />
              {copied ? 'Copiado' : 'Copiar saída'}
            </Button>
          </div>
          <pre className="overflow-x-auto bg-[#070b14] p-4 font-mono text-xs leading-relaxed text-slate-200">
            {output}
          </pre>
        </Card>
      )}
    </div>
  );
}
