export interface PrivateResumeRecord {
  id: 'main';
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  updatedAt: string;
  blob: Blob;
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

function openResumeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Private browser storage (IndexedDB) is not supported in this browser.'));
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
      reject(request.error ?? new Error('Unable to open private resume storage.'));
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
        const pct = Math.min(95, Math.round((e.loaded / e.total) * 95));
        onProgress(pct);
      }
    };
    reader.onload = () => {
      onProgress?.(100);
      const buffer = reader.result as ArrayBuffer;
      resolve(new Blob([buffer], { type: mimeType }));
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsArrayBuffer(file);
  });
}

// ---------- Resume PDF ----------

export async function getPrivateResume(): Promise<PrivateResumeRecord | null> {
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

export async function savePrivateResume(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<PrivateResumeRecord> {
  const validation = validateResumePdf(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const blob = await readFileAsBlob(file, 'application/pdf', onProgress);
  const record: PrivateResumeRecord = {
    id: 'main',
    fileName: file.name,
    mimeType: 'application/pdf',
    sizeBytes: file.size,
    updatedAt: new Date().toISOString(),
    blob,
  };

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
        reject(err ?? new Error('Unable to save resume privately.'));
      }
    };
    tx.oncomplete = () => db.close();
  });
}

export async function deletePrivateResume(): Promise<void> {
  const db = await openResumeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete('main');

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete stored resume.'));
    tx.oncomplete = () => db.close();
  });
}

// ---------- Resume-Only Profile Photo ----------

export async function getPrivateResumePhoto(): Promise<PrivateResumePhotoRecord | null> {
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

export async function savePrivateResumePhoto(
  file: File,
  cloudUrl?: string,
): Promise<PrivateResumePhotoRecord> {
  const validation = validateProfilePhoto(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const blob = await readFileAsBlob(file, validation.mimeType);
  const record: PrivateResumePhotoRecord = {
    id: 'main',
    fileName: file.name,
    mimeType: validation.mimeType,
    sizeBytes: file.size,
    updatedAt: new Date().toISOString(),
    blob,
    deleted: false,
    ...(cloudUrl ? { cloudUrl } : {}),
  };

  const db = await openResumeDb();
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

export async function markPrivateResumePhotoDeleted(): Promise<void> {
  const record: PrivateResumePhotoRecord = {
    id: 'main',
    fileName: '',
    mimeType: 'image/jpeg',
    sizeBytes: 0,
    updatedAt: new Date().toISOString(),
    deleted: true,
  };

  const db = await openResumeDb();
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
  const db = await openResumeDb();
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
