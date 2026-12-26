import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument as PdfLibDocument, rgb, StandardFonts } from 'pdf-lib';
import PDFDocument from 'pdfkit';
import { logger } from '../../config/logger';
import {
  formatDateInTz,
  formatDateIsoInTz,
  formatDuration,
  RFO_ACTION_STATUS_LABELS,
  RFO_ACTION_TYPE_LABELS,
  RFO_ROOT_CAUSE_LABELS,
  RFO_SEVERITY_LABELS,
  RFO_STATUS_LABELS,
  RFO_TIMELINE_LABELS,
  type RfoExportData,
  type RfoOrgBranding,
} from './rfo.helpers';

const MARGIN = 46;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

type RfoAttachmentEntry = NonNullable<RfoExportData['attachments']>[number];

export interface GenerateRfoPdfOptions {
  uploadRoot?: string;
}

function stripInlineMarkdown(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
}

function toWinAnsiSafe(text: string): string {
  // Mantém ASCII imprimível + Latin-1 (acentos PT-BR) + traços/bullets comuns
  return text.replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2022]/g, '?');
}

function hexToRgbColor(hex: string) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '0ea5e9';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

function detectImageFormat(mimeType: string, bytes: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  const mime = mimeType.toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return null;
}

function isEmbeddableAttachment(att: RfoAttachmentEntry): boolean {
  const mime = att.mimeType.toLowerCase();
  return mime === 'application/pdf' || mime.startsWith('image/');
}

function renderBasePdfBuffer(
  rfo: RfoExportData,
  org: RfoOrgBranding,
  variant: 'technical' | 'executive',
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const regDate = formatDateIsoInTz(rfo.createdAt, org.timezone);
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      info: {
        Title: `${rfo.protocolNumber} (${regDate}) - ${rfo.title}`,
        Author: org.name,
        Subject: `RFO (${variant})`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const accent =
      org.primaryColor && /^#[0-9a-fA-F]{6}$/.test(org.primaryColor) ? org.primaryColor : '#0ea5e9';
    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - MARGIN * 2;
    const maxY = doc.page.height - MARGIN;

    const ensureSpace = (minHeight: number) => {
      if (doc.y + minHeight > maxY) {
        doc.addPage();
        doc.x = MARGIN;
        doc.y = MARGIN;
      }
    };

    const drawSectionTitle = (title: string) => {
      ensureSpace(48);
      doc.x = MARGIN;
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(accent).text(title.toUpperCase(), MARGIN, doc.y, {
        width: contentWidth,
      });
      const lineY = doc.y + 2;
      doc
        .moveTo(MARGIN, lineY)
        .lineTo(pageWidth - MARGIN, lineY)
        .lineWidth(0.8)
        .strokeColor('#cbd5e1')
        .stroke();
      doc.x = MARGIN;
      doc.y = lineY + 8;
      doc.fillColor('#0f172a').font('Helvetica').fontSize(9.5);
    };

    const renderMarkdownBody = (rawText: string) => {
      const lines = rawText.split(/\r?\n/);

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          doc.y += 4;
          continue;
        }

        // Subtítulo Markdown (### ou ##)
        const headingMatch = /^#{1,3}\s+(.*)$/.exec(line);
        if (headingMatch) {
          ensureSpace(26);
          doc.y += 3;
          doc
            .font('Helvetica-Bold')
            .fontSize(10)
            .fillColor('#0f172a')
            .text(stripInlineMarkdown(headingMatch[1]), MARGIN, doc.y, {
              width: contentWidth,
            });
          doc.y += 2;
          continue;
        }

        // Item de lista (- ou *)
        const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
        if (bulletMatch) {
          ensureSpace(18);
          const itemText = bulletMatch[1];
          const boldKeyMatch = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(itemText);

          if (boldKeyMatch) {
            const key = boldKeyMatch[1].replace(/`([^`]+)`/g, '$1');
            const rest = stripInlineMarkdown(boldKeyMatch[2]);
            doc
              .font('Helvetica-Bold')
              .fontSize(9.5)
              .fillColor('#0f172a')
              .text(`• ${key}`, MARGIN + 6, doc.y, {
                width: contentWidth - 6,
                continued: Boolean(rest),
                lineGap: 2,
              });
            if (rest) {
              doc.font('Helvetica').fillColor('#334155').text(` ${rest}`, {
                lineGap: 2,
              });
            }
          } else {
            doc
              .font('Helvetica')
              .fontSize(9.5)
              .fillColor('#334155')
              .text(`• ${stripInlineMarkdown(itemText)}`, MARGIN + 6, doc.y, {
                width: contentWidth - 6,
                lineGap: 2,
              });
          }
          doc.x = MARGIN;
          doc.y += 1.5;
          continue;
        }

        // Parágrafo comum
        ensureSpace(18);
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#1e293b')
          .text(stripInlineMarkdown(line), MARGIN, doc.y, {
            width: contentWidth,
            align: 'left',
            lineGap: 2.5,
          });
        doc.x = MARGIN;
        doc.y += 2;
      }
    };

    // ==================== Cabeçalho institucional ====================
    doc.rect(0, 0, pageWidth, 86).fill(accent);

    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(org.name, MARGIN, 24, { width: contentWidth - 165 });

    const subHeader = [
      org.asn ? `ASN: ${org.asn}` : null,
      org.cnpj ? `CNPJ: ${org.cnpj}` : null,
    ]
      .filter(Boolean)
      .join('  •  ');
    if (subHeader) {
      doc.font('Helvetica').fontSize(9).fillColor('#f1f5f9').text(subHeader, MARGIN, 50, {
        width: contentWidth - 165,
      });
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .fillColor('#ffffff')
      .text(rfo.protocolNumber, pageWidth - MARGIN - 160, 26, { width: 160, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#f1f5f9')
      .text(
        variant === 'executive' ? 'VERSÃO EXECUTIVA' : 'VERSÃO TÉCNICA',
        pageWidth - MARGIN - 160,
        46,
        { width: 160, align: 'right' },
      );

    // Reset explícito do cursor horizontal/vertical após o cabeçalho
    doc.x = MARGIN;
    doc.y = 106;
    doc.fillColor('#0f172a');

    // ==================== Título e metadados ====================
    doc.font('Helvetica-Bold').fontSize(15).text(rfo.title, MARGIN, doc.y, {
      width: contentWidth,
      lineGap: 2,
    });
    doc.y += 4;
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#475569')
      .text(
        `Status: ${RFO_STATUS_LABELS[rfo.status]}   |   Severidade: ${RFO_SEVERITY_LABELS[rfo.severity]}${
          rfo.externalTicket ? `   |   Ticket: ${rfo.externalTicket}` : ''
        }`,
        MARGIN,
        doc.y,
        { width: contentWidth },
      );
    doc.x = MARGIN;
    doc.y += 14;

    // ==================== Card de Resumo Temporal e Métricas ====================
    const cardTop = doc.y;
    const cardHeight = rfo.affectedCustomersEstimate !== null ? 74 : 58;
    ensureSpace(cardHeight + 36);
    doc
      .roundedRect(MARGIN, cardTop, contentWidth, cardHeight, 6)
      .fillAndStroke('#f8fafc', '#e2e8f0');

    const colLeftX = MARGIN + 12;
    const colRightX = MARGIN + contentWidth / 2 + 6;
    const colW = contentWidth / 2 - 18;

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(accent).text('RESUMO TEMPORAL E MÉTRICAS', colLeftX, cardTop + 8, {
      width: contentWidth - 24,
    });

    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    doc.text(`Início da falha: ${formatDateInTz(rfo.incidentStartedAt, org.timezone)}`, colLeftX, cardTop + 23, {
      width: colW,
    });
    doc.text(`Detecção NOC: ${formatDateInTz(rfo.detectedAt, org.timezone)}`, colRightX, cardTop + 23, {
      width: colW,
    });
    doc.text(`Normalização: ${formatDateInTz(rfo.resolvedAt, org.timezone)}`, colLeftX, cardTop + 38, {
      width: colW,
    });
    doc
      .font('Helvetica-Bold')
      .fillColor('#0f172a')
      .text(
        `Duração: ${formatDuration(rfo.durationMinutes)}  |  MTTR: ${formatDuration(rfo.mttrMinutes)}`,
        colRightX,
        cardTop + 38,
        { width: colW },
      );

    if (rfo.affectedCustomersEstimate !== null) {
      doc
        .font('Helvetica')
        .fillColor('#334155')
        .text(`Clientes impactados (estimativa): ${rfo.affectedCustomersEstimate}`, colLeftX, cardTop + 53, {
          width: contentWidth - 24,
        });
    }

    doc.x = MARGIN;
    doc.y = cardTop + cardHeight + 16;

    // ==================== Ativos / POPs Afetados ====================
    drawSectionTitle('Ativos e POPs Afetados');
    if (rfo.resources.length === 0) {
      doc.fillColor('#64748b').text('Nenhum ativo vinculado.', MARGIN, doc.y, { width: contentWidth });
    } else {
      for (const r of rfo.resources) {
        ensureSpace(16);
        doc.fillColor('#1e293b').text(`• ${r.label}`, MARGIN + 6, doc.y, {
          width: contentWidth - 6,
          lineGap: 1.5,
        });
      }
    }
    doc.x = MARGIN;
    doc.y += 12;

    // ==================== Causa Raiz ====================
    drawSectionTitle('Causa Raiz');
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#0f172a')
      .text(
        `Categoria: ${rfo.rootCauseCategory ? RFO_ROOT_CAUSE_LABELS[rfo.rootCauseCategory] : 'Não classificada'}`,
        MARGIN,
        doc.y,
        { width: contentWidth },
      );
    if (rfo.rootCauseDetail) {
      doc.y += 3;
      doc.font('Helvetica').fillColor('#1e293b').text(rfo.rootCauseDetail, MARGIN, doc.y, {
        width: contentWidth,
        lineGap: 2.5,
      });
    }
    doc.x = MARGIN;
    doc.y += 12;

    // ==================== Relatório Principal ====================
    drawSectionTitle(variant === 'executive' ? 'Relatório Executivo (Cliente)' : 'Relatório Técnico (Interno)');
    const mainBody =
      variant === 'executive'
        ? rfo.executiveReport || rfo.impactSummary || 'Sem relato executivo preenchido.'
        : rfo.technicalReport || rfo.rootCauseDetail || 'Sem relato técnico preenchido.';
    renderMarkdownBody(mainBody);
    doc.x = MARGIN;
    doc.y += 12;

    // ==================== Linha do Tempo ====================
    drawSectionTitle('Linha do Tempo');
    if (rfo.timeline.length === 0) {
      doc.fillColor('#64748b').text('Sem eventos registrados na linha do tempo.', MARGIN, doc.y, {
        width: contentWidth,
      });
    } else {
      for (const ev of rfo.timeline) {
        ensureSpace(36);
        doc
          .fillColor('#0f172a')
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(
            `${formatDateInTz(ev.occurredAt, org.timezone)} — ${RFO_TIMELINE_LABELS[ev.eventType]}`,
            MARGIN,
            doc.y,
            { width: contentWidth },
          );
        doc
          .font('Helvetica')
          .fontSize(9.2)
          .fillColor('#334155')
          .text(ev.description, MARGIN + 8, doc.y + 1, { width: contentWidth - 8, lineGap: 2 });
        doc.x = MARGIN;
        doc.y += 6;
      }
    }
    doc.x = MARGIN;
    doc.y += 8;

    // ==================== Plano de Ação ====================
    drawSectionTitle('Plano de Ação (Corretivas e Preventivas)');
    if (rfo.actions.length === 0) {
      doc.fillColor('#64748b').text('Nenhuma ação registrada.', MARGIN, doc.y, { width: contentWidth });
    } else {
      for (const a of rfo.actions) {
        ensureSpace(36);
        doc
          .fillColor('#0f172a')
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(
            `[${RFO_ACTION_TYPE_LABELS[a.actionType]} • ${RFO_ACTION_STATUS_LABELS[a.status]}] ${a.ownerName}`,
            MARGIN,
            doc.y,
            { width: contentWidth },
          );
        doc
          .font('Helvetica')
          .fontSize(9.2)
          .fillColor('#334155')
          .text(a.description, MARGIN + 8, doc.y + 1, { width: contentWidth - 8, lineGap: 2 });
        doc.x = MARGIN;
        doc.y += 6;
      }
    }

    // ==================== Índice de Evidências e Anexos ====================
    const allAttachments = rfo.attachments ? [...rfo.attachments].reverse() : [];
    if (allAttachments.length > 0) {
      doc.x = MARGIN;
      doc.y += 10;
      drawSectionTitle('Evidências e Anexos');
      const hasEmbeddable = allAttachments.some(isEmbeddableAttachment);
      for (const att of allAttachments) {
        ensureSpace(18);
        const kb = (att.sizeBytes / 1024).toFixed(1);
        const tag =
          att.mimeType.toLowerCase() === 'application/pdf'
            ? 'PDF'
            : att.mimeType.toLowerCase().startsWith('image/')
              ? 'Imagem'
              : 'Arquivo';
        doc.fillColor('#1e293b').text(`• ${att.fileName} (${tag}, ${kb} KB)`, MARGIN + 6, doc.y, {
          width: contentWidth - 6,
          lineGap: 1.5,
        });
      }
      if (hasEmbeddable) {
        doc.y += 4;
        doc
          .font('Helvetica-Oblique')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text('Imagens PNG/JPG e documentos PDF anexados seguem incorporados nas páginas seguintes.', MARGIN, doc.y, {
            width: contentWidth,
          });
      }
    }

    // ==================== Rodapé ====================
    ensureSpace(30);
    doc.x = MARGIN;
    doc.y += 12;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text(
        `Registrado em ${formatDateInTz(rfo.createdAt, org.timezone)}  |  Elaborado por: ${rfo.createdBy.name}${rfo.approvedBy ? `  |  Aprovado por: ${rfo.approvedBy.name}` : ''}  |  Gerado em ${formatDateInTz(new Date(), org.timezone)}`,
        MARGIN,
        doc.y,
        { width: contentWidth, align: 'center' },
      );

    doc.end();
  });
}

function drawAttachmentHeader(
  page: ReturnType<PdfLibDocument['addPage']>,
  fontBold: Awaited<ReturnType<PdfLibDocument['embedFont']>>,
  fontRegular: Awaited<ReturnType<PdfLibDocument['embedFont']>>,
  accentColor: ReturnType<typeof rgb>,
  title: string,
  protocolNumber: string,
) {
  const { width, height } = page.getSize();
  const safeTitle = toWinAnsiSafe(title).slice(0, 72);
  const safeProtocol = toWinAnsiSafe(protocolNumber);

  page.drawText(`ANEXO — ${safeTitle}`, {
    x: MARGIN,
    y: height - 42,
    size: 10,
    font: fontBold,
    color: accentColor,
  });

  const protoWidth = fontRegular.widthOfTextAtSize(safeProtocol, 9);
  page.drawText(safeProtocol, {
    x: width - MARGIN - protoWidth,
    y: height - 41,
    size: 9,
    font: fontRegular,
    color: rgb(0.39, 0.45, 0.55),
  });

  page.drawLine({
    start: { x: MARGIN, y: height - 50 },
    end: { x: width - MARGIN, y: height - 50 },
    thickness: 0.8,
    color: rgb(0.8, 0.84, 0.88),
  });
}

function addNoticePage(
  mergedDoc: PdfLibDocument,
  fontBold: Awaited<ReturnType<PdfLibDocument['embedFont']>>,
  fontRegular: Awaited<ReturnType<PdfLibDocument['embedFont']>>,
  accentColor: ReturnType<typeof rgb>,
  fileName: string,
  protocolNumber: string,
  message: string,
) {
  const page = mergedDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  drawAttachmentHeader(page, fontBold, fontRegular, accentColor, fileName, protocolNumber);
  page.drawText(toWinAnsiSafe(message), {
    x: MARGIN,
    y: A4_HEIGHT - 96,
    size: 10,
    font: fontRegular,
    color: rgb(0.28, 0.33, 0.41),
    maxWidth: A4_WIDTH - MARGIN * 2,
    lineHeight: 15,
  });
}

export async function generateRfoPdfBuffer(
  rfo: RfoExportData,
  org: RfoOrgBranding,
  variant: 'technical' | 'executive',
  options?: GenerateRfoPdfOptions,
): Promise<Buffer> {
  const baseBuffer = await renderBasePdfBuffer(rfo, org, variant);

  const embeddable = rfo.attachments
    ? [...rfo.attachments].reverse().filter(isEmbeddableAttachment)
    : [];

  if (embeddable.length === 0) {
    return baseBuffer;
  }

  const uploadRoot = path.resolve(options?.uploadRoot ?? path.resolve(process.cwd(), 'uploads'));
  const mergedDoc = await PdfLibDocument.load(baseBuffer);
  const fontBold = await mergedDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await mergedDoc.embedFont(StandardFonts.Helvetica);
  const accentColor = hexToRgbColor(org.primaryColor ?? '#0ea5e9');

  for (const att of embeddable) {
    const resolvedPath = path.resolve(uploadRoot, att.storageKey);
    if (resolvedPath !== uploadRoot && !resolvedPath.startsWith(`${uploadRoot}${path.sep}`)) {
      logger.warn({ storageKey: att.storageKey, protocol: rfo.protocolNumber }, 'Anexo ignorado por caminho inválido');
      continue;
    }

    let bytes: Buffer;
    try {
      bytes = await fs.readFile(resolvedPath);
    } catch (err) {
      logger.warn(
        { fileName: att.fileName, protocol: rfo.protocolNumber, err: err instanceof Error ? err.message : 'read_err' },
        'Arquivo de anexo não encontrado ao gerar PDF do RFO',
      );
      continue;
    }

    const mime = att.mimeType.toLowerCase();

    if (mime === 'application/pdf') {
      try {
        const attPdf = await PdfLibDocument.load(bytes, { ignoreEncryption: true });
        const copiedPages = await mergedDoc.copyPages(attPdf, attPdf.getPageIndices());
        for (const copied of copiedPages) {
          mergedDoc.addPage(copied);
        }
      } catch (err) {
        logger.warn(
          { fileName: att.fileName, protocol: rfo.protocolNumber, err: err instanceof Error ? err.message : 'pdf_err' },
          'Falha ao incorporar PDF anexo ao RFO',
        );
        addNoticePage(
          mergedDoc,
          fontBold,
          fontRegular,
          accentColor,
          att.fileName,
          rfo.protocolNumber,
          `Não foi possível incorporar automaticamente o PDF "${att.fileName}". Baixe o anexo diretamente pela plataforma.`,
        );
      }
      continue;
    }

    // Imagem
    const format = detectImageFormat(att.mimeType, bytes);
    if (format === 'webp' || !format) {
      addNoticePage(
        mergedDoc,
        fontBold,
        fontRegular,
        accentColor,
        att.fileName,
        rfo.protocolNumber,
        `O formato de imagem de "${att.fileName}" não suporta incorporação direta no PDF. Envie a imagem em PNG ou JPG para incorporá-la automaticamente, ou baixe o anexo pela plataforma.`,
      );
      continue;
    }

    try {
      const embeddedImg = format === 'png' ? await mergedDoc.embedPng(bytes) : await mergedDoc.embedJpg(bytes);
      const page = mergedDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      drawAttachmentHeader(page, fontBold, fontRegular, accentColor, att.fileName, rfo.protocolNumber);

      const maxImgWidth = A4_WIDTH - MARGIN * 2;
      const maxImgHeight = A4_HEIGHT - 135;
      const scale = Math.min(maxImgWidth / embeddedImg.width, maxImgHeight / embeddedImg.height, 1);
      const drawWidth = embeddedImg.width * scale;
      const drawHeight = embeddedImg.height * scale;

      const x = MARGIN + (maxImgWidth - drawWidth) / 2;
      const bottomArea = 46;
      const topArea = A4_HEIGHT - 68;
      const y = bottomArea + (topArea - bottomArea - drawHeight) / 2;

      page.drawImage(embeddedImg, {
        x,
        y,
        width: drawWidth,
        height: drawHeight,
      });
    } catch (err) {
      logger.warn(
        { fileName: att.fileName, protocol: rfo.protocolNumber, err: err instanceof Error ? err.message : 'img_err' },
        'Falha ao incorporar imagem anexa ao PDF do RFO',
      );
      addNoticePage(
        mergedDoc,
        fontBold,
        fontRegular,
        accentColor,
        att.fileName,
        rfo.protocolNumber,
        `Não foi possível incorporar automaticamente a imagem "${att.fileName}". Baixe o anexo diretamente pela plataforma.`,
      );
    }
  }

  const finalBytes = await mergedDoc.save();
  return Buffer.from(finalBytes);
}
