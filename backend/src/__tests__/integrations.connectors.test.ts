import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DudeConnector,
  generateDudeRouterOsScript,
  parseDudeCsvImport,
} from '../modules/integrations/connectors/dude.connector';
import { MonstaConnector } from '../modules/integrations/connectors/monsta.connector';
import {
  normalizeZabbixUrl,
  ZabbixConnector,
} from '../modules/integrations/connectors/zabbix.connector';

describe('integration connectors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('ZabbixConnector', () => {
    it('normaliza URL JSON-RPC', () => {
      expect(normalizeZabbixUrl('https://zbx.exemplo.com.br')).toBe(
        'https://zbx.exemplo.com.br/api_jsonrpc.php',
      );
      expect(normalizeZabbixUrl('https://zbx.exemplo.com.br/api_jsonrpc.php/')).toBe(
        'https://zbx.exemplo.com.br/api_jsonrpc.php',
      );
    });

    it('testa conexão JSON-RPC e sincroniza hosts com problemas ativos', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch');
      // testConnection: apiinfo.version + host.get countOutput
      fetchMock
        .mockResolvedValueOnce(new Response(JSON.stringify({ jsonrpc: '2.0', result: '7.0.3', id: 1 })))
        .mockResolvedValueOnce(new Response(JSON.stringify({ jsonrpc: '2.0', result: '2', id: 1 })));

      const connector = new ZabbixConnector();
      const testRes = await connector.testConnection({
        id: 'i1',
        type: 'ZABBIX',
        baseUrl: 'https://zbx.exemplo.com.br',
        credentials: { apiToken: 'tok123' },
        config: {},
      });

      expect(testRes.ok).toBe(true);
      expect(testRes.version).toBe('7.0.3');
      expect(testRes.hostCount).toBe(2);

      // sync: host.get + problem.get + trigger.get
      fetchMock
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              result: [
                {
                  hostid: '101',
                  host: 'router-01',
                  name: 'Borda SP',
                  status: '0',
                  interfaces: [{ ip: '10.0.0.1', main: '1' }],
                  groups: [{ name: 'Core' }],
                },
                {
                  hostid: '102',
                  host: 'olt-01',
                  name: 'OLT Sul',
                  status: '0',
                  interfaces: [{ ip: '10.0.0.2', main: '1' }],
                },
              ],
              id: 1,
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              result: [
                { eventid: 'ev-1', objectid: 'tr-1', name: 'ICMP unreachable', severity: '5', clock: '1700000000' },
              ],
              id: 1,
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              result: [{ triggerid: 'tr-1', hosts: [{ hostid: '101', name: 'Borda SP' }] }],
              id: 1,
            }),
          ),
        );

      const syncRes = await connector.syncHostsAndProblems({
        id: 'i1',
        type: 'ZABBIX',
        baseUrl: 'https://zbx.exemplo.com.br',
        credentials: { apiToken: 'tok123' },
        config: {},
      });

      expect(syncRes.hosts.find((h) => h.externalHostId === '101')?.status).toBe('DOWN');
      expect(syncRes.hosts.find((h) => h.externalHostId === '102')?.status).toBe('UP');
      expect(syncRes.events).toHaveLength(1);
      expect(syncRes.events[0].severity).toBe('CRITICAL');
    });

    it('interpreta webhook do Media Type Zabbix', () => {
      const connector = new ZabbixConnector();
      const parsed = connector.parseWebhookPayload({
        event_id: '99',
        event_name: 'Link caído',
        host_id: '101',
        host_name: 'Borda SP',
        host_ip: '10.0.0.1',
        severity: '4',
        status: 'PROBLEM',
      });
      expect(parsed?.eventKind).toBe('PROBLEM');
      expect(parsed?.severity).toBe('HIGH');
      expect(parsed?.externalHostId).toBe('101');
    });
  });

  describe('MonstaConnector', () => {
    it('aceita modo webhook-only sem baseUrl', async () => {
      const connector = new MonstaConnector();
      const res = await connector.testConnection({
        id: 'm1',
        type: 'MONSTA',
        baseUrl: null,
        credentials: {},
        config: {},
      });
      expect(res.ok).toBe(true);
    });

    it('interpreta webhook com mapeamento flexível (dot path)', () => {
      const connector = new MonstaConnector();
      const parsed = connector.parseWebhookPayload(
        {
          meta: { host_code: 'olt-centro-01', ip_addr: '172.16.0.10' },
          state: 'critical',
          alert_msg: 'Queda PON 1/1',
        },
        {
          fieldMapping: {
            externalHostId: 'meta.host_code',
            ipAddress: 'meta.ip_addr',
            status: 'state',
            title: 'alert_msg',
          },
        },
      );
      expect(parsed?.externalHostId).toBe('olt-centro-01');
      expect(parsed?.ipAddress).toBe('172.16.0.10');
      expect(parsed?.eventKind).toBe('PROBLEM');
      expect(parsed?.title).toBe('Queda PON 1/1');
    });
  });

  describe('DudeConnector', () => {
    it('interpreta webhook down e recovery do RouterOS /tool fetch', () => {
      const connector = new DudeConnector();
      const down = connector.parseWebhookPayload({
        device: 'RB-Torre-Norte',
        ip: '10.20.30.1',
        service: 'ping',
        status: 'down',
        problem: 'timeout',
      });
      expect(down?.eventKind).toBe('PROBLEM');
      expect(down?.severity).toBe('CRITICAL');
      expect(down?.externalEventId).toBe('RB-Torre-Norte:ping');

      const up = connector.parseWebhookPayload({
        device: 'RB-Torre-Norte',
        ip: '10.20.30.1',
        service: 'ping',
        status: 'up',
      });
      expect(up?.eventKind).toBe('RECOVERY');
    });

    it('gera script RouterOS e faz parse de CSV', () => {
      const script = generateDudeRouterOsScript('https://api.noc.local/api/v1/webhooks/dude/tok123');
      expect(script).toContain('/tool fetch');
      expect(script).toContain('[Device.Name]');
      expect(script).toContain('tok123');

      const parsed = parseDudeCsvImport('name,ip\nRB-Sul,10.0.0.5\nSwitch-Core;10.0.0.6');
      expect(parsed).toEqual([
        { externalHostId: 'RB-Sul', name: 'RB-Sul', ipAddress: '10.0.0.5' },
        { externalHostId: 'Switch-Core', name: 'Switch-Core', ipAddress: '10.0.0.6' },
      ]);
    });
  });
});
