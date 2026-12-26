import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RfoRootCauseCategory, RfoSeverity, RfoStatus } from '@prisma/client';
import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import { BadRequestError } from '../../shared/errors';
import {
  generateRfoDraftWithAi,
  generateRfoExecutiveWithAi,
  reviewRfoWithAi,
} from './rfo.ai';
import { formatRfoPdfFilename, renderRfoMarkdown, renderRfoWhatsappText } from './rfo.helpers';
import { generateRfoPdfBuffer } from './rfo.pdf';
import {
  aiDraftSchema,
  aiProviderOptSchema,
  childUuidParamSchema,
  createActionItemSchema,
  createRfoSchema,
  createTimelineEventSchema,
  exportPdfQuerySchema,
  exportTextQuerySchema,
  listRfosQuerySchema,
  transitionRfoSchema,
  updateActionItemSchema,
  updateRfoSchema,
  uuidParamSchema,
} from './rfo.schemas';
import {
  addActionItem,
  addTimelineEvent,
  createRfo,
  deleteActionItem,
  deleteAttachment,
  deleteRfo,
  deleteTimelineEvent,
  getAttachmentForDownload,
  getRfoById,
  getRfoForExport,
  getRfoSummary,
  listRfos,
  saveAttachmentRecord,
  transitionRfo,
  updateActionItem,
  updateRfo,
  UPLOAD_ROOT,
} from './rfo.service';

const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const orgId = req.tenant?.organizationId ?? 'misc';
    const dir = path.join(UPLOAD_ROOT, orgId);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new BadRequestError('Tipo de arquivo não permitido. Use PNG, JPG, WEBP, PDF ou TXT.'));
    }
  },
});

export const rfoRoutes = Router();

rfoRoutes.use(authenticate, requireTenant);

rfoRoutes.get('/summary', requirePermission('rfo:read_published'), async (req, res) => {
  const data = await getRfoSummary(req.tenant!.organizationId, req.tenant!.role);
  res.json({ data });
});

rfoRoutes.get(
  '/',
  requirePermission('rfo:read_published'),
  validate({ query: listRfosQuerySchema }),
  async (req, res) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      status?: RfoStatus;
      severity?: RfoSeverity;
      rootCauseCategory?: RfoRootCauseCategory;
      search?: string;
    };
    const result = await listRfos(req.tenant!.organizationId, req.tenant!.role, query);
    res.json(result);
  },
);

rfoRoutes.post(
  '/',
  requirePermission('rfo:write_draft'),
  validate({ body: createRfoSchema }),
  async (req, res) => {
    const data = await createRfo(
      req.tenant!.organizationId,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.status(201).json({ data });
  },
);

rfoRoutes.get(
  '/:id',
  requirePermission('rfo:read_published'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    const data = await getRfoById(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    res.json({ data });
  },
);

rfoRoutes.patch(
  '/:id',
  requirePermission('rfo:write_draft'),
  validate({ params: uuidParamSchema, body: updateRfoSchema }),
  async (req, res) => {
    const data = await updateRfo(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

rfoRoutes.delete(
  '/:id',
  requirePermission('rfo:write_draft'),
  validate({ params: uuidParamSchema }),
  async (req, res) => {
    await deleteRfo(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.tenant!.role,
      req.ip ?? null,
    );
    res.json({ data: { ok: true } });
  },
);

rfoRoutes.post(
  '/:id/transition',
  requirePermission('rfo:submit_review'),
  validate({ params: uuidParamSchema, body: transitionRfoSchema }),
  async (req, res) => {
    const data = await transitionRfo(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.tenant!.role,
      req.body.nextStatus,
      req.body.comment,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

// Timeline
rfoRoutes.post(
  '/:id/timeline',
  requirePermission('rfo:write_draft'),
  validate({ params: uuidParamSchema, body: createTimelineEventSchema }),
  async (req, res) => {
    const data = await addTimelineEvent(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.body,
    );
    res.status(201).json({ data });
  },
);

rfoRoutes.delete(
  '/:id/timeline/:itemId',
  requirePermission('rfo:write_draft'),
  validate({ params: childUuidParamSchema }),
  async (req, res) => {
    await deleteTimelineEvent(
      req.tenant!.organizationId,
      req.params.id as string,
      req.params.itemId as string,
    );
    res.json({ data: { ok: true } });
  },
);

// Action items
rfoRoutes.post(
  '/:id/actions',
  requirePermission('rfo:write_draft'),
  validate({ params: uuidParamSchema, body: createActionItemSchema }),
  async (req, res) => {
    const data = await addActionItem(req.tenant!.organizationId, req.params.id as string, req.body);
    res.status(201).json({ data });
  },
);

rfoRoutes.patch(
  '/:id/actions/:itemId',
  requirePermission('rfo:write_draft'),
  validate({ params: childUuidParamSchema, body: updateActionItemSchema }),
  async (req, res) => {
    const data = await updateActionItem(
      req.tenant!.organizationId,
      req.params.id as string,
      req.params.itemId as string,
      req.body,
    );
    res.json({ data });
  },
);

rfoRoutes.delete(
  '/:id/actions/:itemId',
  requirePermission('rfo:write_draft'),
  validate({ params: childUuidParamSchema }),
  async (req, res) => {
    await deleteActionItem(
      req.tenant!.organizationId,
      req.params.id as string,
      req.params.itemId as string,
    );
    res.json({ data: { ok: true } });
  },
);

// Attachments
rfoRoutes.post(
  '/:id/attachments',
  requirePermission('rfo:write_draft'),
  validate({ params: uuidParamSchema }),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) {
      throw new BadRequestError('Envie um arquivo no campo "file".');
    }
    const data = await saveAttachmentRecord(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.file,
    );
    res.status(201).json({ data });
  },
);

rfoRoutes.get(
  '/:id/attachments/:itemId/download',
  requirePermission('rfo:read_published'),
  validate({ params: childUuidParamSchema }),
  async (req, res) => {
    const { att, resolvedPath } = await getAttachmentForDownload(
      req.tenant!.organizationId,
      req.params.id as string,
      req.params.itemId as string,
      req.tenant!.role,
    );
    res.download(resolvedPath, att.fileName);
  },
);

rfoRoutes.delete(
  '/:id/attachments/:itemId',
  requirePermission('rfo:write_draft'),
  validate({ params: childUuidParamSchema }),
  async (req, res) => {
    await deleteAttachment(
      req.tenant!.organizationId,
      req.params.id as string,
      req.params.itemId as string,
    );
    res.json({ data: { ok: true } });
  },
);

// IA integrada ao RFO
rfoRoutes.post(
  '/:id/ai/draft',
  requirePermission('ai:use'),
  validate({ params: uuidParamSchema, body: aiDraftSchema }),
  async (req, res) => {
    const { rfo } = await getRfoForExport(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    const data = await generateRfoDraftWithAi(
      req.tenant!.organizationId,
      req.auth!.userId,
      rfo,
      req.body.notes,
      req.body.aiProviderId,
    );
    res.json({ data });
  },
);

rfoRoutes.post(
  '/:id/ai/executive',
  requirePermission('ai:use'),
  validate({ params: uuidParamSchema, body: aiProviderOptSchema }),
  async (req, res) => {
    const { rfo } = await getRfoForExport(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    const data = await generateRfoExecutiveWithAi(
      req.tenant!.organizationId,
      req.auth!.userId,
      rfo,
      req.body.aiProviderId,
    );
    res.json({ data });
  },
);

rfoRoutes.post(
  '/:id/ai/review',
  requirePermission('ai:use'),
  validate({ params: uuidParamSchema, body: aiProviderOptSchema }),
  async (req, res) => {
    const { rfo } = await getRfoForExport(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    const data = await reviewRfoWithAi(
      req.tenant!.organizationId,
      req.auth!.userId,
      rfo,
      req.body.aiProviderId,
    );
    res.json({ data });
  },
);

// Exportações
rfoRoutes.get(
  '/:id/export/pdf',
  requirePermission('rfo:read_published'),
  validate({ params: uuidParamSchema, query: exportPdfQuerySchema }),
  async (req, res) => {
    const { variant } = req.query as unknown as { variant: 'technical' | 'executive' };
    const { rfo, org } = await getRfoForExport(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    const pdfBuffer = await generateRfoPdfBuffer(rfo, org, variant);
    const filename = formatRfoPdfFilename(rfo.protocolNumber, rfo.createdAt, variant, org.timezone);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.send(pdfBuffer);
  },
);

rfoRoutes.get(
  '/:id/export/text',
  requirePermission('rfo:read_published'),
  validate({ params: uuidParamSchema, query: exportTextQuerySchema }),
  async (req, res) => {
    const { format, variant } = req.query as unknown as {
      format: 'whatsapp' | 'markdown';
      variant: 'technical' | 'executive';
    };
    const { rfo, org } = await getRfoForExport(
      req.tenant!.organizationId,
      req.params.id as string,
      req.tenant!.role,
    );
    const text =
      format === 'whatsapp'
        ? renderRfoWhatsappText(rfo, org)
        : renderRfoMarkdown(rfo, org, variant);
    res.json({ data: { format, variant, text } });
  },
);
