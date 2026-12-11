import {
  getDocumentFetchUrl,
  getOptionalOwnerAuthHeaders,
  getOwnerAuthHeaders,
  getOwnerSessionToken,
  uploadBinaryDocument,
} from '../lib/ownerAuth';

export interface PrivateResumeRecord {
  id: 'main';
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  updatedAt: string;
  blob: Blob;
  isPublic?: boolean;
  storagePath?: string;
  blobUrl?: string;
}

export type ResumeMetadata = Omit<PrivateResumeRecord, 'blob'>;

export type AllowedPhotoMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface PrivateResumePhotoRecord {
  id: 'main';
  fileName: string;
  mimeType: AllowedPhotoMime;
  sizeBytes: number;
  updatedAt: string;
  blob?: Blob;
  deleted?: boolean;
  cloudUrl?: string;
  storagePath?: string;
}

export type ResumePhotoMetadata = Omit<PrivateResumePhotoRecord, 'blob'>;

const DB_NAME = 'arjun_portfolio_private_resume';
const DB_VERSION = 2;
const STORE_NAME = 'resume';
const PHOTO_STORE_NAME = 'profile_photo';

export const MAX_RESUME_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ACCEPTED_RESUME_INPUT = '.pdf,application/pdf';
export const ACCEPTED_PHOTO_INPUT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';

interface ServerResumeMeta {
  filePath: string;
  blobUrl?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isPublic?: boolean;
  updatedAt: string;
}

interface ServerPhotoMeta {
  filePath: string | null;
  blobUrl?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isPublic?: boolean;
  deleted: boolean;
  updatedAt: string;
}

function openResumeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Browser storage (IndexedDB) is not supported in this browser.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
        db.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to open resume storage.'));
  });
}

export function validateResumePdf(file: File): { valid: true } | { valid: false; error: string } {
  const lowerName = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  const isPdfMime = !type || type === 'application/pdf';
  const hasPdfExt = lowerName.endsWith('.pdf');

  if (!isPdfMime || !hasPdfExt) {
    return {
      valid: false,
      error: 'Only PDF files are allowed. Please select a valid .pdf resume.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected PDF file is empty. Please upload a valid resume PDF.',
    };
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Resume PDF exceeds the 10 MB size limit. Please upload a smaller PDF.',
    };
  }

  return { valid: true };
}

export function validateProfilePhoto(
  file: File,
): { valid: true; mimeType: AllowedPhotoMime } | { valid: false; error: string } {
  const lowerName = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  let detectedMime: AllowedPhotoMime | null = null;
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    (!type && (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')))
  ) {
    detectedMime = 'image/jpeg';
  } else if (type === 'image/png' || (!type && lowerName.endsWith('.png'))) {
    detectedMime = 'image/png';
  } else if (type === 'image/webp' || (!type && lowerName.endsWith('.webp'))) {
    detectedMime = 'image/webp';
  }

  const hasAllowedExt =
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.webp');

  if (!detectedMime || !hasAllowedExt) {
    return {
      valid: false,
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP photo.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected image file is empty. Please choose a valid photo.',
    };
  }

  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    return {
      valid: false,
      error: 'Image exceeds the 10 MB size limit. Please upload a smaller photo.',
    };
  }

  return { valid: true, mimeType: detectedMime };
}

function readFileAsBlob(
  file: File,
  mimeType: string,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        const pct = Math.min(50, Math.round((e.loaded / e.total) * 50));
        onProgress(pct);
      }
    };
    reader.onload = () => {
      const buffer = reader.result as ArrayBuffer;
      resolve(new Blob([buffer], { type: mimeType }));
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsArrayBuffer(file);
  });
}

function sameOriginFetchOptions(url: string): RequestInit {
  if (url.startsWith('https://') || url.startsWith('http://')) {
    return { cache: 'no-store' };
  }
  return { cache: 'no-store', headers: getOptionalOwnerAuthHeaders() };
}

// ---------- Resume PDF ----------

export async function getLocalResumeRecord(): Promise<PrivateResumeRecord | null> {
  const db = await openResumeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get('main');

    req.onsuccess = () => resolve((req.result as PrivateResumeRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load stored resume.'));
    tx.oncomplete = () => db.close();
  });
}

async function putLocalResumeRecord(record: PrivateResumeRecord): Promise<PrivateResumeRecord> {
  const db = await openResumeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);

    req.onsuccess = () => resolve(record);
    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage limit reached. Please try a smaller PDF file.'));
      } else {
        reject(err ?? new Error('Unable to save resume locally.'));
      }
    };
    tx.oncomplete = () => db.close();
  });
}

export async function getPrivateResume(_isOwner = true): Promise<PrivateResumeRecord | null> {
  let serverResponded = false;
  let serverHasData = false;
  const hasOwner = Boolean(getOwnerSessionToken());

  try {
    const resp = await fetch('/api/portfolio', {
      cache: 'no-store',
      headers: getOptionalOwnerAuthHeaders(),
    });
    if (resp.ok) {
      serverResponded = true;
      const data = (await resp.json()) as {
        hasRemoteData?: boolean;
        resume?: ServerResumeMeta | null;
      };
      serverHasData = Boolean(data.hasRemoteData);
      if (data.resume?.filePath) {
        const isPublic = data.resume.isPublic === true;
        const url = getDocumentFetchUrl(data.resume.filePath, data.resume.blobUrl, isPublic);
        if (url) {
          const docResp = await fetch(url, sameOriginFetchOptions(url));
          if (docResp.ok) {
            const rawBlob = await docResp.blob();
            const blob =
              rawBlob.type === 'application/pdf'
                ? rawBlob
                : rawBlob.slice(0, rawBlob.size, 'application/pdf');
            return {
              id: 'main',
              fileName: data.resume.fileName,
              mimeType: 'application/pdf',
              sizeBytes: Number(data.resume.sizeBytes) || blob.size,
              updatedAt: data.resume.updatedAt,
              blob,
              isPublic,
              storagePath: data.resume.filePath,
              ...(isPublic && data.resume.blobUrl ? { blobUrl: data.resume.blobUrl } : {}),
            };
          }
        }
      }
    }
  } catch {
    // Fall back to local IndexedDB below
  }

  if (serverResponded && serverHasData && !hasOwner) {
    return null;
  }

  const local = await getLocalResumeRecord().catch(() => null);
  if (!local) return null;
  const localIsPublic = local.isPublic ?? true;
  if (!hasOwner && !localIsPublic) {
    return null;
  }
  return {
    ...local,
    isPublic: localIsPublic,
  };
}

export async function getPublicResumeStatus(): Promise<{ exists: boolean; isPublic: boolean }> {
  let serverResponded = false;
  let serverHasData = false;
  const hasOwner = Boolean(getOwnerSessionToken());

  try {
    const resp = await fetch('/api/portfolio', {
      cache: 'no-store',
      headers: getOptionalOwnerAuthHeaders(),
    });
    if (resp.ok) {
      serverResponded = true;
      const data = (await resp.json()) as {
        hasRemoteData?: boolean;
        resume?: ServerResumeMeta | null;
      };
      serverHasData = Boolean(data.hasRemoteData);
      if (data.resume?.filePath) {
        return { exists: true, isPublic: data.resume.isPublic === true };
      }
    }
  } catch {
    // Fall back to IndexedDB
  }

  if (serverResponded && serverHasData && !hasOwner) {
    return { exists: false, isPublic: false };
  }

  const local = await getLocalResumeRecord().catch(() => null);
  if (!local) return { exists: false, isPublic: true };
  const localIsPublic = local.isPublic ?? true;
  if (!hasOwner && !localIsPublic) {
    return { exists: false, isPublic: false };
  }
  return { exists: true, isPublic: localIsPublic };
}

export async function savePrivateResume(
  file: File,
  onProgress?: (percent: number) => void,
  isPublic = true,
): Promise<PrivateResumeRecord> {
  const validation = validateResumePdf(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const authHeaders = getOwnerAuthHeaders();
  const blob = await readFileAsBlob(file, 'application/pdf', onProgress);

  const uploaded = await uploadBinaryDocument(
    'resume',
    blob,
    file.name,
    'application/pdf',
    (pct) => onProgress?.(Math.max(50, pct)),
    { isPublic },
  );

  const metaResp = await fetch('/api/documents/resume', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      filePath: uploaded.filePath,
      ...(uploaded.blobUrl ? { blobUrl: uploaded.blobUrl } : {}),
      fileName: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      isPublic,
    }),
  });

  if (!metaResp.ok) {
    const errBody = (await metaResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save resume metadata.');
  }

  const record: PrivateResumeRecord = {
    id: 'main',
    fileName: file.name,
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    updatedAt: uploaded.updatedAt,
    blob,
    isPublic,
    storagePath: uploaded.filePath,
    ...(isPublic && uploaded.blobUrl ? { blobUrl: uploaded.blobUrl } : {}),
  };

  // Avoid writing new private server-backed blobs into unencrypted IndexedDB
  if (isPublic || !uploaded.blobUrl) {
    await putLocalResumeRecord(record).catch(() => undefined);
  }
  return record;
}

export async function setResumeVisibility(isPublic: boolean): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/documents/resume/visibility', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ isPublic }),
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to update resume visibility.');
  }
}

export async function deletePrivateResume(): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/documents/resume', {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete resume.');
  }

  const db = await openResumeDb().catch(() => null);
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete('main');

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete stored resume.'));
    tx.oncomplete = () => db.close();
  });
}

// ---------- Centralized Profile Photo ----------

export async function getLocalResumePhoto(): Promise<PrivateResumePhotoRecord | null> {
  const db = await openResumeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
    const store = tx.objectStore(PHOTO_STORE_NAME);
    const req = store.get('main');

    req.onsuccess = () => resolve((req.result as PrivateResumePhotoRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load profile photo.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getPrivateResumePhoto(): Promise<PrivateResumePhotoRecord | null> {
  let serverResponded = false;
  let serverHasData = false;
  const hasOwner = Boolean(getOwnerSessionToken());

  try {
    const resp = await fetch('/api/portfolio', {
      cache: 'no-store',
      headers: getOptionalOwnerAuthHeaders(),
    });
    if (resp.ok) {
      serverResponded = true;
      const data = (await resp.json()) as {
        hasRemoteData?: boolean;
        profilePhoto?: ServerPhotoMeta | null;
      };
      serverHasData = Boolean(data.hasRemoteData);
      const photo = data.profilePhoto;
      if (photo) {
        if (photo.deleted || !photo.filePath) {
          return {
            id: 'main',
            fileName: '',
            mimeType: 'image/jpeg',
            sizeBytes: 0,
            updatedAt: photo.updatedAt,
            deleted: true,
          };
        }
        const isPublic = photo.isPublic === true;
        const url = getDocumentFetchUrl(photo.filePath, photo.blobUrl, isPublic);
        if (url) {
          const imgResp = await fetch(url, sameOriginFetchOptions(url));
          if (imgResp.ok) {
            const blob = await imgResp.blob();
            return {
              id: 'main',
              fileName: photo.fileName,
              mimeType: (photo.mimeType as AllowedPhotoMime) || 'image/jpeg',
              sizeBytes: Number(photo.sizeBytes) || blob.size,
              updatedAt: photo.updatedAt,
              blob,
              deleted: false,
              cloudUrl: url,
              storagePath: photo.filePath,
            };
          }
        }
      }
    }
  } catch {
    // Fall back to local IndexedDB
  }

  if (serverResponded && serverHasData && !hasOwner) {
    return null;
  }

  return getLocalResumePhoto().catch(() => null);
}

export async function savePrivateResumePhoto(
  file: File,
  _cloudUrl?: string,
  isPublic = true,
): Promise<PrivateResumePhotoRecord> {
  const validation = validateProfilePhoto(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const authHeaders = getOwnerAuthHeaders();
  const blob = await readFileAsBlob(file, validation.mimeType);
  const uploaded = await uploadBinaryDocument(
    'profile-photo',
    blob,
    file.name,
    validation.mimeType,
    undefined,
    { isPublic },
  );

  const metaResp = await fetch('/api/documents/profile-photo', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      filePath: uploaded.filePath,
      ...(uploaded.blobUrl ? { blobUrl: uploaded.blobUrl } : {}),
      fileName: file.name,
      mimeType: validation.mimeType,
      sizeBytes: file.size,
      isPublic,
    }),
  });

  if (!metaResp.ok) {
    const errBody = (await metaResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save profile photo.');
  }

  const publicUrl = getDocumentFetchUrl(uploaded.filePath, uploaded.blobUrl, isPublic);
  const record: PrivateResumePhotoRecord = {
    id: 'main',
    fileName: file.name,
    mimeType: validation.mimeType,
    sizeBytes: file.size,
    updatedAt: uploaded.updatedAt,
    blob,
    deleted: false,
    cloudUrl: publicUrl,
    storagePath: uploaded.filePath,
  };

  if (isPublic || !uploaded.blobUrl) {
    const db = await openResumeDb().catch(() => null);
    if (!db) return record;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PHOTO_STORE_NAME);
      const req = store.put(record);

      req.onsuccess = () => resolve(record);
      req.onerror = () => {
        const err = req.error;
        if (err && err.name === 'QuotaExceededError') {
          reject(new Error('Browser storage limit reached. Please try a smaller photo.'));
        } else {
          reject(err ?? new Error('Unable to save profile photo.'));
        }
      };
      tx.oncomplete = () => db.close();
    });
  }

  return record;
}

export async function markPrivateResumePhotoDeleted(): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/documents/profile-photo', {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete profile photo.');
  }

  const record: PrivateResumePhotoRecord = {
    id: 'main',
    fileName: '',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    updatedAt: new Date().toISOString(),
    deleted: true,
  };

  const db = await openResumeDb().catch(() => null);
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PHOTO_STORE_NAME);
    const req = store.put(record);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to mark profile photo deleted.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deletePrivateResumePhoto(): Promise<void> {
  const db = await openResumeDb().catch(() => null);
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PHOTO_STORE_NAME);
    const req = store.delete('main');

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete profile photo.'));
    tx.oncomplete = () => db.close();
  });
}

export function formatResumeFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatResumeDate(isoString: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function getPhotoTypeLabel(mimeType: AllowedPhotoMime): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'JPG';
    case 'image/png':
      return 'PNG';
    case 'image/webp':
      return 'WEBP';
  }
}
