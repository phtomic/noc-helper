import crypto from 'node:crypto';
import { env } from './env';

const ARGON2_MEMORY = 65536; // 64 MiB (OWASP)
const ARGON2_PASSES = 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LENGTH = 32;
const ARGON2_SALT_LENGTH = 16;

const ENCRYPTION_VERSION = 'v1';

interface Argon2Fn {
  (
    algorithm: 'argon2id',
    params: {
      message: string | Buffer;
      nonce: Buffer;
      parallelism: number;
      tagLength: number;
      memory: number;
      passes: number;
    },
    callback: (err: Error | null, derivedKey: Buffer) => void,
  ): void;
}

const nativeArgon2 = (crypto as unknown as { argon2: Argon2Fn }).argon2;

function runArgon2id(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nativeArgon2(
      'argon2id',
      {
        message: password,
        nonce: salt,
        parallelism,
        tagLength,
        memory,
        passes,
      },
      (err, derivedKey) => {
        if (err) return reject(err);
        resolve(derivedKey);
      },
    );
  });
}

function toBase64NoPad(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '');
}

function fromBase64NoPad(str: string): Buffer {
  return Buffer.from(str, 'base64');
}

/**
 * Gera hash Argon2id no formato PHC padrão usando crypto.argon2 nativo do Node 24.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(ARGON2_SALT_LENGTH);
  const derived = await runArgon2id(
    password,
    salt,
    ARGON2_MEMORY,
    ARGON2_PASSES,
    ARGON2_PARALLELISM,
    ARGON2_TAG_LENGTH,
  );
  return `$argon2id$v=19$m=${ARGON2_MEMORY},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`;
}

/**
 * Verifica senha contra hash PHC Argon2id com comparação em tempo constante.
 */
export async function verifyPassword(password: string, phcHash: string): Promise<boolean> {
  const parts = phcHash.split('$');
  if (parts.length !== 6 || parts[1] !== 'argon2id' || parts[2] !== 'v=19') {
    return false;
  }

  const paramsPart = parts[3];
  const saltB64 = parts[4];
  const expectedB64 = parts[5];

  const mMatch = /m=(\d+)/.exec(paramsPart);
  const tMatch = /t=(\d+)/.exec(paramsPart);
  const pMatch = /p=(\d+)/.exec(paramsPart);

  if (!mMatch || !tMatch || !pMatch) {
    return false;
  }

  const memory = Number(mMatch[1]);
  const passes = Number(tMatch[1]);
  const parallelism = Number(pMatch[1]);

  try {
    const salt = fromBase64NoPad(saltB64);
    const expected = fromBase64NoPad(expectedB64);
    const actual = await runArgon2id(password, salt, memory, passes, parallelism, expected.length);

    if (actual.length !== expected.length) {
      return false;
    }

    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function getMasterKey(): Buffer {
  return Buffer.from(env.ENCRYPTION_MASTER_KEY, 'hex');
}

/**
 * Criptografa segredo em repouso com AES-256-GCM.
 * Formato: v1:<iv_b64>:<authTag_b64>:<ciphertext_b64>
 */
export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getMasterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTION_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

/**
 * Descriptografa envelope AES-256-GCM produzido por encryptSecret.
 */
export function decryptSecret(envelope: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new Error('Formato de segredo criptografado inválido');
  }

  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterKey(), iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

/**
 * Retorna máscara segura para exibição em API/UI (ex: "...a9F2").
 */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  return `...${trimmed.slice(-4)}`;
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}
