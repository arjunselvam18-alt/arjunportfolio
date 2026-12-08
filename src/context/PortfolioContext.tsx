import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ADMIN_OWNER_EMAILS,
  DEFAULT_CERTIFICATES,
  DEFAULT_CODING_PROFILES,
  DEFAULT_EDUCATION,
  DEFAULT_PROFILE,
  DEFAULT_PROJECTS,
  DEFAULT_RESUME,
  DEFAULT_SEMESTERS,
  DEFAULT_SKILLS,
} from '../data/defaultPortfolio';
import { auth, googleProvider } from '../lib/firebase';
import {
  deleteCertificateItem,
  deleteContactMessage,
  deleteProjectItem,
  deleteSkillItem,
  fetchAdminContactMessages,
  fetchPublicPortfolioData,
  saveCertificateItem,
  saveCodingProfile,
  saveEducationProfile,
  savePortfolioProfile,
  saveProjectItem,
  saveResumeDocument,
  saveSemesterRecord,
  saveSkillItem,
  seedInitialPortfolioToFirestore,
  submitContactMessage,
  uploadPortfolioFile,
} from '../services/portfolioService';
import {
  deletePrivateResumePhoto,
  getPrivateResumePhoto,
  markPrivateResumePhotoDeleted,
  PrivateResumePhotoRecord,
  savePrivateResumePhoto,
  validateProfilePhoto,
} from '../services/resumeStorage';
import {
  CertificateItem,
  CodingProfile,
  ContactMessage,
  EducationProfile,
  PageId,
  PortfolioProfile,
  ProjectItem,
  ResumeDocument,
  SemesterRecord,
  SharedProfilePhoto,
  SkillItem,
} from '../types/portfolio';

const VALID_PAGES: PageId[] = [
  'home',
  'about',
  'skills',
  'learning',
  'projects',
  'education',
  'certificates',
  'contact',
  'resume',
];

function normalizePageId(raw: string): PageId | null {
  const cleaned = raw.replace(/^#/, '').trim().toLowerCase();
  if (cleaned === 'profile') return 'resume';
  return VALID_PAGES.includes(cleaned as PageId) ? (cleaned as PageId) : null;
}

function getInitialPage(): PageId {
  return normalizePageId(window.location.hash) ?? 'home';
}

interface PortfolioContextValue {
  activePage: PageId;
  navigateTo: (page: PageId) => void;
  isLoading: boolean;
  hasRemoteProfile: boolean;

  // Auth & Owner state
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  adminAuthNotice: string | null;
  signInAsAdmin: () => Promise<void>;
  signOutAdmin: () => Promise<void>;
  clearAdminNotice: () => void;

  // Portfolio Data
  profile: PortfolioProfile;
  profilePhoto: SharedProfilePhoto;
  profilePhotoLoading: boolean;
  skills: SkillItem[];
  codingProfiles: CodingProfile[];
  projects: ProjectItem[];
  education: EducationProfile;
  semesters: SemesterRecord[];
  certificates: CertificateItem[];
  resume: ResumeDocument;
  messages: ContactMessage[];

  // Toast feedback
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Admin & Visitor Actions
  refreshPortfolio: () => Promise<void>;
  initializeDatabase: () => Promise<void>;
  updateProfile: (next: PortfolioProfile) => Promise<void>;
  uploadProfilePhoto: (file: File) => Promise<void>;
  deleteProfilePhoto: () => Promise<void>;
  upsertSkill: (skill: SkillItem) => Promise<void>;
  removeSkill: (id: string) => Promise<void>;
  updateCodingProfile: (cp: CodingProfile) => Promise<void>;
  upsertProject: (project: ProjectItem) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  updateEducation: (edu: EducationProfile) => Promise<void>;
  updateSemester: (sem: SemesterRecord) => Promise<void>;
  upsertCertificate: (cert: CertificateItem) => Promise<void>;
  removeCertificate: (id: string) => Promise<void>;
  updateResume: (resume: ResumeDocument) => Promise<void>;
  sendContactInquiry: (payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
  }) => Promise<void>;
  loadAdminMessages: () => Promise<void>;
  removeAdminMessage: (id: string) => Promise<void>;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<PageId>(getInitialPage);
  const [isLoading, setIsLoading] = useState(true);
  const [hasRemoteProfile, setHasRemoteProfile] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [adminAuthNotice, setAdminAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<PortfolioProfile>(DEFAULT_PROFILE);
  const [profilePhoto, setProfilePhoto] = useState<SharedProfilePhoto>({
    url: DEFAULT_PROFILE.avatarUrl || null,
    source: DEFAULT_PROFILE.avatarUrl ? 'default' : 'deleted',
  });
  const [profilePhotoLoading, setProfilePhotoLoading] = useState(true);
  const profilePhotoObjectUrlRef = useRef<string | null>(null);

  const [skills, setSkills] = useState<SkillItem[]>(DEFAULT_SKILLS);
  const [codingProfiles, setCodingProfiles] = useState<CodingProfile[]>(DEFAULT_CODING_PROFILES);
  const [projects, setProjects] = useState<ProjectItem[]>(DEFAULT_PROJECTS);
  const [education, setEducation] = useState<EducationProfile>(DEFAULT_EDUCATION);
  const [semesters, setSemesters] = useState<SemesterRecord[]>(DEFAULT_SEMESTERS);
  const [certificates, setCertificates] = useState<CertificateItem[]>(DEFAULT_CERTIFICATES);
  const [resume, setResume] = useState<ResumeDocument>(DEFAULT_RESUME);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      ADMIN_OWNER_EMAILS.includes(user.email.toLowerCase()),
  );

  const clearProfilePhotoObjectUrl = useCallback(() => {
    if (profilePhotoObjectUrlRef.current) {
      URL.revokeObjectURL(profilePhotoObjectUrlRef.current);
      profilePhotoObjectUrlRef.current = null;
    }
  }, []);

  const applyLocalPhotoRecord = useCallback(
    (record: PrivateResumePhotoRecord) => {
      clearProfilePhotoObjectUrl();
      if (record.deleted || !record.blob) {
        setProfilePhoto({ url: null, source: 'deleted' });
        return;
      }
      const objectUrl = URL.createObjectURL(record.blob);
      profilePhotoObjectUrlRef.current = objectUrl;
      setProfilePhoto({
        url: objectUrl,
        fileName: record.fileName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        updatedAt: record.updatedAt,
        source: record.cloudUrl ? 'cloud' : 'local',
      });
    },
    [clearProfilePhotoObjectUrl],
  );

  useEffect(() => {
    return () => {
      clearProfilePhotoObjectUrl();
    };
  }, [clearProfilePhotoObjectUrl]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const navigateTo = useCallback((page: PageId) => {
    const target = normalizePageId(page) ?? 'home';
    setActivePage(target);
    window.history.replaceState(null, '', `#${target}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const resolved = normalizePageId(window.location.hash);
      if (resolved) {
        setActivePage(resolved);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshPortfolio = useCallback(async () => {
    setIsLoading(true);
    setProfilePhotoLoading(true);
    try {
      const localPhoto = await getPrivateResumePhoto().catch(() => null);
      if (localPhoto) {
        applyLocalPhotoRecord(localPhoto);
      }

      const data = await fetchPublicPortfolioData();
      setProfile(data.profile);
      setSkills(data.skills);
      setCodingProfiles(data.codingProfiles);
      setProjects(data.projects);
      setEducation(data.education);
      setSemesters(data.semesters);
      setCertificates(data.certificates);
      setResume(data.resume);
      setHasRemoteProfile(data.hasRemoteProfile);

      if (!localPhoto) {
        clearProfilePhotoObjectUrl();
        if (data.profile.avatarUrl) {
          setProfilePhoto({
            url: data.profile.avatarUrl,
            source: data.hasRemoteProfile ? 'cloud' : 'default',
          });
        } else {
          setProfilePhoto({ url: null, source: 'deleted' });
        }
      } else if (localPhoto.deleted) {
        setProfile((prev) => ({ ...prev, avatarUrl: '' }));
      }
    } finally {
      setIsLoading(false);
      setProfilePhotoLoading(false);
    }
  }, [applyLocalPhotoRecord, clearProfilePhotoObjectUrl]);

  useEffect(() => {
    void refreshPortfolio();
  }, [refreshPortfolio]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (
        nextUser &&
        (!nextUser.emailVerified ||
          !nextUser.email ||
          !ADMIN_OWNER_EMAILS.includes(nextUser.email.toLowerCase()))
      ) {
        setAdminAuthNotice(
          `Signed in as ${nextUser.email || 'visitor'}. Editing is restricted to the portfolio owner (${ADMIN_OWNER_EMAILS[1]}).`,
        );
      } else {
        setAdminAuthNotice(null);
      }
    });
    return unsubscribe;
  }, []);

  const signInAsAdmin = useCallback(async () => {
    setAdminAuthNotice(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const email = result.user.email?.toLowerCase() || '';
      if (!result.user.emailVerified || !ADMIN_OWNER_EMAILS.includes(email)) {
        setAdminAuthNotice(
          `Signed in as ${result.user.email || 'unknown account'}. Read-only visitor access applies because owner privileges are restricted to Arjun Selvam.`,
        );
      } else {
        showToast('Owner session verified. Admin controls unlocked.');
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled or failed.';
      setAdminAuthNotice(msg);
    }
  }, [showToast]);

  const signOutAdmin = useCallback(async () => {
    await signOut(auth);
    setMessages([]);
    setAdminAuthNotice(null);
    showToast('Signed out of owner session.');
  }, [showToast]);

  const clearAdminNotice = useCallback(() => setAdminAuthNotice(null), []);

  const initializeDatabase = useCallback(async () => {
    await seedInitialPortfolioToFirestore();
    await refreshPortfolio();
    showToast('Initial portfolio data synced to Firestore.');
  }, [refreshPortfolio, showToast]);

  const updateProfile = useCallback(
    async (next: PortfolioProfile) => {
      await savePortfolioProfile(next);
      if (next.avatarUrl !== profile.avatarUrl) {
        await deletePrivateResumePhoto().catch(() => undefined);
        clearProfilePhotoObjectUrl();
        setProfilePhoto(
          next.avatarUrl
            ? { url: next.avatarUrl, source: 'cloud' }
            : { url: null, source: 'deleted' },
        );
      }
      setProfile(next);
      setHasRemoteProfile(true);
      showToast('Profile details saved.');
    },
    [clearProfilePhotoObjectUrl, profile.avatarUrl, showToast],
  );

  const uploadProfilePhoto = useCallback(
    async (file: File) => {
      const validation = validateProfilePhoto(file);
      if (!validation.valid) {
        throw new Error(validation.error);
      }

      const hadExisting = Boolean(profilePhoto.url);
      const savedLocal = await savePrivateResumePhoto(file);
      applyLocalPhotoRecord(savedLocal);

      if (isAdmin) {
        try {
          const uploaded = await uploadPortfolioFile('profile', file);
          const nextProfile: PortfolioProfile = { ...profile, avatarUrl: uploaded.url };
          await savePortfolioProfile(nextProfile);
          setProfile(nextProfile);
          setHasRemoteProfile(true);
          await savePrivateResumePhoto(file, uploaded.url);
          setProfilePhoto((prev) => ({ ...prev, source: 'cloud' }));
          showToast(
            hadExisting
              ? 'Profile photo replaced across Resume, Home, and About.'
              : 'Profile photo uploaded across Resume, Home, and About.',
          );
          return;
        } catch (cloudErr) {
          console.warn('Cloud profile photo sync failed, kept in browser storage:', cloudErr);
          showToast(
            hadExisting
              ? 'Profile photo replaced across Resume, Home, and About (saved locally).'
              : 'Profile photo uploaded across Resume, Home, and About (saved locally).',
          );
          return;
        }
      }

      showToast(
        hadExisting
          ? 'Profile photo replaced across Resume, Home, and About.'
          : 'Profile photo uploaded across Resume, Home, and About.',
      );
    },
    [applyLocalPhotoRecord, isAdmin, profile, profilePhoto.url, showToast],
  );

  const deleteProfilePhoto = useCallback(async () => {
    await markPrivateResumePhotoDeleted();
    clearProfilePhotoObjectUrl();
    setProfilePhoto({ url: null, source: 'deleted' });
    setProfile((prev) => ({ ...prev, avatarUrl: '' }));

    if (isAdmin) {
      try {
        await savePortfolioProfile({ ...profile, avatarUrl: '' });
        setHasRemoteProfile(true);
      } catch (cloudErr) {
        console.warn('Cloud profile photo deletion sync failed:', cloudErr);
      }
    }

    showToast('Profile photo deleted across Resume, Home, and About.');
  }, [clearProfilePhotoObjectUrl, isAdmin, profile, showToast]);

  const upsertSkill = useCallback(
    async (skill: SkillItem) => {
      await saveSkillItem(skill);
      setSkills((prev) => {
        const exists = prev.some((s) => s.id === skill.id);
        const updated = exists
          ? prev.map((s) => (s.id === skill.id ? skill : s))
          : [...prev, skill];
        return updated.sort((a, b) => a.order - b.order);
      });
      showToast(`Saved skill: ${skill.name}`);
    },
    [showToast],
  );

  const removeSkill = useCallback(
    async (id: string) => {
      await deleteSkillItem(id);
      setSkills((prev) => prev.filter((s) => s.id !== id));
      showToast('Skill removed.');
    },
    [showToast],
  );

  const updateCodingProfile = useCallback(
    async (cp: CodingProfile) => {
      await saveCodingProfile(cp);
      setCodingProfiles((prev) =>
        prev.map((item) => (item.id === cp.id ? cp : item)).sort((a, b) => a.order - b.order),
      );
      showToast(`Updated ${cp.platform} profile.`);
    },
    [showToast],
  );

  const upsertProject = useCallback(
    async (project: ProjectItem) => {
      await saveProjectItem(project);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === project.id);
        const updated = exists
          ? prev.map((p) => (p.id === project.id ? project : p))
          : [...prev, project];
        return updated.sort((a, b) => a.order - b.order);
      });
      showToast(`Saved project: ${project.title}`);
    },
    [showToast],
  );

  const removeProject = useCallback(
    async (id: string) => {
      await deleteProjectItem(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      showToast('Project deleted.');
    },
    [showToast],
  );

  const updateEducation = useCallback(
    async (edu: EducationProfile) => {
      await saveEducationProfile(edu);
      setEducation(edu);
      showToast('Education details updated.');
    },
    [showToast],
  );

  const updateSemester = useCallback(
    async (sem: SemesterRecord) => {
      await saveSemesterRecord(sem);
      setSemesters((prev) =>
        prev.map((s) => (s.semesterNumber === sem.semesterNumber ? sem : s)),
      );
      showToast(`Semester ${sem.semesterNumber} record saved.`);
    },
    [showToast],
  );

  const upsertCertificate = useCallback(
    async (cert: CertificateItem) => {
      await saveCertificateItem(cert);
      setCertificates((prev) => {
        const exists = prev.some((c) => c.id === cert.id);
        return exists ? prev.map((c) => (c.id === cert.id ? cert : c)) : [cert, ...prev];
      });
      showToast(`Saved entry: ${cert.title}`);
    },
    [showToast],
  );

  const removeCertificate = useCallback(
    async (id: string) => {
      await deleteCertificateItem(id);
      setCertificates((prev) => prev.filter((c) => c.id !== id));
      showToast('Certificate entry deleted.');
    },
    [showToast],
  );

  const updateResume = useCallback(
    async (nextResume: ResumeDocument) => {
      await saveResumeDocument(nextResume);
      setResume(nextResume);
      showToast(nextResume.fileUrl ? 'Resume updated.' : 'Resume cleared.');
    },
    [showToast],
  );

  const sendContactInquiry = useCallback(
    async (payload: { name: string; email: string; subject: string; message: string }) => {
      await submitContactMessage(payload);
      showToast('Message saved to portfolio inbox.');
    },
    [showToast],
  );

  const loadAdminMessages = useCallback(async () => {
    if (!isAdmin) return;
    const list = await fetchAdminContactMessages();
    setMessages(list);
  }, [isAdmin]);

  const removeAdminMessage = useCallback(
    async (id: string) => {
      await deleteContactMessage(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
      showToast('Message removed.');
    },
    [showToast],
  );

  return (
    <PortfolioContext.Provider
      value={{
        activePage,
        navigateTo,
        isLoading,
        hasRemoteProfile,
        authReady,
        user,
        isAdmin,
        adminAuthNotice,
        signInAsAdmin,
        signOutAdmin,
        clearAdminNotice,
        profile,
        profilePhoto,
        profilePhotoLoading,
        skills,
        codingProfiles,
        projects,
        education,
        semesters,
        certificates,
        resume,
        messages,
        toastMessage,
        showToast,
        refreshPortfolio,
        initializeDatabase,
        updateProfile,
        uploadProfilePhoto,
        deleteProfilePhoto,
        upsertSkill,
        removeSkill,
        updateCodingProfile,
        upsertProject,
        removeProject,
        updateEducation,
        updateSemester,
        upsertCertificate,
        removeCertificate,
        updateResume,
        sendContactInquiry,
        loadAdminMessages,
        removeAdminMessage,
      }}
    >
      {children}
    </PortfolioContext.Provider>
  );
};

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio must be used inside PortfolioProvider');
  }
  return ctx;
}
