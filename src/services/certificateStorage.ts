import {
  getOwnerAuthHeaders,
  getPublicDocumentUrl,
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
  storagePath?: string;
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
  storagePath?: string;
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
  storagePath?: string;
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

async function fetchPublicDocBlob(filePath: string, mimeType: AllowedCertMime): Promise<Blob | null> {
  const url = getPublicDocumentUrl(filePath);
  if (!url) return null;
  const resp = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (!resp || !resp.ok) return null;
  const rawBlob = await resp.blob();
  return rawBlob.type ? rawBlob : rawBlob.slice(0, rawBlob.size, mimeType);
}

async function fetchServerPortfolioSnapshot(): Promise<{
  credentials?: {
    certificates?: ServerCredentialRow[];
    achievements?: ServerCredentialRow[];
    workshops?: ServerCredentialRow[];
  };
  highlights?: { problemsSolved: string; updatedAt: string } | null;
}> {
  const resp = await fetch('/api/portfolio', { cache: 'no-store' });
  if (!resp.ok) return {};
  return (await resp.json()) as {
    credentials?: {
      certificates?: ServerCredentialRow[];
      achievements?: ServerCredentialRow[];
      workshops?: ServerCredentialRow[];
    };
    highlights?: { problemsSolved: string; updatedAt: string } | null;
  };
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

export async function listPrivateCertificates(_isOwner = true): Promise<{
  items: CertificateMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const imageBlobs: Record<string, Blob> = {};
  const items: CertificateMeta[] = [];

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const remoteRows = snapshot.credentials?.certificates || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
        if (row.filePath && mimeType !== 'application/pdf') {
          const blob = await fetchPublicDocBlob(row.filePath, mimeType).catch(() => null);
          if (blob) {
            imageBlobs[row.id] = blob;
          }
        }
        items.push({
          id: row.id,
          title: row.title,
          organization: row.organization,
          issueDate: row.dateLabel,
          skills: Array.isArray(row.skills) ? row.skills : [],
          credentialId: row.credentialId || '',
          credentialUrl: row.credentialUrl || '',
          fileName: row.fileName || 'certificate.pdf',
          mimeType,
          sizeBytes: Number(row.sizeBytes) || 0,
          isPublic: true,
          storagePath: row.filePath,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below
  }

  const localRecords = await listLocalStoreRecords<PrivateCertificateRecord>(CERT_STORE).catch(
    () => [],
  );
  const existingIds = new Set(items.map((i) => i.id));
  for (const rec of localRecords) {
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
        isPublic: true,
        storagePath: rec.storagePath,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { items, imageBlobs };
}

export async function getPrivateCertificateRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateCertificateRecord | null> {
  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const row = (snapshot.credentials?.certificates || []).find((c) => c.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const blob = row.filePath ? await fetchPublicDocBlob(row.filePath, mimeType) : null;
      if (blob) {
        return {
          id: row.id,
          title: row.title,
          organization: row.organization,
          issueDate: row.dateLabel,
          skills: Array.isArray(row.skills) ? row.skills : [],
          credentialId: row.credentialId || '',
          credentialUrl: row.credentialUrl || '',
          fileName: row.fileName || 'certificate.pdf',
          mimeType,
          sizeBytes: Number(row.sizeBytes) || blob.size,
          isPublic: true,
          storagePath: row.filePath,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          blob,
        };
      }
    }
  } catch {
    // Fall back to local IndexedDB
  }

  return getLocalStoreRecord<PrivateCertificateRecord>(CERT_STORE, id);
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

  let fileName = existingRemoteRow?.fileName ?? existingLocal?.fileName ?? '';
  let mimeType: AllowedCertMime =
    (existingRemoteRow?.mimeType as AllowedCertMime) ?? existingLocal?.mimeType ?? 'application/pdf';
  let sizeBytes = Number(existingRemoteRow?.sizeBytes ?? existingLocal?.sizeBytes ?? 0);
  let blob = existingLocal?.blob;
  let storagePath = existingRemoteRow?.filePath ?? existingLocal?.storagePath;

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
    );
    storagePath = uploaded.filePath;
  } else if (!existingRemoteRow?.filePath && blob) {
    const uploaded = await uploadBinaryDocument(
      'certificates',
      blob,
      fileName || 'certificate.pdf',
      mimeType,
      onProgress,
    );
    storagePath = uploaded.filePath;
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
      skills: payload.skills,
      credentialId: payload.credentialId.trim(),
      credentialUrl: payload.credentialUrl.trim(),
      filePath: storagePath,
      fileName,
      mimeType,
      sizeBytes,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save certificate.');
  }

  if (blob) {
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
      isPublic: true,
      storagePath,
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
      isPublic: true,
      storagePath,
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType !== 'application/pdf' ? blob : undefined,
  };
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

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const remoteRows = snapshot.credentials?.achievements || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = row.mimeType as AllowedCertMime | undefined;
        if (row.filePath && mimeType && mimeType !== 'application/pdf') {
          const blob = await fetchPublicDocBlob(row.filePath, mimeType).catch(() => null);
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
          isPublic: true,
          storagePath: row.filePath,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below
  }

  const localRecords = await listLocalStoreRecords<PrivateAchievementRecord>(ACHIEVEMENT_STORE).catch(
    () => [],
  );
  const existingIds = new Set(items.map((i) => i.id));
  for (const rec of localRecords) {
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
        isPublic: true,
        storagePath: rec.storagePath,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { items, imageBlobs };
}

export async function getPrivateAchievementRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateAchievementRecord | null> {
  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const row = (snapshot.credentials?.achievements || []).find((a) => a.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const blob = row.filePath ? await fetchPublicDocBlob(row.filePath, mimeType) : undefined;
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
        isPublic: true,
        storagePath: row.filePath,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        blob: blob ?? undefined,
      };
    }
  } catch {
    // Fall back to local IndexedDB
  }

  return getLocalStoreRecord<PrivateAchievementRecord>(ACHIEVEMENT_STORE, id);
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
    );
    storagePath = uploaded.filePath;
  } else if (!payload.removeFile && !existingRemoteRow?.filePath && blob && mimeType && fileName) {
    const uploaded = await uploadBinaryDocument(
      'achievements',
      blob,
      fileName,
      mimeType,
      onProgress,
    );
    storagePath = uploaded.filePath;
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
      fileName,
      mimeType,
      sizeBytes,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save achievement.');
  }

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
    isPublic: true,
    storagePath,
    createdAt,
    updatedAt: now,
    blob,
  };
  await putLocalStoreRecord(ACHIEVEMENT_STORE, localRecord).catch(() => undefined);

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
      isPublic: true,
      storagePath,
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType && mimeType !== 'application/pdf' ? blob : undefined,
  };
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

  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const remoteRows = snapshot.credentials?.workshops || [];
    await Promise.all(
      remoteRows.map(async (row) => {
        const mimeType = row.mimeType as AllowedCertMime | undefined;
        if (row.filePath && mimeType && mimeType !== 'application/pdf') {
          const blob = await fetchPublicDocBlob(row.filePath, mimeType).catch(() => null);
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
          isPublic: true,
          storagePath: row.filePath,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }),
    );
  } catch {
    // Fall back to local IndexedDB below
  }

  const localRecords = await listLocalStoreRecords<PrivateWorkshopRecord>(WORKSHOP_STORE).catch(
    () => [],
  );
  const existingIds = new Set(items.map((i) => i.id));
  for (const rec of localRecords) {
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
        isPublic: true,
        storagePath: rec.storagePath,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { items, imageBlobs };
}

export async function getPrivateWorkshopRecord(
  id: string,
  _isOwner = true,
): Promise<PrivateWorkshopRecord | null> {
  try {
    const snapshot = await fetchServerPortfolioSnapshot();
    const row = (snapshot.credentials?.workshops || []).find((w) => w.id === id);
    if (row) {
      const mimeType = (row.mimeType as AllowedCertMime) || 'application/pdf';
      const blob = row.filePath ? await fetchPublicDocBlob(row.filePath, mimeType) : undefined;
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
        isPublic: true,
        storagePath: row.filePath,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        blob: blob ?? undefined,
      };
    }
  } catch {
    // Fall back to local IndexedDB
  }

  return getLocalStoreRecord<PrivateWorkshopRecord>(WORKSHOP_STORE, id);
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
    );
    storagePath = uploaded.filePath;
  } else if (!payload.removeFile && !existingRemoteRow?.filePath && blob && mimeType && fileName) {
    const uploaded = await uploadBinaryDocument(
      'workshops',
      blob,
      fileName,
      mimeType,
      onProgress,
    );
    storagePath = uploaded.filePath;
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
      fileName,
      mimeType,
      sizeBytes,
      createdAt,
    }),
  });

  if (!saveResp.ok) {
    const errBody = (await saveResp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Failed to save workshop entry.');
  }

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
    isPublic: true,
    storagePath,
    createdAt,
    updatedAt: now,
    blob,
  };
  await putLocalStoreRecord(WORKSHOP_STORE, localRecord).catch(() => undefined);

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
      isPublic: true,
      storagePath,
      createdAt,
      updatedAt: now,
    },
    imageBlob: blob && mimeType && mimeType !== 'application/pdf' ? blob : undefined,
  };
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
