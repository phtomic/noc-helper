import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

function rateLimitHandler(code: string, message: string) {
  return (_req: unknown, res: { status: (s: number) => { json: (b: unknown) => void } }) => {
    res.status(429).json({
      error: {
        code,
        message,
        details: [],
      },
    });
  };
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: rateLimitHandler(
    'AUTH_RATE_LIMIT',
    'Muitas tentativas de autenticação. Aguarde alguns minutos e tente novamente.',
  ),
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 180 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: rateLimitHandler('API_RATE_LIMIT', 'Limite de requisições excedido. Tente novamente em breve.'),
});
