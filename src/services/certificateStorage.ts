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
  createdAt: string;
  updatedAt: string;
  blob: Blob;
}

export type CertificateMeta = Omit<PrivateCertificateRecord, 'blob'>;

export interface CertificateInputPayload {
  id?: string;
  title: string;
  organization: string;
  issueDate: string;
  category?: CertificateCategoryName;
  skills: string[];
  credentialId: string;
  credentialUrl: string;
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
  createdAt: string;
  updatedAt: string;
  blob?: Blob;
}

export type AchievementMeta = Omit<PrivateAchievementRecord, 'blob'> & {
  hasFile: boolean;
};

export interface AchievementInputPayload {
  id?: string;
  title: string;
  organization: string;
  date: string;
  description: string;
  result: string;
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
  createdAt: string;
  updatedAt: string;
  blob?: Blob;
}

export type WorkshopMeta = Omit<PrivateWorkshopRecord, 'blob'> & {
  hasFile: boolean;
};

export interface WorkshopInputPayload {
  id?: string;
  title: string;
  organization: string;
  entryType: WorkshopEntryType;
  durationOrDate: string;
  skills: string[];
  description: string;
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

function openCertDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Private browser storage (IndexedDB) is not available in this browser.'));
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
      reject(request.error ?? new Error('Unable to open private credentials storage.'));
  });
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

  const hasAllowedExt =
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png');

  if (!detectedMime || !hasAllowedExt) {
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

// ---------- 1. Certificates ----------

export async function listPrivateCertificates(): Promise<{
  items: CertificateMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CERT_STORE, 'readonly');
    const store = tx.objectStore(CERT_STORE);
    const req = store.getAll();

    req.onsuccess = () => {
      const records = ((req.result as PrivateCertificateRecord[]) || []).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      const imageBlobs: Record<string, Blob> = {};
      const items: CertificateMeta[] = records.map((rec) => {
        if (rec.mimeType !== 'application/pdf') {
          imageBlobs[rec.id] = rec.blob;
        }
        return {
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
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        };
      });

      resolve({ items, imageBlobs });
    };

    req.onerror = () => reject(req.error ?? new Error('Failed to load certificates.'));
    tx.oncomplete = () => db.close();
  });
}

export async function savePrivateCertificate(
  payload: CertificateInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: CertificateMeta; imageBlob?: Blob }> {
  const existing = payload.id ? await getPrivateCertificateRecord(payload.id) : null;

  if (!existing && !payload.file) {
    throw new Error('Please upload a PDF, JPG, or PNG certificate file.');
  }

  let fileName = existing?.fileName ?? '';
  let mimeType: AllowedCertMime = existing?.mimeType ?? 'application/pdf';
  let sizeBytes = existing?.sizeBytes ?? 0;
  let blob = existing?.blob as Blob;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);
  }

  const now = new Date().toISOString();
  const id = payload.id || `cert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const record: PrivateCertificateRecord = {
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
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    blob,
  };

  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CERT_STORE, 'readwrite');
    const store = tx.objectStore(CERT_STORE);
    const req = store.put(record);

    req.onsuccess = () => {
      resolve({
        meta: {
          id: record.id,
          title: record.title,
          organization: record.organization,
          issueDate: record.issueDate,
          category: record.category,
          skills: record.skills,
          credentialId: record.credentialId,
          credentialUrl: record.credentialUrl,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        },
        imageBlob: record.mimeType !== 'application/pdf' ? record.blob : undefined,
      });
    };

    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage limit reached. Delete an older file or upload a smaller one.'));
      } else {
        reject(err ?? new Error('Unable to save certificate privately.'));
      }
    };

    tx.oncomplete = () => db.close();
  });
}

export async function getPrivateCertificateRecord(
  id: string,
): Promise<PrivateCertificateRecord | null> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CERT_STORE, 'readonly');
    const store = tx.objectStore(CERT_STORE);
    const req = store.get(id);

    req.onsuccess = () => resolve((req.result as PrivateCertificateRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Unable to read certificate record.'));
    tx.oncomplete = () => db.close();
  });
}

export async function deletePrivateCertificate(id: string): Promise<void> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CERT_STORE, 'readwrite');
    const store = tx.objectStore(CERT_STORE);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete certificate.'));
    tx.oncomplete = () => db.close();
  });
}

// ---------- 2. Achievements ----------

export async function listPrivateAchievements(): Promise<{
  items: AchievementMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACHIEVEMENT_STORE, 'readonly');
    const store = tx.objectStore(ACHIEVEMENT_STORE);
    const req = store.getAll();

    req.onsuccess = () => {
      const records = ((req.result as PrivateAchievementRecord[]) || []).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      const imageBlobs: Record<string, Blob> = {};
      const items: AchievementMeta[] = records.map((rec) => {
        if (rec.blob && rec.mimeType && rec.mimeType !== 'application/pdf') {
          imageBlobs[rec.id] = rec.blob;
        }
        return {
          id: rec.id,
          title: rec.title,
          organization: rec.organization,
          date: rec.date,
          description: rec.description,
          result: rec.result,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          sizeBytes: rec.sizeBytes,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          hasFile: Boolean(rec.blob && rec.fileName),
        };
      });

      resolve({ items, imageBlobs });
    };

    req.onerror = () => reject(req.error ?? new Error('Failed to load achievements.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getPrivateAchievementRecord(
  id: string,
): Promise<PrivateAchievementRecord | null> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACHIEVEMENT_STORE, 'readonly');
    const store = tx.objectStore(ACHIEVEMENT_STORE);
    const req = store.get(id);

    req.onsuccess = () => resolve((req.result as PrivateAchievementRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Unable to read achievement record.'));
    tx.oncomplete = () => db.close();
  });
}

export async function savePrivateAchievement(
  payload: AchievementInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: AchievementMeta; imageBlob?: Blob }> {
  const existing = payload.id ? await getPrivateAchievementRecord(payload.id) : null;

  let fileName = payload.removeFile ? undefined : existing?.fileName;
  let mimeType = payload.removeFile ? undefined : existing?.mimeType;
  let sizeBytes = payload.removeFile ? undefined : existing?.sizeBytes;
  let blob = payload.removeFile ? undefined : existing?.blob;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);
  }

  const now = new Date().toISOString();
  const id = payload.id || `ach-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const record: PrivateAchievementRecord = {
    id,
    title: payload.title.trim(),
    organization: payload.organization.trim(),
    date: payload.date.trim(),
    description: payload.description.trim(),
    result: payload.result.trim(),
    fileName,
    mimeType,
    sizeBytes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    blob,
  };

  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACHIEVEMENT_STORE, 'readwrite');
    const store = tx.objectStore(ACHIEVEMENT_STORE);
    const req = store.put(record);

    req.onsuccess = () => {
      resolve({
        meta: {
          id: record.id,
          title: record.title,
          organization: record.organization,
          date: record.date,
          description: record.description,
          result: record.result,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          hasFile: Boolean(record.blob && record.fileName),
        },
        imageBlob:
          record.blob && record.mimeType && record.mimeType !== 'application/pdf'
            ? record.blob
            : undefined,
      });
    };

    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage limit reached. Delete an older file or upload a smaller one.'));
      } else {
        reject(err ?? new Error('Unable to save achievement.'));
      }
    };

    tx.oncomplete = () => db.close();
  });
}

export async function deletePrivateAchievement(id: string): Promise<void> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ACHIEVEMENT_STORE, 'readwrite');
    const store = tx.objectStore(ACHIEVEMENT_STORE);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete achievement.'));
    tx.oncomplete = () => db.close();
  });
}

// ---------- 3. Workshops & Trainings ----------

export async function listPrivateWorkshops(): Promise<{
  items: WorkshopMeta[];
  imageBlobs: Record<string, Blob>;
}> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WORKSHOP_STORE, 'readonly');
    const store = tx.objectStore(WORKSHOP_STORE);
    const req = store.getAll();

    req.onsuccess = () => {
      const records = ((req.result as PrivateWorkshopRecord[]) || []).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      const imageBlobs: Record<string, Blob> = {};
      const items: WorkshopMeta[] = records.map((rec) => {
        if (rec.blob && rec.mimeType && rec.mimeType !== 'application/pdf') {
          imageBlobs[rec.id] = rec.blob;
        }
        return {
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
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          hasFile: Boolean(rec.blob && rec.fileName),
        };
      });

      resolve({ items, imageBlobs });
    };

    req.onerror = () => reject(req.error ?? new Error('Failed to load workshops and trainings.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getPrivateWorkshopRecord(
  id: string,
): Promise<PrivateWorkshopRecord | null> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WORKSHOP_STORE, 'readonly');
    const store = tx.objectStore(WORKSHOP_STORE);
    const req = store.get(id);

    req.onsuccess = () => resolve((req.result as PrivateWorkshopRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Unable to read workshop record.'));
    tx.oncomplete = () => db.close();
  });
}

export async function savePrivateWorkshop(
  payload: WorkshopInputPayload,
  onProgress?: (percent: number) => void,
): Promise<{ meta: WorkshopMeta; imageBlob?: Blob }> {
  const existing = payload.id ? await getPrivateWorkshopRecord(payload.id) : null;

  let fileName = payload.removeFile ? undefined : existing?.fileName;
  let mimeType = payload.removeFile ? undefined : existing?.mimeType;
  let sizeBytes = payload.removeFile ? undefined : existing?.sizeBytes;
  let blob = payload.removeFile ? undefined : existing?.blob;

  if (payload.file) {
    const validation = validateCertificateFile(payload.file);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    fileName = payload.file.name;
    mimeType = validation.mimeType;
    sizeBytes = payload.file.size;
    blob = await readFileAsBlobWithProgress(payload.file, validation.mimeType, onProgress);
  }

  const now = new Date().toISOString();
  const id = payload.id || `work-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const record: PrivateWorkshopRecord = {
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
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    blob,
  };

  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WORKSHOP_STORE, 'readwrite');
    const store = tx.objectStore(WORKSHOP_STORE);
    const req = store.put(record);

    req.onsuccess = () => {
      resolve({
        meta: {
          id: record.id,
          title: record.title,
          organization: record.organization,
          entryType: record.entryType,
          durationOrDate: record.durationOrDate,
          skills: record.skills,
          description: record.description,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          hasFile: Boolean(record.blob && record.fileName),
        },
        imageBlob:
          record.blob && record.mimeType && record.mimeType !== 'application/pdf'
            ? record.blob
            : undefined,
      });
    };

    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage limit reached. Delete an older file or upload a smaller one.'));
      } else {
        reject(err ?? new Error('Unable to save workshop entry.'));
      }
    };

    tx.oncomplete = () => db.close();
  });
}

export async function deletePrivateWorkshop(id: string): Promise<void> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WORKSHOP_STORE, 'readwrite');
    const store = tx.objectStore(WORKSHOP_STORE);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('Failed to delete workshop entry.'));
    tx.oncomplete = () => db.close();
  });
}

// ---------- 4. Key Highlights (Problems Solved) ----------

export async function getKeyHighlightsConfig(): Promise<KeyHighlightsConfig | null> {
  const db = await openCertDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(HIGHLIGHTS_STORE, 'readonly');
    const store = tx.objectStore(HIGHLIGHTS_STORE);
    const req = store.get('main');

    req.onsuccess = () => resolve((req.result as KeyHighlightsConfig | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load highlight settings.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveProblemsSolvedCount(value: string): Promise<KeyHighlightsConfig> {
  const db = await openCertDb();
  const record: KeyHighlightsConfig = {
    id: 'main',
    problemsSolved: value.trim(),
    updatedAt: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(HIGHLIGHTS_STORE, 'readwrite');
    const store = tx.objectStore(HIGHLIGHTS_STORE);
    const req = store.put(record);

    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error ?? new Error('Unable to save Problems Solved count.'));
    tx.oncomplete = () => db.close();
  });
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
