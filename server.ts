import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const OWNER_EMAIL = 'arjunselvam0618@gmail.com';
const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const DATA_DIR = path.resolve(
  (process.env.PORTFOLIO_DATA_DIR || '').trim() || path.join(process.cwd(), 'data'),
);
const FILES_DIR = path.join(DATA_DIR, 'files');
const DB_PATH = path.join(DATA_DIR, 'portfolio-store.json');

// Session signing secret held in memory (uses SESSION_SECRET env var when provided)
const SESSION_SECRET: Buffer = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const ALLOWED_FOLDERS = new Set([
  'resume',
  'profile-photo',
  'marksheets',
  'certificates',
  'achievements',
  'workshops',
]);

const ALLOWED_MARKSHEET_SLOTS = new Set([
  'sem-1',
  'sem-2',
  'sem-3',
  'sem-4',
  'sem-5',
  'sem-6',
  'sem-7',
  'sem-8',
  'tenth',
  'twelfth',
]);

const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

interface OwnerCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StoredFileMeta {
  filePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

interface StoredPhotoMeta {
  filePath: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  deleted: boolean;
  updatedAt: string;
}

interface StoredCredentialItem {
  id: string;
  kind: 'certificate' | 'achievement' | 'workshop';
  title: string;
  organization: string;
  dateLabel: string;
  entryType?: string;
  result: string;
  description: string;
  skills: string[];
  credentialId: string;
  credentialUrl: string;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

interface PortfolioStore {
  ownerCredential: OwnerCredential | null;
  profile: Record<string, unknown> | null;
  skills: Array<Record<string, unknown>> | null;
  codingProfiles: Array<Record<string, unknown>> | null;
  projects: Array<Record<string, unknown>> | null;
  education: Record<string, unknown> | null;
  semesters: Array<Record<string, unknown>> | null;
  highlights: { problemsSolved: string; updatedAt: string } | null;
  resume: StoredFileMeta | null;
  profilePhoto: StoredPhotoMeta | null;
  marksheets: Record<string, StoredFileMeta & { slotId: string }>;
  credentials: {
    certificates: StoredCredentialItem[];
    achievements: StoredCredentialItem[];
    workshops: StoredCredentialItem[];
  };
  contactMessages: StoredContactMessage[];
}

interface TokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  ownerSession?: TokenPayload;
}

function createEmptyStore(): PortfolioStore {
  return {
    ownerCredential: null,
    profile: null,
    skills: null,
    codingProfiles: null,
    projects: null,
    education: null,
    semesters: null,
    highlights: null,
    resume: null,
    profilePhoto: null,
    marksheets: {},
    credentials: {
      certificates: [],
      achievements: [],
      workshops: [],
    },
    contactMessages: [],
  };
}

function ensureDirectoriesSync(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(FILES_DIR, { recursive: true });
  for (const folder of ALLOWED_FOLDERS) {
    fs.mkdirSync(path.join(FILES_DIR, folder), { recursive: true });
  }
}

let writeLock: Promise<void> = Promise.resolve();

function loadStoreSync(): PortfolioStore {
  ensureDirectoriesSync();
  if (!fs.existsSync(DB_PATH)) {
    return createEmptyStore();
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PortfolioStore>;
    const empty = createEmptyStore();
    return {
      ...empty,
      ...parsed,
      marksheets: parsed.marksheets || {},
      credentials: {
        certificates: parsed.credentials?.certificates || [],
        achievements: parsed.credentials?.achievements || [],
        workshops: parsed.credentials?.workshops || [],
      },
      contactMessages: Array.isArray(parsed.contactMessages) ? parsed.contactMessages : [],
    };
  } catch {
    return createEmptyStore();
  }
}

let storeCache: PortfolioStore = loadStoreSync();

async function persistStore(next: PortfolioStore): Promise<void> {
  storeCache = next;
  const run = writeLock.then(async () => {
    ensureDirectoriesSync();
    const tempPath = `${DB_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fsp.writeFile(tempPath, JSON.stringify(next, null, 2), 'utf8');
    await fsp.rename(tempPath, DB_PATH);
  });
  writeLock = run.catch(() => undefined);
  await run;
}

function resolveSafeFilePath(relativePath: string): string | null {
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalizedRel.split('/');
  if (parts.length !== 2) return null;
  const [folder, fileName] = parts;
  if (!ALLOWED_FOLDERS.has(folder)) return null;
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(FILES_DIR, folder, fileName);
  const folderBase = path.resolve(FILES_DIR, folder) + path.sep;
  if (!resolved.startsWith(folderBase)) return null;
  return resolved;
}

async function deleteStoredFileIfUnused(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  const resolved = resolveSafeFilePath(filePath);
  if (!resolved) return;
  await fsp.unlink(resolved).catch(() => undefined);
}

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 100);
  return cleaned || `item-${Date.now()}`;
}

function clampStr(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeUrl(value: unknown, maxLen = 1000): string {
  const trimmed = clampStr(value, maxLen);
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeList(items: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => clampStr(item, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function getEnvOwnerPassword(): string {
  return process.env.OWNER_PASSWORD ?? '';
}

function verifyPasswordAgainstEnv(submitted: string, expected: string): boolean {
  const a = crypto.createHmac('sha256', SESSION_SECRET).update(submitted).digest();
  const b = crypto.createHmac('sha256', SESSION_SECRET).update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function hashPasswordScrypt(password: string): OwnerCredential {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
}

function verifyPasswordScrypt(password: string, cred: OwnerCredential): boolean {
  try {
    const derived = crypto.scryptSync(password, cred.salt, 64);
    const stored = Buffer.from(cred.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function issueOwnerToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload: TokenPayload = {
    sub: OWNER_EMAIL,
    jti: crypto.randomUUID(),
    iat: now,
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

const revokedTokens = new Map<string, number>();

function cleanupRevokedTokens(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(jti);
    }
  }
}

function verifyOwnerToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== providedSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TokenPayload;
    if (parsed.sub !== OWNER_EMAIL || !parsed.jti || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() >= parsed.exp) {
      return null;
    }
    if (revokedTokens.has(parsed.jti)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireOwnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Owner verification required to modify portfolio content.' });
    return;
  }
  const payload = verifyOwnerToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Owner session expired or invalid. Please verify again.' });
    return;
  }
  req.ownerSession = payload;
  next();
}

// Simple in-memory rate limiter for password verification attempts
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : '';
  return (first || req.ip || 'local').trim();
}

function checkRateLimit(key: string): { allowed: boolean } {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || now >= entry.resetAt) {
    return { allowed: true };
  }
  return { allowed: entry.count < 12 };
}

function recordFailure(key: string): void {
  const now = Date.now();
  const existing = failedAttempts.get(key);
  if (!existing || now >= existing.resetAt) {
    failedAttempts.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    existing.count += 1;
  }
}

function clearFailures(key: string): void {
  failedAttempts.delete(key);
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const jsonParser = express.json({ limit: '2mb' });
  const binaryUploadParser = express.raw({
    limit: '11mb',
    type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
  });

  // =========================================================================
  // 1. Server-Side Owner Authentication Routes
  // =========================================================================

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envPass = getEnvOwnerPassword();
    const hasClaimed = Boolean(storeCache.ownerCredential);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ownerEmail: OWNER_EMAIL,
      configured: Boolean(envPass || hasClaimed),
      canClaimFirstRun: !envPass && !hasClaimed,
      source: envPass ? 'env' : hasClaimed ? 'claimed' : 'unconfigured',
    });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ valid: false });
      return;
    }
    const payload = verifyOwnerToken(token);
    if (!payload) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({
      valid: true,
      ownerEmail: payload.sub,
      expiresAt: payload.exp,
    });
  });

  app.post('/api/auth/claim', jsonParser, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const envPass = getEnvOwnerPassword();
    if (envPass || storeCache.ownerCredential) {
      res.status(403).json({ error: 'Owner password is already configured.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : OWNER_EMAIL;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (email !== OWNER_EMAIL) {
      res.status(403).json({
        error: 'Unauthorized email address. This admin portal is restricted to the portfolio owner.',
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Owner password must be at least 8 characters long.' });
      return;
    }

    const credential = hashPasswordScrypt(password);
    await persistStore({
      ...storeCache,
      ownerCredential: credential,
    });

    const { token, expiresAt } = issueOwnerToken();
    res.json({
      token,
      expiresAt,
      expiresInMs: SESSION_TTL_MS,
      ownerEmail: OWNER_EMAIL,
    });
  });

  app.post('/api/auth/verify', jsonParser, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientKey = getClientKey(req);
    if (!checkRateLimit(clientKey).allowed) {
      res.status(429).json({
        error: 'Too many verification attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
    if (rawEmail !== null && rawEmail !== OWNER_EMAIL) {
      recordFailure(clientKey);
      res.status(403).json({
        error: 'Unauthorized email address. This admin portal is restricted to the portfolio owner.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter your owner password.' });
      return;
    }

    const envPass = getEnvOwnerPassword();
    const claimed = storeCache.ownerCredential;

    if (!envPass && !claimed) {
      res.status(400).json({
        error: 'Owner password is not configured yet. Please set an initial owner password.',
      });
      return;
    }

    const matched = envPass
      ? verifyPasswordAgainstEnv(password, envPass)
      : claimed
        ? verifyPasswordScrypt(password, claimed)
        : false;

    if (!matched) {
      recordFailure(clientKey);
      res.status(401).json({ error: 'Incorrect owner password' });
      return;
    }

    clearFailures(clientKey);
    const { token, expiresAt } = issueOwnerToken();
    res.json({
      token,
      expiresAt,
      expiresInMs: SESSION_TTL_MS,
      ownerEmail: OWNER_EMAIL,
    });
  });

  app.post(
    '/api/auth/change-password',
    requireOwnerAuth,
    jsonParser,
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const envPass = getEnvOwnerPassword();
      if (envPass) {
        res.status(400).json({
          error:
            'Owner password is controlled by the OWNER_PASSWORD environment variable on the server.',
        });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (storeCache.ownerCredential) {
        if (!currentPassword || !verifyPasswordScrypt(currentPassword, storeCache.ownerCredential)) {
          res.status(401).json({ error: 'Incorrect current owner password' });
          return;
        }
      }

      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }

      const credential = hashPasswordScrypt(newPassword);
      await persistStore({
        ...storeCache,
        ownerCredential: credential,
      });

      if (req.ownerSession) {
        revokedTokens.set(req.ownerSession.jti, req.ownerSession.exp);
      }
      const { token, expiresAt } = issueOwnerToken();
      res.json({
        token,
        expiresAt,
        expiresInMs: SESSION_TTL_MS,
        ownerEmail: OWNER_EMAIL,
      });
    },
  );

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    cleanupRevokedTokens();
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifyOwnerToken(token);
      if (payload) {
        revokedTokens.set(payload.jti, payload.exp);
      }
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // 2. Public Portfolio & Document Endpoints
  // =========================================================================

  app.get('/api/portfolio', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      hasRemoteData: Boolean(storeCache.profile),
      profile: storeCache.profile,
      skills: storeCache.skills,
      codingProfiles: storeCache.codingProfiles,
      projects: storeCache.projects,
      education: storeCache.education,
      semesters: storeCache.semesters,
      highlights: storeCache.highlights,
      resume: storeCache.resume,
      profilePhoto: storeCache.profilePhoto,
      marksheets: storeCache.marksheets,
      credentials: storeCache.credentials,
    });
  });

  app.get('/api/documents/:folder/:fileName', async (req: Request, res: Response) => {
    const folder = String(req.params.folder || '');
    const fileName = String(req.params.fileName || '');
    const resolved = resolveSafeFilePath(`${folder}/${fileName}`);
    if (!resolved) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    try {
      const stat = await fsp.stat(resolved);
      if (!stat.isFile()) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const ext = path.extname(fileName).toLowerCase();
      const contentType =
        ext === '.pdf'
          ? 'application/pdf'
          : ext === '.png'
            ? 'image/png'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/jpeg';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(resolved).pipe(res);
    } catch {
      res.status(404).json({ error: 'Document not found.' });
    }
  });

  app.post('/api/contact', jsonParser, async (req: Request, res: Response) => {
    const name = clampStr(req.body?.name, 120);
    const email = clampStr(req.body?.email, 160);
    const subject = clampStr(req.body?.subject, 160);
    const message = clampStr(req.body?.message, 2000);

    if (!name || !subject || message.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please complete all contact form fields validly.' });
      return;
    }

    const entry: StoredContactMessage = {
      id: sanitizeId(`msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`),
      name,
      email,
      subject,
      message,
      createdAt: new Date().toISOString(),
    };

    await persistStore({
      ...storeCache,
      contactMessages: [entry, ...storeCache.contactMessages].slice(0, 100),
    });

    res.status(201).json({ ok: true, id: entry.id });
  });

  // =========================================================================
  // 3. Owner-Only Portfolio Content & Document Mutations
  // =========================================================================

  app.put(
    '/api/portfolio/profile',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const b = req.body || {};
      const nextProfile: Record<string, unknown> = {
        name: clampStr(b.name, 100),
        role: clampStr(b.role, 120),
        headline: clampStr(b.headline, 200),
        intro: clampStr(b.intro, 800),
        bio: clampStr(b.bio, 2000),
        location: clampStr(b.location, 120),
        email: clampStr(b.email, 160),
        githubUrl: sanitizeUrl(b.githubUrl, 400),
        linkedinUrl: sanitizeUrl(b.linkedinUrl, 400),
        avatarUrl: sanitizeUrl(b.avatarUrl, 1000),
        careerGoals: clampStr(b.careerGoals, 1000),
        availability: clampStr(b.availability, 200),
        technicalInterests: sanitizeList(b.technicalInterests, 12, 80),
        strengths: sanitizeList(b.strengths, 12, 80),
        primaryCtaLabel: clampStr(b.primaryCtaLabel, 60),
        primaryCtaTarget: clampStr(b.primaryCtaTarget, 40) || 'projects',
        secondaryCtaLabel: clampStr(b.secondaryCtaLabel, 60),
        secondaryCtaTarget: clampStr(b.secondaryCtaTarget, 40) || 'resume-download',
        heroCohortLabel: clampStr(b.heroCohortLabel, 80),
        heroHighlightAvailability: clampStr(b.heroHighlightAvailability, 200),
      };

      await persistStore({
        ...storeCache,
        profile: nextProfile,
      });
      res.json({ ok: true, profile: nextProfile });
    },
  );

  app.put(
    '/api/portfolio/skills/:id',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const id = sanitizeId(String(req.params.id || ''));
      const b = req.body || {};
      const nextSkill: Record<string, unknown> = {
        id,
        name: clampStr(b.name, 100),
        category: b.category === 'learning' || b.category === 'soft' ? b.category : 'technical',
        level: clampStr(b.level, 40) || 'Intermediate',
        description: clampStr(b.description, 300),
        order: Math.max(0, Math.min(500, Math.floor(Number(b.order) || 0))),
        isPublic: true,
        subGroup: b.subGroup ? clampStr(b.subGroup, 40) : undefined,
        learningCategory: b.learningCategory ? clampStr(b.learningCategory, 80) : undefined,
        learningStatus: b.learningStatus ? clampStr(b.learningStatus, 40) : undefined,
        icon: b.icon ? clampStr(b.icon, 40) : undefined,
      };

      const existing = Array.isArray(storeCache.skills) ? storeCache.skills : [];
      const found = existing.some((s) => s.id === id);
      const updated = found
        ? existing.map((s) => (s.id === id ? nextSkill : s))
        : [...existing, nextSkill];

      await persistStore({
        ...storeCache,
        skills: updated,
      });
      res.json({ ok: true, skill: nextSkill });
    },
  );

  app.delete(
    '/api/portfolio/skills/:id',
    requireOwnerAuth,
    async (req: Request, res: Response) => {
      const id = sanitizeId(String(req.params.id || ''));
      const existing = Array.isArray(storeCache.skills) ? storeCache.skills : [];
      await persistStore({
        ...storeCache,
        skills: existing.filter((s) => s.id !== id),
      });
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/portfolio/coding-profiles/:id',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const id = sanitizeId(String(req.params.id || ''));
      const b = req.body || {};
      const nextCp: Record<string, unknown> = {
        id,
        platform: clampStr(b.platform, 60),
        username: clampStr(b.username, 100),
        profileUrl: sanitizeUrl(b.profileUrl, 400),
        order: Math.max(0, Math.min(100, Math.floor(Number(b.order) || 0))),
        isPublic: true,
      };

      const existing = Array.isArray(storeCache.codingProfiles) ? storeCache.codingProfiles : [];
      const found = existing.some((c) => c.id === id);
      const updated = found
        ? existing.map((c) => (c.id === id ? nextCp : c))
        : [...existing, nextCp];

      await persistStore({
        ...storeCache,
        codingProfiles: updated,
      });
      res.json({ ok: true, codingProfile: nextCp });
    },
  );

  app.put(
    '/api/portfolio/projects/:id',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const id = sanitizeId(String(req.params.id || ''));
      const b = req.body || {};
      const nextProject: Record<string, unknown> = {
        id,
        title: clampStr(b.title, 120),
        shortDescription: clampStr(b.shortDescription, 500),
        fullDetails: clampStr(b.fullDetails, 3000),
        technologies: sanitizeList(b.technologies, 15, 50),
        status: clampStr(b.status, 60) || 'Active',
        githubUrl: sanitizeUrl(b.githubUrl, 400),
        liveUrl: sanitizeUrl(b.liveUrl, 400),
        imageUrl: sanitizeUrl(b.imageUrl, 1000),
        featured: Boolean(b.featured),
        order: Math.max(0, Math.min(100, Math.floor(Number(b.order) || 0))),
        isPublic: true,
        overview: clampStr(b.overview, 1500),
        problemStatement: clampStr(b.problemStatement, 1500),
        solution: clampStr(b.solution, 1500),
        keyFeatures: sanitizeList(b.keyFeatures, 20, 200),
        roleIntro: clampStr(b.roleIntro, 200),
        roleContributions: sanitizeList(b.roleContributions, 20, 200),
        challengesAndLearning: sanitizeList(b.challengesAndLearning, 20, 200),
        statusDetail: clampStr(b.statusDetail, 1000),
      };

      const existing = Array.isArray(storeCache.projects) ? storeCache.projects : [];
      const found = existing.some((p) => p.id === id);
      const updated = found
        ? existing.map((p) => (p.id === id ? nextProject : p))
        : [...existing, nextProject];

      await persistStore({
        ...storeCache,
        projects: updated,
      });
      res.json({ ok: true, project: nextProject });
    },
  );

  app.delete(
    '/api/portfolio/projects/:id',
    requireOwnerAuth,
    async (req: Request, res: Response) => {
      const id = sanitizeId(String(req.params.id || ''));
      const existing = Array.isArray(storeCache.projects) ? storeCache.projects : [];
      await persistStore({
        ...storeCache,
        projects: existing.filter((p) => p.id !== id),
      });
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/portfolio/education',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const b = req.body || {};
      const nextEdu: Record<string, unknown> = {
        tenthSchoolName: clampStr(b.tenthSchoolName, 200),
        tenthPercentage: clampStr(b.tenthPercentage, 30),
        tenthMarksheetUrl: '',
        tenthMarksheetName: '',
        twelfthSchoolName: clampStr(b.twelfthSchoolName, 200),
        twelfthPercentage: clampStr(b.twelfthPercentage, 30),
        twelfthMarksheetUrl: '',
        twelfthMarksheetName: '',
        collegeName: clampStr(b.collegeName, 200),
        collegeLocation: clampStr(b.collegeLocation, 120) || 'Chennai, Tamil Nadu',
        degree: clampStr(b.degree, 200),
        duration: clampStr(b.duration, 60),
        currentYear: clampStr(b.currentYear, 60),
        currentCgpa: clampStr(b.currentCgpa, 30),
      };

      await persistStore({
        ...storeCache,
        education: nextEdu,
      });
      res.json({ ok: true, education: nextEdu });
    },
  );

  app.put(
    '/api/portfolio/semesters/:semesterNumber',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const semNum = Math.max(1, Math.min(8, Math.floor(Number(req.params.semesterNumber) || 1)));
      const b = req.body || {};
      const id = sanitizeId(b.id || `sem-${semNum}`);
      const nextSem: Record<string, unknown> = {
        id,
        semesterNumber: semNum,
        sgpa: clampStr(b.sgpa, 30),
        marksheetUrl: '',
        marksheetName: '',
        isPublic: true,
      };

      const existing = Array.isArray(storeCache.semesters) ? storeCache.semesters : [];
      const found = existing.some((s) => Number(s.semesterNumber) === semNum);
      const updated = found
        ? existing.map((s) => (Number(s.semesterNumber) === semNum ? nextSem : s))
        : [...existing, nextSem];

      await persistStore({
        ...storeCache,
        semesters: updated,
      });
      res.json({ ok: true, semester: nextSem });
    },
  );

  app.put(
    '/api/portfolio/highlights',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const problemsSolved = clampStr(req.body?.problemsSolved, 60);
      const nextHighlights = {
        problemsSolved,
        updatedAt: new Date().toISOString(),
      };
      await persistStore({
        ...storeCache,
        highlights: nextHighlights,
      });
      res.json({ ok: true, highlights: nextHighlights });
    },
  );

  app.post(
    '/api/portfolio/seed',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const b = req.body || {};
      await persistStore({
        ...storeCache,
        profile: b.profile ?? storeCache.profile,
        skills: Array.isArray(b.skills) ? b.skills : storeCache.skills,
        codingProfiles: Array.isArray(b.codingProfiles)
          ? b.codingProfiles
          : storeCache.codingProfiles,
        projects: Array.isArray(b.projects) ? b.projects : storeCache.projects,
        education: b.education ?? storeCache.education,
        semesters: Array.isArray(b.semesters) ? b.semesters : storeCache.semesters,
      });
      res.json({ ok: true });
    },
  );

  // Binary Document Upload (Owner-only)
  app.post(
    '/api/documents/upload/:folder',
    requireOwnerAuth,
    binaryUploadParser,
    async (req: Request, res: Response) => {
      const folder = String(req.params.folder || '');
      if (!ALLOWED_FOLDERS.has(folder)) {
        res.status(400).json({ error: 'Invalid document folder.' });
        return;
      }

      const contentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!ALLOWED_UPLOAD_MIMES.has(contentType)) {
        res.status(400).json({ error: 'Unsupported document MIME type.' });
        return;
      }

      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'Uploaded file is empty.' });
        return;
      }
      if (body.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: 'Uploaded file exceeds the 10 MB limit.' });
        return;
      }

      const rawHeaderName = String(req.headers['x-file-name'] || 'document');
      let decodedName = rawHeaderName;
      try {
        decodedName = decodeURIComponent(rawHeaderName);
      } catch {
        decodedName = rawHeaderName;
      }
      const displayName = clampStr(path.basename(decodedName), 180) || 'document';
      const safeSlug = displayName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';
      const storedFileName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeSlug}`;
      const relativePath = `${folder}/${storedFileName}`;
      const resolved = resolveSafeFilePath(relativePath);

      if (!resolved) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }

      ensureDirectoriesSync();
      await fsp.writeFile(resolved, body);

      res.json({
        filePath: relativePath,
        fileName: displayName,
        mimeType: contentType,
        sizeBytes: body.length,
        updatedAt: new Date().toISOString(),
      });
    },
  );

  app.put(
    '/api/documents/resume',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const filePath = clampStr(req.body?.filePath, 300);
      if (!resolveSafeFilePath(filePath)) {
        res.status(400).json({ error: 'Invalid resume file path.' });
        return;
      }
      const prevPath = storeCache.resume?.filePath;
      const nextResume: StoredFileMeta = {
        filePath,
        fileName: clampStr(req.body?.fileName, 180) || 'resume.pdf',
        mimeType: 'application/pdf',
        sizeBytes: Math.max(0, Number(req.body?.sizeBytes) || 0),
        updatedAt: new Date().toISOString(),
      };
      await persistStore({ ...storeCache, resume: nextResume });
      if (prevPath && prevPath !== filePath) {
        await deleteStoredFileIfUnused(prevPath);
      }
      res.json({ ok: true, resume: nextResume });
    },
  );

  app.delete('/api/documents/resume', requireOwnerAuth, async (_req: Request, res: Response) => {
    const prevPath = storeCache.resume?.filePath;
    await persistStore({ ...storeCache, resume: null });
    await deleteStoredFileIfUnused(prevPath);
    res.json({ ok: true });
  });

  app.put(
    '/api/documents/profile-photo',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const filePath = clampStr(req.body?.filePath, 300);
      if (!resolveSafeFilePath(filePath)) {
        res.status(400).json({ error: 'Invalid profile photo path.' });
        return;
      }
      const prevPath = storeCache.profilePhoto?.filePath;
      const nextPhoto: StoredPhotoMeta = {
        filePath,
        fileName: clampStr(req.body?.fileName, 180) || 'profile-photo.jpg',
        mimeType: clampStr(req.body?.mimeType, 60) || 'image/jpeg',
        sizeBytes: Math.max(0, Number(req.body?.sizeBytes) || 0),
        deleted: false,
        updatedAt: new Date().toISOString(),
      };
      await persistStore({ ...storeCache, profilePhoto: nextPhoto });
      if (prevPath && prevPath !== filePath) {
        await deleteStoredFileIfUnused(prevPath);
      }
      res.json({ ok: true, profilePhoto: nextPhoto });
    },
  );

  app.delete(
    '/api/documents/profile-photo',
    requireOwnerAuth,
    async (_req: Request, res: Response) => {
      const prevPath = storeCache.profilePhoto?.filePath;
      const deletedPhoto: StoredPhotoMeta = {
        filePath: null,
        fileName: '',
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        deleted: true,
        updatedAt: new Date().toISOString(),
      };
      await persistStore({ ...storeCache, profilePhoto: deletedPhoto });
      await deleteStoredFileIfUnused(prevPath);
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/documents/marksheets/:slotId',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const slotId = String(req.params.slotId || '');
      if (!ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
        res.status(400).json({ error: 'Invalid marksheet slot.' });
        return;
      }
      const filePath = clampStr(req.body?.filePath, 300);
      if (!resolveSafeFilePath(filePath)) {
        res.status(400).json({ error: 'Invalid marksheet file path.' });
        return;
      }

      const prevPath = storeCache.marksheets[slotId]?.filePath;
      const record = {
        slotId,
        filePath,
        fileName: clampStr(req.body?.fileName, 180) || `${slotId}.pdf`,
        mimeType: clampStr(req.body?.mimeType, 60) || 'application/pdf',
        sizeBytes: Math.max(0, Number(req.body?.sizeBytes) || 0),
        updatedAt: new Date().toISOString(),
      };

      await persistStore({
        ...storeCache,
        marksheets: {
          ...storeCache.marksheets,
          [slotId]: record,
        },
      });
      if (prevPath && prevPath !== filePath) {
        await deleteStoredFileIfUnused(prevPath);
      }
      res.json({ ok: true, marksheet: record });
    },
  );

  app.delete(
    '/api/documents/marksheets/:slotId',
    requireOwnerAuth,
    async (req: Request, res: Response) => {
      const slotId = String(req.params.slotId || '');
      if (!ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
        res.status(400).json({ error: 'Invalid marksheet slot.' });
        return;
      }
      const prevPath = storeCache.marksheets[slotId]?.filePath;
      const nextMarksheets = { ...storeCache.marksheets };
      delete nextMarksheets[slotId];
      await persistStore({ ...storeCache, marksheets: nextMarksheets });
      await deleteStoredFileIfUnused(prevPath);
      res.json({ ok: true });
    },
  );

  app.put(
    '/api/portfolio/credentials/:kind/:id',
    requireOwnerAuth,
    jsonParser,
    async (req: Request, res: Response) => {
      const kind = String(req.params.kind || '');
      if (kind !== 'certificate' && kind !== 'achievement' && kind !== 'workshop') {
        res.status(400).json({ error: 'Invalid credential kind.' });
        return;
      }
      const id = sanitizeId(String(req.params.id || ''));
      const b = req.body || {};
      const now = new Date().toISOString();

      const bucketKey =
        kind === 'certificate'
          ? 'certificates'
          : kind === 'achievement'
            ? 'achievements'
            : 'workshops';
      const currentList = storeCache.credentials[bucketKey];
      const existing = currentList.find((item) => item.id === id);

      let nextFilePath: string | undefined = existing?.filePath;
      let nextFileName: string | undefined = existing?.fileName;
      let nextMimeType: string | undefined = existing?.mimeType;
      let nextSizeBytes: number | undefined = existing?.sizeBytes;

      if (b.removeFile === true) {
        nextFilePath = undefined;
        nextFileName = undefined;
        nextMimeType = undefined;
        nextSizeBytes = undefined;
      } else if (typeof b.filePath === 'string' && b.filePath.trim()) {
        if (!resolveSafeFilePath(b.filePath.trim())) {
          res.status(400).json({ error: 'Invalid credential file path.' });
          return;
        }
        nextFilePath = b.filePath.trim();
        nextFileName = clampStr(b.fileName, 180) || existing?.fileName;
        nextMimeType = clampStr(b.mimeType, 60) || existing?.mimeType;
        nextSizeBytes = Math.max(0, Number(b.sizeBytes) || 0);
      }

      const nextItem: StoredCredentialItem = {
        id,
        kind,
        title: clampStr(b.title, 160),
        organization: clampStr(b.organization, 160),
        dateLabel: clampStr(b.dateLabel, 80),
        entryType: b.entryType ? clampStr(b.entryType, 40) : undefined,
        result: clampStr(b.result, 120),
        description: clampStr(b.description, 800),
        skills: sanitizeList(b.skills, 20, 60),
        credentialId: clampStr(b.credentialId, 120),
        credentialUrl: sanitizeUrl(b.credentialUrl, 400),
        ...(nextFilePath
          ? {
              filePath: nextFilePath,
              fileName: nextFileName,
              mimeType: nextMimeType,
              sizeBytes: nextSizeBytes,
            }
          : {}),
        isPublic: true,
        createdAt: existing?.createdAt || clampStr(b.createdAt, 40) || now,
        updatedAt: now,
      };

      const nextList = existing
        ? currentList.map((item) => (item.id === id ? nextItem : item))
        : [nextItem, ...currentList];

      await persistStore({
        ...storeCache,
        credentials: {
          ...storeCache.credentials,
          [bucketKey]: nextList,
        },
      });

      if (existing?.filePath && existing.filePath !== nextFilePath) {
        await deleteStoredFileIfUnused(existing.filePath);
      }

      res.json({ ok: true, item: nextItem });
    },
  );

  app.delete(
    '/api/portfolio/credentials/:kind/:id',
    requireOwnerAuth,
    async (req: Request, res: Response) => {
      const kind = String(req.params.kind || '');
      if (kind !== 'certificate' && kind !== 'achievement' && kind !== 'workshop') {
        res.status(400).json({ error: 'Invalid credential kind.' });
        return;
      }
      const id = sanitizeId(String(req.params.id || ''));
      const bucketKey =
        kind === 'certificate'
          ? 'certificates'
          : kind === 'achievement'
            ? 'achievements'
            : 'workshops';
      const currentList = storeCache.credentials[bucketKey];
      const existing = currentList.find((item) => item.id === id);

      await persistStore({
        ...storeCache,
        credentials: {
          ...storeCache.credentials,
          [bucketKey]: currentList.filter((item) => item.id !== id),
        },
      });
      await deleteStoredFileIfUnused(existing?.filePath);
      res.json({ ok: true });
    },
  );

  app.get('/api/contact', requireOwnerAuth, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages: storeCache.contactMessages });
  });

  app.delete('/api/contact/:id', requireOwnerAuth, async (req: Request, res: Response) => {
    const id = sanitizeId(String(req.params.id || ''));
    await persistStore({
      ...storeCache,
      contactMessages: storeCache.contactMessages.filter((m) => m.id !== id),
    });
    res.json({ ok: true });
  });

  // =========================================================================
  // 4. Vite Dev Middleware / Production SPA Static Serving
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portfolio server running on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
