import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb, isDatabaseConfigured } from './db.js';
import {
  isVercelRuntime,
  loadLocalStoreSync,
  type OwnerCredential,
  persistLocalStore,
} from './localStore.js';

export const OWNER_EMAIL = 'arjunselvam0618@gmail.com';
export const SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 12;
const GLOBAL_RATE_LIMIT_KEY = '__global_owner_auth__';
const GLOBAL_RATE_LIMIT_MAX_ATTEMPTS = 36;

export interface TokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  ownerSession?: TokenPayload;
}

let devFallbackSecret: Buffer | null = null;
let localClaimMutex: Promise<void> = Promise.resolve();

export function isSessionSecretConfigured(): boolean {
  if ((process.env.SESSION_SECRET || '').trim()) return true;
  return !isVercelRuntime() && process.env.NODE_ENV !== 'production';
}

function getSessionSecret(): Buffer {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }

  if (isVercelRuntime() || process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET environment variable is required in production.');
  }

  if (!devFallbackSecret) {
    devFallbackSecret = crypto.randomBytes(32);
  }
  return devFallbackSecret;
}

export function getEnvOwnerPassword(): string {
  return process.env.OWNER_PASSWORD ?? '';
}

export function isClaimSetupTokenRequired(): boolean {
  return Boolean((process.env.CLAIM_SETUP_TOKEN || '').trim());
}

export function verifyClaimSetupToken(submitted: string): boolean {
  const expected = (process.env.CLAIM_SETUP_TOKEN || '').trim();
  if (!expected) return true;
  if (!submitted) return false;
  const a = crypto.createHash('sha256').update(submitted.trim(), 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function verifyPasswordAgainstEnv(submitted: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(submitted, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function hashPasswordScrypt(password: string): OwnerCredential {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {
    email: OWNER_EMAIL,
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
}

export function verifyPasswordScrypt(password: string, cred: OwnerCredential): boolean {
  try {
    const derived = crypto.scryptSync(password, cred.salt, 64);
    const stored = Buffer.from(cred.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export async function getClaimedOwnerCredential(): Promise<OwnerCredential | null> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    const rows = (await sql`
      SELECT email, salt, hash, updated_at
      FROM owner_credentials
      WHERE id = 'owner' AND LOWER(email) = ${OWNER_EMAIL}
      LIMIT 1
    `) as Array<{ email: string; salt: string; hash: string; updated_at: string | Date }>;
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      email: row.email,
      salt: row.salt,
      hash: row.hash,
      updatedAt:
        row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  }

  const cred = loadLocalStoreSync().ownerCredential;
  if (!cred) return null;
  if (cred.email && cred.email.toLowerCase() !== OWNER_EMAIL) return null;
  return cred;
}

/**
 * Atomic one-time first-run owner password claim.
 * Returns true if the credential was claimed by this request, false if already claimed.
 */
export async function claimOwnerCredentialOnce(credential: OwnerCredential): Promise<boolean> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    const inserted = (await sql`
      INSERT INTO owner_credentials (id, email, salt, hash, claimed_once, updated_at)
      VALUES ('owner', ${OWNER_EMAIL}, ${credential.salt}, ${credential.hash}, TRUE, NOW())
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    `) as Array<{ id: string }>;
    return inserted.length > 0;
  }

  let claimed = false;
  const run = localClaimMutex.then(async () => {
    const store = loadLocalStoreSync();
    if (store.ownerCredential) {
      claimed = false;
      return;
    }
    await persistLocalStore({
      ...store,
      ownerCredential: { ...credential, email: OWNER_EMAIL },
    });
    claimed = true;
  });
  localClaimMutex = run.catch(() => undefined);
  await run;
  return claimed;
}

export async function updateClaimedOwnerCredential(credential: OwnerCredential): Promise<void> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    await sql`
      INSERT INTO owner_credentials (id, email, salt, hash, claimed_once, updated_at)
      VALUES ('owner', ${OWNER_EMAIL}, ${credential.salt}, ${credential.hash}, TRUE, NOW())
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        salt = EXCLUDED.salt,
        hash = EXCLUDED.hash,
        updated_at = NOW()
    `;
    return;
  }

  const store = loadLocalStoreSync();
  await persistLocalStore({
    ...store,
    ownerCredential: { ...credential, email: OWNER_EMAIL },
  });
}

// ---------- Revoked Tokens ----------

const localRevokedTokens = new Map<string, number>();

export async function revokeTokenJti(jti: string, exp: number): Promise<void> {
  const now = Date.now();
  if (isDatabaseConfigured()) {
    const sql = getDb();
    await sql`DELETE FROM revoked_tokens WHERE expires_at <= ${now}`;
    await sql`
      INSERT INTO revoked_tokens (jti, expires_at)
      VALUES (${jti}, ${exp})
      ON CONFLICT (jti) DO NOTHING
    `;
    return;
  }

  for (const [key, expiresAt] of localRevokedTokens.entries()) {
    if (expiresAt <= now) {
      localRevokedTokens.delete(key);
    }
  }
  localRevokedTokens.set(jti, exp);
}

async function isTokenRevoked(jti: string): Promise<boolean> {
  const now = Date.now();
  if (isDatabaseConfigured()) {
    const sql = getDb();
    const rows = (await sql`
      SELECT jti
      FROM revoked_tokens
      WHERE jti = ${jti} AND expires_at > ${now}
      LIMIT 1
    `) as Array<{ jti: string }>;
    return rows.length > 0;
  }

  const exp = localRevokedTokens.get(jti);
  if (!exp) return false;
  if (exp <= now) {
    localRevokedTokens.delete(jti);
    return false;
  }
  return true;
}

// ---------- Token Issuance & Verification ----------

export function issueOwnerToken(): { token: string; expiresAt: number } {
  const secret = getSessionSecret();
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload: TokenPayload = {
    sub: OWNER_EMAIL,
    jti: crypto.randomUUID(),
    iat: now,
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export async function verifyOwnerTokenAsync(token: string): Promise<TokenPayload | null> {
  let secret: Buffer;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== providedSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as TokenPayload;
    if (parsed.sub !== OWNER_EMAIL || !parsed.jti || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() >= parsed.exp) {
      return null;
    }
    if (await isTokenRevoked(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export async function getOptionalOwnerSession(req: Request): Promise<TokenPayload | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  return verifyOwnerTokenAsync(token);
}

export function requireOwnerAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Owner verification required to modify portfolio content.' });
    return;
  }

  verifyOwnerTokenAsync(token)
    .then((payload) => {
      if (!payload) {
        res.status(401).json({ error: 'Owner session expired or invalid. Please verify again.' });
        return;
      }
      req.ownerSession = payload;
      next();
    })
    .catch(() => {
      res.status(503).json({ error: 'Unable to verify owner session right now.' });
    });
}

// ---------- Brute-Force Rate Limiting ----------

const localFailedAttempts = new Map<string, { count: number; resetAt: number }>();

export function getClientKey(req: Request): string {
  const vercelIp = req.headers['x-real-ip'];
  const realIp = Array.isArray(vercelIp) ? vercelIp[0] : typeof vercelIp === 'string' ? vercelIp : '';
  const candidate = (req.ip || realIp || 'local').trim();
  return (candidate || 'local').slice(0, 128);
}

async function checkBucketAllowed(key: string, maxAttempts: number, now: number): Promise<boolean> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    const rows = (await sql`
      SELECT attempt_count, reset_at
      FROM auth_rate_limits
      WHERE client_key = ${key}
      LIMIT 1
    `) as Array<{ attempt_count: number; reset_at: string | number }>;
    if (rows.length === 0) return true;
    const resetAt = Number(rows[0].reset_at);
    if (now >= resetAt) return true;
    return Number(rows[0].attempt_count) < maxAttempts;
  }

  const entry = localFailedAttempts.get(key);
  if (!entry || now >= entry.resetAt) {
    return true;
  }
  return entry.count < maxAttempts;
}

async function incrementBucket(key: string, now: number, nextResetAt: number): Promise<void> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    await sql`
      INSERT INTO auth_rate_limits (client_key, attempt_count, reset_at)
      VALUES (${key}, 1, ${nextResetAt})
      ON CONFLICT (client_key) DO UPDATE SET
        attempt_count = CASE
          WHEN auth_rate_limits.reset_at <= ${now} THEN 1
          ELSE auth_rate_limits.attempt_count + 1
        END,
        reset_at = CASE
          WHEN auth_rate_limits.reset_at <= ${now} THEN ${nextResetAt}
          ELSE auth_rate_limits.reset_at
        END
    `;
    return;
  }

  const existing = localFailedAttempts.get(key);
  if (!existing || now >= existing.resetAt) {
    localFailedAttempts.set(key, { count: 1, resetAt: nextResetAt });
  } else {
    existing.count += 1;
  }
}

export async function checkAuthRateLimit(key: string): Promise<{ allowed: boolean }> {
  const now = Date.now();
  const [ipAllowed, globalAllowed] = await Promise.all([
    checkBucketAllowed(key, RATE_LIMIT_MAX_ATTEMPTS, now),
    checkBucketAllowed(GLOBAL_RATE_LIMIT_KEY, GLOBAL_RATE_LIMIT_MAX_ATTEMPTS, now),
  ]);
  return { allowed: ipAllowed && globalAllowed };
}

export async function recordAuthFailure(key: string): Promise<void> {
  const now = Date.now();
  const nextResetAt = now + RATE_LIMIT_WINDOW_MS;

  if (isDatabaseConfigured()) {
    const sql = getDb();
    await sql`DELETE FROM auth_rate_limits WHERE reset_at <= ${now}`;
  } else {
    for (const [k, v] of localFailedAttempts.entries()) {
      if (v.resetAt <= now) localFailedAttempts.delete(k);
    }
  }

  await Promise.all([
    incrementBucket(key, now, nextResetAt),
    incrementBucket(GLOBAL_RATE_LIMIT_KEY, now, nextResetAt),
  ]);
}

export async function clearAuthFailures(key: string): Promise<void> {
  if (isDatabaseConfigured()) {
    const sql = getDb();
    await sql`DELETE FROM auth_rate_limits WHERE client_key = ${key}`;
    return;
  }

  localFailedAttempts.delete(key);
}
