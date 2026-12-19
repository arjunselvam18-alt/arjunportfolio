import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  type AuthenticatedRequest,
  checkAuthRateLimit,
  claimOwnerCredentialOnce,
  clearAuthFailures,
  extractBearerToken,
  getClaimedOwnerCredential,
  getClientKey,
  getEnvOwnerPassword,
  getOptionalOwnerSession,
  hashPasswordScrypt,
  isClaimSetupTokenRequired,
  isSessionSecretConfigured,
  issueOwnerToken,
  OWNER_EMAIL,
  recordAuthFailure,
  requireOwnerAuth,
  revokeTokenJti,
  SESSION_TTL_MS,
  updateClaimedOwnerCredential,
  verifyClaimSetupToken,
  verifyOwnerTokenAsync,
  verifyPasswordAgainstEnv,
  verifyPasswordScrypt,
} from './auth.js';
import {
  getPrivateBlobStream,
  handleOwnerBlobUploadRequest,
  isBlobConfigured,
  isPrivateBlobConfigured,
  isPublicBlobConfigured,
} from './blob.js';
import { isDatabaseConfigured } from './db.js';
import {
  ALLOWED_FOLDERS,
  clampStr,
  ensureLocalDirectoriesSync,
  isMimeAllowedForFolder,
  isVercelRuntime,
  MAX_UPLOAD_BYTES,
  resolveSafeFilePath,
} from './localStore.js';
import {
  createContactMessage,
  deleteContactMessageById,
  deleteCredentialItem,
  deleteMarksheetMeta,
  deleteProjectById,
  deleteResumeMeta,
  deleteSkillById,
  getPortfolioSnapshot,
  listContactMessages,
  lookupDocumentAccess,
  markProfilePhotoDeletedMeta,
  reorderCodingProfiles,
  reorderCredentials,
  reorderProjects,
  reorderSkills,
  saveMarksheetMeta,
  saveProfilePhotoMeta,
  saveResumeMeta,
  seedPortfolioDefaults,
  updateMarksheetVisibility,
  updateResumeVisibility,
  upsertCodingProfile,
  upsertCredentialItem,
  upsertEducation,
  upsertHighlights,
  upsertPortfolioProfile,
  upsertProject,
  upsertSemester,
  upsertSkill,
} from './portfolioRepo.js';

function asyncRoute(
  handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function isUndefinedTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === '42P01') return true;
  const msg = String((err as { message?: string }).message || '');
  return /relation\s+"[^"]+"\s+does not exist/i.test(msg);
}

export function createApiApp(existingApp?: Express): Express {
  const app = existingApp ?? express();
  app.set('trust proxy', 1);

  const jsonParser = express.json({ limit: '2mb' });
  const binaryUploadParser = express.raw({
    limit: '11mb',
    type: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/octet-stream',
    ],
  });

  // Guard Vercel runtime if DATABASE_URL wasn't provisioned
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    if (isVercelRuntime() && !isDatabaseConfigured()) {
      res.status(503).json({
        error: 'Server database is not configured (DATABASE_URL missing).',
      });
      return;
    }
    next();
  });

  // =========================================================================
  // 1. Server-Side Owner Authentication Routes
  // =========================================================================

  app.get(
    '/api/auth/status',
    asyncRoute(async (_req: Request, res: Response) => {
      const claimed = await getClaimedOwnerCredential();
      const envPass = getEnvOwnerPassword();
      const hasClaimed = Boolean(claimed);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ownerEmail: OWNER_EMAIL,
        configured: Boolean(hasClaimed || envPass),
        canClaimFirstRun: !hasClaimed && !envPass,
        claimTokenRequired: isClaimSetupTokenRequired(),
        sessionSecretConfigured: isSessionSecretConfigured(),
        source: hasClaimed ? 'claimed' : envPass ? 'env' : 'unconfigured',
        storageMode: isBlobConfigured() ? 'blob' : 'local',
        publicBlobConfigured: isPublicBlobConfigured(),
        privateBlobConfigured: isPrivateBlobConfigured(),
      });
    }),
  );

  app.get(
    '/api/auth/session',
    asyncRoute(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ valid: false });
        return;
      }
      const payload = await verifyOwnerTokenAsync(token);
      if (!payload) {
        res.status(401).json({ valid: false });
        return;
      }
      res.json({
        valid: true,
        ownerEmail: payload.sub,
        expiresAt: payload.exp,
      });
    }),
  );

  app.post(
    '/api/auth/claim',
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!isSessionSecretConfigured()) {
        res.status(503).json({ error: 'Server session signing is not configured.' });
        return;
      }

      const clientKey = getClientKey(req);
      if (!(await checkAuthRateLimit(clientKey)).allowed) {
        res.status(429).json({
          error: 'Too many authentication attempts. Please wait a few minutes and try again.',
        });
        return;
      }

      const envPass = getEnvOwnerPassword();
      const existingClaimed = await getClaimedOwnerCredential();
      if (envPass || existingClaimed) {
        res.status(403).json({ error: 'Owner password is already configured.' });
        return;
      }

      if (isClaimSetupTokenRequired()) {
        const headerToken = req.headers['x-claim-setup-token'];
        const submittedSetupToken =
          typeof req.body?.setupToken === 'string'
            ? req.body.setupToken
            : typeof headerToken === 'string'
              ? headerToken
              : '';
        if (!verifyClaimSetupToken(submittedSetupToken)) {
          await recordAuthFailure(clientKey);
          res.status(403).json({ error: 'Invalid or missing setup authorization token.' });
          return;
        }
      }

      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : OWNER_EMAIL;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (email !== OWNER_EMAIL) {
        await recordAuthFailure(clientKey);
        res.status(403).json({
          error:
            'Unauthorized email address. This admin portal is restricted to the portfolio owner.',
        });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Owner password must be at least 8 characters long.' });
        return;
      }

      const credential = hashPasswordScrypt(password);
      const claimedNow = await claimOwnerCredentialOnce(credential);
      if (!claimedNow) {
        res.status(403).json({ error: 'Owner password is already configured.' });
        return;
      }

      await clearAuthFailures(clientKey);
      const { token, expiresAt } = issueOwnerToken();
      res.json({
        token,
        expiresAt,
        expiresInMs: SESSION_TTL_MS,
        ownerEmail: OWNER_EMAIL,
      });
    }),
  );

  app.post(
    ['/api/auth/verify', '/api/auth/login'],
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!isSessionSecretConfigured()) {
        res.status(503).json({ error: 'Server session signing is not configured.' });
        return;
      }

      const clientKey = getClientKey(req);
      if (!(await checkAuthRateLimit(clientKey)).allowed) {
        res.status(429).json({
          error: 'Too many verification attempts. Please wait a few minutes and try again.',
        });
        return;
      }

      const rawEmail =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
      if (rawEmail !== null && rawEmail !== OWNER_EMAIL) {
        await recordAuthFailure(clientKey);
        res.status(403).json({
          error:
            'Unauthorized email address. This admin portal is restricted to the portfolio owner.',
        });
        return;
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        res.status(400).json({ error: 'Please enter your owner password.' });
        return;
      }

      const claimed = await getClaimedOwnerCredential();
      const envPass = getEnvOwnerPassword();

      if (!claimed && !envPass) {
        res.status(400).json({
          error: 'Owner password is not configured yet. Please set an initial owner password.',
        });
        return;
      }

      const matched = claimed
        ? verifyPasswordScrypt(password, claimed)
        : verifyPasswordAgainstEnv(password, envPass);

      if (!matched) {
        await recordAuthFailure(clientKey);
        res.status(401).json({ error: 'Incorrect owner password' });
        return;
      }

      await clearAuthFailures(clientKey);
      const { token, expiresAt } = issueOwnerToken();
      res.json({
        token,
        expiresAt,
        expiresInMs: SESSION_TTL_MS,
        ownerEmail: OWNER_EMAIL,
      });
    }),
  );

  app.post(
    '/api/auth/change-password',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const existingClaimed = await getClaimedOwnerCredential();
      const envPass = getEnvOwnerPassword();
      if (!existingClaimed && envPass) {
        res.status(400).json({
          error:
            'Owner password is controlled by the OWNER_PASSWORD environment variable on the server.',
        });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (existingClaimed) {
        if (!currentPassword || !verifyPasswordScrypt(currentPassword, existingClaimed)) {
          res.status(401).json({ error: 'Incorrect current owner password' });
          return;
        }
      }

      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }

      const credential = hashPasswordScrypt(newPassword);
      await updateClaimedOwnerCredential(credential);

      if (req.ownerSession) {
        await revokeTokenJti(req.ownerSession.jti, req.ownerSession.exp);
      }
      const { token, expiresAt } = issueOwnerToken();
      res.json({
        token,
        expiresAt,
        expiresInMs: SESSION_TTL_MS,
        ownerEmail: OWNER_EMAIL,
      });
    }),
  );

  app.post(
    '/api/auth/logout',
    asyncRoute(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const token = extractBearerToken(req);
      if (token) {
        const payload = await verifyOwnerTokenAsync(token);
        if (payload) {
          await revokeTokenJti(payload.jti, payload.exp);
        }
      }
      res.json({ ok: true });
    }),
  );

  // =========================================================================
  // 2. Public & Owner-Scoped Portfolio & Document Endpoints
  // =========================================================================

  app.get(
    '/api/portfolio',
    asyncRoute(async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const ownerSession = await getOptionalOwnerSession(req);
      const snapshot = await getPortfolioSnapshot(Boolean(ownerSession));
      res.json(snapshot);
    }),
  );

  app.get(
    '/api/documents/:folder/:fileName',
    asyncRoute(async (req: Request, res: Response) => {
      const folder = String(req.params.folder || '');
      const fileName = String(req.params.fileName || '');
      const relativePath = `${folder}/${fileName}`;
      const resolved = resolveSafeFilePath(relativePath);
      if (!resolved) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const ownerSession = await getOptionalOwnerSession(req);
      if (folder === 'marksheets' && !ownerSession) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(401).json({ error: 'Owner verification required to access marksheets.' });
        return;
      }

      const access = await lookupDocumentAccess(relativePath, Boolean(ownerSession));
      if (!access.allowed) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(401).json({ error: 'Owner verification required to access this document.' });
        return;
      }

      if (access.blobUrl) {
        const shouldStreamPrivate =
          folder === 'marksheets' ||
          access.blobAccess === 'private' ||
          access.isPublic !== true;

        if (shouldStreamPrivate) {
          try {
            const privateResp = await getPrivateBlobStream(access.blobUrl);
            if (!privateResp || privateResp.statusCode !== 200 || !privateResp.stream) {
              res.status(404).json({ error: 'Document not found.' });
              return;
            }

            const safeDispositionName = path
              .basename(fileName)
              .replace(/["\\\r\n]/g, '_');

            res.setHeader(
              'Content-Type',
              privateResp.blob.contentType || 'application/octet-stream',
            );
            if (typeof privateResp.blob.size === 'number' && privateResp.blob.size > 0) {
              res.setHeader('Content-Length', String(privateResp.blob.size));
            }
            res.setHeader('Content-Disposition', `inline; filename="${safeDispositionName}"`);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Cache-Control', 'private, no-store');

            const nodeStream = Readable.fromWeb(
              privateResp.stream as unknown as NodeWebReadableStream<Uint8Array>,
            );
            nodeStream.on('error', () => {
              if (!res.headersSent) {
                res.status(502).json({ error: 'Failed to stream private document.' });
              } else {
                res.end();
              }
            });
            nodeStream.pipe(res);
            return;
          } catch {
            res.status(404).json({ error: 'Private document unavailable.' });
            return;
          }
        }

        res.setHeader('Cache-Control', 'no-store');
        res.redirect(302, access.blobUrl);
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
        res.setHeader('Cache-Control', access.isPublic ? 'no-store' : 'private, no-store');
        fs.createReadStream(resolved).pipe(res);
      } catch {
        res.status(404).json({ error: 'Document not found.' });
      }
    }),
  );

  app.post(
    '/api/contact',
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await createContactMessage(req.body || {});
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, id: result.id });
    }),
  );

  // =========================================================================
  // 3. Owner-Only Portfolio Content & Document Mutations
  // =========================================================================

  app.put(
    '/api/portfolio/profile',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const profile = await upsertPortfolioProfile(req.body || {});
      res.json({ ok: true, profile });
    }),
  );

  app.put(
    '/api/portfolio/skills/reorder',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await reorderSkills(req.body?.items);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, updated: result.updated });
    }),
  );

  app.put(
    '/api/portfolio/skills/:id',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const skill = await upsertSkill(String(req.params.id || ''), req.body || {});
      res.json({ ok: true, skill });
    }),
  );

  app.delete(
    '/api/portfolio/skills/:id',
    requireOwnerAuth,
    asyncRoute(async (req: Request, res: Response) => {
      await deleteSkillById(String(req.params.id || ''));
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/portfolio/coding-profiles/reorder',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await reorderCodingProfiles(req.body?.items);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, updated: result.updated });
    }),
  );

  app.put(
    '/api/portfolio/coding-profiles/:id',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const codingProfile = await upsertCodingProfile(
        String(req.params.id || ''),
        req.body || {},
      );
      res.json({ ok: true, codingProfile });
    }),
  );

  app.put(
    '/api/portfolio/projects/reorder',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await reorderProjects(req.body?.items);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, updated: result.updated });
    }),
  );

  app.put(
    '/api/portfolio/projects/:id',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const project = await upsertProject(String(req.params.id || ''), req.body || {});
      res.json({ ok: true, project });
    }),
  );

  app.delete(
    '/api/portfolio/projects/:id',
    requireOwnerAuth,
    asyncRoute(async (req: Request, res: Response) => {
      await deleteProjectById(String(req.params.id || ''));
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/portfolio/education',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const education = await upsertEducation(req.body || {});
      res.json({ ok: true, education });
    }),
  );

  app.put(
    '/api/portfolio/semesters/:semesterNumber',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const semester = await upsertSemester(req.params.semesterNumber, req.body || {});
      res.json({ ok: true, semester });
    }),
  );

  app.put(
    '/api/portfolio/highlights',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const highlights = await upsertHighlights(req.body?.problemsSolved);
      res.json({ ok: true, highlights });
    }),
  );

  app.post(
    '/api/portfolio/seed',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await seedPortfolioDefaults(req.body || {}, {
        forceMissingOnly: req.body?.forceMissingOnly === true,
      });
      res.json({ ok: true, ...result });
    }),
  );

  // Vercel Blob direct-to-blob client token exchange route (handles > 4.5 MB uploads up to 10 MB)
  app.post(
    '/api/documents/blob-upload',
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      await handleOwnerBlobUploadRequest(req, res);
    }),
  );

  // Local binary document upload fallback (local dev when Blob tokens are not configured)
  app.post(
    '/api/documents/upload/:folder',
    requireOwnerAuth,
    binaryUploadParser,
    asyncRoute(async (req: Request, res: Response) => {
      if (isVercelRuntime()) {
        res.status(400).json({
          error: 'Direct binary upload to serverless function is disabled. Use /api/documents/blob-upload.',
        });
        return;
      }

      const folder = String(req.params.folder || '');
      if (!ALLOWED_FOLDERS.has(folder)) {
        res.status(400).json({ error: 'Invalid document folder.' });
        return;
      }

      const contentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!isMimeAllowedForFolder(folder, contentType)) {
        res.status(400).json({ error: 'Unsupported document MIME type for this category.' });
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

      ensureLocalDirectoriesSync();
      await fsp.writeFile(resolved, body);

      res.json({
        filePath: relativePath,
        fileName: displayName,
        mimeType: contentType,
        sizeBytes: body.length,
        updatedAt: new Date().toISOString(),
      });
    }),
  );

  app.put(
    '/api/documents/resume',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const saved = await saveResumeMeta(req.body || {});
      if ('error' in saved) {
        res.status(400).json({ error: saved.error });
        return;
      }
      res.json({ ok: true, resume: saved });
    }),
  );

  app.patch(
    '/api/documents/resume/visibility',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await updateResumeVisibility(Boolean(req.body?.isPublic));
      if (result.error) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json(result);
    }),
  );

  app.delete(
    '/api/documents/resume',
    requireOwnerAuth,
    asyncRoute(async (_req: Request, res: Response) => {
      await deleteResumeMeta();
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/documents/profile-photo',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const saved = await saveProfilePhotoMeta(req.body || {});
      if ('error' in saved) {
        res.status(400).json({ error: saved.error });
        return;
      }
      res.json({ ok: true, profilePhoto: saved });
    }),
  );

  app.delete(
    '/api/documents/profile-photo',
    requireOwnerAuth,
    asyncRoute(async (_req: Request, res: Response) => {
      await markProfilePhotoDeletedMeta();
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/documents/marksheets/:slotId',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const saved = await saveMarksheetMeta(String(req.params.slotId || ''), req.body || {});
      if ('error' in saved) {
        res.status(400).json({ error: saved.error });
        return;
      }
      res.json({ ok: true, marksheet: saved });
    }),
  );

  app.patch(
    '/api/documents/marksheets/:slotId/visibility',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await updateMarksheetVisibility(
        String(req.params.slotId || ''),
        Boolean(req.body?.isPublic),
      );
      if (result.error) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/documents/marksheets/:slotId',
    requireOwnerAuth,
    asyncRoute(async (req: Request, res: Response) => {
      const result = await deleteMarksheetMeta(String(req.params.slotId || ''));
      if (result.error) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.put(
    '/api/portfolio/credentials/:kind/reorder',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const kind = String(req.params.kind || '');
      if (kind !== 'certificate' && kind !== 'achievement' && kind !== 'workshop') {
        res.status(400).json({ error: 'Invalid credential kind.' });
        return;
      }
      const result = await reorderCredentials(kind, req.body?.orderedIds);
      if ('error' in result) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, updated: result.updated });
    }),
  );

  app.put(
    '/api/portfolio/credentials/:kind/:id',
    requireOwnerAuth,
    jsonParser,
    asyncRoute(async (req: Request, res: Response) => {
      const kind = String(req.params.kind || '');
      if (kind !== 'certificate' && kind !== 'achievement' && kind !== 'workshop') {
        res.status(400).json({ error: 'Invalid credential kind.' });
        return;
      }
      const saved = await upsertCredentialItem(kind, String(req.params.id || ''), req.body || {});
      if ('error' in saved) {
        res.status(400).json({ error: saved.error });
        return;
      }
      res.json({ ok: true, item: saved });
    }),
  );

  app.delete(
    '/api/portfolio/credentials/:kind/:id',
    requireOwnerAuth,
    asyncRoute(async (req: Request, res: Response) => {
      const kind = String(req.params.kind || '');
      if (kind !== 'certificate' && kind !== 'achievement' && kind !== 'workshop') {
        res.status(400).json({ error: 'Invalid credential kind.' });
        return;
      }
      await deleteCredentialItem(kind, String(req.params.id || ''));
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/contact',
    requireOwnerAuth,
    asyncRoute(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const messages = await listContactMessages();
      res.json({ messages });
    }),
  );

  app.delete(
    '/api/contact/:id',
    requireOwnerAuth,
    asyncRoute(async (req: Request, res: Response) => {
      await deleteContactMessageById(String(req.params.id || ''));
      res.json({ ok: true });
    }),
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (isUndefinedTableError(err)) {
      res.status(503).json({
        error:
          'Database schema is not initialized yet. Apply lib/server/schema.sql to Neon PostgreSQL first.',
      });
      return;
    }

    const isProd = isVercelRuntime() || process.env.NODE_ENV === 'production';
    if (isProd) {
      console.error('[api] unhandled error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error.';
    res.status(500).json({ error: message });
  });

  return app;
}
