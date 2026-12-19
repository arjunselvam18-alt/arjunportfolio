import {
  DEFAULT_CERTIFICATES,
  DEFAULT_CODING_PROFILES,
  DEFAULT_EDUCATION,
  DEFAULT_PROFILE,
  DEFAULT_PROJECTS,
  DEFAULT_RESUME,
  DEFAULT_SEMESTERS,
  DEFAULT_SKILLS,
} from '../data/defaultPortfolio';
import {
  getDocumentFetchUrl,
  getOptionalOwnerAuthHeaders,
  getOwnerAuthHeaders,
  uploadBinaryDocument,
} from '../lib/ownerAuth';
import {
  BLUEPRINT_LIMITS,
  CertificateItem,
  CodingProfile,
  ContactMessage,
  EducationProfile,
  PortfolioProfile,
  ProjectItem,
  ResumeDocument,
  SemesterRecord,
  SkillItem,
} from '../types/portfolio';
import {
  listAllLocalCredentialsForMigration,
  saveProblemsSolvedCount,
  savePrivateAchievement,
  savePrivateCertificate,
  savePrivateWorkshop,
} from './certificateStorage';
import { listAllLocalMarksheetsWithBlobs, savePrivateMarksheet } from './marksheetStorage';
import {
  getLocalResumePhoto,
  getLocalResumeRecord,
  savePrivateResume,
  savePrivateResumePhoto,
} from './resumeStorage';

function clampStr(value: string | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

export function isValidPortfolioUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/api/documents/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeUrl(value: string | undefined, maxLen: number): string {
  const trimmed = (value ?? '').trim().slice(0, maxLen);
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

const UPDATED_GITHUB_PROFILE_URL = 'https://github.com/arjunselvam18-alt';

function normalizeLegacyGithubUrl(value: string): string {
  const trimmed = value.trim();
  if (/^https?:\/\/(www\.)?github\.com\/arjun1806\/?$/i.test(trimmed)) {
    return UPDATED_GITHUB_PROFILE_URL;
  }
  return value;
}

function sanitizeList(items: string[] | undefined, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => clampStr(String(item), maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export interface PortfolioSnapshotData {
  profile: PortfolioProfile;
  skills: SkillItem[];
  codingProfiles: CodingProfile[];
  projects: ProjectItem[];
  education: EducationProfile;
  semesters: SemesterRecord[];
  certificates: CertificateItem[];
  resume: ResumeDocument;
  hasRemoteProfile: boolean;
}

function normalizeSkill(raw: Record<string, unknown>): SkillItem {
  const id = String(raw.id || '');
  const fallback = DEFAULT_SKILLS.find((s) => s.id === id);
  return {
    ...(fallback || {}),
    id,
    name: String(raw.name ?? fallback?.name ?? ''),
    category: (raw.category as SkillItem['category']) ?? fallback?.category ?? 'technical',
    level: (raw.level as SkillItem['level']) ?? fallback?.level ?? 'Intermediate',
    description: String(raw.description ?? fallback?.description ?? ''),
    order: Number(raw.order ?? fallback?.order ?? 0),
    isPublic: raw.isPublic !== false,
    subGroup: (raw.subGroup as SkillItem['subGroup']) ?? fallback?.subGroup,
    learningCategory: String(raw.learningCategory ?? fallback?.learningCategory ?? ''),
    learningStatus:
      (raw.learningStatus as SkillItem['learningStatus']) ?? fallback?.learningStatus,
    icon: String(raw.icon ?? fallback?.icon ?? ''),
  };
}

function normalizeProject(raw: Record<string, unknown>): ProjectItem {
  const id = String(raw.id || '');
  const fallback = DEFAULT_PROJECTS.find((p) => p.id === id);
  return {
    ...(fallback || {}),
    id,
    title: String(raw.title ?? fallback?.title ?? ''),
    shortDescription: String(raw.shortDescription ?? fallback?.shortDescription ?? ''),
    fullDetails: String(raw.fullDetails ?? fallback?.fullDetails ?? ''),
    technologies: Array.isArray(raw.technologies)
      ? raw.technologies.map(String)
      : fallback?.technologies ?? [],
    status: String(raw.status ?? fallback?.status ?? 'Active'),
    githubUrl: normalizeLegacyGithubUrl(String(raw.githubUrl ?? fallback?.githubUrl ?? '')),
    liveUrl: String(raw.liveUrl ?? fallback?.liveUrl ?? ''),
    imageUrl: String(raw.imageUrl ?? fallback?.imageUrl ?? ''),
    featured: Boolean(raw.featured ?? fallback?.featured),
    order: Number(raw.order ?? fallback?.order ?? 0),
    isPublic: raw.isPublic !== false,
    overview: String(raw.overview ?? fallback?.overview ?? ''),
    problemStatement: String(raw.problemStatement ?? fallback?.problemStatement ?? ''),
    solution: String(raw.solution ?? fallback?.solution ?? ''),
    keyFeatures: Array.isArray(raw.keyFeatures)
      ? raw.keyFeatures.map(String)
      : fallback?.keyFeatures ?? [],
    roleIntro: String(raw.roleIntro ?? fallback?.roleIntro ?? ''),
    roleContributions: Array.isArray(raw.roleContributions)
      ? raw.roleContributions.map(String)
      : fallback?.roleContributions ?? [],
    challengesAndLearning: Array.isArray(raw.challengesAndLearning)
      ? raw.challengesAndLearning.map(String)
      : fallback?.challengesAndLearning ?? [],
    statusDetail: String(raw.statusDetail ?? fallback?.statusDetail ?? ''),
  };
}

export async function fetchPublicPortfolioData(_isOwner = true): Promise<PortfolioSnapshotData> {
  const result: PortfolioSnapshotData = {
    profile: { ...DEFAULT_PROFILE },
    skills: [...DEFAULT_SKILLS],
    codingProfiles: [...DEFAULT_CODING_PROFILES],
    projects: [...DEFAULT_PROJECTS],
    education: { ...DEFAULT_EDUCATION },
    semesters: [...DEFAULT_SEMESTERS],
    certificates: [...DEFAULT_CERTIFICATES],
    resume: { ...DEFAULT_RESUME },
    hasRemoteProfile: false,
  };

  try {
    const resp = await fetch('/api/portfolio', {
      cache: 'no-store',
      headers: getOptionalOwnerAuthHeaders(),
    });
    if (!resp.ok) {
      return result;
    }

    const remote = (await resp.json()) as {
      hasRemoteData?: boolean;
      profile?: Partial<PortfolioProfile> | null;
      skills?: Array<Record<string, unknown>> | null;
      codingProfiles?: Array<Record<string, unknown>> | null;
      projects?: Array<Record<string, unknown>> | null;
      education?: Partial<EducationProfile> | null;
      semesters?: Array<Record<string, unknown>> | null;
      resume?: {
        fileName?: string;
        filePath?: string;
        blobUrl?: string;
        isPublic?: boolean;
        updatedAt?: string;
      } | null;
    };

    const hasRemoteData = Boolean(remote.hasRemoteData);

    if (remote.profile) {
      const mergedProfile: PortfolioProfile = {
        ...DEFAULT_PROFILE,
        ...remote.profile,
      };
      mergedProfile.githubUrl = normalizeLegacyGithubUrl(mergedProfile.githubUrl);
      result.profile = mergedProfile;
      result.hasRemoteProfile = hasRemoteData || true;
    } else if (hasRemoteData) {
      result.hasRemoteProfile = true;
    }

    // Preserve all existing remote skills (such as Python and any customized records)
    // and ensure missing default Technical & Soft skills are included without duplicates.
    if (Array.isArray(remote.skills) && (remote.skills.length > 0 || hasRemoteData)) {
      const mergedSkills: SkillItem[] = remote.skills.map(normalizeSkill);
      const existingIds = new Set(mergedSkills.map((s) => s.id));
      const existingCategoryNames = new Set(
        mergedSkills.map((s) => `${s.category}:${s.name.trim().toLowerCase()}`),
      );

      for (const defaultSkill of DEFAULT_SKILLS) {
        if (
          defaultSkill.category !== 'technical' &&
          defaultSkill.category !== 'soft' &&
          defaultSkill.category !== 'learning'
        ) {
          continue;
        }
        const key = `${defaultSkill.category}:${defaultSkill.name.trim().toLowerCase()}`;
        if (existingIds.has(defaultSkill.id) || existingCategoryNames.has(key)) {
          continue;
        }
        mergedSkills.push({ ...defaultSkill });
        existingIds.add(defaultSkill.id);
        existingCategoryNames.add(key);
      }

      result.skills = mergedSkills.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    }

    if (Array.isArray(remote.codingProfiles) && remote.codingProfiles.length > 0) {
      const mappedProfiles: CodingProfile[] = remote.codingProfiles.map((row) => ({
        id: String(row.id),
        platform: String(row.platform),
        username: String(row.username || ''),
        profileUrl: String(row.profileUrl || ''),
        order: Number(row.order ?? 0),
        isPublic: row.isPublic !== false,
      }));

      const defaultCodeChef = DEFAULT_CODING_PROFILES.find(
        (cp) => cp.id === 'cp-codechef' || cp.platform.trim().toLowerCase() === 'codechef',
      );
      const hasCodeChef = mappedProfiles.some(
        (cp) => cp.id === 'cp-codechef' || cp.platform.trim().toLowerCase() === 'codechef',
      );

      if (!hasCodeChef && defaultCodeChef) {
        mappedProfiles.push({ ...defaultCodeChef });
      }

      result.codingProfiles = mappedProfiles.sort(
        (a, b) => a.order - b.order || a.id.localeCompare(b.id),
      );
    }

    if (Array.isArray(remote.projects) && (remote.projects.length > 0 || hasRemoteData)) {
      result.projects = remote.projects
        .map(normalizeProject)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    }

    if (remote.education) {
      result.education = {
        ...DEFAULT_EDUCATION,
        ...remote.education,
      };
    }

    if (Array.isArray(remote.semesters) && (remote.semesters.length > 0 || hasRemoteData)) {
      const remoteMap = new Map<number, SemesterRecord>();
      remote.semesters.forEach((row) => {
        const semNum = Number(row.semesterNumber);
        remoteMap.set(semNum, {
          id: String(row.id || `sem-${semNum}`),
          semesterNumber: semNum,
          sgpa: String(row.sgpa || ''),
          marksheetUrl: '',
          marksheetName: '',
          isPublic: row.isPublic !== false,
        });
      });
      result.semesters = DEFAULT_SEMESTERS.map((sem) => remoteMap.get(sem.semesterNumber) || sem);
    }

    if (remote.resume) {
      const resumeIsPublic = remote.resume.isPublic === true;
      result.resume = {
        fileName: String(remote.resume.fileName || ''),
        fileUrl: remote.resume.filePath
          ? getDocumentFetchUrl(remote.resume.filePath, remote.resume.blobUrl, resumeIsPublic)
          : '',
        updatedAtLabel: remote.resume.updatedAt
          ? new Date(String(remote.resume.updatedAt)).toLocaleDateString()
          : undefined,
      };
    }
  } catch (error) {
    console.warn('Portfolio read notice:', error);
  }

  return result;
}

function buildProfilePayload(profile: PortfolioProfile): PortfolioProfile {
  return {
    name: clampStr(profile.name, BLUEPRINT_LIMITS.NAME),
    role: clampStr(profile.role, BLUEPRINT_LIMITS.ROLE),
    headline: clampStr(profile.headline, BLUEPRINT_LIMITS.HEADLINE),
    intro: clampStr(profile.intro, BLUEPRINT_LIMITS.INTRO),
    bio: clampStr(profile.bio, BLUEPRINT_LIMITS.BIO),
    location: clampStr(profile.location, BLUEPRINT_LIMITS.LOCATION),
    email: clampStr(profile.email, BLUEPRINT_LIMITS.EMAIL),
    githubUrl: sanitizeUrl(profile.githubUrl, BLUEPRINT_LIMITS.URL),
    linkedinUrl: sanitizeUrl(profile.linkedinUrl, BLUEPRINT_LIMITS.URL),
    avatarUrl: sanitizeUrl(profile.avatarUrl, BLUEPRINT_LIMITS.LONG_URL),
    careerGoals: clampStr(profile.careerGoals, BLUEPRINT_LIMITS.GOALS),
    availability: clampStr(profile.availability, BLUEPRINT_LIMITS.AVAILABILITY),
    technicalInterests: sanitizeList(profile.technicalInterests, 12, 80),
    strengths: sanitizeList(profile.strengths, 12, 80),
    primaryCtaLabel: clampStr(
      profile.primaryCtaLabel || DEFAULT_PROFILE.primaryCtaLabel,
      BLUEPRINT_LIMITS.CTA_LABEL,
    ),
    primaryCtaTarget: profile.primaryCtaTarget || 'projects',
    secondaryCtaLabel: clampStr(
      profile.secondaryCtaLabel || DEFAULT_PROFILE.secondaryCtaLabel,
      BLUEPRINT_LIMITS.CTA_LABEL,
    ),
    secondaryCtaTarget: profile.secondaryCtaTarget || 'resume-download',
    heroCohortLabel: clampStr(
      profile.heroCohortLabel || DEFAULT_PROFILE.heroCohortLabel,
      BLUEPRINT_LIMITS.COHORT_LABEL,
    ),
    heroHighlightAvailability: clampStr(
      profile.heroHighlightAvailability || DEFAULT_PROFILE.heroHighlightAvailability,
      BLUEPRINT_LIMITS.AVAILABILITY,
    ),
  };
}

async function ensureOk(resp: Response, fallbackMsg: string): Promise<void> {
  if (resp.ok) return;
  const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
  throw new Error(errBody.error || fallbackMsg);
}

export async function seedInitialPortfolioToServer(): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/seed', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      forceMissingOnly: true,
      profile: buildProfilePayload(DEFAULT_PROFILE),
      skills: DEFAULT_SKILLS,
      codingProfiles: DEFAULT_CODING_PROFILES,
      projects: DEFAULT_PROJECTS,
      education: DEFAULT_EDUCATION,
      semesters: DEFAULT_SEMESTERS,
    }),
  });
  await ensureOk(resp, 'Unable to initialize server portfolio data.');
}

export async function migrateLocalDocumentsToServer(): Promise<{
  marksheets: number;
  resume: boolean;
  photo: boolean;
  credentials: number;
}> {
  const authHeaders = getOwnerAuthHeaders();
  let marksheetsCount = 0;
  let resumeMigrated = false;
  let photoMigrated = false;
  let credentialsCount = 0;

  const remoteSnapshot = await fetch('/api/portfolio', {
    cache: 'no-store',
    headers: authHeaders,
  })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})) as {
    marksheets?: Record<string, { filePath?: string }>;
    resume?: { filePath?: string } | null;
    profilePhoto?: { filePath?: string | null; deleted?: boolean } | null;
    credentials?: {
      certificates?: Array<{ id: string }>;
      achievements?: Array<{ id: string }>;
      workshops?: Array<{ id: string }>;
    };
  };

  // Marksheets are always migrated strictly as private documents (never public)
  const localMarksheets = await listAllLocalMarksheetsWithBlobs().catch(() => []);
  for (const ms of localMarksheets) {
    if (!remoteSnapshot.marksheets?.[ms.id]?.filePath && ms.blob && ms.blob.size > 0) {
      const file = new File([ms.blob], ms.fileName, { type: ms.mimeType });
      await savePrivateMarksheet(ms.id, file, false);
      marksheetsCount += 1;
    }
  }

  const localResume = await getLocalResumeRecord().catch(() => null);
  if (!remoteSnapshot.resume?.filePath && localResume && localResume.blob && localResume.blob.size > 0) {
    const file = new File([localResume.blob], localResume.fileName, { type: 'application/pdf' });
    await savePrivateResume(file, undefined, localResume.isPublic !== false);
    resumeMigrated = true;
  }

  const localPhoto = await getLocalResumePhoto().catch(() => null);
  if (
    !remoteSnapshot.profilePhoto?.filePath &&
    !remoteSnapshot.profilePhoto?.deleted &&
    localPhoto &&
    !localPhoto.deleted &&
    localPhoto.blob &&
    localPhoto.blob.size > 0
  ) {
    const file = new File([localPhoto.blob], localPhoto.fileName || 'profile-photo.jpg', {
      type: localPhoto.mimeType,
    });
    await savePrivateResumePhoto(file);
    photoMigrated = true;
  }

  const localCreds = await listAllLocalCredentialsForMigration();
  const existingCertIds = new Set((remoteSnapshot.credentials?.certificates || []).map((c) => c.id));
  for (const cert of localCreds.certificates) {
    if (!existingCertIds.has(cert.id) && cert.blob) {
      const file = new File([cert.blob], cert.fileName, { type: cert.mimeType });
      await savePrivateCertificate({
        id: cert.id,
        title: cert.title,
        organization: cert.organization,
        issueDate: cert.issueDate,
        category: cert.category,
        skills: cert.skills,
        credentialId: cert.credentialId,
        credentialUrl: cert.credentialUrl,
        isPublic: cert.isPublic !== false,
        file,
      });
      credentialsCount += 1;
    }
  }

  const existingAchIds = new Set((remoteSnapshot.credentials?.achievements || []).map((a) => a.id));
  for (const ach of localCreds.achievements) {
    if (!existingAchIds.has(ach.id)) {
      const file =
        ach.blob && ach.fileName && ach.mimeType
          ? new File([ach.blob], ach.fileName, { type: ach.mimeType })
          : null;
      await savePrivateAchievement({
        id: ach.id,
        title: ach.title,
        organization: ach.organization,
        date: ach.date,
        description: ach.description,
        result: ach.result,
        isPublic: ach.isPublic !== false,
        file,
      });
      credentialsCount += 1;
    }
  }

  const existingWorkIds = new Set((remoteSnapshot.credentials?.workshops || []).map((w) => w.id));
  for (const work of localCreds.workshops) {
    if (!existingWorkIds.has(work.id)) {
      const file =
        work.blob && work.fileName && work.mimeType
          ? new File([work.blob], work.fileName, { type: work.mimeType })
          : null;
      await savePrivateWorkshop({
        id: work.id,
        title: work.title,
        organization: work.organization,
        entryType: work.entryType,
        durationOrDate: work.durationOrDate,
        skills: work.skills,
        description: work.description,
        isPublic: work.isPublic !== false,
        file,
      });
      credentialsCount += 1;
    }
  }

  if (localCreds.highlights?.problemsSolved) {
    await saveProblemsSolvedCount(localCreds.highlights.problemsSolved).catch(() => undefined);
  }

  return {
    marksheets: marksheetsCount,
    resume: resumeMigrated,
    photo: photoMigrated,
    credentials: credentialsCount,
  };
}

export async function savePortfolioProfile(profile: PortfolioProfile): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/profile', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(buildProfilePayload(profile)),
  });
  await ensureOk(resp, 'Unable to save profile details.');
}

export async function saveSkillItem(skill: SkillItem): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/skills/${encodeURIComponent(skill.id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(skill),
  });
  await ensureOk(resp, 'Unable to save skill.');
}

export async function saveSkillsOrder(
  items: Array<{ id: string; order: number; skill: SkillItem }>,
): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/skills/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ items }),
  });
  await ensureOk(resp, 'Unable to save updated order.');
}

export async function deleteSkillItem(skillId: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/skills/${encodeURIComponent(skillId)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  await ensureOk(resp, 'Unable to delete skill.');
}

export async function saveCodingProfile(profile: CodingProfile): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/coding-profiles/${encodeURIComponent(profile.id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(profile),
  });
  await ensureOk(resp, 'Unable to save coding profile.');
}

export async function saveCodingProfilesOrder(
  items: Array<{ id: string; order: number; codingProfile: CodingProfile }>,
): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/coding-profiles/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ items }),
  });
  await ensureOk(resp, 'Unable to save coding profile order.');
}

export async function saveProjectItem(project: ProjectItem): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/projects/${encodeURIComponent(project.id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(project),
  });
  await ensureOk(resp, 'Unable to save project.');
}

export async function saveProjectsOrder(
  items: Array<{ id: string; order: number; project: ProjectItem }>,
): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/projects/reorder', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ items }),
  });
  await ensureOk(resp, 'Unable to save project order.');
}

export async function deleteProjectItem(projectId: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  await ensureOk(resp, 'Unable to delete project.');
}

export async function saveEducationProfile(edu: EducationProfile): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/portfolio/education', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(edu),
  });
  await ensureOk(resp, 'Unable to save education details.');
}

export async function saveSemesterRecord(sem: SemesterRecord): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/semesters/${sem.semesterNumber}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(sem),
  });
  await ensureOk(resp, 'Unable to save semester SGPA.');
}

export async function deleteCertificateItem(certId: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/portfolio/credentials/certificate/${encodeURIComponent(certId)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  await ensureOk(resp, 'Unable to delete certificate.');
}

export async function submitContactMessage(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const resp = await fetch('/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  await ensureOk(resp, 'Unable to send message.');
}

export async function fetchAdminContactMessages(): Promise<ContactMessage[]> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch('/api/contact', {
    headers: authHeaders,
    cache: 'no-store',
  });
  await ensureOk(resp, 'Unable to load contact messages.');
  const data = (await resp.json()) as {
    messages?: Array<{
      id: string;
      name: string;
      email: string;
      subject: string;
      message: string;
      createdAt?: string;
    }>;
  };
  return (data.messages || []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    subject: String(row.subject),
    message: String(row.message),
    createdAtLabel: row.createdAt ? new Date(String(row.createdAt)).toLocaleString() : 'Just now',
  }));
}

export async function deleteContactMessage(messageId: string): Promise<void> {
  const authHeaders = getOwnerAuthHeaders();
  const resp = await fetch(`/api/contact/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  await ensureOk(resp, 'Unable to remove message.');
}

export async function uploadPortfolioFile(
  folder: 'resume' | 'marksheets' | 'certificates' | 'profile-photo',
  file: File,
): Promise<{ url: string; fileName: string }> {
  const isPublic = folder !== 'marksheets';
  const uploaded = await uploadBinaryDocument(
    folder,
    file,
    file.name,
    file.type || 'application/octet-stream',
    undefined,
    { isPublic },
  );
  return {
    url: getDocumentFetchUrl(uploaded.filePath, uploaded.blobUrl, isPublic),
    fileName: file.name,
  };
}
