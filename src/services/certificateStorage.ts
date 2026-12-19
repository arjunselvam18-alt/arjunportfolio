import {
  getDocumentFetchUrl,
  getOptionalOwnerAuthHeaders,
  getOwnerAuthHeaders,
  getOwnerSessionToken,
  uploadBinaryDocument,
} from '../lib/ownerAuth';

export type AllowedCertMime = 'application/pdf' | 'image/jpeg' | 'image/png';

export const CERTIFICATE_CATEGORIES = [
  'Artificial Intelligence & Machine Learning',
  'Programming & Development',
  'Web Development',
  'Database & SQL',
  'Other Certifications',
] as const;

export type CertificateCategoryName = (typeof CERTIFICATE_CATEGORIES)[number];

export const WORKSHOP_TYPES = ['Workshop', 'Training', 'Internship'] as const;
export type WorkshopEntryType = (typeof WORKSHOP_TYPES)[number];

export interface PrivateCertificateRecord {
  id: string;
  title: string;
  organization: string;
  issueDate: string;
  category?: CertificateCategoryName;
  skills: string[];
  credentialId: string;
  credentialUrl: string;
  fileName: string;
  mimeType: AllowedCertMime;
  sizeBytes: number;
  isPublic?: boolean;
  sortOrder?: number;
  storagePath?: string;
  blobUrl?: string;
  createdAt: string;
  updatedAt: string;
  blob: Blob;
}

export type CertificateMeta = Omit<PrivateCertificateRecord, 'blob'> & {
  isPublic: boolean;
};

export interface CertificateInputPayload {
  id?: string;
  title: string;
  organization: string;
  issueDate: string;
  category?: CertificateCategoryName;
  skills: string[];
  credentialId: string;
  credentialUrl: string;
  isPublic?: boolean;
  file?: File | null;
}

export interface PrivateAchievementRecord {
  id: string;
  title: string;
  organization: string;
  date: string;
  description: string;
  result: string;
  fileName?: string;
  mimeType?: AllowedCertMime;
  sizeBytes?: number;
  isPublic?: boolean;
  sortOrder?: number;
  storagePath?: string;
  blobUrl?: string;
  createdAt: string;
  updatedAt: string;
  blob?: Blob;
}

export type AchievementMeta = Omit<PrivateAchievementRecord, 'blob'> & {
  hasFile: boolean;
  isPublic: boolean;
};

export interface AchievementInputPayload {
  id?: string;
  title: string;
  organization: string;
  date: string;
  description: string;
  result: string;
  isPublic?: boolean;
  file?: File | null;
  removeFile?: boolean;
}

export interface PrivateWorkshopRecord {
  id: string;
  title: string;
  organization: string;
  entryType: WorkshopEntryType;
  durationOrDate: string;
  skills: string[];
  description: string;
  fileName?: string;
  mimeType?: AllowedCertMime;
  sizeBytes?: number;
  isPublic?: boolean;
  sortOrder?: number;
  storagePath?: string;
  blobUrl?: string;
  createdAt: string;
  updatedAt: string;
  blob?: Blob;
}

export type WorkshopMeta = Omit<PrivateWorkshopRecord, 'blob'> & {
  hasFile: boolean;
  isPublic: boolean;
};

export interface WorkshopInputPayload {
  id?: string;
  title: string;
  organization: string;
  entryType: WorkshopEntryType;
  durationOrDate: string;
  skills: string[];
  description: string;
  isPublic?: boolean;
  file?: File | null;
  removeFile?: boolean;
}

export interface KeyHighlightsConfig {
  id: 'main';
  problemsSolved: string;
  updatedAt: string;
}

const DB_NAME = 'arjun_portfolio_private_certs';
const DB_VERSION = 2;
const CERT_STORE = 'certificates';
const ACHIEVEMENT_STORE = 'achievements';
const WORKSHOP_STORE = 'workshops';
const HIGHLIGHTS_STORE = 'highlights';

export const MAX_CERT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ACCEPTED_CERT_INPUT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

interface ServerCredentialRow {
  id: string;
  kind: 'certificate' | 'achievement' | 'workshop';
  title: string;
  organization: string;
  dateLabel: string;
  category?: string;
  entryType?: string;
  result: string;
  description: string;
  skills: string[];
  credentialId: string;
  credentialUrl: string;
  blobUrl?: string;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  isPublic: boolean;
  sortOrder?: number;
  createdAt: string;
  updatedAt: string;
}

function openCertDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Browser storage (IndexedDB) is not available in this browser.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CERT_STORE)) {
        db.createObjectStore(CERT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(ACHIEVEMENT_STORE)) {
        db.createObjectStore(ACHIEVEMENT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WORKSHOP_STORE)) {
        db.createObjectStore(WORKSHOP_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(HIGHLIGHTS_STORE)) {
        db.createObjectStore(HIGHLIGHTS_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Unable to open credentials storage.'));
  });
}

async function fetchDocBlob(
  filePath: string,
  mimeType: AllowedCertMime,
  blobUrl: string | undefined,
  isPublic: boolean,
): Promise<Blob | null> {
  const url = getDocumentFetchUrl(filePath, blobUrl, isPublic);
  if (!url) return null;
  const fetchInit: RequestInit =
    url.startsWith('https://') || url.startsWith('http://')
      ? { cache: 'no-store' }
      : { cache: 'no-store', headers: getOptionalOwnerAuthHeaders() };
  const resp = await fetch(url, fetchInit).catch(() => null);
  if (!resp || !resp.ok) return null;
  const rawBlob = await resp.blob();
  return rawBlob.type ? rawBlob : rawBlob.slice(0, rawBlob.size, mimeType);
}

async function fetchServerPortfolioSnapshot(): Promise<{
  ok: boolean;
  hasRemoteData?: boolean;
  credentials?: {
    certificates?: ServerCredentialRow[];
    achievements?: ServerCredentialRow[];
    workshops?: ServerCredentialRow[];
  };
  highlights?: { problemsSolved: string; updatedAt: string } | null;
}> {
  const resp = await fetch('/api/portfolio', {
    cache: 'no-store',
    headers: getOptionalOwnerAuthHeaders(),
  });
  if (!resp.ok) return { ok: false };
  const data = (await resp.json()) as {
    hasRemoteData?: boolean;
    credentials?: {
      certificates?: ServerCredentialRow[];
      achievements?: ServerCredentialRow[];
      workshops?: ServerCredentialRow[];
    };
    highlights?: { problemsSolved: string; updatedAt: string } | null;
  };
  return { ok: true, ...data };
}

export function validateCertificateFile(
  file: File,
): { valid: true; mimeType: AllowedCertMime } | { valid: false; error: string } {
  const lowerName = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  let detectedMime: AllowedCertMime | null = null;
  if (type === 'application/pdf' || (!type && lowerName.endsWith('.pdf'))) {
    detectedMime = 'application/pdf';
  } else if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    (!type && (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')))
  ) {
    detectedMime = 'image/jpeg';
  } else if (type === 'image/png' || (!type && lowerName.endsWith('.png'))) {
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
      error: 'Unsupported file format. Please upload a PDF, JPG, or PNG file.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected file is empty. Please choose a valid document.',
    };
  }

  if (file.size > MAX_CERT_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 10 MB limit. Please upload a smaller PDF, JPG, or PNG file.',
    };
  }

  return { valid: true, mimeType: detectedMime };
}

export function readFileAsBlobWithProgress(
  file: File,
  mimeType: AllowedCertMime,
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

// ---------- Local IndexedDB Helpers (Preservation & Offline Cache) ----------

async function listLocalStoreRecords<T>(storeName: string): Promise<T[]> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error ?? new Error('Failed to read local credentials.'));
    tx.oncomplete = () => db.close();
  });
}

async function getLocalStoreRecord<T>(storeName: string, id: string): Promise<T | null> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Unable to read credential record.'));
    tx.oncomplete = () => db.close();
  });
}

async function putLocalStoreRecord<T>(storeName: string, record: T): Promise<void> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage limit reached. Delete an older file or upload a smaller one.'));
      } else {
        reject(err ?? new Error('Unable to save credential locally.'));
      }
    };
    tx.oncomplete = () => db.close();
  });
}

async function deleteLocalStoreRecord(storeName: string, id: string): Promise<void> {
  const db = await openCertDb().catch(() => null);
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete local record.'));
    tx.oncomplete = () => db.close();
  });
}

export async function listAllLocalCredentialsForMigration(): Promise<{
  certificates: PrivateCertificateRecord[];
  achievements: PrivateAchievementRecord[];
  workshops: PrivateWorkshopRecord[];
  highlights: KeyHighlightsConfig | null;
}> {
  const [certificates, achievements, workshops, highlights] = await Promise.all([
    listLocalStoreRecords<PrivateCertificateRecord>(CERT_STORE).catch(() => []),
    listLocalStoreRecords<PrivateAchievementRecord>(ACHIEVEMENT_STORE).catch(() => []),
    listLocalStoreRecords<PrivateWorkshopRecord>(WORKSHOP_STORE).catch(() => []),
    getLocalStoreRecord<KeyHighlightsConfig>(HIGHLIGHTS_STORE, 'main').catch(() => null),
  ]);
  return { certificates, achievements, workshops, highlights };
}

// ---------- 1. Certificates ----------

function compareCertificatesByOrder(
  a: Pick<CertificateMeta, 'id' | 'sortOrder' | 'createdAt'>,
  b: Pick<CertificateMeta, 'id' | 'sortOrder' | 'createdAt'>,
): number {
  const aHas = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
  const bHas = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
  if (aHas && bHas && a.sortOrder !== b.sortOrder) {
    return (a.sortOrder as number) - (b.sortOrder as number);
  }
  if (aHas !== bHas) return aHas ? -1 : 1;
  const timeDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
  return a.id.localeCompare(b.id);
}

export async function listPrivateCertificates(_isOwner = true): Promise<{
  items: CertificateMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const imageBlobs: Record<string, Blob> = {};
  const items: CertificateMeta[] = [];
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const remoteRows = snapshot.credentials?.certificates || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
        const isPublic = Boolean(row.isPublic);
        if (row.filePath && mimeType !== 'application/pdf') {
          const blob = await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic).catch(
            () => null,
          );
          if (blob) {
            imageBlobs[row.id] = blob;
          }
        }
        items.push({
          id: row.id,
          title: row.title,
          organization: row.organization,
          issueDate: row.dateLabel,
          category: row.category as CertificateCategoryName | undefined,
          skills: Array.isArray(row.skills) ? row.skills : [],
          credentialId: row.credentialId || '',
          credentialUrl: row.credentialUrl || '',
          fileName: row.fileName || 'certificate.pdf',
          mimeType,
          sizeBytes: Number(row.sizeBytes) || 0,
          isPublic,
          ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
            ? { sortOrder: row.sortOrder }
            : {}),
          storagePath: row.filePath,
          ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below if permitted
  }

  // Never expose local browser IndexedDB records when an unauthenticated visitor hits the server
  if (hasOwner || !serverSucceeded) {
    const localRecords = await listLocalStoreRecords<PrivateCertificateRecord>(CERT_STORE).catch(
      () => [],
    );
    const existingIds = new Set(items.map((i) => i.id));
    for (const rec of localRecords) {
      const localPublic = rec.isPublic ?? true;
      if (!hasOwner && !localPublic) continue;
      if (!existingIds.has(rec.id)) {
        if (rec.mimeType !== 'application/pdf' && rec.blob) {
          imageBlobs[rec.id] = rec.blob;
        }
        items.push({
          id: rec.id,
          title: rec.title,
          organization: rec.organization,
          issueDate: rec.issueDate,
          category: rec.category,
          skills: rec.skills,
          credentialId: rec.credentialId,
          credentialUrl: rec.credentialUrl,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          isPublic: localPublic,
          ...(typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder)
            ? { sortOrder: rec.sortOrder }
            : {}),
          storagePath: rec.storagePath,
          blobUrl: rec.blobUrl,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        });
      }
    }
  }

  items.sort(compareCertificatesByOrder);
  return { items, imageBlobs };
}

export async function getPrivateCertificateRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateCertificateRecord | null> {
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const row = (snapshot.credentials?.certificates || []).find((c) => c.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const isPublic = Boolean(row.isPublic);
      const blob = row.filePath
        ? await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic)
        : null;
      if (blob) {
        return {
          id: row.id,
          title: row.title,
          organization: row.organization,
          issueDate: row.dateLabel,
          category: row.category as CertificateCategoryName | undefined,
          skills: Array.isArray(row.skills) ? row.skills : [],
          credentialId: row.credentialId || '',
          credentialUrl: row.credentialUrl || '',
          fileName: row.fileName || 'certificate.pdf',
          mimeType,
          sizeBytes: Number(row.sizeBytes) || blob.size,
          isPublic,
          ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
            ? { sortOrder: row.sortOrder }
            : {}),
          storagePath: row.filePath,
          ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          blob,
        };
      }
    }
  } catch {
    // Fall back to local IndexedDB below if permitted
  }

  if (serverSucceeded && !hasOwner) {
    return null;
  }
  const local = await getLocalStoreRecord<PrivateCertificateRecord>(CERT_STORE, id).catch(() => null);
  if (!local) return null;
  if (!hasOwner && local.isPublic === false) return null;
  return local;
}

export async function savePrivateCertificate(
  payload: CertificateInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: CertificateMeta; imageBlob?: Blob }> {
  const authHeaders = getOwnerAuthHeaders();
  const existingLocal = payload.id
    ? await getLocalStoreRecord<PrivateCertificateRecord>(CERT_STORE, payload.id).catch(() => null)
    : null;

  let existingRemoteRow: ServerCredentialRow | undefined;
  if (payload.id) {
    const snapshot = await fetchServerPortfolioSnapshot().catch(() => null);
    existingRemoteRow = snapshot?.credentials?.certificates?.find((c) => c.id === payload.id);
  }

  if (!existingLocal && !existingRemoteRow && !payload.file) {
    throw new Error('Please upload a PDF, JPG, or PNG certificate file.');
  }

  const isPublic =
    payload.isPublic !== undefined
      ? Boolean(payload.isPublic)
      : Boolean(existingRemoteRow?.isPublic ?? true);

  let fileName = existingRemoteRow?.fileName ?? existingLocal?.fileName ?? '';
  let mimeType: AllowedCertMime =
    (existingRemoteRow?.mimeType as AllowedCertMime) ?? existingLocal?.mimeType ?? 'application/pdf';
  let sizeBytes = Number(existingRemoteRow?.sizeBytes ?? existingLocal?.sizeBytes ?? 0);
  let blob = existingLocal?.blob;
  let storagePath = existingRemoteRow?.filePath ?? existingLocal?.storagePath;
  let blobUrl = existingRemoteRow?.filePath
    ? existingRemoteRow.blobUrl
    : existingLocal?.blobUrl;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);

    const uploaded = await uploadBinaryDocument(
      'certificates',
      blob,
      fileName,
      mimeType,
      (pct) => onProgress?.(Math.max(50, pct)),
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  } else if (!existingRemoteRow?.filePath && blob) {
    const uploaded = await uploadBinaryDocument(
      'certificates',
      blob,
      fileName || 'certificate.pdf',
      mimeType,
      onProgress,
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  }

  const now = new Date().toISOString();
  const id = payload.id || `cert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = existingRemoteRow?.createdAt ?? existingLocal?.createdAt ?? now;

  const saveResp = await fetch(`/api/portfolio/credentials/certificate/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      title: payload.title.trim(),
      organization: payload.organization.trim(),
      dateLabel: payload.issueDate.trim(),
      ...(payload.category ? { category: payload.category } : {}),
      skills: payload.skills,
      credentialId: payload.credentialId.trim(),
      credentialUrl: payload.credentialUrl.trim(),
      filePath: storagePath,
      ...(blobUrl ? { blobUrl } : {}),
      fileName,
      mimeType,
      sizeBytes,
      isPublic,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save certificate.');
  }

  const existingSortOrder =
    typeof existingRemoteRow?.sortOrder === 'number' && Number.isFinite(existingRemoteRow.sortOrder)
      ? existingRemoteRow.sortOrder
      : typeof existingLocal?.sortOrder === 'number' && Number.isFinite(existingLocal.sortOrder)
        ? existingLocal.sortOrder
        : undefined;

  const savedBody = (await saveResp.json().catch(() => ({}))) as {
    item?: { sortOrder?: number };
  };
  const savedSortOrder =
    typeof savedBody.item?.sortOrder === 'number' && Number.isFinite(savedBody.item.sortOrder)
      ? savedBody.item.sortOrder
      : existingSortOrder;

  if (blob && (isPublic || !blobUrl)) {
    const localRecord: PrivateCertificateRecord = {
      id,
      title: payload.title.trim(),
      organization: payload.organization.trim(),
      issueDate: payload.issueDate.trim(),
      category: payload.category,
      skills: payload.skills,
      credentialId: payload.credentialId.trim(),
      credentialUrl: payload.credentialUrl.trim(),
      fileName,
      mimeType,
      sizeBytes,
      isPublic,
      ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
      storagePath,
      blobUrl,
      createdAt,
      updatedAt: now,
      blob,
    };
    await putLocalStoreRecord(CERT_STORE, localRecord).catch(() => undefined);
  }

  return {
    meta: {
      id,
      title: payload.title.trim(),
      organization: payload.organization.trim(),
      issueDate: payload.issueDate.trim(),
      category: payload.category,
      skills: payload.skills,
      credentialId: payload.credentialId.trim(),
      credentialUrl: payload.credentialUrl.trim(),
      fileName,
      mimeType,
      sizeBytes,
      isPublic,
      ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
      storagePath,
      ...(isPublic && blobUrl ? { blobUrl } : {}),
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType !== 'application/pdf' ? blob : undefined,
  };
}

export async function reorderPrivateCertificates(orderedIds: string[]): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/credentials/certificate/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ orderedIds }),
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save certificate order.');
  }

  const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
  const localRecords = await listLocalStoreRecords<PrivateCertificateRecord>(CERT_STORE).catch(
    () => [],
  );
  await Promise.all(
    localRecords.map(async (rec) => {
      const nextOrder = orderMap.get(rec.id);
      if (nextOrder !== undefined && rec.sortOrder !== nextOrder) {
        await putLocalStoreRecord(CERT_STORE, { ...rec, sortOrder: nextOrder }).catch(
          () => undefined,
        );
      }
    }),
  );
}

export async function deletePrivateCertificate(id: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/credentials/certificate/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete certificate.');
  }
  await deleteLocalStoreRecord(CERT_STORE, id).catch(() => undefined);
}

// ---------- 2. Achievements ----------

export async function listPrivateAchievements(_isOwner = true): Promise<{
  items: AchievementMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const imageBlobs: Record<string, Blob> = {};
  const items: AchievementMeta[] = [];
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const remoteRows = snapshot.credentials?.achievements || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = row.mimeType as AllowedCertMime | undefined;
        const isPublic = Boolean(row.isPublic);
        if (row.filePath && mimeType && mimeType !== 'application/pdf') {
          const blob = await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic).catch(
            () => null,
          );
          if (blob) {
            imageBlobs[row.id] = blob;
          }
        }
        items.push({
          id: row.id,
          title: row.title,
          organization: row.organization,
          date: row.dateLabel,
          description: row.description || '',
          result: row.result || '',
          fileName: row.fileName,
          mimeType,
          sizeBytes: row.sizeBytes ? Number(row.sizeBytes) : undefined,
          hasFile: Boolean(row.filePath && row.fileName),
          isPublic,
          ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
            ? { sortOrder: row.sortOrder }
            : {}),
          storagePath: row.filePath,
          ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below if permitted
  }

  if (hasOwner || !serverSucceeded) {
    const localRecords = await listLocalStoreRecords<PrivateAchievementRecord>(ACHIEVEMENT_STORE).catch(
      () => [],
    );
    const existingIds = new Set(items.map((i) => i.id));
    for (const rec of localRecords) {
      const localPublic = rec.isPublic ?? true;
      if (!hasOwner && !localPublic) continue;
      if (!existingIds.has(rec.id)) {
        if (rec.blob && rec.mimeType && rec.mimeType !== 'application/pdf') {
          imageBlobs[rec.id] = rec.blob;
        }
        items.push({
          id: rec.id,
          title: rec.title,
          organization: rec.organization,
          date: rec.date,
          description: rec.description,
          result: rec.result,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          hasFile: Boolean(rec.blob && rec.fileName),
          isPublic: localPublic,
          ...(typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder)
            ? { sortOrder: rec.sortOrder }
            : {}),
          storagePath: rec.storagePath,
          blobUrl: rec.blobUrl,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        });
      }
    }
  }

  items.sort(compareCertificatesByOrder);
  return { items, imageBlobs };
}

export async function getPrivateAchievementRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateAchievementRecord | null> {
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const row = (snapshot.credentials?.achievements || []).find((a) => a.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const isPublic = Boolean(row.isPublic);
      const blob = row.filePath
        ? await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic)
        : undefined;
      return {
        id: row.id,
        title: row.title,
        organization: row.organization,
        date: row.dateLabel,
        description: row.description || '',
        result: row.result || '',
        fileName: row.fileName,
        mimeType: row.mimeType ? mimeType : undefined,
        sizeBytes: row.sizeBytes ? Number(row.sizeBytes) : undefined,
        isPublic,
        ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
          ? { sortOrder: row.sortOrder }
          : {}),
        storagePath: row.filePath,
        ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        blob: blob ?? undefined,
      };
    }
  } catch {
    // Fall back to local IndexedDB if permitted
  }

  if (serverSucceeded && !hasOwner) {
    return null;
  }
  const local = await getLocalStoreRecord<PrivateAchievementRecord>(ACHIEVEMENT_STORE, id).catch(
    () => null,
  );
  if (!local) return null;
  if (!hasOwner && local.isPublic === false) return null;
  return local;
}

export async function savePrivateAchievement(
  payload: AchievementInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: AchievementMeta; imageBlob?: Blob }> {
  const authHeaders = getOwnerAuthHeaders();
  const existingLocal = payload.id
    ? await getLocalStoreRecord<PrivateAchievementRecord>(ACHIEVEMENT_STORE, payload.id).catch(() => null)
    : null;

  let existingRemoteRow: ServerCredentialRow | undefined;
  if (payload.id) {
    const snapshot = await fetchServerPortfolioSnapshot().catch(() => null);
    existingRemoteRow = snapshot?.credentials?.achievements?.find((a) => a.id === payload.id);
  }

  const isPublic =
    payload.isPublic !== undefined
      ? Boolean(payload.isPublic)
      : Boolean(existingRemoteRow?.isPublic ?? true);

  let fileName = payload.removeFile
    ? undefined
    : existingRemoteRow?.fileName ?? existingLocal?.fileName;
  let mimeType = payload.removeFile
    ? undefined
    : ((existingRemoteRow?.mimeType as AllowedCertMime | undefined) ?? existingLocal?.mimeType);
  let sizeBytes = payload.removeFile
    ? undefined
    : existingRemoteRow?.sizeBytes
      ? Number(existingRemoteRow.sizeBytes)
      : existingLocal?.sizeBytes;
  let blob = payload.removeFile ? undefined : existingLocal?.blob;
  let storagePath = payload.removeFile
    ? undefined
    : existingRemoteRow?.filePath ?? existingLocal?.storagePath;
  let blobUrl = payload.removeFile
    ? undefined
    : existingRemoteRow?.filePath
      ? existingRemoteRow.blobUrl
      : existingLocal?.blobUrl;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);

    const uploaded = await uploadBinaryDocument(
      'achievements',
      blob,
      fileName,
      mimeType,
      (pct) => onProgress?.(Math.max(50, pct)),
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  } else if (!payload.removeFile && !existingRemoteRow?.filePath && blob && mimeType && fileName) {
    const uploaded = await uploadBinaryDocument(
      'achievements',
      blob,
      fileName,
      mimeType,
      onProgress,
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  }

  const now = new Date().toISOString();
  const id = payload.id || `ach-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = existingRemoteRow?.createdAt ?? existingLocal?.createdAt ?? now;

  const saveResp = await fetch(`/api/portfolio/credentials/achievement/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      title: payload.title.trim(),
      organization: payload.organization.trim(),
      dateLabel: payload.date.trim(),
      result: payload.result.trim(),
      description: payload.description.trim(),
      removeFile: Boolean(payload.removeFile),
      filePath: storagePath,
      ...(blobUrl ? { blobUrl } : {}),
      fileName,
      mimeType,
      sizeBytes,
      isPublic,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save achievement.');
  }

  const existingSortOrder =
    typeof existingRemoteRow?.sortOrder === 'number' && Number.isFinite(existingRemoteRow.sortOrder)
      ? existingRemoteRow.sortOrder
      : typeof existingLocal?.sortOrder === 'number' && Number.isFinite(existingLocal.sortOrder)
        ? existingLocal.sortOrder
        : undefined;

  const savedBody = (await saveResp.json().catch(() => ({}))) as {
    item?: { sortOrder?: number };
  };
  const savedSortOrder =
    typeof savedBody.item?.sortOrder === 'number' && Number.isFinite(savedBody.item.sortOrder)
      ? savedBody.item.sortOrder
      : existingSortOrder;

  const localRecord: PrivateAchievementRecord = {
    id,
    title: payload.title.trim(),
    organization: payload.organization.trim(),
    date: payload.date.trim(),
    description: payload.description.trim(),
    result: payload.result.trim(),
    fileName,
    mimeType,
    sizeBytes,
    isPublic,
    ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
    storagePath,
    blobUrl,
    createdAt,
    updatedAt: now,
    blob,
  };
  if (isPublic || !blobUrl) {
    await putLocalStoreRecord(ACHIEVEMENT_STORE, localRecord).catch(() => undefined);
  }

  return {
    meta: {
      id,
      title: localRecord.title,
      organization: localRecord.organization,
      date: localRecord.date,
      description: localRecord.description,
      result: localRecord.result,
      fileName,
      mimeType,
      sizeBytes,
      hasFile: Boolean((storagePath || blob) && fileName),
      isPublic,
      ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
      storagePath,
      ...(isPublic && blobUrl ? { blobUrl } : {}),
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType && mimeType !== 'application/pdf' ? blob : undefined,
  };
}

export async function reorderPrivateAchievements(orderedIds: string[]): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/credentials/achievement/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ orderedIds }),
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save achievement order.');
  }

  const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
  const localRecords = await listLocalStoreRecords<PrivateAchievementRecord>(
    ACHIEVEMENT_STORE,
  ).catch(() => []);
  await Promise.all(
    localRecords.map(async (rec) => {
      const nextOrder = orderMap.get(rec.id);
      if (nextOrder !== undefined && rec.sortOrder !== nextOrder) {
        await putLocalStoreRecord(ACHIEVEMENT_STORE, { ...rec, sortOrder: nextOrder }).catch(
          () => undefined,
        );
      }
    }),
  );
}

export async function deletePrivateAchievement(id: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/credentials/achievement/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete achievement.');
  }
  await deleteLocalStoreRecord(ACHIEVEMENT_STORE, id).catch(() => undefined);
}

// ---------- 3. Workshops & Trainings ----------

export async function listPrivateWorkshops(_isOwner = true): Promise<{
  items: WorkshopMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const imageBlobs: Record<string, Blob> = {};
  const items: WorkshopMeta[] = [];
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const remoteRows = snapshot.credentials?.workshops || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = row.mimeType as AllowedCertMime | undefined;
        const isPublic = Boolean(row.isPublic);
        if (row.filePath && mimeType && mimeType !== 'application/pdf') {
          const blob = await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic).catch(
            () => null,
          );
          if (blob) {
            imageBlobs[row.id] = blob;
          }
        }
        items.push({
          id: row.id,
          title: row.title,
          organization: row.organization,
          entryType: (row.entryType as WorkshopEntryType) || 'Workshop',
          durationOrDate: row.dateLabel,
          skills: Array.isArray(row.skills) ? row.skills : [],
          description: row.description || '',
          fileName: row.fileName,
          mimeType,
          sizeBytes: row.sizeBytes ? Number(row.sizeBytes) : undefined,
          hasFile: Boolean(row.filePath && row.fileName),
          isPublic,
          ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
            ? { sortOrder: row.sortOrder }
            : {}),
          storagePath: row.filePath,
          ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below if permitted
  }

  if (hasOwner || !serverSucceeded) {
    const localRecords = await listLocalStoreRecords<PrivateWorkshopRecord>(WORKSHOP_STORE).catch(
      () => [],
    );
    const existingIds = new Set(items.map((i) => i.id));
    for (const rec of localRecords) {
      const localPublic = rec.isPublic ?? true;
      if (!hasOwner && !localPublic) continue;
      if (!existingIds.has(rec.id)) {
        if (rec.blob && rec.mimeType && rec.mimeType !== 'application/pdf') {
          imageBlobs[rec.id] = rec.blob;
        }
        items.push({
          id: rec.id,
          title: rec.title,
          organization: rec.organization,
          entryType: rec.entryType,
          durationOrDate: rec.durationOrDate,
          skills: rec.skills,
          description: rec.description,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          hasFile: Boolean(rec.blob && rec.fileName),
          isPublic: localPublic,
          ...(typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder)
            ? { sortOrder: rec.sortOrder }
            : {}),
          storagePath: rec.storagePath,
          blobUrl: rec.blobUrl,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        });
      }
    }
  }

  items.sort(compareCertificatesByOrder);
  return { items, imageBlobs };
}

export async function getPrivateWorkshopRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateWorkshopRecord | null> {
  const hasOwner = Boolean(getOwnerSessionToken());
  let serverSucceeded = false;

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    serverSucceeded = snapshot.ok;
    const row = (snapshot.credentials?.workshops || []).find((w) => w.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const isPublic = Boolean(row.isPublic);
      const blob = row.filePath
        ? await fetchDocBlob(row.filePath, mimeType, row.blobUrl, isPublic)
        : undefined;
      return {
        id: row.id,
        title: row.title,
        organization: row.organization,
        entryType: (row.entryType as WorkshopEntryType) || 'Workshop',
        durationOrDate: row.dateLabel,
        skills: Array.isArray(row.skills) ? row.skills : [],
        description: row.description || '',
        fileName: row.fileName,
        mimeType: row.mimeType ? mimeType : undefined,
        sizeBytes: row.sizeBytes ? Number(row.sizeBytes) : undefined,
        isPublic,
        ...(typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
          ? { sortOrder: row.sortOrder }
          : {}),
        storagePath: row.filePath,
        ...(isPublic && row.blobUrl ? { blobUrl: row.blobUrl } : {}),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        blob: blob ?? undefined,
      };
    }
  } catch {
    // Fall back to local IndexedDB if permitted
  }

  if (serverSucceeded && !hasOwner) {
    return null;
  }
  const local = await getLocalStoreRecord<PrivateWorkshopRecord>(WORKSHOP_STORE, id).catch(
    () => null,
  );
  if (!local) return null;
  if (!hasOwner && local.isPublic === false) return null;
  return local;
}

export async function savePrivateWorkshop(
  payload: WorkshopInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: WorkshopMeta; imageBlob?: Blob }> {
  const authHeaders = getOwnerAuthHeaders();
  const existingLocal = payload.id
    ? await getLocalStoreRecord<PrivateWorkshopRecord>(WORKSHOP_STORE, payload.id).catch(() => null)
    : null;

  let existingRemoteRow: ServerCredentialRow | undefined;
  if (payload.id) {
    const snapshot = await fetchServerPortfolioSnapshot().catch(() => null);
    existingRemoteRow = snapshot?.credentials?.workshops?.find((w) => w.id === payload.id);
  }

  const isPublic =
    payload.isPublic !== undefined
      ? Boolean(payload.isPublic)
      : Boolean(existingRemoteRow?.isPublic ?? true);

  let fileName = payload.removeFile
    ? undefined
    : existingRemoteRow?.fileName ?? existingLocal?.fileName;
  let mimeType = payload.removeFile
    ? undefined
    : ((existingRemoteRow?.mimeType as AllowedCertMime | undefined) ?? existingLocal?.mimeType);
  let sizeBytes = payload.removeFile
    ? undefined
    : existingRemoteRow?.sizeBytes
      ? Number(existingRemoteRow.sizeBytes)
      : existingLocal?.sizeBytes;
  let blob = payload.removeFile ? undefined : existingLocal?.blob;
  let storagePath = payload.removeFile
    ? undefined
    : existingRemoteRow?.filePath ?? existingLocal?.storagePath;
  let blobUrl = payload.removeFile
    ? undefined
    : existingRemoteRow?.filePath
      ? existingRemoteRow.blobUrl
      : existingLocal?.blobUrl;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);

    const uploaded = await uploadBinaryDocument(
      'workshops',
      blob,
      fileName,
      mimeType,
      (pct) => onProgress?.(Math.max(50, pct)),
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  } else if (!payload.removeFile && !existingRemoteRow?.filePath && blob && mimeType && fileName) {
    const uploaded = await uploadBinaryDocument(
      'workshops',
      blob,
      fileName,
      mimeType,
      onProgress,
      { isPublic },
    );
    storagePath = uploaded.filePath;
    blobUrl = uploaded.blobUrl;
  }

  const now = new Date().toISOString();
  const id = payload.id || `work-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = existingRemoteRow?.createdAt ?? existingLocal?.createdAt ?? now;

  const saveResp = await fetch(`/api/portfolio/credentials/workshop/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      title: payload.title.trim(),
      organization: payload.organization.trim(),
      entryType: payload.entryType,
      dateLabel: payload.durationOrDate.trim(),
      skills: payload.skills,
      description: payload.description.trim(),
      removeFile: Boolean(payload.removeFile),
      filePath: storagePath,
      ...(blobUrl ? { blobUrl } : {}),
      fileName,
      mimeType,
      sizeBytes,
      isPublic,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save workshop entry.');
  }

  const existingSortOrder =
    typeof existingRemoteRow?.sortOrder === 'number' && Number.isFinite(existingRemoteRow.sortOrder)
      ? existingRemoteRow.sortOrder
      : typeof existingLocal?.sortOrder === 'number' && Number.isFinite(existingLocal.sortOrder)
        ? existingLocal.sortOrder
        : undefined;

  const savedBody = (await saveResp.json().catch(() => ({}))) as {
    item?: { sortOrder?: number };
  };
  const savedSortOrder =
    typeof savedBody.item?.sortOrder === 'number' && Number.isFinite(savedBody.item.sortOrder)
      ? savedBody.item.sortOrder
      : existingSortOrder;

  const localRecord: PrivateWorkshopRecord = {
    id,
    title: payload.title.trim(),
    organization: payload.organization.trim(),
    entryType: payload.entryType,
    durationOrDate: payload.durationOrDate.trim(),
    skills: payload.skills,
    description: payload.description.trim(),
    fileName,
    mimeType,
    sizeBytes,
    isPublic,
    ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
    storagePath,
    blobUrl,
    createdAt,
    updatedAt: now,
    blob,
  };
  if (isPublic || !blobUrl) {
    await putLocalStoreRecord(WORKSHOP_STORE, localRecord).catch(() => undefined);
  }

  return {
    meta: {
      id,
      title: localRecord.title,
      organization: localRecord.organization,
      entryType: localRecord.entryType,
      durationOrDate: localRecord.durationOrDate,
      skills: localRecord.skills,
      description: localRecord.description,
      fileName,
      mimeType,
      sizeBytes,
      hasFile: Boolean((storagePath || blob) && fileName),
      isPublic,
      ...(savedSortOrder !== undefined ? { sortOrder: savedSortOrder } : {}),
      storagePath,
      ...(isPublic && blobUrl ? { blobUrl } : {}),
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType && mimeType !== 'application/pdf' ? blob : undefined,
  };
}

export async function reorderPrivateWorkshops(orderedIds: string[]): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/credentials/workshop/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ orderedIds }),
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save workshop order.');
  }

  const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
  const localRecords = await listLocalStoreRecords<PrivateWorkshopRecord>(WORKSHOP_STORE).catch(
    () => [],
  );
  await Promise.all(
    localRecords.map(async (rec) => {
      const nextOrder = orderMap.get(rec.id);
      if (nextOrder !== undefined && rec.sortOrder !== nextOrder) {
        await putLocalStoreRecord(WORKSHOP_STORE, { ...rec, sortOrder: nextOrder }).catch(
          () => undefined,
        );
      }
    }),
  );
}

export async function deletePrivateWorkshop(id: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/credentials/workshop/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to delete workshop entry.');
  }
  await deleteLocalStoreRecord(WORKSHOP_STORE, id).catch(() => undefined);
}

// ---------- 4. Key Highlights (Problems Solved) ----------

export async function getKeyHighlightsConfig(): Promise<KeyHighlightsConfig | null> {
  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    if (snapshot.highlights) {
      return {
        id: 'main',
        problemsSolved: snapshot.highlights.problemsSolved || '',
        updatedAt: snapshot.highlights.updatedAt,
      };
    }
    if (snapshot.ok && snapshot.hasRemoteData) {
      return null;
    }
  } catch {
    // Fall back to local IndexedDB
  }

  return getLocalStoreRecord<KeyHighlightsConfig>(HIGHLIGHTS_STORE, 'main').catch(() => null);
}

export async function saveProblemsSolvedCount(value: string): Promise<KeyHighlightsConfig> {
  const authHeaders = getOwnerAuthHeaders();
  const problemsSolved = value.trim();

  const resp = await fetch('/api/portfolio/highlights', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ problemsSolved }),
  });

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Unable to save Problems Solved count.');
  }

  const data = (await resp.json()) as {
    highlights?: { problemsSolved: string; updatedAt: string };
  };
  const record: KeyHighlightsConfig = {
    id: 'main',
    problemsSolved: data.highlights?.problemsSolved ?? problemsSolved,
    updatedAt: data.highlights?.updatedAt ?? new Date().toISOString(),
  };

  await putLocalStoreRecord(HIGHLIGHTS_STORE, record).catch(() => undefined);
  return record;
}

export function formatCertFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getCertTypeLabel(mimeType: AllowedCertMime): string {
  switch (mimeType) {
    case 'application/pdf':
      return 'PDF';
    case 'image/jpeg':
      return 'JPG';
    case 'image/png':
      return 'PNG';
  }
}
