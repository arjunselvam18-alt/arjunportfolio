import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export type BlobAccessMode = 'public' | 'private';

export const ALLOWED_FOLDERS = new Set([
  'resume',
  'profile-photo',
  'marksheets',
  'certificates',
  'achievements',
  'workshops',
]);

export const ALLOWED_MARKSHEET_SLOTS = new Set([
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

export const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const FOLDER_ALLOWED_MIMES: Readonly<Record<string, ReadonlySet<string>>> = {
  resume: new Set(['application/pdf']),
  'profile-photo': new Set(['image/jpeg', 'image/png', 'image/webp']),
  marksheets: new Set(['application/pdf', 'image/jpeg', 'image/png']),
  certificates: new Set(['application/pdf', 'image/jpeg', 'image/png']),
  achievements: new Set(['application/pdf', 'image/jpeg', 'image/png']),
  workshops: new Set(['application/pdf', 'image/jpeg', 'image/png']),
};

export const ALLOWED_WORKSHOP_TYPES = new Set(['Workshop', 'Training', 'Internship']);

export function isMimeAllowedForFolder(folder: string, mimeType: string): boolean {
  const normalized = mimeType.split(';')[0].trim().toLowerCase();
  const allowed = FOLDER_ALLOWED_MIMES[folder];
  if (!allowed) return false;
  return allowed.has(normalized);
}

export interface OwnerCredential {
  email?: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface StoredFileMeta {
  filePath: string;
  blobUrl?: string;
  blobAccess?: BlobAccessMode;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isPublic?: boolean;
  updatedAt: string;
}

export interface StoredPhotoMeta {
  filePath: string | null;
  blobUrl?: string | null;
  blobAccess?: BlobAccessMode;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isPublic?: boolean;
  deleted: boolean;
  updatedAt: string;
}

export interface StoredCredentialItem {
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
  blobAccess?: BlobAccessMode;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  isPublic: boolean;
  sortOrder?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface PortfolioStore {
  initialized?: boolean;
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

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === '1' || process.env.VERCEL === 'true';
}

export function getLocalDataDir(): string {
  return path.resolve(
    (process.env.PORTFOLIO_DATA_DIR || '').trim() || path.join(process.cwd(), 'data'),
  );
}

export function getLocalFilesDir(): string {
  return path.join(getLocalDataDir(), 'files');
}

export function getLocalDbPath(): string {
  return path.join(getLocalDataDir(), 'portfolio-store.json');
}

export function createEmptyStore(): PortfolioStore {
  return {
    initialized: false,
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

export function sanitizeId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 100);
  return cleaned || `item-${Date.now()}`;
}

export function clampStr(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeUrl(value: unknown, maxLen = 1000): string {
  const trimmed = clampStr(value, maxLen);
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/api/documents/')
  ) {
    return trimmed;
  }
  return '';
}

export function sanitizeList(items: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => clampStr(item, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function isValidStoredRelativePath(relativePath: string): boolean {
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalizedRel.split('/');
  if (parts.length !== 2) return false;
  const [folder, fileName] = parts;
  if (!ALLOWED_FOLDERS.has(folder)) return false;
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return false;
  }
  return true;
}

export function resolveSafeFilePath(relativePath: string): string | null {
  if (!isValidStoredRelativePath(relativePath)) return null;
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const [folder, fileName] = normalizedRel.split('/');
  const filesDir = getLocalFilesDir();
  const resolved = path.resolve(filesDir, folder, fileName);
  const folderBase = path.resolve(filesDir, folder) + path.sep;
  if (!resolved.startsWith(folderBase)) return null;
  return resolved;
}

export function ensureLocalDirectoriesSync(): void {
  const dataDir = getLocalDataDir();
  const filesDir = getLocalFilesDir();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(filesDir, { recursive: true });
  for (const folder of ALLOWED_FOLDERS) {
    fs.mkdirSync(path.join(filesDir, folder), { recursive: true });
  }
}

let writeLock: Promise<void> = Promise.resolve();
let storeCache: PortfolioStore | null = null;

export function loadLocalStoreSync(): PortfolioStore {
  if (storeCache) return storeCache;

  const dbPath = getLocalDbPath();
  if (!fs.existsSync(dbPath)) {
    storeCache = createEmptyStore();
    return storeCache;
  }

  try {
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PortfolioStore>;
    const empty = createEmptyStore();
    storeCache = {
      ...empty,
      ...parsed,
      initialized: Boolean(parsed.initialized ?? parsed.profile),
      marksheets: parsed.marksheets || {},
      credentials: {
        certificates: parsed.credentials?.certificates || [],
        achievements: parsed.credentials?.achievements || [],
        workshops: parsed.credentials?.workshops || [],
      },
      contactMessages: Array.isArray(parsed.contactMessages) ? parsed.contactMessages : [],
    };
    return storeCache;
  } catch {
    storeCache = createEmptyStore();
    return storeCache;
  }
}

export async function persistLocalStore(next: PortfolioStore): Promise<void> {
  if (isVercelRuntime()) {
    throw new Error('Local filesystem store cannot be written inside Vercel serverless runtime.');
  }
  storeCache = next;
  const dbPath = getLocalDbPath();
  const run = writeLock.then(async () => {
    ensureLocalDirectoriesSync();
    const tempPath = `${dbPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    await fsp.writeFile(tempPath, JSON.stringify(next, null, 2), 'utf8');
    await fsp.rename(tempPath, dbPath);
  });
  writeLock = run.catch(() => undefined);
  await run;
}

export async function deleteLocalFileIfUnused(filePath: string | null | undefined): Promise<void> {
  if (!filePath || isVercelRuntime()) return;
  const resolved = resolveSafeFilePath(filePath);
  if (!resolved) return;
  await fsp.unlink(resolved).catch(() => undefined);
}
