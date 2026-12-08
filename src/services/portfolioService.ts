import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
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
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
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

function clampStr(value: string | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

export function isValidPortfolioUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/')) return true;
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
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeList(items: string[] | undefined, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => clampStr(String(item), maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return cleaned || `item-${Date.now()}`;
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

function normalizeRemoteProject(id: string, raw: Record<string, unknown>): ProjectItem {
  const fallback = DEFAULT_PROJECTS.find((p) => p.id === id);
  const base = raw as Omit<ProjectItem, 'id'>;
  const hasCaseStudyFields =
    typeof raw.overview === 'string' ||
    typeof raw.problemStatement === 'string' ||
    typeof raw.solution === 'string' ||
    Array.isArray(raw.keyFeatures);

  if (!hasCaseStudyFields && fallback) {
    return {
      ...fallback,
      ...base,
      id,
      shortDescription:
        typeof base.shortDescription === 'string' &&
        !base.shortDescription.toLowerCase().startsWith('editable project placeholder')
          ? base.shortDescription
          : fallback.shortDescription,
      status:
        typeof base.status === 'string' && base.status.trim().toLowerCase() !== 'details pending'
          ? base.status
          : fallback.status,
      technologies:
        Array.isArray(base.technologies) && base.technologies.length > 0
          ? base.technologies
          : fallback.technologies,
      liveUrl: base.liveUrl || fallback.liveUrl,
      githubUrl: base.githubUrl || fallback.githubUrl,
      overview: fallback.overview,
      problemStatement: fallback.problemStatement,
      solution: fallback.solution,
      keyFeatures: fallback.keyFeatures,
      roleIntro: fallback.roleIntro,
      roleContributions: fallback.roleContributions,
      challengesAndLearning: fallback.challengesAndLearning,
      statusDetail: fallback.statusDetail,
    };
  }

  return {
    ...(fallback || {}),
    ...base,
    id,
    keyFeatures: Array.isArray(base.keyFeatures) ? base.keyFeatures : [],
    roleContributions: Array.isArray(base.roleContributions) ? base.roleContributions : [],
    challengesAndLearning: Array.isArray(base.challengesAndLearning)
      ? base.challengesAndLearning
      : [],
  };
}

function normalizeRemoteSkill(id: string, raw: Record<string, unknown>): SkillItem {
  const fallback = DEFAULT_SKILLS.find((s) => s.id === id);
  const base = raw as Omit<SkillItem, 'id'>;
  return {
    ...(fallback || {}),
    ...base,
    id,
  };
}

export async function fetchPublicPortfolioData(): Promise<PortfolioSnapshotData> {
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
    const [
      profileSnap,
      skillsSnap,
      codingSnap,
      projectsSnap,
      eduSnap,
      semestersSnap,
      certsSnap,
      resumeSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'portfolioProfile', 'main')),
      getDocs(query(collection(db, 'skills'), where('isPublic', '==', true), limit(50))),
      getDocs(query(collection(db, 'codingProfiles'), where('isPublic', '==', true), limit(25))),
      getDocs(query(collection(db, 'projects'), where('isPublic', '==', true), limit(30))),
      getDoc(doc(db, 'educationProfile', 'main')),
      getDocs(query(collection(db, 'semesters'), where('isPublic', '==', true), limit(12))),
      getDocs(query(collection(db, 'certificates'), where('isPublic', '==', true), limit(50))),
      getDoc(doc(db, 'resumeDoc', 'main')),
    ]);

    if (profileSnap.exists()) {
      const d = profileSnap.data() as PortfolioProfile;
      const normalizeTarget = (target?: string): string | undefined => {
        if (!target) return target;
        return target.trim().toLowerCase() === 'profile' ? 'resume' : target;
      };
      const normalizeLabel = (label?: string): string | undefined => {
        if (!label) return label;
        const lower = label.trim().toLowerCase();
        if (lower === 'profile' || lower === 'view profile' || lower === 'my profile') {
          return 'Resume';
        }
        return label;
      };
      result.profile = {
        ...DEFAULT_PROFILE,
        ...d,
        primaryCtaLabel: normalizeLabel(d.primaryCtaLabel) ?? DEFAULT_PROFILE.primaryCtaLabel,
        primaryCtaTarget: (normalizeTarget(d.primaryCtaTarget) ??
          DEFAULT_PROFILE.primaryCtaTarget) as PortfolioProfile['primaryCtaTarget'],
        secondaryCtaLabel:
          normalizeLabel(d.secondaryCtaLabel) ?? DEFAULT_PROFILE.secondaryCtaLabel,
        secondaryCtaTarget: (normalizeTarget(d.secondaryCtaTarget) ??
          DEFAULT_PROFILE.secondaryCtaTarget) as PortfolioProfile['secondaryCtaTarget'],
      };
      result.hasRemoteProfile = true;
    }

    if (!skillsSnap.empty) {
      result.skills = skillsSnap.docs
        .map((snap) => normalizeRemoteSkill(snap.id, snap.data()))
        .sort((a, b) => a.order - b.order);
    }

    if (!codingSnap.empty) {
      result.codingProfiles = codingSnap.docs
        .map((snap) => ({ ...(snap.data() as Omit<CodingProfile, 'id'>), id: snap.id }))
        .sort((a, b) => a.order - b.order);
    }

    if (!projectsSnap.empty) {
      result.projects = projectsSnap.docs
        .map((snap) => normalizeRemoteProject(snap.id, snap.data()))
        .sort((a, b) => a.order - b.order);
    }

    if (eduSnap.exists()) {
      result.education = { ...DEFAULT_EDUCATION, ...(eduSnap.data() as EducationProfile) };
    }

    if (!semestersSnap.empty) {
      const remoteMap = new Map<number, SemesterRecord>();
      semestersSnap.docs.forEach((snap) => {
        const item = { ...(snap.data() as Omit<SemesterRecord, 'id'>), id: snap.id };
        remoteMap.set(item.semesterNumber, item);
      });
      result.semesters = DEFAULT_SEMESTERS.map((sem) => remoteMap.get(sem.semesterNumber) || sem);
    }

    if (!certsSnap.empty) {
      result.certificates = certsSnap.docs.map((snap) => ({
        ...(snap.data() as Omit<CertificateItem, 'id'>),
        id: snap.id,
      }));
    }

    if (resumeSnap.exists()) {
      const data = resumeSnap.data() as { fileName: string; fileUrl: string; updatedAt?: Timestamp };
      result.resume = {
        fileName: data.fileName || '',
        fileUrl: data.fileUrl || '',
        updatedAtLabel: data.updatedAt?.toDate ? data.updatedAt.toDate().toLocaleDateString() : undefined,
      };
    }
  } catch (error) {
    console.warn('Portfolio read notice:', error);
  }

  return result;
}

function buildProfilePayload(profile: PortfolioProfile) {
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

function buildSkillPayload(skill: SkillItem) {
  return {
    name: clampStr(skill.name, BLUEPRINT_LIMITS.SKILL_NAME),
    category: skill.category,
    level: skill.level,
    description: clampStr(skill.description, BLUEPRINT_LIMITS.SKILL_DESC),
    order: Math.max(0, Math.min(500, Math.floor(skill.order))),
    isPublic: true,
    subGroup: skill.subGroup || 'other',
    learningCategory: clampStr(skill.learningCategory || '', BLUEPRINT_LIMITS.LEARNING_CATEGORY),
    learningStatus: skill.learningStatus || 'Currently Exploring',
    icon: clampStr(skill.icon || '', BLUEPRINT_LIMITS.LEARNING_ICON),
  };
}

function buildProjectPayload(project: ProjectItem) {
  return {
    title: clampStr(project.title, BLUEPRINT_LIMITS.PROJECT_TITLE),
    shortDescription: clampStr(project.shortDescription, BLUEPRINT_LIMITS.PROJECT_SHORT),
    fullDetails: clampStr(project.fullDetails, BLUEPRINT_LIMITS.PROJECT_DETAILS),
    technologies: sanitizeList(project.technologies, 15, 50),
    status: clampStr(project.status || 'Active', BLUEPRINT_LIMITS.STATUS),
    githubUrl: sanitizeUrl(project.githubUrl, BLUEPRINT_LIMITS.URL),
    liveUrl: sanitizeUrl(project.liveUrl, BLUEPRINT_LIMITS.URL),
    imageUrl: sanitizeUrl(project.imageUrl, BLUEPRINT_LIMITS.LONG_URL),
    featured: Boolean(project.featured),
    order: Math.max(0, Math.min(100, Math.floor(project.order))),
    isPublic: true,
    overview: clampStr(project.overview, BLUEPRINT_LIMITS.PROJECT_SECTION),
    problemStatement: clampStr(project.problemStatement, BLUEPRINT_LIMITS.PROJECT_SECTION),
    solution: clampStr(project.solution, BLUEPRINT_LIMITS.PROJECT_SECTION),
    keyFeatures: sanitizeList(project.keyFeatures, 20, 200),
    roleIntro: clampStr(project.roleIntro, 200),
    roleContributions: sanitizeList(project.roleContributions, 20, 200),
    challengesAndLearning: sanitizeList(project.challengesAndLearning, 20, 200),
    statusDetail: clampStr(project.statusDetail, BLUEPRINT_LIMITS.PROJECT_STATUS_DETAIL),
  };
}

export async function seedInitialPortfolioToFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'portfolioProfile', 'main'), {
      ...buildProfilePayload(DEFAULT_PROFILE),
      updatedAt: now,
    });

    DEFAULT_SKILLS.forEach((skill) => {
      batch.set(doc(db, 'skills', sanitizeId(skill.id)), {
        ...buildSkillPayload(skill),
        updatedAt: now,
      });
    });

    DEFAULT_CODING_PROFILES.forEach((cp) => {
      batch.set(doc(db, 'codingProfiles', sanitizeId(cp.id)), {
        platform: clampStr(cp.platform, 60),
        username: clampStr(cp.username, 100),
        profileUrl: sanitizeUrl(cp.profileUrl, BLUEPRINT_LIMITS.URL),
        order: cp.order,
        isPublic: true,
        updatedAt: now,
      });
    });

    DEFAULT_PROJECTS.forEach((proj) => {
      batch.set(doc(db, 'projects', sanitizeId(proj.id)), {
        ...buildProjectPayload(proj),
        createdAt: now,
        updatedAt: now,
      });
    });

    batch.set(doc(db, 'educationProfile', 'main'), {
      ...DEFAULT_EDUCATION,
      updatedAt: now,
    });

    DEFAULT_SEMESTERS.forEach((sem) => {
      batch.set(doc(db, 'semesters', sanitizeId(sem.id)), {
        semesterNumber: sem.semesterNumber,
        sgpa: clampStr(sem.sgpa, BLUEPRINT_LIMITS.PERCENTAGE),
        marksheetUrl: sanitizeUrl(sem.marksheetUrl, BLUEPRINT_LIMITS.LONG_URL),
        marksheetName: clampStr(sem.marksheetName, BLUEPRINT_LIMITS.FILENAME),
        isPublic: true,
        updatedAt: now,
      });
    });

    batch.set(doc(db, 'resumeDoc', 'main'), {
      fileName: clampStr(DEFAULT_RESUME.fileName, BLUEPRINT_LIMITS.FILENAME),
      fileUrl: sanitizeUrl(DEFAULT_RESUME.fileUrl, BLUEPRINT_LIMITS.LONG_URL),
      updatedAt: now,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portfolioSeed');
  }
}

export async function savePortfolioProfile(profile: PortfolioProfile): Promise<void> {
  const path = 'portfolioProfile/main';
  try {
    await setDoc(doc(db, 'portfolioProfile', 'main'), {
      ...buildProfilePayload(profile),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSkillItem(skill: SkillItem): Promise<void> {
  const id = sanitizeId(skill.id);
  const path = `skills/${id}`;
  try {
    await setDoc(doc(db, 'skills', id), {
      ...buildSkillPayload(skill),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSkillItem(skillId: string): Promise<void> {
  const id = sanitizeId(skillId);
  try {
    await deleteDoc(doc(db, 'skills', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `skills/${id}`);
  }
}

export async function saveCodingProfile(profile: CodingProfile): Promise<void> {
  const id = sanitizeId(profile.id);
  const path = `codingProfiles/${id}`;
  try {
    await setDoc(doc(db, 'codingProfiles', id), {
      platform: clampStr(profile.platform, 60),
      username: clampStr(profile.username, 100),
      profileUrl: sanitizeUrl(profile.profileUrl, BLUEPRINT_LIMITS.URL),
      order: Math.max(0, Math.min(100, Math.floor(profile.order))),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProjectItem(project: ProjectItem): Promise<void> {
  const id = sanitizeId(project.id);
  const path = `projects/${id}`;
  try {
    const docRef = doc(db, 'projects', id);
    const existingSnap = await getDoc(docRef);
    const createdAtValue = existingSnap.exists()
      ? existingSnap.data().createdAt
      : serverTimestamp();

    await setDoc(docRef, {
      ...buildProjectPayload(project),
      createdAt: createdAtValue,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProjectItem(projectId: string): Promise<void> {
  const id = sanitizeId(projectId);
  try {
    await deleteDoc(doc(db, 'projects', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${id}`);
  }
}

export async function saveEducationProfile(edu: EducationProfile): Promise<void> {
  const path = 'educationProfile/main';
  try {
    await setDoc(doc(db, 'educationProfile', 'main'), {
      tenthSchoolName: clampStr(edu.tenthSchoolName, BLUEPRINT_LIMITS.SCHOOL_NAME),
      tenthPercentage: clampStr(edu.tenthPercentage, BLUEPRINT_LIMITS.PERCENTAGE),
      tenthMarksheetUrl: sanitizeUrl(edu.tenthMarksheetUrl, BLUEPRINT_LIMITS.LONG_URL),
      tenthMarksheetName: clampStr(edu.tenthMarksheetName, BLUEPRINT_LIMITS.FILENAME),
      twelfthSchoolName: clampStr(edu.twelfthSchoolName, BLUEPRINT_LIMITS.SCHOOL_NAME),
      twelfthPercentage: clampStr(edu.twelfthPercentage, BLUEPRINT_LIMITS.PERCENTAGE),
      twelfthMarksheetUrl: sanitizeUrl(edu.twelfthMarksheetUrl, BLUEPRINT_LIMITS.LONG_URL),
      twelfthMarksheetName: clampStr(edu.twelfthMarksheetName, BLUEPRINT_LIMITS.FILENAME),
      collegeName: clampStr(edu.collegeName, BLUEPRINT_LIMITS.SCHOOL_NAME),
      collegeLocation: clampStr(
        edu.collegeLocation || DEFAULT_EDUCATION.collegeLocation,
        BLUEPRINT_LIMITS.LOCATION,
      ),
      degree: clampStr(edu.degree, BLUEPRINT_LIMITS.SCHOOL_NAME),
      duration: clampStr(edu.duration, 60),
      currentYear: clampStr(edu.currentYear, 60),
      currentCgpa: clampStr(edu.currentCgpa, BLUEPRINT_LIMITS.PERCENTAGE),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSemesterRecord(sem: SemesterRecord): Promise<void> {
  const id = sanitizeId(sem.id || `sem-${sem.semesterNumber}`);
  const path = `semesters/${id}`;
  try {
    await setDoc(doc(db, 'semesters', id), {
      semesterNumber: Math.max(1, Math.min(8, Math.floor(sem.semesterNumber))),
      sgpa: clampStr(sem.sgpa, BLUEPRINT_LIMITS.PERCENTAGE),
      marksheetUrl: sanitizeUrl(sem.marksheetUrl, BLUEPRINT_LIMITS.LONG_URL),
      marksheetName: clampStr(sem.marksheetName, BLUEPRINT_LIMITS.FILENAME),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCertificateItem(cert: CertificateItem): Promise<void> {
  const id = sanitizeId(cert.id);
  const path = `certificates/${id}`;
  try {
    const docRef = doc(db, 'certificates', id);
    const existingSnap = await getDoc(docRef);
    const createdAtValue = existingSnap.exists()
      ? existingSnap.data().createdAt
      : serverTimestamp();

    await setDoc(docRef, {
      title: clampStr(cert.title, BLUEPRINT_LIMITS.CERT_TITLE),
      category: cert.category,
      organization: clampStr(cert.organization, BLUEPRINT_LIMITS.CERT_ORG),
      issueDate: clampStr(cert.issueDate, BLUEPRINT_LIMITS.CERT_DATE),
      fileUrl: sanitizeUrl(cert.fileUrl, BLUEPRINT_LIMITS.LONG_URL),
      certificateUrl: sanitizeUrl(cert.certificateUrl, BLUEPRINT_LIMITS.LONG_URL),
      description: clampStr(cert.description, BLUEPRINT_LIMITS.CERT_DESC),
      isPublic: true,
      createdAt: createdAtValue,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCertificateItem(certId: string): Promise<void> {
  const id = sanitizeId(certId);
  try {
    await deleteDoc(doc(db, 'certificates', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `certificates/${id}`);
  }
}

export async function saveResumeDocument(resume: ResumeDocument): Promise<void> {
  const path = 'resumeDoc/main';
  try {
    await setDoc(doc(db, 'resumeDoc', 'main'), {
      fileName: clampStr(resume.fileName, BLUEPRINT_LIMITS.FILENAME),
      fileUrl: sanitizeUrl(resume.fileUrl, BLUEPRINT_LIMITS.LONG_URL),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitContactMessage(payload: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const path = `contactMessages/${id}`;
  try {
    await setDoc(doc(db, 'contactMessages', id), {
      name: clampStr(payload.name, 120),
      email: clampStr(payload.email, BLUEPRINT_LIMITS.EMAIL),
      subject: clampStr(payload.subject, BLUEPRINT_LIMITS.MESSAGE_SUBJECT),
      message: clampStr(payload.message, BLUEPRINT_LIMITS.MESSAGE_BODY),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAdminContactMessages(): Promise<ContactMessage[]> {
  const path = 'contactMessages';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as {
        name: string;
        email: string;
        subject: string;
        message: string;
        createdAt?: Timestamp;
      };
      return {
        id: d.id,
        name: data.name,
        email: data.email,
        subject: data.subject,
        message: data.message,
        createdAtLabel: data.createdAt?.toDate
          ? data.createdAt.toDate().toLocaleString()
          : 'Just now',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteContactMessage(messageId: string): Promise<void> {
  const id = sanitizeId(messageId);
  try {
    await deleteDoc(doc(db, 'contactMessages', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contactMessages/${id}`);
  }
}

export async function uploadPortfolioFile(
  folder: 'resume' | 'marksheets' | 'certificates' | 'profile',
  file: File,
): Promise<{ url: string; fileName: string }> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `portfolio/${folder}/${Date.now()}-${safeName}`);
  await uploadBytes(storageRef, file, {
    contentType: file.type || 'application/octet-stream',
  });
  const url = await getDownloadURL(storageRef);
  return { url, fileName: file.name };
}
