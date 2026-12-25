import { Router, type Request, type Response } from 'express';
import { env } from '../../config/env';
import { authenticate } from '../../middlewares/authenticate';
import { authRateLimiter } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import {
  acceptInviteSchema,
  changePasswordSchema,
  loginSchema,
  switchOrganizationSchema,
  tokenParamSchema,
  uuidParamSchema,
} from './auth.schemas';
import {
  acceptInvitation,
  changePassword,
  getInvitationInfo,
  getMe,
  listActiveSessions,
  login,
  logout,
  logoutAll,
  refreshSession,
  revokeSession,
  switchOrganization,
} from './auth.service';

const REFRESH_COOKIE_NAME = 'noc_refresh_token';

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip ?? null,
    userAgent: req.header('user-agent') ?? null,
  };
}

function setRefreshCookie(res: Response, rawToken: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/auth',
  });
}

export const authRoutes = Router();

authRoutes.post('/login', authRateLimiter, validate({ body: loginSchema }), async (req, res) => {
  const { payload, refresh } = await login(req.body, getRequestMeta(req));
  setRefreshCookie(res, refresh.rawToken, refresh.expiresAt);
  res.json({ data: payload });
});

authRoutes.post('/refresh', authRateLimiter, async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  try {
    const { payload, refresh } = await refreshSession(rawToken, getRequestMeta(req));
    setRefreshCookie(res, refresh.rawToken, refresh.expiresAt);
    res.json({ data: payload });
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
});

authRoutes.post('/logout', async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  await logout(rawToken, req.auth?.userId, getRequestMeta(req));
  clearRefreshCookie(res);
  res.json({ data: { ok: true } });
});

authRoutes.post('/logout-all', authenticate, async (req, res) => {
  await logoutAll(req.auth!.userId, getRequestMeta(req));
  clearRefreshCookie(res);
  res.json({ data: { ok: true } });
});

authRoutes.get('/me', authenticate, async (req, res) => {
  const data = await getMe(req.auth!.userId, req.auth!.orgId);
  res.json({ data });
});

authRoutes.post(
  '/switch-organization',
  authenticate,
  validate({ body: switchOrganizationSchema }),
  async (req, res) => {
    const data = await switchOrganization(
      req.auth!.userId,
      req.body.organizationId,
      req.auth!.isSuperAdmin,
      getRequestMeta(req),
    );
    res.json({ data });
  },
);

authRoutes.get('/sessions', authenticate, async (req, res) => {
  const data = await listActiveSessions(req.auth!.userId);
  res.json({ data });
});

authRoutes.delete('/sessions/:id', authenticate, validate({ params: uuidParamSchema }), async (req, res) => {
  await revokeSession(req.auth!.userId, req.params.id as string);
  res.json({ data: { ok: true } });
});

authRoutes.patch('/password', authenticate, validate({ body: changePasswordSchema }), async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  await changePassword(req.auth!.userId, req.body, rawToken, getRequestMeta(req));
  res.json({ data: { ok: true } });
});

authRoutes.get('/invitations/:token', authRateLimiter, validate({ params: tokenParamSchema }), async (req, res) => {
  const data = await getInvitationInfo(req.params.token as string);
  res.json({ data });
});

authRoutes.post(
  '/invitations/:token/accept',
  authRateLimiter,
  validate({ params: tokenParamSchema, body: acceptInviteSchema }),
  async (req, res) => {
    const { payload, refresh } = await acceptInvitation(
      req.params.token as string,
      req.body,
      getRequestMeta(req),
    );
    setRefreshCookie(res, refresh.rawToken, refresh.expiresAt);
    res.status(201).json({ data: payload });
  },
);
