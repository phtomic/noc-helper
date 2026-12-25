import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { requirePermission } from '../../middlewares/requirePermission';
import { requireTenant } from '../../middlewares/requireTenant';
import { validate } from '../../middlewares/validate';
import {
  createInvitationSchema,
  invitationIdParamSchema,
  memberIdParamSchema,
  updateMemberSchema,
  updateOrganizationSchema,
} from './organizations.schemas';
import {
  createInvitation,
  getCurrentOrganization,
  listMembersAndInvitations,
  removeMember,
  revokeInvitation,
  updateCurrentOrganization,
  updateMember,
} from './organizations.service';

export const organizationsRoutes = Router();

organizationsRoutes.use(authenticate, requireTenant);

organizationsRoutes.get('/current', async (req, res) => {
  const data = await getCurrentOrganization(req.tenant!.organizationId);
  res.json({ data });
});

organizationsRoutes.patch(
  '/current',
  requirePermission('org:manage'),
  validate({ body: updateOrganizationSchema }),
  async (req, res) => {
    const data = await updateCurrentOrganization(
      req.tenant!.organizationId,
      req.auth!.userId,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

organizationsRoutes.get('/current/members', requirePermission('members:manage'), async (req, res) => {
  const data = await listMembersAndInvitations(req.tenant!.organizationId);
  res.json({ data });
});

organizationsRoutes.post(
  '/current/invitations',
  requirePermission('members:manage'),
  validate({ body: createInvitationSchema }),
  async (req, res) => {
    const data = await createInvitation(
      req.tenant!.organizationId,
      req.auth!.userId,
      req.tenant!.role,
      req.body,
      req.ip ?? null,
    );
    res.status(201).json({ data });
  },
);

organizationsRoutes.delete(
  '/current/invitations/:id',
  requirePermission('members:manage'),
  validate({ params: invitationIdParamSchema }),
  async (req, res) => {
    await revokeInvitation(
      req.tenant!.organizationId,
      req.params.id as string,
      req.auth!.userId,
      req.ip ?? null,
    );
    res.json({ data: { ok: true } });
  },
);

organizationsRoutes.patch(
  '/current/members/:memberId',
  requirePermission('members:manage'),
  validate({ params: memberIdParamSchema, body: updateMemberSchema }),
  async (req, res) => {
    const data = await updateMember(
      req.tenant!.organizationId,
      req.params.memberId as string,
      req.auth!.userId,
      req.tenant!.role,
      req.body,
      req.ip ?? null,
    );
    res.json({ data });
  },
);

organizationsRoutes.delete(
  '/current/members/:memberId',
  requirePermission('members:manage'),
  validate({ params: memberIdParamSchema }),
  async (req, res) => {
    await removeMember(
      req.tenant!.organizationId,
      req.params.memberId as string,
      req.auth!.userId,
      req.tenant!.role,
      req.ip ?? null,
    );
    res.json({ data: { ok: true } });
  },
);
