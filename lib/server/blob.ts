import { del, get, head, put } from '@vercel/blob';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import type { Request, Response } from 'express';
import { getOptionalOwnerSession } from './auth.js';
import {
  ALLOWED_FOLDERS,
  type BlobAccessMode,
  FOLDER_ALLOWED_MIMES,
  isMimeAllowedForFolder,
  isValidStoredRelativePath,
  MAX_UPLOAD_BYTES,
} from './localStore.js';

function normalizeStoreId(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  return trimmed.startsWith('store_') ? trimmed.slice('store_'.length) : trimmed;
}

function extractStoreIdFromToken(token: string): string {
  const parts = token.trim().split('_');
  if (parts.length < 4) return '';
  return normalizeStoreId(parts[3] || '');
}

export function getPublicBlobToken(): string {
  return (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
}

export function getPrivateBlobToken(): string {
  return (process.env.PRIVATE_BLOB_READ_WRITE_TOKEN || '').trim();
}

export function isPublicBlobConfigured(): boolean {
  return Boolean(getPublicBlobToken());
}

export function isPrivateBlobConfigured(): boolean {
  return Boolean(getPrivateBlobToken());
}

export function isBlobConfigured(): boolean {
  return isPublicBlobConfigured() || isPrivateBlobConfigured();
}

export function getBlobTokenForAccess(access: BlobAccessMode): string {
  return access === 'private' ? getPrivateBlobToken() : getPublicBlobToken();
}

export function getExpectedStoreId(access: BlobAccessMode): string {
  const configured =
    access === 'private'
      ? (process.env.PRIVATE_BLOB_STORE_ID || '').trim()
      : (process.env.BLOB_STORE_ID || '').trim();
  if (configured) {
    return normalizeStoreId(configured);
  }
  const token = getBlobTokenForAccess(access);
  return token ? extractStoreIdFromToken(token) : '';
}

/**
 * Policy: Marksheets MUST always reside in the private Blob store regardless of any caller input.
 * Other folders use public store only when explicitly approved as public (`isPublic === true`).
 */
export function resolveTargetBlobAccess(folder: string, requestedIsPublic: boolean): BlobAccessMode {
  if (folder === 'marksheets') {
    return 'private';
  }
  return requestedIsPublic ? 'public' : 'private';
}

export function inferBlobAccessFromUrl(rawUrl: unknown): BlobAccessMode | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith('.private.blob.vercel-storage.com')) return 'private';
    if (host.endsWith('.public.blob.vercel-storage.com')) return 'public';
    if (host.endsWith('.blob.vercel-storage.com')) {
      const storeLabel = host.split('.')[0] || '';
      const privateId = getExpectedStoreId('private');
      if (privateId && storeLabel === privateId) return 'private';
      return 'public';
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidVercelBlobUrl(rawUrl: unknown): boolean {
  return inferBlobAccessFromUrl(rawUrl) !== null;
}

export function isValidVercelBlobUrlForAccess(
  rawUrl: unknown,
  expectedAccess: BlobAccessMode,
): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();

    if (expectedAccess === 'private') {
      if (!host.endsWith('.private.blob.vercel-storage.com')) return false;
    } else if (
      !host.endsWith('.public.blob.vercel-storage.com') &&
      !host.endsWith('.blob.vercel-storage.com')
    ) {
      return false;
    }

    const expectedStoreId = getExpectedStoreId(expectedAccess);
    if (expectedStoreId) {
      const hostStoreId = host.split('.')[0] || '';
      if (hostStoreId !== expectedStoreId) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export interface VerifiedBlobMetadata {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
  blobAccess: BlobAccessMode;
}

/**
 * Verifies an uploaded Blob object server-side via @vercel/blob `head()` before saving metadata to Neon.
 * Checks store ownership, public/private access host, folder prefix, MIME type, and file size.
 */
export async function verifyUploadedBlob(params: {
  blobUrl: string;
  expectedFolder: string;
  expectedAccess: BlobAccessMode;
  expectedFilePath?: string;
}): Promise<VerifiedBlobMetadata | { error: string }> {
  const { blobUrl, expectedFolder, expectedAccess, expectedFilePath } = params;
  const token = getBlobTokenForAccess(expectedAccess);

  if (!token) {
    return {
      error:
        expectedAccess === 'private'
          ? 'Private Blob storage is not configured on the server.'
          : 'Public Blob storage is not configured on the server.',
    };
  }

  if (!isValidVercelBlobUrlForAccess(blobUrl, expectedAccess)) {
    return {
      error:
        expectedAccess === 'private'
          ? 'Document URL does not belong to the authorized private Blob store.'
          : 'Document URL does not belong to the authorized public Blob store.',
    };
  }

  try {
    const meta = await head(blobUrl, { token });
    if (!isValidVercelBlobUrlForAccess(meta.url, expectedAccess)) {
      return { error: 'Verified Blob URL store mismatch.' };
    }

    const normalizedPath = String(meta.pathname || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      !isValidStoredRelativePath(normalizedPath) ||
      !normalizedPath.startsWith(`${expectedFolder}/`)
    ) {
      return { error: 'Uploaded Blob pathname does not match the target folder.' };
    }

    if (expectedFilePath) {
      const cleanExpected = expectedFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (cleanExpected && cleanExpected !== normalizedPath) {
        return { error: 'Uploaded Blob pathname mismatch.' };
      }
    }

    const mimeType = String(meta.contentType || '').split(';')[0].trim().toLowerCase();
    if (!isMimeAllowedForFolder(expectedFolder, mimeType)) {
      return { error: 'Uploaded Blob MIME type is not allowed for this document category.' };
    }

    const size = Number(meta.size || 0);
    if (!Number.isFinite(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
      return { error: 'Uploaded Blob exceeds the 10 MB size limit or is empty.' };
    }

    return {
      url: meta.url,
      pathname: normalizedPath,
      contentType: mimeType,
      size,
      blobAccess: expectedAccess,
    };
  } catch {
    return { error: 'Unable to verify uploaded document in Vercel Blob storage.' };
  }
}

export async function getPrivateBlobStream(blobUrl: string) {
  const token = getPrivateBlobToken();
  if (!token) {
    throw new Error('Private Blob storage is not configured on the server.');
  }
  if (!isValidVercelBlobUrlForAccess(blobUrl, 'private')) {
    throw new Error('Unauthorized private Blob URL.');
  }
  return get(blobUrl, {
    access: 'private',
    token,
    useCache: false,
  });
}

export async function uploadBufferToBlobStore(params: {
  filePath: string;
  buffer: Buffer;
  contentType: string;
  access: BlobAccessMode;
}): Promise<{ url: string; pathname: string; contentType: string; size: number }> {
  const token = getBlobTokenForAccess(params.access);
  if (!token) {
    throw new Error(
      params.access === 'private'
        ? 'Private Blob storage is not configured on the server.'
        : 'Public Blob storage is not configured on the server.',
    );
  }
  const normalizedPath = params.filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const result = await put(normalizedPath, params.buffer, {
    access: params.access,
    token,
    contentType: params.contentType,
    addRandomSuffix: true,
  });
  return {
    url: result.url,
    pathname: result.pathname,
    contentType: params.contentType,
    size: params.buffer.length,
  };
}

/**
 * Safely moves a Blob object between public and private stores when document visibility changes.
 * Marksheets are blocked from ever moving to the public store.
 */
export async function moveBlobBetweenStores(params: {
  blobUrl: string;
  currentAccess: BlobAccessMode;
  targetAccess: BlobAccessMode;
  folder: string;
  fileName: string;
  mimeType: string;
}): Promise<{ blobUrl: string; filePath: string; blobAccess: BlobAccessMode }> {
  const { blobUrl, currentAccess, targetAccess, folder, fileName, mimeType } = params;

  if (folder === 'marksheets' && targetAccess === 'public') {
    throw new Error('Marksheets must always remain in private storage.');
  }

  if (currentAccess === targetAccess) {
    const verified = await verifyUploadedBlob({
      blobUrl,
      expectedFolder: folder,
      expectedAccess: currentAccess,
    });
    if ('error' in verified) {
      throw new Error(verified.error);
    }
    return {
      blobUrl: verified.url,
      filePath: verified.pathname,
      blobAccess: currentAccess,
    };
  }

  const destToken = getBlobTokenForAccess(targetAccess);
  const srcToken = getBlobTokenForAccess(currentAccess);
  if (!destToken || !srcToken) {
    throw new Error('Both public and private Vercel Blob tokens are required to change store visibility.');
  }

  let buffer: Buffer;
  let resolvedMime = mimeType;

  if (currentAccess === 'private') {
    const fetched = await getPrivateBlobStream(blobUrl);
    if (!fetched || fetched.statusCode !== 200 || !fetched.stream) {
      throw new Error('Private document could not be retrieved from private storage.');
    }
    const ab = await new Response(fetched.stream).arrayBuffer();
    buffer = Buffer.from(ab);
    resolvedMime = fetched.blob.contentType || mimeType;
  } else {
    if (!isValidVercelBlobUrlForAccess(blobUrl, 'public')) {
      throw new Error('Invalid source public Blob URL.');
    }
    const resp = await fetch(blobUrl, { cache: 'no-store' });
    if (!resp.ok) {
      throw new Error('Source public document could not be fetched for migration.');
    }
    const ab = await resp.arrayBuffer();
    buffer = Buffer.from(ab);
    resolvedMime = (resp.headers.get('content-type') || mimeType).split(';')[0].trim();
  }

  const safeSlug = fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';
  const targetPath = `${folder}/${safeSlug}`;
  const uploaded = await uploadBufferToBlobStore({
    filePath: targetPath,
    buffer,
    contentType: resolvedMime,
    access: targetAccess,
  });

  return {
    blobUrl: uploaded.url,
    filePath: uploaded.pathname,
    blobAccess: targetAccess,
  };
}

export async function deleteBlobUrlIfUnused(
  blobUrl: string | null | undefined,
  explicitAccess?: BlobAccessMode,
): Promise<void> {
  if (!blobUrl) return;
  const inferred = explicitAccess ?? inferBlobAccessFromUrl(blobUrl);
  if (!inferred) return;
  const token = getBlobTokenForAccess(inferred);
  if (!token) return;
  if (!isValidVercelBlobUrlForAccess(blobUrl, inferred)) return;

  try {
    await del(blobUrl, { token });
  } catch {
    // Best-effort cleanup so already-deleted blobs never break metadata updates
  }
}

class BlobUploadAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function handleOwnerBlobUploadRequest(req: Request, res: Response): Promise<void> {
  const session = await getOptionalOwnerSession(req);
  if (!session) {
    res.status(401).json({ error: 'Owner verification required to upload portfolio documents.' });
    return;
  }

  const body = req.body as HandleUploadBody | undefined;
  if (!body || typeof body !== 'object' || body.type !== 'blob.generate-client-token') {
    res.status(400).json({ error: 'Invalid upload token request payload.' });
    return;
  }

  const rawPath = String(body.payload?.pathname || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const [folder, ...rest] = rawPath.split('/');
  if (!ALLOWED_FOLDERS.has(folder) || rest.length === 0 || rawPath.includes('..')) {
    res.status(400).json({ error: 'Invalid document upload folder or filename.' });
    return;
  }

  let requestedAccess: BlobAccessMode = folder === 'marksheets' ? 'private' : 'public';
  let requestedMime = '';

  if (body.payload?.clientPayload) {
    try {
      const parsed = JSON.parse(body.payload.clientPayload) as {
        folder?: string;
        mimeType?: string;
        access?: string;
        isPublic?: boolean;
      };
      if (parsed.folder && parsed.folder !== folder) {
        res.status(400).json({ error: 'Upload folder mismatch.' });
        return;
      }
      if (parsed.mimeType) {
        requestedMime = String(parsed.mimeType).split(';')[0].trim().toLowerCase();
      }
      if (folder === 'marksheets') {
        requestedAccess = 'private';
      } else if (parsed.access === 'private' || parsed.isPublic === false) {
        requestedAccess = 'private';
      } else if (parsed.access === 'public' || parsed.isPublic === true) {
        requestedAccess = 'public';
      }
    } catch {
      res.status(400).json({ error: 'Invalid upload metadata payload.' });
      return;
    }
  }

  if (requestedMime && !isMimeAllowedForFolder(folder, requestedMime)) {
    res.status(400).json({ error: 'Unsupported document MIME type for this folder.' });
    return;
  }

  const targetToken = getBlobTokenForAccess(requestedAccess);
  if (!targetToken) {
    res.status(503).json({
      error:
        requestedAccess === 'private'
          ? 'Private Vercel Blob storage is not configured (PRIVATE_BLOB_READ_WRITE_TOKEN missing).'
          : 'Public Vercel Blob storage is not configured (BLOB_READ_WRITE_TOKEN missing).',
    });
    return;
  }

  const allowedMimes = [...(FOLDER_ALLOWED_MIMES[folder] ?? [])];
  const maxValidUntil = Math.min(session.exp, Date.now() + 15 * 60 * 1000);

  try {
    const jsonResponse = await handleUpload({
      token: targetToken,
      body,
      request: req,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: allowedMimes,
        maximumSizeInBytes: MAX_UPLOAD_BYTES,
        addRandomSuffix: true,
        validUntil: maxValidUntil,
        tokenPayload: JSON.stringify({
          folder,
          access: requestedAccess,
          owner: session.sub,
        }),
      }),
    });

    res.status(200).json(jsonResponse);
  } catch (err) {
    if (err instanceof BlobUploadAuthError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(400).json({ error: 'Unable to authorize document upload.' });
  }
}
