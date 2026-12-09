import {
  getOwnerAuthHeaders,
  getPublicDocumentUrl,
  uploadBinaryDocument,
} from '../lib/ownerAuth';

export type AllowedMarksheetMime = 'application/pdf' | 'image/jpeg' | 'image/png';

export interface PrivateMarksheetRecord {
  id: string;
  fileName: string;
  mimeType: AllowedMarksheetMime;
  sizeBytes: number;
  uploadedAt: string;
  blob: Blob;
  storagePath?: string;
}

export type MarksheetMetadata = Omit<PrivateMarksheetRecord, 'blob'>;

const DB_NAME = 'arjun_portfolio_private_docs';
const DB_VERSION = 1;
const STORE_NAME = 'marksheets';
export const MAX_MARKSHEET_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ACCEPTED_MARKSHEET_INPUT =
  '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

interface ServerMarksheetMeta {
  slotId: string;
  filePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

function openMarksheetDb(): Promise<IDBDatabase> {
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
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to open document storage.'));
  });
}

export function validateMarksheetFile(
  file: File,
): { valid: true; mimeType: AllowedMarksheetMime } | { valid: false; error: string } {
  const lowerName = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  let detectedMime: AllowedMarksheetMime | null = null;
  if (type === 'application/pdf' || (!type && lowerName.endsWith('.pdf')) || lowerName.endsWith('.pdf')) {
    if (!type || type === 'application/pdf') {
      detectedMime = 'application/pdf';
    }
  }
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    (!type && (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')))
  ) {
    detectedMime = 'image/jpeg';
  }
  if (type === 'image/png' || (!type && lowerName.endsWith('.png'))) {
    detectedMime = 'image/png';
  }

  const hasAllowedExtension =
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png');

  if (!detectedMime || !hasAllowedExtension) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload a PDF, JPG, or PNG marksheet.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected file is empty. Please choose a valid marksheet file.',
    };
  }

  if (file.size > MAX_MARKSHEET_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 10 MB limit. Please upload a smaller PDF, JPG, or PNG file.',
    };
  }

  return { valid: true, mimeType: detectedMime };
}

async function listLocalMarksheets(): Promise<Record<string, MarksheetMetadata>> {
  const db = await openMarksheetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();

    req.onsuccess = () => {
      const records = (req.result as PrivateMarksheetRecord[]) || [];
      const map: Record<string, MarksheetMetadata> = {};
      for (const rec of records) {
        map[rec.id] = {
          id: rec.id,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          uploadedAt: rec.uploadedAt,
          storagePath: rec.storagePath,
        };
      }
      resolve(map);
    };

    req.onerror = () => reject(req.error ?? new Error('Failed to load stored marksheets.'));
    tx.oncomplete = () => db.close();
  });
}

async function saveLocalMarksheetRecord(record: PrivateMarksheetRecord): Promise<void> {
  const db = await openMarksheetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Unable to save marksheet locally.'));
    tx.oncomplete = () => db.close();
  });
}

async function getLocalMarksheetRecord(id: string): Promise<PrivateMarksheetRecord | null> {
  const db = await openMarksheetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as PrivateMarksheetRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Unable to open stored marksheet.'));
    tx.oncomplete = () => db.close();
  });
}

export async function listAllLocalMarksheetsWithBlobs(): Promise<PrivateMarksheetRecord[]> {
  const db = await openMarksheetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as PrivateMarksheetRecord[]) || []);
    req.onerror = () => reject(req.error ?? new Error('Failed to load local marksheets.'));
    tx.oncomplete = () => db.close();
  });
}

async function fetchServerMarksheetsMap(): Promise<Record<string, ServerMarksheetMeta>> {
  const resp = await fetch('/api/portfolio', { cache: 'no-store' });
  if (!resp.ok) return {};
  const data = (await resp.json()) as { marksheets?: Record<string, ServerMarksheetMeta> };
  return data.marksheets || {};
}

export async function listPrivateMarksheets(): Promise<Record<string, MarksheetMetadata>> {
  const map: Record<string, MarksheetMetadata> = {};

  try {
    const remoteMap = await fetchServerMarksheetsMap();
    for (const [slotId, item] of Object.entries(remoteMap)) {
      map[slotId] = {
        id: slotId,
        fileName: item.fileName,
        mimeType: (item.mimeType as AllowedMarksheetMime) || 'application/pdf',
        sizeBytes: Number(item.sizeBytes) || 0,
        uploadedAt: item.updatedAt,
        storagePath: item.filePath,
      };
    }
  } catch {
    // Fall back to local IndexedDB below
  }

  // Preserve any previously uploaded local IndexedDB marksheets not yet synced to server
  const localMap = await listLocalMarksheets().catch(() => ({} as Record<string, MarksheetMetadata>));
  for (const [slotId, meta] of Object.entries(localMap)) {
    if (!map[slotId]) {
      map[slotId] = meta;
    }
  }

  return map;
}

export async function savePrivateMarksheet(id: string, file: File): Promise<MarksheetMetadata> {
  const validation = validateMarksheetFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const authHeaders = getOwnerAuthHeaders();
  const blob = file.slice(0, file.size, validation.mimeType);
  const uploaded = await uploadBinaryDocument(
    'marksheets',
    blob,
    file.name,
    validation.mimeType,
  );

  const metaResp = await fetch(`/api/documents/marksheets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      filePath: uploaded.filePath,
      fileName: file.name,
      mimeType: validation.mimeType,
      sizeBytes: file.size,
    }),
  });

  if (!metaResp.ok) {
    const errBody = (await metaResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save marksheet record.');
  }

  const record: PrivateMarksheetRecord = {
    id,
    fileName: file.name,
    mimeType: validation.mimeType,
    sizeBytes: file.size,
    uploadedAt: uploaded.updatedAt,
    blob,
    storagePath: uploaded.filePath,
  };

  await saveLocalMarksheetRecord(record).catch(() => undefined);

  return {
    id: record.id,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    uploadedAt: record.uploadedAt,
    storagePath: uploaded.filePath,
  };
}

export async function getPrivateMarksheetRecord(
  id: string,
): Promise<PrivateMarksheetRecord | null> {
  try {
    const remoteMap = await fetchServerMarksheetsMap();
    const remote = remoteMap[id];
    if (remote?.filePath) {
      const mimeType = (remote.mimeType as AllowedMarksheetMime) || 'application/pdf';
      const url = getPublicDocumentUrl(remote.filePath);
      if (url) {
        const resp = await fetch(url, { cache: 'no-store' });
        if (resp.ok) {
          const fetchedBlob = await resp.blob();
          const typedBlob = fetchedBlob.type
            ? fetchedBlob
            : fetchedBlob.slice(0, fetchedBlob.size, mimeType);
          return {
            id,
            fileName: remote.fileName,
            mimeType,
            sizeBytes: Number(remote.sizeBytes) || typedBlob.size,
            uploadedAt: remote.updatedAt,
            blob: typedBlob,
            storagePath: remote.filePath,
          };
        }
      }
    }
  } catch {
    // Fall back to IndexedDB
  }

  return getLocalMarksheetRecord(id);
}

export async function deletePrivateMarksheet(id: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/documents/marksheets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete marksheet.');
  }

  const db = await openMarksheetDb().catch(() => null);
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to remove marksheet.'));
    tx.oncomplete = () => db.close();
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getShortFileTypeLabel(mimeType: AllowedMarksheetMime): string {
  switch (mimeType) {
    case 'application/pdf':
      return 'PDF';
    case 'image/jpeg':
      return 'JPG';
    case 'image/png':
      return 'PNG';
  }
}
