import { describe, expect, it } from 'vitest';
import { parsePingOutput } from '../modules/network/diagnostics.service';

describe('parsePingOutput', () => {
  it('faz parse de saída Windows em Português', () => {
    const out = `
Disparando 8.8.8.8 com 32 bytes de dados:
Resposta de 8.8.8.8: bytes=32 tempo=12ms TTL=118
Estatísticas do Ping para 8.8.8.8:
    Pacotes: Enviados = 4, Recebidos = 4, Perdidos = 0 (0% de perda),
Aproximar um número redondo de vezes em milissegundos:
    Mínimo = 10ms, Máximo = 15ms, Média = 12ms
`;
    expect(parsePingOutput(out, true)).toEqual({
      alive: true,
      sent: 4,
      received: 4,
      packetLossPct: 0,
      minMs: 10,
      avgMs: 12,
      maxMs: 15,
    });
  });

  it('faz parse de saída Windows em Inglês com perda parcial', () => {
    const out = `
Ping statistics for 1.1.1.1:
    Packets: Sent = 4, Received = 3, Lost = 1 (25% loss),
Approximate round trip times in milli-seconds:
    Minimum = 5ms, Maximum = 9ms, Average = 7ms
`;
    expect(parsePingOutput(out, true)).toEqual({
      alive: true,
      sent: 4,
      received: 3,
      packetLossPct: 25,
      minMs: 5,
      avgMs: 7,
      maxMs: 9,
    });
  });

  it('faz parse de saída Linux iputils-ping', () => {
    const out = `
4 packets transmitted, 4 received, 0% packet loss, time 3004ms
rtt min/avg/max/mdev = 1.234/2.345/3.456/0.567 ms
`;
    expect(parsePingOutput(out, false)).toEqual({
      alive: true,
      sent: 4,
      received: 4,
      packetLossPct: 0,
      minMs: 1.234,
      avgMs: 2.345,
      maxMs: 3.456,
    });
  });

  it('identifica host offline (100% perda)', () => {
    const out = `
4 packets transmitted, 0 received, 100% packet loss, time 3060ms
`;
    expect(parsePingOutput(out, false)).toEqual({
      alive: false,
      sent: 4,
      received: 0,
      packetLossPct: 100,
      minMs: null,
      avgMs: null,
      maxMs: null,
    });
  });
});
