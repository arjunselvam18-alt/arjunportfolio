import crypto from 'node:crypto';
import {
  deleteBlobUrlIfUnused,
  inferBlobAccessFromUrl,
  moveBlobBetweenStores,
  resolveTargetBlobAccess,
  verifyUploadedBlob,
} from './blob.js';
import { getDb, isDatabaseConfigured } from './db.js';
import {
  ALLOWED_MARKSHEET_SLOTS,
  ALLOWED_WORKSHOP_TYPES,
  type BlobAccessMode,
  clampStr,
  deleteLocalFileIfUnused,
  isMimeAllowedForFolder,
  isValidStoredRelativePath,
  isVercelRuntime,
  loadLocalStoreSync,
  MAX_UPLOAD_BYTES,
  persistLocalStore,
  sanitizeId,
  sanitizeList,
  sanitizeUrl,
  type StoredContactMessage,
  type StoredCredentialItem,
  type StoredFileMeta,
  type StoredPhotoMeta,
} from './localStore.js';

export interface PortfolioSnapshotResponse {
  hasRemoteData: boolean;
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
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function safeTimestampInput(val: unknown, fallbackIso: string): string {
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val.trim());
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return fallbackIso;
}

function parseJsonArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function resolveStoredBlobAccess(
  rawAccess: unknown,
  blobUrl: string | null | undefined,
  isPublic: boolean,
  folder?: string,
): BlobAccessMode {
  if (folder === 'marksheets') return 'private';
  if (rawAccess === 'public' || rawAccess === 'private') return rawAccess;
  const inferred = inferBlobAccessFromUrl(blobUrl);
  if (inferred) return inferred;
  return isPublic ? 'public' : 'private';
}

function sanitizeFileMetaForClient(meta: StoredFileMeta): StoredFileMeta {
  const isPrivate = meta.blobAccess === 'private' || meta.isPublic !== true;
  if (!isPrivate) return meta;
  const { blobUrl: _omit, ...rest } = meta;
  return rest;
}

function sanitizePhotoMetaForClient(photo: StoredPhotoMeta): StoredPhotoMeta {
  if (photo.deleted) return photo;
  const isPrivate = photo.blobAccess === 'private' || photo.isPublic !== true;
  if (!isPrivate) return photo;
  const { blobUrl: _omit, ...rest } = photo;
  return rest;
}

function sanitizeCredentialForClient(item: StoredCredentialItem): StoredCredentialItem {
  const isPrivate = item.blobAccess === 'private' || item.isPublic !== true;
  if (!isPrivate) return item;
  const { blobUrl: _omit, ...rest } = item;
  return rest;
}

const VALID_REORDER_ID_RE = /^[a-zA-Z0-9_-]{1,100}$/;
const MAX_REORDER_ITEMS = 500;

function compareSkillsByOrder(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const orderDiff = Number(a.order ?? 0) - Number(b.order ?? 0);
  if (Number.isFinite(orderDiff) && orderDiff !== 0) return orderDiff;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

function compareCredentialsByOrder(a: StoredCredentialItem, b: StoredCredentialItem): number {
  const aHas = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
  const bHas = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
  if (aHas && bHas && a.sortOrder !== b.sortOrder) {
    return (a.sortOrder as number) - (b.sortOrder as number);
  }
  if (aHas !== bHas) return aHas ? -1 : 1;
  const timeDiff = Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
  if (Number.isFinite(timeDiff) && timeDiff !== 0) return timeDiff;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

function isUndefinedColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  if (code === '42703') return true;
  const msg = String((err as { message?: string }).message || '');
  return /column\s+"?sort_order"?\s+does not exist/i.test(msg);
}

let credentialsSortColUrl: string | null = null;
let credentialsSortColPromise: Promise<boolean> | null = null;

async function ensureCredentialsSortOrderColumn(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (credentialsSortColPromise && credentialsSortColUrl === dbUrl) {
    return credentialsSortColPromise;
  }

  credentialsSortColUrl = dbUrl;
  const sql = getDb();
  credentialsSortColPromise = (async () => {
    try {
      await sql`SELECT sort_order FROM credentials LIMIT 0`;
      return true;
    } catch (err) {
      if (!isUndefinedColumnError(err)) {
        throw err;
      }
    }

    try {
      await sql.query('ALTER TABLE credentials ADD COLUMN IF NOT EXISTS sort_order INTEGER');
      await sql.query(
        'CREATE INDEX IF NOT EXISTS idx_credentials_kind_sort ON credentials (kind, sort_order ASC NULLS LAST, created_at DESC)',
      );
      return true;
    } catch {
      return false;
    }
  })().catch((err) => {
    credentialsSortColPromise = null;
    throw err;
  });

  const ok = await credentialsSortColPromise;
  if (!ok) {
    credentialsSortColPromise = null;
  }
  return ok;
}

async function markPortfolioInitialized(): Promise<void> {
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    if (!s.initialized) {
      await persistLocalStore({ ...s, initialized: true });
    }
    return;
  }

  const sql = getDb();
  await sql`
    INSERT INTO portfolio_meta (id, initialized, initialized_at, updated_at)
    VALUES ('main', TRUE, NOW(), NOW())
    ON CONFLICT (id) DO UPDATE SET
      initialized = TRUE,
      initialized_at = COALESCE(portfolio_meta.initialized_at, NOW()),
      updated_at = NOW()
  `;
}

function sanitizeProfileInput(b: Record<string, unknown>): Record<string, unknown> {
  return {
    name: clampStr(b.name, 100),
    role: clampStr(b.role, 120),
    headline: clampStr(b.headline, 200),
    intro: clampStr(b.intro, 800),
    bio: clampStr(b.bio, 2000),
    location: clampStr(b.location, 120),
    email: clampStr(b.email, 160),
    githubUrl: sanitizeUrl(b.githubUrl, 400),
    linkedinUrl: sanitizeUrl(b.linkedinUrl, 400),
    avatarUrl: sanitizeUrl(b.avatarUrl, 1000),
    careerGoals: clampStr(b.careerGoals, 1000),
    availability: clampStr(b.availability, 200),
    technicalInterests: sanitizeList(b.technicalInterests, 12, 80),
    strengths: sanitizeList(b.strengths, 12, 80),
    primaryCtaLabel: clampStr(b.primaryCtaLabel, 60),
    primaryCtaTarget: clampStr(b.primaryCtaTarget, 40) || 'projects',
    secondaryCtaLabel: clampStr(b.secondaryCtaLabel, 60),
    secondaryCtaTarget: clampStr(b.secondaryCtaTarget, 40) || 'resume-download',
    heroCohortLabel: clampStr(b.heroCohortLabel, 80),
    heroHighlightAvailability: clampStr(b.heroHighlightAvailability, 200),
  };
}

function sanitizeSkillInput(id: string, b: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    name: clampStr(b.name, 100),
    category: b.category === 'learning' || b.category === 'soft' ? b.category : 'technical',
    level: clampStr(b.level, 40) || 'Intermediate',
    description: clampStr(b.description, 300),
    order: Math.max(0, Math.min(500, Math.floor(Number(b.order) || 0))),
    isPublic: b.isPublic !== false,
    subGroup: b.subGroup ? clampStr(b.subGroup, 40) : undefined,
    learningCategory: b.learningCategory ? clampStr(b.learningCategory, 80) : undefined,
    learningStatus: b.learningStatus ? clampStr(b.learningStatus, 40) : undefined,
    icon: b.icon ? clampStr(b.icon, 40) : undefined,
  };
}

function sanitizeCodingProfileInput(id: string, b: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    platform: clampStr(b.platform, 60),
    username: clampStr(b.username, 100),
    profileUrl: sanitizeUrl(b.profileUrl, 400),
    order: Math.max(0, Math.min(100, Math.floor(Number(b.order) || 0))),
    isPublic: b.isPublic !== false,
  };
}

function sanitizeProjectInput(id: string, b: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    title: clampStr(b.title, 120),
    shortDescription: clampStr(b.shortDescription, 500),
    fullDetails: clampStr(b.fullDetails, 3000),
    technologies: sanitizeList(b.technologies, 15, 50),
    status: clampStr(b.status, 60) || 'Active',
    githubUrl: sanitizeUrl(b.githubUrl, 400),
    liveUrl: sanitizeUrl(b.liveUrl, 400),
    imageUrl: sanitizeUrl(b.imageUrl, 1000),
    featured: Boolean(b.featured),
    order: Math.max(0, Math.min(100, Math.floor(Number(b.order) || 0))),
    isPublic: b.isPublic !== false,
    overview: clampStr(b.overview, 1500),
    problemStatement: clampStr(b.problemStatement, 1500),
    solution: clampStr(b.solution, 1500),
    keyFeatures: sanitizeList(b.keyFeatures, 20, 200),
    roleIntro: clampStr(b.roleIntro, 200),
    roleContributions: sanitizeList(b.roleContributions, 20, 200),
    challengesAndLearning: sanitizeList(b.challengesAndLearning, 20, 200),
    statusDetail: clampStr(b.statusDetail, 1000),
  };
}

function sanitizeEducationInput(b: Record<string, unknown>): Record<string, unknown> {
  return {
    tenthSchoolName: clampStr(b.tenthSchoolName, 200),
    tenthPercentage: clampStr(b.tenthPercentage, 30),
    tenthMarksheetUrl: '',
    tenthMarksheetName: '',
    twelfthSchoolName: clampStr(b.twelfthSchoolName, 200),
    twelfthPercentage: clampStr(b.twelfthPercentage, 30),
    twelfthMarksheetUrl: '',
    twelfthMarksheetName: '',
    collegeName: clampStr(b.collegeName, 200),
    collegeLocation: clampStr(b.collegeLocation, 120) || 'Chennai, Tamil Nadu',
    degree: clampStr(b.degree, 200),
    duration: clampStr(b.duration, 60),
    currentYear: clampStr(b.currentYear, 60),
    currentCgpa: clampStr(b.currentCgpa, 30),
  };
}

function filterSnapshotForVisibility(
  snapshot: PortfolioSnapshotResponse,
  isOwner: boolean,
): PortfolioSnapshotResponse {
  // Always strip raw private Blob URLs from snapshots, even for owner sessions;
  // private documents are always downloaded via the authenticated proxy endpoint.
  const cleanResume = snapshot.resume ? sanitizeFileMetaForClient(snapshot.resume) : null;
  const cleanPhoto = snapshot.profilePhoto
    ? sanitizePhotoMetaForClient(snapshot.profilePhoto)
    : null;
  const cleanMarksheets: Record<string, StoredFileMeta & { slotId: string }> = {};
  for (const [slotId, item] of Object.entries(snapshot.marksheets || {})) {
    cleanMarksheets[slotId] = {
      ...(sanitizeFileMetaForClient(item) as StoredFileMeta),
      slotId,
      isPublic: false,
      blobAccess: 'private',
    };
  }
  const cleanCreds = {
    certificates: (snapshot.credentials.certificates || []).map(sanitizeCredentialForClient),
    achievements: (snapshot.credentials.achievements || []).map(sanitizeCredentialForClient),
    workshops: (snapshot.credentials.workshops || []).map(sanitizeCredentialForClient),
  };

  if (isOwner) {
    return {
      ...snapshot,
      resume: cleanResume,
      profilePhoto: cleanPhoto,
      marksheets: cleanMarksheets,
      credentials: cleanCreds,
    };
  }

  const visibleResume = cleanResume && cleanResume.isPublic === true ? cleanResume : null;

  let visiblePhoto: StoredPhotoMeta | null = null;
  if (cleanPhoto) {
    if (cleanPhoto.deleted) {
      visiblePhoto = {
        filePath: null,
        blobUrl: null,
        fileName: '',
        mimeType: cleanPhoto.mimeType || 'image/jpeg',
        sizeBytes: 0,
        isPublic: false,
        deleted: true,
        updatedAt: cleanPhoto.updatedAt,
      };
    } else if (cleanPhoto.isPublic === true) {
      visiblePhoto = cleanPhoto;
    }
  }

  return {
    ...snapshot,
    skills: snapshot.skills ? snapshot.skills.filter((s) => s.isPublic !== false) : null,
    codingProfiles: snapshot.codingProfiles
      ? snapshot.codingProfiles.filter((c) => c.isPublic !== false)
      : null,
    projects: snapshot.projects ? snapshot.projects.filter((p) => p.isPublic !== false) : null,
    semesters: snapshot.semesters ? snapshot.semesters.filter((s) => s.isPublic !== false) : null,
    resume: visibleResume,
    profilePhoto: visiblePhoto,
    // Marksheets are strictly private and never included in unauthenticated responses
    marksheets: {},
    credentials: {
      certificates: cleanCreds.certificates.filter((c) => c.isPublic === true),
      achievements: cleanCreds.achievements.filter((a) => a.isPublic === true),
      workshops: cleanCreds.workshops.filter((w) => w.isPublic === true),
    },
  };
}

export async function getPortfolioSnapshot(isOwner: boolean): Promise<PortfolioSnapshotResponse> {
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const isInitialized = Boolean(s.initialized || s.profile);
    return filterSnapshotForVisibility(
      {
        hasRemoteData: isInitialized,
        profile: s.profile,
        skills: Array.isArray(s.skills) ? [...s.skills].sort(compareSkillsByOrder) : s.skills,
        codingProfiles: Array.isArray(s.codingProfiles)
          ? [...s.codingProfiles].sort(compareSkillsByOrder)
          : s.codingProfiles,
        projects: Array.isArray(s.projects)
          ? [...s.projects].sort(compareSkillsByOrder)
          : s.projects,
        education: s.education,
        semesters: s.semesters,
        highlights: s.highlights,
        resume: s.resume,
        profilePhoto: s.profilePhoto,
        marksheets: s.marksheets,
        credentials: {
          certificates: [...(s.credentials.certificates || [])].sort(compareCredentialsByOrder),
          achievements: [...(s.credentials.achievements || [])].sort(compareCredentialsByOrder),
          workshops: [...(s.credentials.workshops || [])].sort(compareCredentialsByOrder),
        },
      },
      isOwner,
    );
  }

  const sql = getDb();
  const [
    metaRows,
    profileRows,
    skillRows,
    codingRows,
    projectRows,
    eduRows,
    semesterRows,
    highlightRows,
    docRows,
    credRows,
  ] = await Promise.all([
    sql`SELECT initialized FROM portfolio_meta WHERE id = 'main' LIMIT 1`.catch(() => []),
    sql`SELECT * FROM portfolio_profile WHERE id = 'main' LIMIT 1`,
    sql`SELECT * FROM skills ORDER BY sort_order ASC, id ASC`,
    sql`SELECT * FROM coding_profiles ORDER BY sort_order ASC, id ASC`,
    sql`SELECT * FROM projects ORDER BY sort_order ASC, id ASC`,
    sql`SELECT * FROM education_profile WHERE id = 'main' LIMIT 1`,
    sql`SELECT * FROM semesters ORDER BY semester_number ASC`,
    sql`SELECT * FROM highlights WHERE id = 'main' LIMIT 1`,
    sql`SELECT * FROM portfolio_documents`,
    sql`SELECT * FROM credentials ORDER BY sort_order ASC NULLS LAST, created_at DESC, id ASC`.catch(
      async (err: unknown) => {
        if (!isUndefinedColumnError(err)) throw err;
        const added = await ensureCredentialsSortOrderColumn().catch(() => false);
        if (added) {
          return sql`SELECT * FROM credentials ORDER BY sort_order ASC NULLS LAST, created_at DESC, id ASC`;
        }
        return sql`SELECT * FROM credentials ORDER BY created_at DESC`;
      },
    ),
  ]);

  const metaRow = (metaRows as Array<{ initialized?: boolean }>)[0];
  const pRow = (profileRows as Array<Record<string, unknown>>)[0];
  const isInitialized = Boolean(metaRow?.initialized || pRow);

  const profile = pRow
    ? {
        name: String(pRow.name || ''),
        role: String(pRow.role || ''),
        headline: String(pRow.headline || ''),
        intro: String(pRow.intro || ''),
        bio: String(pRow.bio || ''),
        location: String(pRow.location || ''),
        email: String(pRow.email || ''),
        githubUrl: String(pRow.github_url || ''),
        linkedinUrl: String(pRow.linkedin_url || ''),
        avatarUrl: String(pRow.avatar_url || ''),
        careerGoals: String(pRow.career_goals || ''),
        availability: String(pRow.availability || ''),
        technicalInterests: parseJsonArray(pRow.technical_interests),
        strengths: parseJsonArray(pRow.strengths),
        primaryCtaLabel: String(pRow.primary_cta_label || 'Explore Projects'),
        primaryCtaTarget: String(pRow.primary_cta_target || 'projects'),
        secondaryCtaLabel: String(pRow.secondary_cta_label || 'Download Resume'),
        secondaryCtaTarget: String(pRow.secondary_cta_target || 'resume-download'),
        heroCohortLabel: String(pRow.hero_cohort_label || ''),
        heroHighlightAvailability: String(pRow.hero_highlight_availability || ''),
      }
    : null;

  const sRows = skillRows as Array<Record<string, unknown>>;
  const skills =
    sRows.length > 0 || isInitialized
      ? sRows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          category: String(r.category),
          subGroup: r.sub_group ? String(r.sub_group) : undefined,
          level: String(r.level || 'Intermediate'),
          description: String(r.description || ''),
          learningCategory: r.learning_category ? String(r.learning_category) : undefined,
          learningStatus: r.learning_status ? String(r.learning_status) : undefined,
          icon: r.icon ? String(r.icon) : undefined,
          order: Number(r.sort_order ?? 0),
          isPublic: Boolean(r.is_public),
        }))
      : null;

  const cRows = codingRows as Array<Record<string, unknown>>;
  const codingProfiles =
    cRows.length > 0 || isInitialized
      ? cRows.map((r) => ({
          id: String(r.id),
          platform: String(r.platform),
          username: String(r.username || ''),
          profileUrl: String(r.profile_url || ''),
          order: Number(r.sort_order ?? 0),
          isPublic: Boolean(r.is_public),
        }))
      : null;

  const prRows = projectRows as Array<Record<string, unknown>>;
  const projects =
    prRows.length > 0 || isInitialized
      ? prRows.map((r) => ({
          id: String(r.id),
          title: String(r.title),
          shortDescription: String(r.short_description || ''),
          fullDetails: String(r.full_details || ''),
          overview: String(r.overview || ''),
          problemStatement: String(r.problem_statement || ''),
          solution: String(r.solution || ''),
          keyFeatures: parseJsonArray(r.key_features),
          technologies: parseJsonArray(r.technologies),
          roleIntro: String(r.role_intro || ''),
          roleContributions: parseJsonArray(r.role_contributions),
          challengesAndLearning: parseJsonArray(r.challenges_and_learning),
          status: String(r.status || 'Active'),
          statusDetail: String(r.status_detail || ''),
          githubUrl: String(r.github_url || ''),
          liveUrl: String(r.live_url || ''),
          imageUrl: String(r.image_url || ''),
          featured: Boolean(r.featured),
          order: Number(r.sort_order ?? 0),
          isPublic: Boolean(r.is_public),
        }))
      : null;

  const eRow = (eduRows as Array<Record<string, unknown>>)[0];
  const education = eRow
    ? {
        tenthSchoolName: String(eRow.tenth_school_name || ''),
        tenthPercentage: String(eRow.tenth_percentage || ''),
        tenthMarksheetUrl: '',
        tenthMarksheetName: '',
        twelfthSchoolName: String(eRow.twelfth_school_name || ''),
        twelfthPercentage: String(eRow.twelfth_percentage || ''),
        twelfthMarksheetUrl: '',
        twelfthMarksheetName: '',
        collegeName: String(eRow.college_name || ''),
        collegeLocation: String(eRow.college_location || 'Chennai, Tamil Nadu'),
        degree: String(eRow.degree || ''),
        duration: String(eRow.duration || ''),
        currentYear: String(eRow.current_year || ''),
        currentCgpa: String(eRow.current_cgpa || ''),
      }
    : null;

  const semRows = semesterRows as Array<Record<string, unknown>>;
  const semesters =
    semRows.length > 0 || isInitialized
      ? semRows.map((r) => ({
          id: String(r.id),
          semesterNumber: Number(r.semester_number),
          sgpa: String(r.sgpa || ''),
          marksheetUrl: '',
          marksheetName: '',
          isPublic: Boolean(r.is_public),
        }))
      : null;

  const hRow = (highlightRows as Array<Record<string, unknown>>)[0];
  const highlights = hRow
    ? {
        problemsSolved: String(hRow.problems_solved || ''),
        updatedAt: toIso(hRow.updated_at),
      }
    : null;

  let resume: StoredFileMeta | null = null;
  let profilePhoto: StoredPhotoMeta | null = null;
  const marksheets: Record<string, StoredFileMeta & { slotId: string }> = {};

  for (const d of docRows as Array<Record<string, unknown>>) {
    const docKey = String(d.doc_key || '');
    const folder = String(d.folder || '');
    const blobUrl = d.blob_url ? String(d.blob_url) : undefined;
    const filePath = d.file_path ? String(d.file_path) : '';
    const isPublic = docKey.startsWith('marksheet:') ? false : Boolean(d.is_public);
    const blobAccess = resolveStoredBlobAccess(d.blob_access, blobUrl, isPublic, folder);
    const updatedAt = toIso(d.updated_at);

    if (docKey === 'resume' && !d.deleted && filePath) {
      resume = {
        filePath,
        ...(blobUrl ? { blobUrl } : {}),
        blobAccess,
        fileName: String(d.file_name || 'resume.pdf'),
        mimeType: String(d.mime_type || 'application/pdf'),
        sizeBytes: Number(d.size_bytes || 0),
        isPublic,
        updatedAt,
      };
    } else if (docKey === 'profile-photo') {
      profilePhoto = {
        filePath: d.deleted ? null : filePath || null,
        ...(blobUrl && !d.deleted ? { blobUrl } : { blobUrl: null }),
        blobAccess,
        fileName: String(d.file_name || ''),
        mimeType: String(d.mime_type || 'image/jpeg'),
        sizeBytes: Number(d.size_bytes || 0),
        isPublic,
        deleted: Boolean(d.deleted),
        updatedAt,
      };
    } else if (docKey.startsWith('marksheet:') && !d.deleted && filePath) {
      const slotId = docKey.slice('marksheet:'.length);
      if (ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
        marksheets[slotId] = {
          slotId,
          filePath,
          blobAccess: 'private',
          fileName: String(d.file_name || `${slotId}.pdf`),
          mimeType: String(d.mime_type || 'application/pdf'),
          sizeBytes: Number(d.size_bytes || 0),
          isPublic: false,
          updatedAt,
        };
      }
    }
  }

  const credentials: PortfolioSnapshotResponse['credentials'] = {
    certificates: [],
    achievements: [],
    workshops: [],
  };

  for (const r of credRows as Array<Record<string, unknown>>) {
    const kind = String(r.kind) as StoredCredentialItem['kind'];
    const blobUrl = r.blob_url ? String(r.blob_url) : undefined;
    const isPublic = Boolean(r.is_public);
    const blobAccess = resolveStoredBlobAccess(r.blob_access, blobUrl, isPublic);
    const item: StoredCredentialItem = {
      id: String(r.id),
      kind,
      title: String(r.title || ''),
      organization: String(r.organization || ''),
      dateLabel: String(r.date_label || ''),
      ...(r.category ? { category: String(r.category) } : {}),
      entryType: r.entry_type ? String(r.entry_type) : undefined,
      result: String(r.result || ''),
      description: String(r.description || ''),
      skills: parseJsonArray(r.skills),
      credentialId: String(r.credential_id || ''),
      credentialUrl: String(r.credential_url || ''),
      ...(blobUrl ? { blobUrl } : {}),
      blobAccess,
      ...(r.file_path ? { filePath: String(r.file_path) } : {}),
      ...(r.file_name ? { fileName: String(r.file_name) } : {}),
      ...(r.mime_type ? { mimeType: String(r.mime_type) } : {}),
      ...(r.size_bytes !== null && r.size_bytes !== undefined
        ? { sizeBytes: Number(r.size_bytes) }
        : {}),
      isPublic,
      ...(r.sort_order !== null &&
      r.sort_order !== undefined &&
      Number.isFinite(Number(r.sort_order))
        ? { sortOrder: Number(r.sort_order) }
        : {}),
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
    };

    if (kind === 'certificate') credentials.certificates.push(item);
    else if (kind === 'achievement') credentials.achievements.push(item);
    else if (kind === 'workshop') credentials.workshops.push(item);
  }

  return filterSnapshotForVisibility(
    {
      hasRemoteData: isInitialized,
      profile,
      skills,
      codingProfiles,
      projects,
      education,
      semesters,
      highlights,
      resume,
      profilePhoto,
      marksheets,
      credentials,
    },
    isOwner,
  );
}

export async function lookupDocumentAccess(
  relativePath: string,
  isOwner: boolean,
): Promise<{
  allowed: boolean;
  found: boolean;
  blobUrl?: string | null;
  blobAccess?: BlobAccessMode;
  isPublic?: boolean;
}> {
  const folder = relativePath.split('/')[0] || '';

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    if (s.resume?.filePath === relativePath) {
      const isPublic = s.resume.isPublic === true;
      return {
        allowed: isOwner || isPublic,
        found: true,
        blobUrl: s.resume.blobUrl,
        blobAccess: resolveStoredBlobAccess(s.resume.blobAccess, s.resume.blobUrl, isPublic, 'resume'),
        isPublic,
      };
    }
    if (s.profilePhoto && !s.profilePhoto.deleted && s.profilePhoto.filePath === relativePath) {
      const isPublic = s.profilePhoto.isPublic === true;
      return {
        allowed: isOwner || isPublic,
        found: true,
        blobUrl: s.profilePhoto.blobUrl,
        blobAccess: resolveStoredBlobAccess(
          s.profilePhoto.blobAccess,
          s.profilePhoto.blobUrl,
          isPublic,
          'profile-photo',
        ),
        isPublic,
      };
    }
    for (const ms of Object.values(s.marksheets || {})) {
      if (ms.filePath === relativePath) {
        // Marksheets are strictly owner-only private documents
        return {
          allowed: isOwner,
          found: true,
          blobUrl: ms.blobUrl,
          blobAccess: 'private',
          isPublic: false,
        };
      }
    }
    const allCreds = [
      ...s.credentials.certificates,
      ...s.credentials.achievements,
      ...s.credentials.workshops,
    ];
    for (const item of allCreds) {
      if (item.filePath === relativePath) {
        const isPublic = item.isPublic === true;
        return {
          allowed: isOwner || isPublic,
          found: true,
          blobUrl: item.blobUrl,
          blobAccess: resolveStoredBlobAccess(item.blobAccess, item.blobUrl, isPublic),
          isPublic,
        };
      }
    }
    return { allowed: isOwner, found: false };
  }

  const sql = getDb();
  const docRows = (await sql`
    SELECT folder, blob_url, blob_access, is_public, deleted
    FROM portfolio_documents
    WHERE file_path = ${relativePath} AND deleted = FALSE
    LIMIT 1
  `) as Array<{
    folder: string;
    blob_url: string | null;
    blob_access: string | null;
    is_public: boolean;
    deleted: boolean;
  }>;

  if (docRows.length > 0) {
    const row = docRows[0];
    const isMarksheet = row.folder === 'marksheets' || folder === 'marksheets';
    const isPublic = isMarksheet ? false : Boolean(row.is_public);
    const blobAccess = resolveStoredBlobAccess(row.blob_access, row.blob_url, isPublic, row.folder);
    return {
      allowed: isMarksheet ? isOwner : isOwner || isPublic,
      found: true,
      blobUrl: row.blob_url,
      blobAccess,
      isPublic,
    };
  }

  const credRows = (await sql`
    SELECT blob_url, blob_access, is_public
    FROM credentials
    WHERE file_path = ${relativePath}
    LIMIT 1
  `) as Array<{ blob_url: string | null; blob_access: string | null; is_public: boolean }>;

  if (credRows.length > 0) {
    const row = credRows[0];
    const isPublic = Boolean(row.is_public);
    const blobAccess = resolveStoredBlobAccess(row.blob_access, row.blob_url, isPublic);
    return {
      allowed: isOwner || isPublic,
      found: true,
      blobUrl: row.blob_url,
      blobAccess,
      isPublic,
    };
  }

  return { allowed: isOwner, found: false };
}

// ---------- Profile, Skills, Coding Profiles, Projects, Education, Semesters, Highlights ----------

export async function upsertPortfolioProfile(
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const nextProfile = sanitizeProfileInput(body);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    await persistLocalStore({ ...s, initialized: true, profile: nextProfile });
    return nextProfile;
  }

  const sql = getDb();
  await sql`
    INSERT INTO portfolio_profile (
      id, name, role, headline, intro, bio, location, email, github_url, linkedin_url,
      avatar_url, career_goals, availability, technical_interests, strengths,
      primary_cta_label, primary_cta_target, secondary_cta_label, secondary_cta_target,
      hero_cohort_label, hero_highlight_availability, updated_at
    ) VALUES (
      'main',
      ${nextProfile.name},
      ${nextProfile.role},
      ${nextProfile.headline},
      ${nextProfile.intro},
      ${nextProfile.bio},
      ${nextProfile.location},
      ${nextProfile.email},
      ${nextProfile.githubUrl},
      ${nextProfile.linkedinUrl},
      ${nextProfile.avatarUrl},
      ${nextProfile.careerGoals},
      ${nextProfile.availability},
      ${JSON.stringify(nextProfile.technicalInterests)}::jsonb,
      ${JSON.stringify(nextProfile.strengths)}::jsonb,
      ${nextProfile.primaryCtaLabel},
      ${nextProfile.primaryCtaTarget},
      ${nextProfile.secondaryCtaLabel},
      ${nextProfile.secondaryCtaTarget},
      ${nextProfile.heroCohortLabel},
      ${nextProfile.heroHighlightAvailability},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      role = EXCLUDED.role,
      headline = EXCLUDED.headline,
      intro = EXCLUDED.intro,
      bio = EXCLUDED.bio,
      location = EXCLUDED.location,
      email = EXCLUDED.email,
      github_url = EXCLUDED.github_url,
      linkedin_url = EXCLUDED.linkedin_url,
      avatar_url = EXCLUDED.avatar_url,
      career_goals = EXCLUDED.career_goals,
      availability = EXCLUDED.availability,
      technical_interests = EXCLUDED.technical_interests,
      strengths = EXCLUDED.strengths,
      primary_cta_label = EXCLUDED.primary_cta_label,
      primary_cta_target = EXCLUDED.primary_cta_target,
      secondary_cta_label = EXCLUDED.secondary_cta_label,
      secondary_cta_target = EXCLUDED.secondary_cta_target,
      hero_cohort_label = EXCLUDED.hero_cohort_label,
      hero_highlight_availability = EXCLUDED.hero_highlight_availability,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextProfile;
}

export async function upsertSkill(
  rawId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const id = sanitizeId(rawId);
  const nextSkill = sanitizeSkillInput(id, body);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.skills) ? s.skills : [];
    const found = existing.some((item) => item.id === id);
    const updated = found
      ? existing.map((item) => (item.id === id ? nextSkill : item))
      : [...existing, nextSkill];
    await persistLocalStore({ ...s, initialized: true, skills: updated });
    return nextSkill;
  }

  const sql = getDb();
  await sql`
    INSERT INTO skills (
      id, name, category, sub_group, level, description, learning_category,
      learning_status, icon, sort_order, is_public, updated_at
    ) VALUES (
      ${id},
      ${nextSkill.name},
      ${nextSkill.category},
      ${nextSkill.subGroup ?? null},
      ${nextSkill.level},
      ${nextSkill.description},
      ${nextSkill.learningCategory ?? null},
      ${nextSkill.learningStatus ?? null},
      ${nextSkill.icon ?? null},
      ${nextSkill.order},
      ${Boolean(nextSkill.isPublic)},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      category = EXCLUDED.category,
      sub_group = EXCLUDED.sub_group,
      level = EXCLUDED.level,
      description = EXCLUDED.description,
      learning_category = EXCLUDED.learning_category,
      learning_status = EXCLUDED.learning_status,
      icon = EXCLUDED.icon,
      sort_order = EXCLUDED.sort_order,
      is_public = EXCLUDED.is_public,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextSkill;
}

export async function reorderSkills(
  rawItems: unknown,
): Promise<{ updated: number } | { error: string }> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'A non-empty list of skill positions is required.' };
  }
  if (rawItems.length > MAX_REORDER_ITEMS) {
    return { error: `Cannot reorder more than ${MAX_REORDER_ITEMS} skills at once.` };
  }

  const seen = new Set<string>();
  const normalized: Array<{
    id: string;
    order: number;
    fallbackSkill: Record<string, unknown> | null;
  }> = [];

  for (const rawEntry of rawItems) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      return { error: 'Invalid skill reorder entry.' };
    }
    const entry = rawEntry as Record<string, unknown>;
    const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!VALID_REORDER_ID_RE.test(rawId)) {
      return { error: 'Each reordered skill must include a valid id.' };
    }
    if (seen.has(rawId)) {
      return { error: 'Duplicate skill id in reorder request.' };
    }
    seen.add(rawId);

    const orderNum = Number(entry.order);
    if (!Number.isFinite(orderNum)) {
      return { error: 'Each reordered skill must include a numeric order.' };
    }
    const order = Math.max(0, Math.min(500, Math.floor(orderNum)));

    let fallbackSkill: Record<string, unknown> | null = null;
    if (entry.skill && typeof entry.skill === 'object') {
      const candidate = sanitizeSkillInput(rawId, {
        ...(entry.skill as Record<string, unknown>),
        order,
      });
      if (String(candidate.name || '').trim()) {
        fallbackSkill = candidate;
      }
    }

    normalized.push({ id: rawId, order, fallbackSkill });
  }

  let updated = 0;

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const list = Array.isArray(s.skills) ? [...s.skills] : [];

    for (const item of normalized) {
      let idx = list.findIndex((existing) => String(existing.id || '') === item.id);
      if (idx === -1 && item.fallbackSkill) {
        const targetCategory = String(item.fallbackSkill.category || '');
        const targetName = String(item.fallbackSkill.name || '').trim().toLowerCase();
        idx = list.findIndex(
          (existing) =>
            String(existing.category || '') === targetCategory &&
            String(existing.name || '').trim().toLowerCase() === targetName,
        );
      }

      if (idx !== -1) {
        list[idx] = { ...list[idx], order: item.order };
        updated += 1;
      } else if (item.fallbackSkill) {
        list.push({ ...item.fallbackSkill, order: item.order });
        updated += 1;
      }
    }

    list.sort(compareSkillsByOrder);
    await persistLocalStore({ ...s, initialized: true, skills: list });
    return { updated };
  }

  const sql = getDb();
  for (const item of normalized) {
    const updatedById = (await sql`
      UPDATE skills
      SET sort_order = ${item.order}, updated_at = NOW()
      WHERE id = ${item.id}
      RETURNING id
    `) as Array<{ id: string }>;

    if (updatedById.length > 0) {
      updated += 1;
      continue;
    }

    if (!item.fallbackSkill) {
      continue;
    }

    const fb = item.fallbackSkill;
    const matchedByName = (await sql`
      SELECT id FROM skills
      WHERE category = ${fb.category}
        AND LOWER(BTRIM(name)) = LOWER(BTRIM(${fb.name}))
      LIMIT 1
    `) as Array<{ id: string }>;

    if (matchedByName[0]?.id) {
      await sql`
        UPDATE skills
        SET sort_order = ${item.order}, updated_at = NOW()
        WHERE id = ${String(matchedByName[0].id)}
      `;
      updated += 1;
      continue;
    }

    await sql`
      INSERT INTO skills (
        id, name, category, sub_group, level, description, learning_category,
        learning_status, icon, sort_order, is_public, updated_at
      ) VALUES (
        ${item.id},
        ${fb.name},
        ${fb.category},
        ${fb.subGroup ?? null},
        ${fb.level},
        ${fb.description},
        ${fb.learningCategory ?? null},
        ${fb.learningStatus ?? null},
        ${fb.icon ?? null},
        ${item.order},
        ${Boolean(fb.isPublic)},
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        sort_order = EXCLUDED.sort_order,
        updated_at = NOW()
    `;
    updated += 1;
  }

  await markPortfolioInitialized();
  return { updated };
}

export async function deleteSkillById(rawId: string): Promise<void> {
  const id = sanitizeId(rawId);
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.skills) ? s.skills : [];
    await persistLocalStore({ ...s, initialized: true, skills: existing.filter((item) => item.id !== id) });
    return;
  }

  const sql = getDb();
  await sql`DELETE FROM skills WHERE id = ${id}`;
  await markPortfolioInitialized();
}

export async function upsertCodingProfile(
  rawId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const id = sanitizeId(rawId);
  const nextCp = sanitizeCodingProfileInput(id, body);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.codingProfiles) ? s.codingProfiles : [];
    const found = existing.some((item) => item.id === id);
    const updated = found
      ? existing.map((item) => (item.id === id ? nextCp : item))
      : [...existing, nextCp];
    await persistLocalStore({ ...s, initialized: true, codingProfiles: updated });
    return nextCp;
  }

  const sql = getDb();
  await sql`
    INSERT INTO coding_profiles (
      id, platform, username, profile_url, sort_order, is_public, updated_at
    ) VALUES (
      ${id},
      ${nextCp.platform},
      ${nextCp.username},
      ${nextCp.profileUrl},
      ${nextCp.order},
      ${Boolean(nextCp.isPublic)},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      platform = EXCLUDED.platform,
      username = EXCLUDED.username,
      profile_url = EXCLUDED.profile_url,
      sort_order = EXCLUDED.sort_order,
      is_public = EXCLUDED.is_public,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextCp;
}

export async function reorderCodingProfiles(
  rawItems: unknown,
): Promise<{ updated: number } | { error: string }> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'A non-empty list of coding profile positions is required.' };
  }
  if (rawItems.length > MAX_REORDER_ITEMS) {
    return { error: `Cannot reorder more than ${MAX_REORDER_ITEMS} coding profiles at once.` };
  }

  const seen = new Set<string>();
  const normalized: Array<{
    id: string;
    order: number;
    fallbackProfile: Record<string, unknown> | null;
  }> = [];

  for (const rawEntry of rawItems) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      return { error: 'Invalid coding profile reorder entry.' };
    }
    const entry = rawEntry as Record<string, unknown>;
    const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!VALID_REORDER_ID_RE.test(rawId)) {
      return { error: 'Each reordered coding profile must include a valid id.' };
    }
    if (seen.has(rawId)) {
      return { error: 'Duplicate coding profile id in reorder request.' };
    }
    seen.add(rawId);

    const orderNum = Number(entry.order);
    if (!Number.isFinite(orderNum)) {
      return { error: 'Each reordered coding profile must include a numeric order.' };
    }
    const order = Math.max(0, Math.min(100, Math.floor(orderNum)));

    let fallbackProfile: Record<string, unknown> | null = null;
    if (entry.codingProfile && typeof entry.codingProfile === 'object') {
      const candidate = sanitizeCodingProfileInput(rawId, {
        ...(entry.codingProfile as Record<string, unknown>),
        order,
      });
      if (String(candidate.platform || '').trim()) {
        fallbackProfile = candidate;
      }
    }

    normalized.push({ id: rawId, order, fallbackProfile });
  }

  let updated = 0;

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const list = Array.isArray(s.codingProfiles) ? [...s.codingProfiles] : [];

    for (const item of normalized) {
      let idx = list.findIndex((existing) => String(existing.id || '') === item.id);
      if (idx === -1 && item.fallbackProfile) {
        const targetPlatform = String(item.fallbackProfile.platform || '').trim().toLowerCase();
        idx = list.findIndex(
          (existing) => String(existing.platform || '').trim().toLowerCase() === targetPlatform,
        );
      }

      if (idx !== -1) {
        list[idx] = { ...list[idx], order: item.order };
        updated += 1;
      } else if (item.fallbackProfile) {
        list.push({ ...item.fallbackProfile, order: item.order });
        updated += 1;
      }
    }

    list.sort(compareSkillsByOrder);
    await persistLocalStore({ ...s, initialized: true, codingProfiles: list });
    return { updated };
  }

  const sql = getDb();
  for (const item of normalized) {
    const updatedById = (await sql`
      UPDATE coding_profiles
      SET sort_order = ${item.order}, updated_at = NOW()
      WHERE id = ${item.id}
      RETURNING id
    `) as Array<{ id: string }>;

    if (updatedById.length > 0) {
      updated += 1;
      continue;
    }

    if (!item.fallbackProfile) {
      continue;
    }

    const fb = item.fallbackProfile;
    const matchedByPlatform = (await sql`
      SELECT id FROM coding_profiles
      WHERE LOWER(BTRIM(platform)) = LOWER(BTRIM(${fb.platform}))
      LIMIT 1
    `) as Array<{ id: string }>;

    if (matchedByPlatform[0]?.id) {
      await sql`
        UPDATE coding_profiles
        SET sort_order = ${item.order}, updated_at = NOW()
        WHERE id = ${String(matchedByPlatform[0].id)}
      `;
      updated += 1;
      continue;
    }

    await sql`
      INSERT INTO coding_profiles (
        id, platform, username, profile_url, sort_order, is_public, updated_at
      ) VALUES (
        ${item.id},
        ${fb.platform},
        ${fb.username},
        ${fb.profileUrl},
        ${item.order},
        ${Boolean(fb.isPublic)},
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        sort_order = EXCLUDED.sort_order,
        updated_at = NOW()
    `;
    updated += 1;
  }

  await markPortfolioInitialized();
  return { updated };
}

export async function upsertProject(
  rawId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const id = sanitizeId(rawId);
  const nextProject = sanitizeProjectInput(id, body);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.projects) ? s.projects : [];
    const found = existing.some((item) => item.id === id);
    const updated = found
      ? existing.map((item) => (item.id === id ? nextProject : item))
      : [...existing, nextProject];
    await persistLocalStore({ ...s, initialized: true, projects: updated });
    return nextProject;
  }

  const sql = getDb();
  await sql`
    INSERT INTO projects (
      id, title, short_description, full_details, overview, problem_statement, solution,
      key_features, technologies, role_intro, role_contributions, challenges_and_learning,
      status, status_detail, github_url, live_url, image_url, featured, sort_order, is_public, updated_at
    ) VALUES (
      ${id},
      ${nextProject.title},
      ${nextProject.shortDescription},
      ${nextProject.fullDetails},
      ${nextProject.overview},
      ${nextProject.problemStatement},
      ${nextProject.solution},
      ${JSON.stringify(nextProject.keyFeatures)}::jsonb,
      ${JSON.stringify(nextProject.technologies)}::jsonb,
      ${nextProject.roleIntro},
      ${JSON.stringify(nextProject.roleContributions)}::jsonb,
      ${JSON.stringify(nextProject.challengesAndLearning)}::jsonb,
      ${nextProject.status},
      ${nextProject.statusDetail},
      ${nextProject.githubUrl},
      ${nextProject.liveUrl},
      ${nextProject.imageUrl},
      ${Boolean(nextProject.featured)},
      ${nextProject.order},
      ${Boolean(nextProject.isPublic)},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      short_description = EXCLUDED.short_description,
      full_details = EXCLUDED.full_details,
      overview = EXCLUDED.overview,
      problem_statement = EXCLUDED.problem_statement,
      solution = EXCLUDED.solution,
      key_features = EXCLUDED.key_features,
      technologies = EXCLUDED.technologies,
      role_intro = EXCLUDED.role_intro,
      role_contributions = EXCLUDED.role_contributions,
      challenges_and_learning = EXCLUDED.challenges_and_learning,
      status = EXCLUDED.status,
      status_detail = EXCLUDED.status_detail,
      github_url = EXCLUDED.github_url,
      live_url = EXCLUDED.live_url,
      image_url = EXCLUDED.image_url,
      featured = EXCLUDED.featured,
      sort_order = EXCLUDED.sort_order,
      is_public = EXCLUDED.is_public,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextProject;
}

export async function reorderProjects(
  rawItems: unknown,
): Promise<{ updated: number } | { error: string }> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: 'A non-empty list of project positions is required.' };
  }
  if (rawItems.length > MAX_REORDER_ITEMS) {
    return { error: `Cannot reorder more than ${MAX_REORDER_ITEMS} projects at once.` };
  }

  const seen = new Set<string>();
  const normalized: Array<{
    id: string;
    order: number;
    fallbackProject: Record<string, unknown> | null;
  }> = [];

  for (const rawEntry of rawItems) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      return { error: 'Invalid project reorder entry.' };
    }
    const entry = rawEntry as Record<string, unknown>;
    const rawId = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!VALID_REORDER_ID_RE.test(rawId)) {
      return { error: 'Each reordered project must include a valid id.' };
    }
    if (seen.has(rawId)) {
      return { error: 'Duplicate project id in reorder request.' };
    }
    seen.add(rawId);

    const orderNum = Number(entry.order);
    if (!Number.isFinite(orderNum)) {
      return { error: 'Each reordered project must include a numeric order.' };
    }
    const order = Math.max(0, Math.min(100, Math.floor(orderNum)));

    let fallbackProject: Record<string, unknown> | null = null;
    if (entry.project && typeof entry.project === 'object') {
      const candidate = sanitizeProjectInput(rawId, {
        ...(entry.project as Record<string, unknown>),
        order,
      });
      if (String(candidate.title || '').trim()) {
        fallbackProject = candidate;
      }
    }

    normalized.push({ id: rawId, order, fallbackProject });
  }

  let updated = 0;

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const list = Array.isArray(s.projects) ? [...s.projects] : [];

    for (const item of normalized) {
      const idx = list.findIndex((existing) => String(existing.id || '') === item.id);
      if (idx !== -1) {
        list[idx] = { ...list[idx], order: item.order };
        updated += 1;
      } else if (item.fallbackProject) {
        list.push({ ...item.fallbackProject, order: item.order });
        updated += 1;
      }
    }

    list.sort(compareSkillsByOrder);
    await persistLocalStore({ ...s, initialized: true, projects: list });
    return { updated };
  }

  const sql = getDb();
  for (const item of normalized) {
    const updatedById = (await sql`
      UPDATE projects
      SET sort_order = ${item.order}, updated_at = NOW()
      WHERE id = ${item.id}
      RETURNING id
    `) as Array<{ id: string }>;

    if (updatedById.length > 0) {
      updated += 1;
      continue;
    }

    if (!item.fallbackProject) {
      continue;
    }

    const fb = item.fallbackProject;
    await sql`
      INSERT INTO projects (
        id, title, short_description, full_details, overview, problem_statement, solution,
        key_features, technologies, role_intro, role_contributions, challenges_and_learning,
        status, status_detail, github_url, live_url, image_url, featured, sort_order, is_public, updated_at
      ) VALUES (
        ${item.id},
        ${fb.title},
        ${fb.shortDescription},
        ${fb.fullDetails},
        ${fb.overview},
        ${fb.problemStatement},
        ${fb.solution},
        ${JSON.stringify(fb.keyFeatures)}::jsonb,
        ${JSON.stringify(fb.technologies)}::jsonb,
        ${fb.roleIntro},
        ${JSON.stringify(fb.roleContributions)}::jsonb,
        ${JSON.stringify(fb.challengesAndLearning)}::jsonb,
        ${fb.status},
        ${fb.statusDetail},
        ${fb.githubUrl},
        ${fb.liveUrl},
        ${fb.imageUrl},
        ${Boolean(fb.featured)},
        ${item.order},
        ${Boolean(fb.isPublic)},
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        sort_order = EXCLUDED.sort_order,
        updated_at = NOW()
    `;
    updated += 1;
  }

  await markPortfolioInitialized();
  return { updated };
}

export async function deleteProjectById(rawId: string): Promise<void> {
  const id = sanitizeId(rawId);
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.projects) ? s.projects : [];
    await persistLocalStore({ ...s, initialized: true, projects: existing.filter((item) => item.id !== id) });
    return;
  }

  const sql = getDb();
  await sql`DELETE FROM projects WHERE id = ${id}`;
  await markPortfolioInitialized();
}

export async function upsertEducation(
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const nextEdu = sanitizeEducationInput(body);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    await persistLocalStore({ ...s, initialized: true, education: nextEdu });
    return nextEdu;
  }

  const sql = getDb();
  await sql`
    INSERT INTO education_profile (
      id, tenth_school_name, tenth_percentage, twelfth_school_name, twelfth_percentage,
      college_name, college_location, degree, duration, current_year, current_cgpa, updated_at
    ) VALUES (
      'main',
      ${nextEdu.tenthSchoolName},
      ${nextEdu.tenthPercentage},
      ${nextEdu.twelfthSchoolName},
      ${nextEdu.twelfthPercentage},
      ${nextEdu.collegeName},
      ${nextEdu.collegeLocation},
      ${nextEdu.degree},
      ${nextEdu.duration},
      ${nextEdu.currentYear},
      ${nextEdu.currentCgpa},
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      tenth_school_name = EXCLUDED.tenth_school_name,
      tenth_percentage = EXCLUDED.tenth_percentage,
      twelfth_school_name = EXCLUDED.twelfth_school_name,
      twelfth_percentage = EXCLUDED.twelfth_percentage,
      college_name = EXCLUDED.college_name,
      college_location = EXCLUDED.college_location,
      degree = EXCLUDED.degree,
      duration = EXCLUDED.duration,
      current_year = EXCLUDED.current_year,
      current_cgpa = EXCLUDED.current_cgpa,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextEdu;
}

export async function upsertSemester(
  rawSemNum: unknown,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const semNum = Math.max(1, Math.min(8, Math.floor(Number(rawSemNum) || 1)));
  const id = sanitizeId(String(body.id || `sem-${semNum}`));
  const nextSem: Record<string, unknown> = {
    id,
    semesterNumber: semNum,
    sgpa: clampStr(body.sgpa, 30),
    marksheetUrl: '',
    marksheetName: '',
    isPublic: body.isPublic !== false,
  };

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = Array.isArray(s.semesters) ? s.semesters : [];
    const found = existing.some((item) => Number(item.semesterNumber) === semNum);
    const updated = found
      ? existing.map((item) => (Number(item.semesterNumber) === semNum ? nextSem : item))
      : [...existing, nextSem];
    await persistLocalStore({ ...s, initialized: true, semesters: updated });
    return nextSem;
  }

  const sql = getDb();
  await sql`
    INSERT INTO semesters (semester_number, id, sgpa, is_public, updated_at)
    VALUES (${semNum}, ${id}, ${nextSem.sgpa}, ${Boolean(nextSem.isPublic)}, NOW())
    ON CONFLICT (semester_number) DO UPDATE SET
      id = EXCLUDED.id,
      sgpa = EXCLUDED.sgpa,
      is_public = EXCLUDED.is_public,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return nextSem;
}

export async function upsertHighlights(problemsSolvedRaw: unknown): Promise<{
  problemsSolved: string;
  updatedAt: string;
}> {
  const problemsSolved = clampStr(problemsSolvedRaw, 60);
  const now = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const nextHighlights = { problemsSolved, updatedAt: now };
    await persistLocalStore({ ...s, initialized: true, highlights: nextHighlights });
    return nextHighlights;
  }

  const sql = getDb();
  await sql`
    INSERT INTO highlights (id, problems_solved, updated_at)
    VALUES ('main', ${problemsSolved}, NOW())
    ON CONFLICT (id) DO UPDATE SET
      problems_solved = EXCLUDED.problems_solved,
      updated_at = NOW()
  `;

  await markPortfolioInitialized();
  return { problemsSolved, updatedAt: now };
}

/**
 * Non-destructive default seeder: inserts missing records only when uninitialized (or missing by ID),
 * never overwriting existing edited or intentionally cleared records.
 */
export async function seedPortfolioDefaults(
  body: Record<string, unknown>,
  options: { forceMissingOnly?: boolean } = {},
): Promise<{ seeded: boolean; alreadyInitialized: boolean }> {
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    if ((s.initialized || s.profile) && !options.forceMissingOnly) {
      return { seeded: false, alreadyInitialized: true };
    }
    await persistLocalStore({
      ...s,
      initialized: true,
      profile: s.profile ?? ((body.profile as Record<string, unknown>) || null),
      skills: s.skills ?? (Array.isArray(body.skills) ? (body.skills as Array<Record<string, unknown>>) : null),
      codingProfiles:
        s.codingProfiles ??
        (Array.isArray(body.codingProfiles)
          ? (body.codingProfiles as Array<Record<string, unknown>>)
          : null),
      projects:
        s.projects ??
        (Array.isArray(body.projects) ? (body.projects as Array<Record<string, unknown>>) : null),
      education: s.education ?? ((body.education as Record<string, unknown>) || null),
      semesters:
        s.semesters ??
        (Array.isArray(body.semesters) ? (body.semesters as Array<Record<string, unknown>>) : null),
    });
    return { seeded: true, alreadyInitialized: false };
  }

  const sql = getDb();
  const [metaRows, profileRows] = await Promise.all([
    sql`SELECT initialized FROM portfolio_meta WHERE id = 'main' LIMIT 1`.catch(() => []),
    sql`SELECT id FROM portfolio_profile WHERE id = 'main' LIMIT 1`,
  ]);
  const alreadyInitialized = Boolean(
    (metaRows as Array<{ initialized?: boolean }>)[0]?.initialized ||
      (profileRows as Array<{ id: string }>).length > 0,
  );

  if (alreadyInitialized && !options.forceMissingOnly) {
    return { seeded: false, alreadyInitialized: true };
  }

  if (body.profile && typeof body.profile === 'object') {
    const p = sanitizeProfileInput(body.profile as Record<string, unknown>);
    await sql`
      INSERT INTO portfolio_profile (
        id, name, role, headline, intro, bio, location, email, github_url, linkedin_url,
        avatar_url, career_goals, availability, technical_interests, strengths,
        primary_cta_label, primary_cta_target, secondary_cta_label, secondary_cta_target,
        hero_cohort_label, hero_highlight_availability, updated_at
      ) VALUES (
        'main', ${p.name}, ${p.role}, ${p.headline}, ${p.intro}, ${p.bio}, ${p.location},
        ${p.email}, ${p.githubUrl}, ${p.linkedinUrl}, ${p.avatarUrl}, ${p.careerGoals},
        ${p.availability}, ${JSON.stringify(p.technicalInterests)}::jsonb,
        ${JSON.stringify(p.strengths)}::jsonb, ${p.primaryCtaLabel}, ${p.primaryCtaTarget},
        ${p.secondaryCtaLabel}, ${p.secondaryCtaTarget}, ${p.heroCohortLabel},
        ${p.heroHighlightAvailability}, NOW()
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  if (Array.isArray(body.skills)) {
    for (const rawSkill of body.skills as Array<Record<string, unknown>>) {
      if (!rawSkill?.id) continue;
      const id = sanitizeId(String(rawSkill.id));
      const sk = sanitizeSkillInput(id, rawSkill);
      await sql`
        INSERT INTO skills (
          id, name, category, sub_group, level, description, learning_category,
          learning_status, icon, sort_order, is_public, updated_at
        ) VALUES (
          ${id}, ${sk.name}, ${sk.category}, ${sk.subGroup ?? null}, ${sk.level},
          ${sk.description}, ${sk.learningCategory ?? null}, ${sk.learningStatus ?? null},
          ${sk.icon ?? null}, ${sk.order}, ${Boolean(sk.isPublic)}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (Array.isArray(body.codingProfiles)) {
    for (const rawCp of body.codingProfiles as Array<Record<string, unknown>>) {
      if (!rawCp?.id) continue;
      const id = sanitizeId(String(rawCp.id));
      const cp = sanitizeCodingProfileInput(id, rawCp);
      await sql`
        INSERT INTO coding_profiles (
          id, platform, username, profile_url, sort_order, is_public, updated_at
        ) VALUES (
          ${id}, ${cp.platform}, ${cp.username}, ${cp.profileUrl}, ${cp.order},
          ${Boolean(cp.isPublic)}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (Array.isArray(body.projects)) {
    for (const rawProj of body.projects as Array<Record<string, unknown>>) {
      if (!rawProj?.id) continue;
      const id = sanitizeId(String(rawProj.id));
      const pr = sanitizeProjectInput(id, rawProj);
      await sql`
        INSERT INTO projects (
          id, title, short_description, full_details, overview, problem_statement, solution,
          key_features, technologies, role_intro, role_contributions, challenges_and_learning,
          status, status_detail, github_url, live_url, image_url, featured, sort_order, is_public, updated_at
        ) VALUES (
          ${id}, ${pr.title}, ${pr.shortDescription}, ${pr.fullDetails}, ${pr.overview},
          ${pr.problemStatement}, ${pr.solution}, ${JSON.stringify(pr.keyFeatures)}::jsonb,
          ${JSON.stringify(pr.technologies)}::jsonb, ${pr.roleIntro},
          ${JSON.stringify(pr.roleContributions)}::jsonb,
          ${JSON.stringify(pr.challengesAndLearning)}::jsonb, ${pr.status}, ${pr.statusDetail},
          ${pr.githubUrl}, ${pr.liveUrl}, ${pr.imageUrl}, ${Boolean(pr.featured)}, ${pr.order},
          ${Boolean(pr.isPublic)}, NOW()
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }

  if (body.education && typeof body.education === 'object') {
    const edu = sanitizeEducationInput(body.education as Record<string, unknown>);
    await sql`
      INSERT INTO education_profile (
        id, tenth_school_name, tenth_percentage, twelfth_school_name, twelfth_percentage,
        college_name, college_location, degree, duration, current_year, current_cgpa, updated_at
      ) VALUES (
        'main', ${edu.tenthSchoolName}, ${edu.tenthPercentage}, ${edu.twelfthSchoolName},
        ${edu.twelfthPercentage}, ${edu.collegeName}, ${edu.collegeLocation}, ${edu.degree},
        ${edu.duration}, ${edu.currentYear}, ${edu.currentCgpa}, NOW()
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  if (Array.isArray(body.semesters)) {
    for (const rawSem of body.semesters as Array<Record<string, unknown>>) {
      if (rawSem?.semesterNumber === undefined) continue;
      const semNum = Math.max(1, Math.min(8, Math.floor(Number(rawSem.semesterNumber) || 1)));
      const id = sanitizeId(String(rawSem.id || `sem-${semNum}`));
      const sgpa = clampStr(rawSem.sgpa, 30);
      await sql`
        INSERT INTO semesters (semester_number, id, sgpa, is_public, updated_at)
        VALUES (${semNum}, ${id}, ${sgpa}, ${rawSem.isPublic !== false}, NOW())
        ON CONFLICT (semester_number) DO NOTHING
      `;
    }
  }

  await markPortfolioInitialized();
  return { seeded: true, alreadyInitialized };
}

// ---------- Document Metadata & Server-Side Blob Verification ----------

async function resolveAndVerifyDocumentUpload(params: {
  body: Record<string, unknown>;
  expectedFolder: string;
  targetAccess: BlobAccessMode;
  fallbackMimeType: string;
}): Promise<
  | {
      filePath: string;
      blobUrl?: string;
      blobAccess: BlobAccessMode;
      mimeType: string;
      sizeBytes: number;
    }
  | { error: string }
> {
  const { body, expectedFolder, targetAccess, fallbackMimeType } = params;
  const filePath = clampStr(body.filePath, 300).replace(/\\/g, '/').replace(/^\/+/, '');

  if (!isValidStoredRelativePath(filePath) || !filePath.startsWith(`${expectedFolder}/`)) {
    return { error: 'Invalid document file path or category folder.' };
  }

  const rawBlobUrl = typeof body.blobUrl === 'string' ? body.blobUrl.trim() : '';

  if (rawBlobUrl) {
    const verified = await verifyUploadedBlob({
      blobUrl: rawBlobUrl,
      expectedFolder,
      expectedAccess: targetAccess,
      expectedFilePath: filePath,
    });
    if ('error' in verified) {
      await deleteBlobUrlIfUnused(rawBlobUrl);
      return { error: verified.error };
    }
    return {
      filePath: verified.pathname,
      blobUrl: verified.url,
      blobAccess: verified.blobAccess,
      mimeType: verified.contentType,
      sizeBytes: verified.size,
    };
  }

  if (isVercelRuntime()) {
    return { error: 'Direct Vercel Blob upload is required in production.' };
  }

  const mimeType =
    clampStr(body.mimeType, 60).split(';')[0].trim().toLowerCase() || fallbackMimeType;
  if (!isMimeAllowedForFolder(expectedFolder, mimeType)) {
    return { error: 'Unsupported document MIME type for this category.' };
  }

  const sizeBytes = Math.max(0, Number(body.sizeBytes) || 0);
  if (sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
    return { error: 'Document size must be between 1 byte and 10 MB.' };
  }

  return {
    filePath,
    blobAccess: targetAccess,
    mimeType,
    sizeBytes,
  };
}

export async function saveResumeMeta(
  body: Record<string, unknown>,
): Promise<StoredFileMeta | { error: string }> {
  const isPublic = body.isPublic === true;
  const targetAccess = resolveTargetBlobAccess('resume', isPublic);
  const loc = await resolveAndVerifyDocumentUpload({
    body,
    expectedFolder: 'resume',
    targetAccess,
    fallbackMimeType: 'application/pdf',
  });
  if ('error' in loc) return { error: loc.error };

  const nextResume: StoredFileMeta = {
    filePath: loc.filePath,
    ...(loc.blobUrl ? { blobUrl: loc.blobUrl } : {}),
    blobAccess: loc.blobAccess,
    fileName: clampStr(body.fileName, 180) || 'resume.pdf',
    mimeType: loc.mimeType || 'application/pdf',
    sizeBytes: loc.sizeBytes,
    isPublic,
    updatedAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.resume?.filePath;
    const prevBlob = s.resume?.blobUrl;
    const prevAccess = s.resume?.blobAccess;
    await persistLocalStore({ ...s, resume: nextResume });
    if (prevPath && prevPath !== loc.filePath) {
      await deleteLocalFileIfUnused(prevPath);
    }
    if (prevBlob && prevBlob !== loc.blobUrl) {
      await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    }
    return sanitizeFileMetaForClient(nextResume);
  }

  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = 'resume' LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  const prevPath = prevRows[0]?.file_path;
  const prevBlob = prevRows[0]?.blob_url;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;

  try {
    await sql`
      INSERT INTO portfolio_documents (
        doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
      ) VALUES (
        'resume', 'resume', ${loc.blobUrl ?? null}, ${loc.blobAccess}, ${loc.filePath}, ${nextResume.fileName},
        ${nextResume.mimeType}, ${nextResume.sizeBytes}, ${isPublic}, FALSE, NOW()
      )
      ON CONFLICT (doc_key) DO UPDATE SET
        blob_url = EXCLUDED.blob_url,
        blob_access = EXCLUDED.blob_access,
        file_path = EXCLUDED.file_path,
        file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type,
        size_bytes = EXCLUDED.size_bytes,
        is_public = EXCLUDED.is_public,
        deleted = FALSE,
        updated_at = NOW()
    `;
  } catch (err) {
    if (loc.blobUrl && loc.blobUrl !== prevBlob) {
      await deleteBlobUrlIfUnused(loc.blobUrl, loc.blobAccess);
    }
    throw err;
  }

  if (prevBlob && prevBlob !== loc.blobUrl) {
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
  }
  if (prevPath && prevPath !== loc.filePath) {
    await deleteLocalFileIfUnused(prevPath);
  }

  return sanitizeFileMetaForClient(nextResume);
}

export async function updateResumeVisibility(
  isPublic: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const targetAccess = resolveTargetBlobAccess('resume', isPublic);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    if (!s.resume) return { ok: true };
    const current = s.resume;
    let nextBlobUrl = current.blobUrl;
    let nextFilePath = current.filePath;
    let nextBlobAccess: BlobAccessMode = targetAccess;
    const currentAccess = resolveStoredBlobAccess(
      current.blobAccess,
      current.blobUrl,
      Boolean(current.isPublic),
      'resume',
    );

    if (current.blobUrl && currentAccess !== targetAccess) {
      const moved = await moveBlobBetweenStores({
        blobUrl: current.blobUrl,
        currentAccess,
        targetAccess,
        folder: 'resume',
        fileName: current.fileName,
        mimeType: current.mimeType,
      });
      nextBlobUrl = moved.blobUrl;
      nextFilePath = moved.filePath;
      nextBlobAccess = moved.blobAccess;
    }

    await persistLocalStore({
      ...s,
      resume: {
        ...current,
        filePath: nextFilePath,
        ...(nextBlobUrl ? { blobUrl: nextBlobUrl } : {}),
        blobAccess: nextBlobAccess,
        isPublic,
        updatedAt: new Date().toISOString(),
      },
    });

    if (current.blobUrl && nextBlobUrl && current.blobUrl !== nextBlobUrl) {
      await deleteBlobUrlIfUnused(current.blobUrl, currentAccess);
    }
    return { ok: true };
  }

  const sql = getDb();
  const rows = (await sql`
    SELECT blob_url, blob_access, file_path, file_name, mime_type, is_public
    FROM portfolio_documents
    WHERE doc_key = 'resume' AND deleted = FALSE
    LIMIT 1
  `) as Array<{
    blob_url: string | null;
    blob_access: string | null;
    file_path: string | null;
    file_name: string;
    mime_type: string;
    is_public: boolean;
  }>;

  const row = rows[0];
  if (!row) return { ok: true };

  let nextBlobUrl = row.blob_url;
  let nextFilePath = row.file_path;
  let nextBlobAccess: BlobAccessMode = targetAccess;
  const currentAccess = resolveStoredBlobAccess(
    row.blob_access,
    row.blob_url,
    Boolean(row.is_public),
    'resume',
  );

  if (row.blob_url && currentAccess !== targetAccess) {
    const moved = await moveBlobBetweenStores({
      blobUrl: row.blob_url,
      currentAccess,
      targetAccess,
      folder: 'resume',
      fileName: row.file_name || 'resume.pdf',
      mimeType: row.mime_type || 'application/pdf',
    });
    nextBlobUrl = moved.blobUrl;
    nextFilePath = moved.filePath;
    nextBlobAccess = moved.blobAccess;
  }

  try {
    await sql`
      UPDATE portfolio_documents
      SET
        is_public = ${isPublic},
        blob_url = ${nextBlobUrl ?? null},
        blob_access = ${nextBlobAccess},
        file_path = ${nextFilePath ?? null},
        updated_at = NOW()
      WHERE doc_key = 'resume' AND deleted = FALSE
    `;
  } catch (err) {
    if (nextBlobUrl && nextBlobUrl !== row.blob_url) {
      await deleteBlobUrlIfUnused(nextBlobUrl, nextBlobAccess);
    }
    throw err;
  }

  if (row.blob_url && nextBlobUrl && row.blob_url !== nextBlobUrl) {
    await deleteBlobUrlIfUnused(row.blob_url, currentAccess);
  }

  return { ok: true };
}

export async function deleteResumeMeta(): Promise<void> {
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.resume?.filePath;
    const prevBlob = s.resume?.blobUrl;
    const prevAccess = s.resume?.blobAccess;
    await persistLocalStore({ ...s, resume: null });
    await deleteLocalFileIfUnused(prevPath);
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    return;
  }

  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = 'resume' LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  await sql`DELETE FROM portfolio_documents WHERE doc_key = 'resume'`;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;
  await deleteBlobUrlIfUnused(prevRows[0]?.blob_url, prevAccess);
  await deleteLocalFileIfUnused(prevRows[0]?.file_path);
}

export async function saveProfilePhotoMeta(
  body: Record<string, unknown>,
): Promise<StoredPhotoMeta | { error: string }> {
  const isPublic = body.isPublic === true;
  const targetAccess = resolveTargetBlobAccess('profile-photo', isPublic);
  const loc = await resolveAndVerifyDocumentUpload({
    body,
    expectedFolder: 'profile-photo',
    targetAccess,
    fallbackMimeType: 'image/jpeg',
  });
  if ('error' in loc) return { error: loc.error };

  const nextPhoto: StoredPhotoMeta = {
    filePath: loc.filePath,
    ...(loc.blobUrl ? { blobUrl: loc.blobUrl } : {}),
    blobAccess: loc.blobAccess,
    fileName: clampStr(body.fileName, 180) || 'profile-photo.jpg',
    mimeType: loc.mimeType || 'image/jpeg',
    sizeBytes: loc.sizeBytes,
    isPublic,
    deleted: false,
    updatedAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.profilePhoto?.filePath;
    const prevBlob = s.profilePhoto?.blobUrl;
    const prevAccess = s.profilePhoto?.blobAccess;
    await persistLocalStore({ ...s, profilePhoto: nextPhoto });
    if (prevPath && prevPath !== loc.filePath) {
      await deleteLocalFileIfUnused(prevPath);
    }
    if (prevBlob && prevBlob !== loc.blobUrl) {
      await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    }
    return sanitizePhotoMetaForClient(nextPhoto);
  }

  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = 'profile-photo' LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  const prevPath = prevRows[0]?.file_path;
  const prevBlob = prevRows[0]?.blob_url;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;

  try {
    await sql`
      INSERT INTO portfolio_documents (
        doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
      ) VALUES (
        'profile-photo', 'profile-photo', ${loc.blobUrl ?? null}, ${loc.blobAccess}, ${loc.filePath}, ${nextPhoto.fileName},
        ${nextPhoto.mimeType}, ${nextPhoto.sizeBytes}, ${isPublic}, FALSE, NOW()
      )
      ON CONFLICT (doc_key) DO UPDATE SET
        blob_url = EXCLUDED.blob_url,
        blob_access = EXCLUDED.blob_access,
        file_path = EXCLUDED.file_path,
        file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type,
        size_bytes = EXCLUDED.size_bytes,
        is_public = EXCLUDED.is_public,
        deleted = FALSE,
        updated_at = NOW()
    `;
  } catch (err) {
    if (loc.blobUrl && loc.blobUrl !== prevBlob) {
      await deleteBlobUrlIfUnused(loc.blobUrl, loc.blobAccess);
    }
    throw err;
  }

  if (prevBlob && prevBlob !== loc.blobUrl) {
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
  }
  if (prevPath && prevPath !== loc.filePath) {
    await deleteLocalFileIfUnused(prevPath);
  }

  return sanitizePhotoMetaForClient(nextPhoto);
}

export async function markProfilePhotoDeletedMeta(): Promise<void> {
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.profilePhoto?.filePath;
    const prevBlob = s.profilePhoto?.blobUrl;
    const prevAccess = s.profilePhoto?.blobAccess;
    const deletedPhoto: StoredPhotoMeta = {
      filePath: null,
      blobUrl: null,
      blobAccess: 'private',
      fileName: '',
      mimeType: 'image/jpeg',
      sizeBytes: 0,
      isPublic: false,
      deleted: true,
      updatedAt: new Date().toISOString(),
    };
    await persistLocalStore({ ...s, profilePhoto: deletedPhoto });
    await deleteLocalFileIfUnused(prevPath);
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    return;
  }

  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = 'profile-photo' LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;

  await sql`
    INSERT INTO portfolio_documents (
      doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
    ) VALUES (
      'profile-photo', 'profile-photo', NULL, 'private', NULL, '', 'image/jpeg', 0, FALSE, TRUE, NOW()
    )
    ON CONFLICT (doc_key) DO UPDATE SET
      blob_url = NULL,
      blob_access = 'private',
      file_path = NULL,
      file_name = '',
      size_bytes = 0,
      is_public = FALSE,
      deleted = TRUE,
      updated_at = NOW()
  `;

  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;
  await deleteBlobUrlIfUnused(prevRows[0]?.blob_url, prevAccess);
  await deleteLocalFileIfUnused(prevRows[0]?.file_path);
}

export async function saveMarksheetMeta(
  slotId: string,
  body: Record<string, unknown>,
): Promise<(StoredFileMeta & { slotId: string }) | { error: string }> {
  if (!ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
    return { error: 'Invalid marksheet slot.' };
  }

  // Marksheets are strictly private under all circumstances
  const isPublic = false;
  const targetAccess: BlobAccessMode = 'private';
  const loc = await resolveAndVerifyDocumentUpload({
    body,
    expectedFolder: 'marksheets',
    targetAccess,
    fallbackMimeType: 'application/pdf',
  });
  if ('error' in loc) return { error: loc.error };

  const record: StoredFileMeta & { slotId: string } = {
    slotId,
    filePath: loc.filePath,
    ...(loc.blobUrl ? { blobUrl: loc.blobUrl } : {}),
    blobAccess: 'private',
    fileName: clampStr(body.fileName, 180) || `${slotId}.pdf`,
    mimeType: loc.mimeType || 'application/pdf',
    sizeBytes: loc.sizeBytes,
    isPublic: false,
    updatedAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.marksheets[slotId]?.filePath;
    const prevBlob = s.marksheets[slotId]?.blobUrl;
    const prevAccess = s.marksheets[slotId]?.blobAccess;
    await persistLocalStore({
      ...s,
      marksheets: {
        ...s.marksheets,
        [slotId]: record,
      },
    });
    if (prevPath && prevPath !== loc.filePath) {
      await deleteLocalFileIfUnused(prevPath);
    }
    if (prevBlob && prevBlob !== loc.blobUrl) {
      await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    }
    return { ...(sanitizeFileMetaForClient(record) as StoredFileMeta), slotId };
  }

  const docKey = `marksheet:${slotId}`;
  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = ${docKey} LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  const prevPath = prevRows[0]?.file_path;
  const prevBlob = prevRows[0]?.blob_url;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;

  try {
    await sql`
      INSERT INTO portfolio_documents (
        doc_key, folder, blob_url, blob_access, file_path, file_name, mime_type, size_bytes, is_public, deleted, updated_at
      ) VALUES (
        ${docKey}, 'marksheets', ${loc.blobUrl ?? null}, 'private', ${loc.filePath}, ${record.fileName},
        ${record.mimeType}, ${record.sizeBytes}, ${isPublic}, FALSE, NOW()
      )
      ON CONFLICT (doc_key) DO UPDATE SET
        blob_url = EXCLUDED.blob_url,
        blob_access = 'private',
        file_path = EXCLUDED.file_path,
        file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type,
        size_bytes = EXCLUDED.size_bytes,
        is_public = FALSE,
        deleted = FALSE,
        updated_at = NOW()
    `;
  } catch (err) {
    if (loc.blobUrl && loc.blobUrl !== prevBlob) {
      await deleteBlobUrlIfUnused(loc.blobUrl, 'private');
    }
    throw err;
  }

  if (prevBlob && prevBlob !== loc.blobUrl) {
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
  }
  if (prevPath && prevPath !== loc.filePath) {
    await deleteLocalFileIfUnused(prevPath);
  }

  return { ...(sanitizeFileMetaForClient(record) as StoredFileMeta), slotId };
}

export async function updateMarksheetVisibility(
  slotId: string,
  isPublic: boolean,
): Promise<{ error?: string; ok?: boolean }> {
  if (!ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
    return { error: 'Invalid marksheet slot.' };
  }
  if (isPublic) {
    return { error: 'Marksheets are strictly private and cannot be published publicly.' };
  }

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const existing = s.marksheets[slotId];
    if (!existing) return { ok: true };
    await persistLocalStore({
      ...s,
      marksheets: {
        ...s.marksheets,
        [slotId]: {
          ...existing,
          isPublic: false,
          blobAccess: 'private',
          updatedAt: new Date().toISOString(),
        },
      },
    });
    return { ok: true };
  }

  const docKey = `marksheet:${slotId}`;
  const sql = getDb();
  await sql`
    UPDATE portfolio_documents
    SET is_public = FALSE, blob_access = 'private', updated_at = NOW()
    WHERE doc_key = ${docKey} AND deleted = FALSE
  `;
  return { ok: true };
}

export async function deleteMarksheetMeta(slotId: string): Promise<{ error?: string }> {
  if (!ALLOWED_MARKSHEET_SLOTS.has(slotId)) {
    return { error: 'Invalid marksheet slot.' };
  }

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const prevPath = s.marksheets[slotId]?.filePath;
    const prevBlob = s.marksheets[slotId]?.blobUrl;
    const prevAccess = s.marksheets[slotId]?.blobAccess;
    const nextMarksheets = { ...s.marksheets };
    delete nextMarksheets[slotId];
    await persistLocalStore({ ...s, marksheets: nextMarksheets });
    await deleteLocalFileIfUnused(prevPath);
    await deleteBlobUrlIfUnused(prevBlob, prevAccess);
    return {};
  }

  const docKey = `marksheet:${slotId}`;
  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM portfolio_documents WHERE doc_key = ${docKey} LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  await sql`DELETE FROM portfolio_documents WHERE doc_key = ${docKey}`;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : 'private';
  await deleteBlobUrlIfUnused(prevRows[0]?.blob_url, prevAccess);
  await deleteLocalFileIfUnused(prevRows[0]?.file_path);
  return {};
}

// ---------- Credentials (Certificates, Achievements, Workshops) ----------

export async function upsertCredentialItem(
  kind: 'certificate' | 'achievement' | 'workshop',
  rawId: string,
  body: Record<string, unknown>,
): Promise<StoredCredentialItem | { error: string }> {
  const id = sanitizeId(rawId);
  const now = new Date().toISOString();
  const folder =
    kind === 'certificate' ? 'certificates' : kind === 'achievement' ? 'achievements' : 'workshops';

  let existing: StoredCredentialItem | undefined;
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const bucketKey =
      kind === 'certificate'
        ? 'certificates'
        : kind === 'achievement'
          ? 'achievements'
          : 'workshops';
    existing = s.credentials[bucketKey].find((item) => item.id === id);
  } else {
    const sql = getDb();
    const rows = (await sql`
      SELECT * FROM credentials WHERE kind = ${kind} AND id = ${id} LIMIT 1
    `) as Array<Record<string, unknown>>;
    if (rows[0]) {
      const r = rows[0];
      const existingPublic = Boolean(r.is_public);
      const existingBlobUrl = r.blob_url ? String(r.blob_url) : undefined;
      existing = {
        id: String(r.id),
        kind,
        title: String(r.title || ''),
        organization: String(r.organization || ''),
        dateLabel: String(r.date_label || ''),
        ...(r.category ? { category: String(r.category) } : {}),
        entryType: r.entry_type ? String(r.entry_type) : undefined,
        result: String(r.result || ''),
        description: String(r.description || ''),
        skills: parseJsonArray(r.skills),
        credentialId: String(r.credential_id || ''),
        credentialUrl: String(r.credential_url || ''),
        blobUrl: existingBlobUrl,
        blobAccess: resolveStoredBlobAccess(r.blob_access, existingBlobUrl, existingPublic, folder),
        filePath: r.file_path ? String(r.file_path) : undefined,
        fileName: r.file_name ? String(r.file_name) : undefined,
        mimeType: r.mime_type ? String(r.mime_type) : undefined,
        sizeBytes: r.size_bytes !== null && r.size_bytes !== undefined ? Number(r.size_bytes) : undefined,
        isPublic: existingPublic,
        ...(r.sort_order !== null &&
        r.sort_order !== undefined &&
        Number.isFinite(Number(r.sort_order))
          ? { sortOrder: Number(r.sort_order) }
          : {}),
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      };
    }
  }

  const isPublic = body.isPublic === true;
  const targetAccess = resolveTargetBlobAccess(folder, isPublic);

  let nextFilePath: string | undefined = existing?.filePath;
  let nextBlobUrl: string | undefined = existing?.blobUrl;
  let nextBlobAccess: BlobAccessMode | undefined = existing?.blobAccess;
  let nextFileName: string | undefined = existing?.fileName;
  let nextMimeType: string | undefined = existing?.mimeType;
  let nextSizeBytes: number | undefined = existing?.sizeBytes;
  let newlyCreatedBlobUrl: string | undefined;

  if (body.removeFile === true) {
    nextFilePath = undefined;
    nextBlobUrl = undefined;
    nextBlobAccess = undefined;
    nextFileName = undefined;
    nextMimeType = undefined;
    nextSizeBytes = undefined;
  } else if (typeof body.filePath === 'string' && body.filePath.trim()) {
    const normalizedReqPath = clampStr(body.filePath, 300).replace(/\\/g, '/').replace(/^\/+/, '');
    const rawReqBlobUrl = typeof body.blobUrl === 'string' ? body.blobUrl.trim() : '';
    const isReusingExistingSameFile =
      Boolean(existing?.filePath) &&
      normalizedReqPath === existing?.filePath &&
      (!rawReqBlobUrl || rawReqBlobUrl === existing?.blobUrl);

    if (isReusingExistingSameFile) {
      const existingAccess = resolveStoredBlobAccess(
        existing?.blobAccess,
        existing?.blobUrl,
        Boolean(existing?.isPublic),
        folder,
      );
      if (existing?.blobUrl && existingAccess !== targetAccess) {
        const moved = await moveBlobBetweenStores({
          blobUrl: existing.blobUrl,
          currentAccess: existingAccess,
          targetAccess,
          folder,
          fileName: existing.fileName || 'document',
          mimeType: existing.mimeType || 'application/pdf',
        });
        nextFilePath = moved.filePath;
        nextBlobUrl = moved.blobUrl;
        nextBlobAccess = moved.blobAccess;
        newlyCreatedBlobUrl = moved.blobUrl;
      } else {
        nextBlobAccess = existingAccess;
      }
    } else {
      const loc = await resolveAndVerifyDocumentUpload({
        body,
        expectedFolder: folder,
        targetAccess,
        fallbackMimeType: 'application/pdf',
      });
      if ('error' in loc) {
        return { error: loc.error };
      }
      nextFilePath = loc.filePath;
      nextBlobUrl = loc.blobUrl;
      nextBlobAccess = loc.blobAccess;
      nextFileName = clampStr(body.fileName, 180) || existing?.fileName || 'document';
      nextMimeType = loc.mimeType;
      nextSizeBytes = loc.sizeBytes;
      newlyCreatedBlobUrl = loc.blobUrl;
    }
  } else if (existing?.blobUrl) {
    const existingAccess = resolveStoredBlobAccess(
      existing.blobAccess,
      existing.blobUrl,
      existing.isPublic,
      folder,
    );
    if (existingAccess !== targetAccess) {
      const moved = await moveBlobBetweenStores({
        blobUrl: existing.blobUrl,
        currentAccess: existingAccess,
        targetAccess,
        folder,
        fileName: existing.fileName || 'document',
        mimeType: existing.mimeType || 'application/pdf',
      });
      nextFilePath = moved.filePath;
      nextBlobUrl = moved.blobUrl;
      nextBlobAccess = moved.blobAccess;
      newlyCreatedBlobUrl = moved.blobUrl;
    } else {
      nextBlobAccess = existingAccess;
    }
  }

  let entryType: string | undefined;
  if (kind === 'workshop') {
    const candidateType = clampStr(body.entryType, 40) || existing?.entryType || 'Workshop';
    entryType = ALLOWED_WORKSHOP_TYPES.has(candidateType) ? candidateType : 'Workshop';
  }

  const category =
    kind === 'certificate'
      ? body.category
        ? clampStr(body.category, 80)
        : existing?.category
      : undefined;

  const createdAtIso = safeTimestampInput(body.createdAt, existing?.createdAt || now);

  const explicitSortOrder =
    typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
      ? Math.max(-100000, Math.min(100000, Math.floor(body.sortOrder)))
      : undefined;
  let nextSortOrder: number | undefined =
    explicitSortOrder !== undefined ? explicitSortOrder : existing?.sortOrder;

  let hasSortOrderColumn = false;
  if (!isDatabaseConfigured()) {
    if (!existing && nextSortOrder === undefined) {
      const s = loadLocalStoreSync();
      const bucketKey =
        kind === 'certificate'
          ? 'certificates'
          : kind === 'achievement'
            ? 'achievements'
            : 'workshops';
      const existingOrders = s.credentials[bucketKey]
        .map((item) => item.sortOrder)
        .filter((val): val is number => typeof val === 'number' && Number.isFinite(val));
      if (existingOrders.length > 0) {
        nextSortOrder = Math.min(...existingOrders) - 1;
      }
    }
  } else {
    hasSortOrderColumn = await ensureCredentialsSortOrderColumn().catch(() => false);
    if (hasSortOrderColumn && !existing && nextSortOrder === undefined) {
      const sql = getDb();
      const minRows = (await sql`
        SELECT MIN(sort_order) AS min_order
        FROM credentials
        WHERE kind = ${kind} AND sort_order IS NOT NULL
      `) as Array<{ min_order: number | string | null }>;
      const rawMin = minRows[0]?.min_order;
      if (rawMin !== null && rawMin !== undefined && Number.isFinite(Number(rawMin))) {
        nextSortOrder = Number(rawMin) - 1;
      }
    }
  }

  const nextItem: StoredCredentialItem = {
    id,
    kind,
    title: clampStr(body.title, 160),
    organization: clampStr(body.organization, 160),
    dateLabel: clampStr(body.dateLabel, 80),
    ...(category ? { category } : {}),
    ...(entryType ? { entryType } : {}),
    result: clampStr(body.result, 120),
    description: clampStr(body.description, 800),
    skills: sanitizeList(body.skills, 20, 60),
    credentialId: clampStr(body.credentialId, 120),
    credentialUrl: sanitizeUrl(body.credentialUrl, 400),
    ...(nextBlobUrl ? { blobUrl: nextBlobUrl } : {}),
    ...(nextBlobAccess ? { blobAccess: nextBlobAccess } : {}),
    ...(nextFilePath
      ? {
          filePath: nextFilePath,
          fileName: nextFileName,
          mimeType: nextMimeType,
          sizeBytes: nextSizeBytes,
        }
      : {}),
    isPublic,
    ...(nextSortOrder !== undefined ? { sortOrder: nextSortOrder } : {}),
    createdAt: existing?.createdAt || createdAtIso,
    updatedAt: now,
  };

  try {
    if (!isDatabaseConfigured()) {
      const s = loadLocalStoreSync();
      const bucketKey =
        kind === 'certificate'
          ? 'certificates'
          : kind === 'achievement'
            ? 'achievements'
            : 'workshops';
      const currentList = s.credentials[bucketKey];
      const nextList = existing
        ? currentList.map((item) => (item.id === id ? nextItem : item))
        : [nextItem, ...currentList];

      await persistLocalStore({
        ...s,
        credentials: {
          ...s.credentials,
          [bucketKey]: nextList.sort(compareCredentialsByOrder),
        },
      });
    } else if (hasSortOrderColumn) {
      const sql = getDb();
      await sql`
        INSERT INTO credentials (
          id, kind, title, organization, date_label, category, entry_type, result, description,
          skills, credential_id, credential_url, blob_url, blob_access, file_path, file_name,
          mime_type, size_bytes, is_public, sort_order, created_at, updated_at
        ) VALUES (
          ${id},
          ${kind},
          ${nextItem.title},
          ${nextItem.organization},
          ${nextItem.dateLabel},
          ${nextItem.category ?? null},
          ${nextItem.entryType ?? null},
          ${nextItem.result},
          ${nextItem.description},
          ${JSON.stringify(nextItem.skills)}::jsonb,
          ${nextItem.credentialId},
          ${nextItem.credentialUrl},
          ${nextBlobUrl ?? null},
          ${nextBlobAccess ?? targetAccess},
          ${nextFilePath ?? null},
          ${nextFileName ?? null},
          ${nextMimeType ?? null},
          ${nextSizeBytes ?? null},
          ${nextItem.isPublic},
          ${nextSortOrder ?? null},
          ${nextItem.createdAt}::timestamptz,
          NOW()
        )
        ON CONFLICT (kind, id) DO UPDATE SET
          title = EXCLUDED.title,
          organization = EXCLUDED.organization,
          date_label = EXCLUDED.date_label,
          category = EXCLUDED.category,
          entry_type = EXCLUDED.entry_type,
          result = EXCLUDED.result,
          description = EXCLUDED.description,
          skills = EXCLUDED.skills,
          credential_id = EXCLUDED.credential_id,
          credential_url = EXCLUDED.credential_url,
          blob_url = EXCLUDED.blob_url,
          blob_access = EXCLUDED.blob_access,
          file_path = EXCLUDED.file_path,
          file_name = EXCLUDED.file_name,
          mime_type = EXCLUDED.mime_type,
          size_bytes = EXCLUDED.size_bytes,
          is_public = EXCLUDED.is_public,
          sort_order = EXCLUDED.sort_order,
          updated_at = NOW()
      `;
    } else {
      const sql = getDb();
      await sql`
        INSERT INTO credentials (
          id, kind, title, organization, date_label, category, entry_type, result, description,
          skills, credential_id, credential_url, blob_url, blob_access, file_path, file_name,
          mime_type, size_bytes, is_public, created_at, updated_at
        ) VALUES (
          ${id},
          ${kind},
          ${nextItem.title},
          ${nextItem.organization},
          ${nextItem.dateLabel},
          ${nextItem.category ?? null},
          ${nextItem.entryType ?? null},
          ${nextItem.result},
          ${nextItem.description},
          ${JSON.stringify(nextItem.skills)}::jsonb,
          ${nextItem.credentialId},
          ${nextItem.credentialUrl},
          ${nextBlobUrl ?? null},
          ${nextBlobAccess ?? targetAccess},
          ${nextFilePath ?? null},
          ${nextFileName ?? null},
          ${nextMimeType ?? null},
          ${nextSizeBytes ?? null},
          ${nextItem.isPublic},
          ${nextItem.createdAt}::timestamptz,
          NOW()
        )
        ON CONFLICT (kind, id) DO UPDATE SET
          title = EXCLUDED.title,
          organization = EXCLUDED.organization,
          date_label = EXCLUDED.date_label,
          category = EXCLUDED.category,
          entry_type = EXCLUDED.entry_type,
          result = EXCLUDED.result,
          description = EXCLUDED.description,
          skills = EXCLUDED.skills,
          credential_id = EXCLUDED.credential_id,
          credential_url = EXCLUDED.credential_url,
          blob_url = EXCLUDED.blob_url,
          blob_access = EXCLUDED.blob_access,
          file_path = EXCLUDED.file_path,
          file_name = EXCLUDED.file_name,
          mime_type = EXCLUDED.mime_type,
          size_bytes = EXCLUDED.size_bytes,
          is_public = EXCLUDED.is_public,
          updated_at = NOW()
      `;
    }
  } catch (err) {
    if (newlyCreatedBlobUrl && newlyCreatedBlobUrl !== existing?.blobUrl) {
      await deleteBlobUrlIfUnused(newlyCreatedBlobUrl, nextBlobAccess ?? targetAccess);
    }
    throw err;
  }

  if (existing?.blobUrl && existing.blobUrl !== nextBlobUrl) {
    await deleteBlobUrlIfUnused(existing.blobUrl, existing.blobAccess);
  }
  if (existing?.filePath && existing.filePath !== nextFilePath) {
    await deleteLocalFileIfUnused(existing.filePath);
  }

  return sanitizeCredentialForClient(nextItem);
}

export async function reorderCredentials(
  kind: 'certificate' | 'achievement' | 'workshop',
  rawOrderedIds: unknown,
): Promise<{ updated: number } | { error: string; status?: number }> {
  if (!Array.isArray(rawOrderedIds) || rawOrderedIds.length === 0) {
    return { error: 'A non-empty ordered list of credential IDs is required.', status: 400 };
  }
  if (rawOrderedIds.length > MAX_REORDER_ITEMS) {
    return { error: `Cannot reorder more than ${MAX_REORDER_ITEMS} items at once.`, status: 400 };
  }

  const seen = new Set<string>();
  const orderedIds: string[] = [];
  for (const rawId of rawOrderedIds) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!VALID_REORDER_ID_RE.test(id)) {
      return { error: 'Each credential ID must be valid.', status: 400 };
    }
    if (seen.has(id)) {
      return { error: 'Duplicate credential ID in reorder request.', status: 400 };
    }
    seen.add(id);
    orderedIds.push(id);
  }

  const orderMap = new Map(orderedIds.map((id, index) => [id, index]));

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const bucketKey =
      kind === 'certificate'
        ? 'certificates'
        : kind === 'achievement'
          ? 'achievements'
          : 'workshops';
    const currentList = [...(s.credentials[bucketKey] || [])].sort(compareCredentialsByOrder);
    let updated = 0;
    let tailOffset = orderedIds.length;

    const nextList = currentList.map((item) => {
      const assigned = orderMap.get(item.id);
      if (assigned !== undefined) {
        updated += 1;
        return { ...item, sortOrder: assigned };
      }
      if (typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)) {
        const nextTail = tailOffset;
        tailOffset += 1;
        return { ...item, sortOrder: nextTail };
      }
      return item;
    });

    nextList.sort(compareCredentialsByOrder);
    await persistLocalStore({
      ...s,
      credentials: {
        ...s.credentials,
        [bucketKey]: nextList,
      },
    });
    return { updated };
  }

  const hasSortOrderColumn = await ensureCredentialsSortOrderColumn();
  if (!hasSortOrderColumn) {
    return {
      error: 'Ordering column is not available yet. Please apply lib/server/schema.sql first.',
      status: 503,
    };
  }

  const sql = getDb();
  let updated = 0;
  for (let index = 0; index < orderedIds.length; index += 1) {
    const id = orderedIds[index];
    const rows = (await sql`
      UPDATE credentials
      SET sort_order = ${index}, updated_at = NOW()
      WHERE kind = ${kind} AND id = ${id}
      RETURNING id
    `) as Array<{ id: string }>;
    if (rows.length > 0) {
      updated += 1;
    }
  }

  return { updated };
}

export async function deleteCredentialItem(
  kind: 'certificate' | 'achievement' | 'workshop',
  rawId: string,
): Promise<void> {
  const id = sanitizeId(rawId);

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    const bucketKey =
      kind === 'certificate'
        ? 'certificates'
        : kind === 'achievement'
          ? 'achievements'
          : 'workshops';
    const currentList = s.credentials[bucketKey];
    const existing = currentList.find((item) => item.id === id);

    await persistLocalStore({
      ...s,
      credentials: {
        ...s.credentials,
        [bucketKey]: currentList.filter((item) => item.id !== id),
      },
    });
    await deleteLocalFileIfUnused(existing?.filePath);
    await deleteBlobUrlIfUnused(existing?.blobUrl, existing?.blobAccess);
    return;
  }

  const sql = getDb();
  const prevRows = (await sql`
    SELECT file_path, blob_url, blob_access FROM credentials WHERE kind = ${kind} AND id = ${id} LIMIT 1
  `) as Array<{ file_path: string | null; blob_url: string | null; blob_access: string | null }>;
  await sql`DELETE FROM credentials WHERE kind = ${kind} AND id = ${id}`;
  const prevAccess =
    prevRows[0]?.blob_access === 'public' || prevRows[0]?.blob_access === 'private'
      ? prevRows[0].blob_access
      : undefined;
  await deleteBlobUrlIfUnused(prevRows[0]?.blob_url, prevAccess);
  await deleteLocalFileIfUnused(prevRows[0]?.file_path);
}

// ---------- Contact Messages ----------

export async function createContactMessage(body: Record<string, unknown>): Promise<
  | { id: string }
  | { error: string }
> {
  const name = clampStr(body.name, 120);
  const email = clampStr(body.email, 160);
  const subject = clampStr(body.subject, 160);
  const message = clampStr(body.message, 2000);

  if (!name || !subject || message.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please complete all contact form fields validly.' };
  }

  const entry: StoredContactMessage = {
    id: sanitizeId(`msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`),
    name,
    email,
    subject,
    message,
    createdAt: new Date().toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    await persistLocalStore({
      ...s,
      contactMessages: [entry, ...s.contactMessages].slice(0, 100),
    });
    return { id: entry.id };
  }

  const sql = getDb();
  await sql`
    INSERT INTO contact_messages (id, name, email, subject, message, created_at)
    VALUES (${entry.id}, ${entry.name}, ${entry.email}, ${entry.subject}, ${entry.message}, NOW())
  `;
  return { id: entry.id };
}

export async function listContactMessages(): Promise<StoredContactMessage[]> {
  if (!isDatabaseConfigured()) {
    return loadLocalStoreSync().contactMessages;
  }

  const sql = getDb();
  const rows = (await sql`
    SELECT id, name, email, subject, message, created_at
    FROM contact_messages
    ORDER BY created_at DESC
    LIMIT 100
  `) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    subject: String(r.subject),
    message: String(r.message),
    createdAt: toIso(r.created_at),
  }));
}

export async function deleteContactMessageById(rawId: string): Promise<void> {
  const id = sanitizeId(rawId);
  if (!isDatabaseConfigured()) {
    const s = loadLocalStoreSync();
    await persistLocalStore({
      ...s,
      contactMessages: s.contactMessages.filter((m) => m.id !== id),
    });
    return;
  }

  const sql = getDb();
  await sql`DELETE FROM contact_messages WHERE id = ${id}`;
}
