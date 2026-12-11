import { upload } from '@vercel/blob/client';

export const OWNER_EMAIL = 'arjunselvam0618@gmail.com';

export interface OwnerAuthStatus {
  ownerEmail: string;
  configured: boolean;
  canClaimFirstRun: boolean;
  claimTokenRequired?: boolean;
  sessionSecretConfigured?: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  storageMode?: 'blob' | 'local';
  publicBlobConfigured?: boolean;
  privateBlobConfigured?: boolean;
}

export interface OwnerSessionResult {
  token: string;
  expiresAt: number;
  expiresInMs: number;
  ownerEmail: string;
}

// Strict in-memory token store (never persisted in localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let inMemoryExpiresAt: number | null = null;
let cachedStorageMode: 'blob' | 'local' | null = null;

export function setOwnerSessionToken(token: string, expiresAt: number): void {
  inMemoryToken = token;
  inMemoryExpiresAt = expiresAt;
}

export function clearOwnerSessionToken(): void {
  inMemoryToken = null;
  inMemoryExpiresAt = null;
}

export function getOwnerSessionToken(): string | null {
  if (!inMemoryToken || !inMemoryExpiresAt || Date.now() >= inMemoryExpiresAt) {
    inMemoryToken = null;
    inMemoryExpiresAt = null;
    return null;
  }
  return inMemoryToken;
}

export function getOwnerAuthHeaders(): Record<string, string> {
  const token = getOwnerSessionToken();
  if (!token) {
    throw new Error('Owner verification required to modify portfolio content.');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

export function getOptionalOwnerAuthHeaders(): Record<string, string> {
  const token = getOwnerSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getDocumentFetchUrl(
  filePath: string,
  blobUrl?: string | null,
  isPublic = false,
): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/');
  if (parts.length !== 2) return '';

  const folder = parts[0];
  const isPrivateBlob =
    Boolean(blobUrl && blobUrl.toLowerCase().includes('.private.blob.vercel-storage.com'));

  // Marksheets and private documents MUST always route through the authenticated API proxy.
  if (
    isPublic === true &&
    folder !== 'marksheets' &&
    !isPrivateBlob &&
    blobUrl &&
    (blobUrl.startsWith('https://') || blobUrl.startsWith('http://'))
  ) {
    return blobUrl;
  }

  return `/api/documents/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
}

export function getPublicDocumentUrl(
  filePath: string,
  blobUrl?: string | null,
  isPublic = true,
): string {
  return getDocumentFetchUrl(filePath, blobUrl, isPublic);
}

async function parseErrorMessage(resp: Response, fallback: string): Promise<string> {
  try {
    const data = (await resp.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore non-JSON body
  }
  return fallback;
}

export async function fetchOwnerAuthStatus(): Promise<OwnerAuthStatus> {
  const resp = await fetch('/api/auth/status', { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error('Unable to check owner authentication status.');
  }
  const data = (await resp.json()) as OwnerAuthStatus;
  if (data.storageMode === 'blob' || data.storageMode === 'local') {
    cachedStorageMode = data.storageMode;
  }
  return data;
}

async function resolveStorageMode(): Promise<'blob' | 'local'> {
  if (cachedStorageMode) return cachedStorageMode;
  try {
    const status = await fetchOwnerAuthStatus();
    return status.storageMode === 'blob' ? 'blob' : 'local';
  } catch {
    return 'local';
  }
}

export async function verifyOwnerOnServer(
  password: string,
  email?: string,
): Promise<OwnerSessionResult> {
  const resp = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(email !== undefined ? { email } : {}),
      password,
    }),
  });

  if (!resp.ok) {
    const msg = await parseErrorMessage(resp, 'Incorrect owner password');
    throw new Error(msg);
  }

  return (await resp.json()) as OwnerSessionResult;
}

export async function claimInitialOwnerPasswordOnServer(
  password: string,
  email = OWNER_EMAIL,
  setupToken?: string,
): Promise<OwnerSessionResult> {
  const resp = await fetch('/api/auth/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      ...(setupToken ? { setupToken } : {}),
    }),
  });

  if (!resp.ok) {
    const msg = await parseErrorMessage(resp, 'Unable to configure initial owner password.');
    throw new Error(msg);
  }

  return (await resp.json()) as OwnerSessionResult;
}

export async function changeOwnerPasswordOnServer(
  currentPassword: string,
  newPassword: string,
): Promise<OwnerSessionResult> {
  const resp = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getOwnerAuthHeaders(),
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });

  if (!resp.ok) {
    const msg = await parseErrorMessage(resp, 'Unable to update owner password.');
    throw new Error(msg);
  }

  return (await resp.json()) as OwnerSessionResult;
}

export async function logoutOwnerOnServer(): Promise<void> {
  const token = inMemoryToken;
  clearOwnerSessionToken();
  if (!token) return;
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => undefined);
}

export interface UploadedDocumentInfo {
  filePath: string;
  blobUrl?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

function uploadBinaryDocumentLocalXhr(
  folder: 'resume' | 'profile-photo' | 'marksheets' | 'certificates' | 'achievements' | 'workshops',
  file: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (percent: number) => void,
): Promise<UploadedDocumentInfo> {
  const headers = getOwnerAuthHeaders();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/documents/upload/${encodeURIComponent(folder)}`, true);
    xhr.setRequestHeader('Authorization', headers.Authorization);
    xhr.setRequestHeader('Content-Type', mimeType);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(fileName));

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        try {
          resolve(JSON.parse(xhr.responseText) as UploadedDocumentInfo);
        } catch {
          reject(new Error('Invalid server response during document upload.'));
        }
        return;
      }

      try {
        const parsed = JSON.parse(xhr.responseText) as { error?: string };
        reject(new Error(parsed.error || 'Failed to upload document.'));
      } catch {
        reject(new Error('Failed to upload document.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading document.'));
    xhr.send(file);
  });
}

export async function uploadBinaryDocument(
  folder: 'resume' | 'profile-photo' | 'marksheets' | 'certificates' | 'achievements' | 'workshops',
  file: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (percent: number) => void,
  options?: { isPublic?: boolean },
): Promise<UploadedDocumentInfo> {
  const authHeaders = getOwnerAuthHeaders();
  const storageMode = await resolveStorageMode();

  if (storageMode !== 'blob') {
    return uploadBinaryDocumentLocalXhr(folder, file, fileName, mimeType, onProgress);
  }

  const effectiveAccess: 'public' | 'private' =
    folder === 'marksheets' ? 'private' : options?.isPublic === true ? 'public' : 'private';

  const baseName = fileName.split(/[\\/]/).pop() || 'document';
  const safeSlug = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';
  const pathname = `${folder}/${safeSlug}`;

  const result = await upload(pathname, file, {
    access: effectiveAccess,
    handleUploadUrl: '/api/documents/blob-upload',
    contentType: mimeType,
    headers: authHeaders,
    clientPayload: JSON.stringify({
      folder,
      fileName: baseName,
      mimeType,
      access: effectiveAccess,
      isPublic: effectiveAccess === 'public',
    }),
    onUploadProgress: (ev) => {
      if (onProgress && Number.isFinite(ev.percentage)) {
        const pct = Math.min(95, Math.max(5, Math.round(ev.percentage)));
        onProgress(pct);
      }
    },
  });

  onProgress?.(100);

  return {
    filePath: result.pathname,
    blobUrl: result.url,
    fileName: baseName,
    mimeType,
    sizeBytes: file.size,
    updatedAt: new Date().toISOString(),
  };
}
