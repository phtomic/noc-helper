import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument as PdfLibDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  assertValidRfoTransition,
  calculateRfoMetrics,
  formatDuration,
  formatRfoPdfFilename,
  formatRfoProtocol,
  renderRfoMarkdown,
  renderRfoWhatsappText,
  type RfoExportData,
  type RfoOrgBranding,
} from '../modules/rfo/rfo.helpers';
import { generateRfoPdfBuffer } from '../modules/rfo/rfo.pdf';

const sampleOrg: RfoOrgBranding = {
  name: 'NOC Principal Telecom',
  cnpj: '12.345.678/0001-90',
  asn: 'AS269999',
  primaryColor: '#0ea5e9',
  timezone: 'America/Sao_Paulo',
};

const sampleRfo: RfoExportData = {
  protocolNumber: 'RFO-2026-0001',
  externalTicket: 'CH-9876',
  title: 'Rompimento óptico rota centro-sul',
  status: 'APPROVED',
  severity: 'CRITICAL',
  rootCauseCategory: 'FIBER_CUT',
  rootCauseDetail: 'Cabo de 36FO rompido por queda de poste.',
  impactSummary: 'Interrupção parcial de atendimento na região sul.',
  affectedCustomersEstimate: 420,
  technicalReport: 'Atenuação total na fibra entre POP-SP-01 e POP-SP-02.',
  executiveReport: 'Identificamos um rompimento externo de fibra óptica e atuamos até a normalização completa.',
  incidentStartedAt: new Date('2026-12-20T10:00:00Z'),
  detectedAt: new Date('2026-12-20T10:05:00Z'),
  resolvedAt: new Date('2026-12-20T12:14:00Z'),
  durationMinutes: 134,
  mttrMinutes: 129,
  approvedAt: new Date('2026-12-20T14:00:00Z'),
  publishedAt: null,
  createdAt: new Date('2026-12-20T14:30:00Z'),
  createdBy: { name: 'Analista N1' },
  approvedBy: { name: 'Coordenador N2' },
  resources: [{ label: 'OLT GPON Sul-01' }],
  timeline: [
    {
      occurredAt: new Date('2026-12-20T10:05:00Z'),
      eventType: 'DETECTION',
      description: 'Alarme LOS recebido no monitoramento.',
    },
  ],
  actions: [
    {
      actionType: 'PREVENTIVE',
      description: 'Avaliar rota secundária subterrânea.',
      ownerName: 'Engenharia Óptica',
      dueDate: new Date('2027-01-15T00:00:00Z'),
      status: 'PENDING',
    },
  ],
};

describe('rfo helpers and pdf', () => {
  it('formata protocolo sequencial e duração', () => {
    expect(formatRfoProtocol('rfo', 2026, 7)).toBe('RFO-2026-0007');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(134)).toBe('2h 14min');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(null)).toBe('—');
  });

  it('gera nome do arquivo PDF contendo a data de registro no fuso da empresa', () => {
    expect(
      formatRfoPdfFilename(
        'INC-20261019-JA-ENC',
        new Date('2026-12-23T01:30:00Z'),
        'technical',
        'America/Sao_Paulo',
      ),
    ).toBe('INC-20261019-JA-ENC-2026-12-22-technical.pdf');

    expect(
      formatRfoPdfFilename(
        'RFO / 2026',
        new Date('2026-12-20T14:30:00Z'),
        'executive',
        'America/Sao_Paulo',
      ),
    ).toBe('RFO-2026-2026-12-20-executive.pdf');
  });

  it('calcula duração total e MTTR corretamente', () => {
    const metrics = calculateRfoMetrics(
      sampleRfo.incidentStartedAt,
      sampleRfo.detectedAt,
      sampleRfo.resolvedAt,
    );
    expect(metrics).toEqual({ durationMinutes: 134, mttrMinutes: 129 });
  });

  it('valida máquina de estados e RBAC nas transições', () => {
    expect(() => assertValidRfoTransition('DRAFT', 'IN_REVIEW', 'OPERATOR_N1')).not.toThrow();
    expect(() => assertValidRfoTransition('DRAFT', 'PUBLISHED', 'ADMIN')).toThrow();
    expect(() => assertValidRfoTransition('IN_REVIEW', 'APPROVED', 'OPERATOR_N1')).toThrow();
    expect(() => assertValidRfoTransition('IN_REVIEW', 'APPROVED', 'ANALYST_N2')).not.toThrow();
    expect(() => assertValidRfoTransition('PUBLISHED', 'DRAFT', 'ANALYST_N2')).toThrow();
    expect(() => assertValidRfoTransition('PUBLISHED', 'DRAFT', 'ADMIN')).not.toThrow();
  });

  it('renderiza Markdown e resumo WhatsApp', () => {
    const md = renderRfoMarkdown(sampleRfo, sampleOrg, 'executive');
    expect(md).toContain('RFO-2026-0001');
    expect(md).toContain('Rompimento Óptico');
    expect(md).toContain('2h 14min');

    const wa = renderRfoWhatsappText(sampleRfo, sampleOrg);
    expect(wa).toContain('*NOC Principal Telecom — RFO RFO-2026-0001*');
    expect(wa).toContain('OLT GPON Sul-01');
  });

  it('gera PDF válido com pdfkit (%PDF-) incluindo Markdown técnico', async () => {
    const mdRfo: RfoExportData = {
      ...sampleRfo,
      technicalReport:
        '### Resumo\nQueda de enlace.\n\n- **Transporte:** Enlace primário <> redundância afetados.\n- **POP Central:** `dio-01` reconstruído.',
    };
    const techBuffer = await generateRfoPdfBuffer(mdRfo, sampleOrg, 'technical');
    expect(techBuffer.length).toBeGreaterThan(1000);
    expect(techBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const execBuffer = await generateRfoPdfBuffer(sampleRfo, sampleOrg, 'executive');
    expect(execBuffer.length).toBeGreaterThan(1000);
    expect(execBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('incorpora anexos PNG e PDF reais no arquivo final do RFO e ignora ausentes', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'noc-rfo-pdf-'));
    try {
      // PNG válido 1x1 pixel
      const png1x1 = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
        'base64',
      );
      await fs.writeFile(path.join(tmpDir, 'evidencia.png'), png1x1);

      // PDF real de 1 página gerado com pdf-lib
      const extraPdf = await PdfLibDocument.create();
      extraPdf.addPage([400, 400]);
      await fs.writeFile(path.join(tmpDir, 'laudo.pdf'), await extraPdf.save());

      const baseBuf = await generateRfoPdfBuffer(sampleRfo, sampleOrg, 'technical', { uploadRoot: tmpDir });
      const basePages = (await PdfLibDocument.load(baseBuf)).getPageCount();

      const rfoWithAttachments: RfoExportData = {
        ...sampleRfo,
        attachments: [
          {
            fileName: 'inexistente.png',
            mimeType: 'image/png',
            sizeBytes: 123,
            storageKey: 'inexistente.png',
          },
          {
            fileName: 'laudo.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 512,
            storageKey: 'laudo.pdf',
          },
          {
            fileName: 'evidencia.png',
            mimeType: 'image/png',
            sizeBytes: png1x1.length,
            storageKey: 'evidencia.png',
          },
        ],
      };

      const mergedBuf = await generateRfoPdfBuffer(rfoWithAttachments, sampleOrg, 'technical', {
        uploadRoot: tmpDir,
      });
      const mergedPages = (await PdfLibDocument.load(mergedBuf)).getPageCount();

      // +1 página da imagem PNG + 1 página do PDF anexado (inexistente é ignorado sem erro)
      expect(mergedPages).toBe(basePages + 2);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
