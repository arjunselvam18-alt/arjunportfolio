import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  changeOwnerPasswordOnServer,
  claimInitialOwnerPasswordOnServer,
  clearOwnerSessionToken,
  fetchOwnerAuthStatus,
  getOwnerSessionToken,
  logoutOwnerOnServer,
  OWNER_EMAIL,
  OwnerAuthStatus,
  setOwnerSessionToken,
  verifyOwnerOnServer,
} from '../lib/ownerAuth';
import {
  deleteCertificateItem,
  deleteContactMessage,
  deleteProjectItem,
  deleteSkillItem,
  fetchAdminContactMessages,
  fetchPublicPortfolioData,
  migrateLocalDocumentsToServer,
  saveCodingProfile,
  saveCodingProfilesOrder,
  saveEducationProfile,
  savePortfolioProfile,
  saveProjectItem,
  saveProjectsOrder,
  saveSemesterRecord,
  saveSkillItem,
  saveSkillsOrder,
  seedInitialPortfolioToServer,
  submitContactMessage,
} from '../services/portfolioService';
import {
  getPrivateResumePhoto,
  getPublicResumeStatus,
  markPrivateResumePhotoDeleted,
  PrivateResumePhotoRecord,
  savePrivateResumePhoto,
  setResumeVisibility,
  validateProfilePhoto,
} from '../services/resumeStorage';
import {
  AppRoute,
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

function normalizeRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return 'home';

  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hashRaw = window.location.hash.replace(/^#/, '').trim().toLowerCase();

  if (pathname === '/admin/login' || pathname === '/admin') {
    return 'admin-login';
  }
  if (pathname === '/admin/dashboard') {
    return 'admin-dashboard';
  }

  if (hashRaw === 'admin/login' || hashRaw === 'admin-login') return 'admin-login';
  if (hashRaw === 'admin/dashboard' || hashRaw === 'admin-dashboard') return 'admin-dashboard';
  if (hashRaw === 'profile') return 'resume';

  if (VALID_PAGES.includes(hashRaw as PageId)) {
    return hashRaw as PageId;
  }

  const pathPage = pathname.replace(/^\//, '');
  if (pathPage === 'profile') return 'resume';
  if (VALID_PAGES.includes(pathPage as PageId)) {
    return pathPage as PageId;
  }

  return 'home';
}

function getRouteUrl(route: AppRoute): string {
  if (route === 'admin-login') return '/admin/login';
  if (route === 'admin-dashboard') return '/admin/dashboard';
  if (route === 'home') return '/#home';
  return `/#${route}`;
}

interface PortfolioContextValue {
  activeRoute: AppRoute;
  activePage: PageId;
  navigateTo: (route: AppRoute) => void;
  isLoading: boolean;
  hasRemoteProfile: boolean;

  // Auth & Owner Verification state (15-minute in-memory edit window)
  authReady: boolean;
  authStatus: OwnerAuthStatus;
  ownerEmail: string | null;
  isAdmin: boolean;
  isEditVerified: boolean;
  editVerifiedUntil: number | null;
  editSessionRemainingMs: number;
  verificationModalOpen: boolean;
  adminAuthNotice: string | null;
  refreshAuthStatus: () => Promise<void>;
  signInOwner: (email: string, password: string) => Promise<void>;
  claimOwnerPassword: (email: string, password: string, setupToken?: string) => Promise<void>;
  verifyOwnerPasscode: (password: string) => Promise<void>;
  changeOwnerPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  requestOwnerAction: (action: () => void) => void;
  openVerificationModal: () => void;
  closeVerificationModal: () => void;
  lockEditSession: () => Promise<void>;
  signOutAdmin: () => Promise<void>;
  clearAdminNotice: () => void;
  assertOwner: () => void;

  // Portfolio Data
  profile: PortfolioProfile;
  profilePhoto: SharedProfilePhoto;
  profilePhotoLoading: boolean;
  skills: SkillItem[];
  technicalSkills: SkillItem[];
  codingProfiles: CodingProfile[];
  projects: ProjectItem[];
  education: EducationProfile;
  semesters: SemesterRecord[];
  certificates: CertificateItem[];
  resume: ResumeDocument;
  resumeExists: boolean;
  resumeIsPublic: boolean;
  messages: ContactMessage[];

  // Toast feedback
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Admin & Visitor Actions
  refreshPortfolio: () => Promise<void>;
  initializeDatabase: () => Promise<void>;
  migrateLocalData: () => Promise<{
    marksheets: number;
    resume: boolean;
    photo: boolean;
    credentials: number;
  }>;
  updateProfile: (next: PortfolioProfile) => Promise<void>;
  uploadProfilePhoto: (file: File) => Promise<void>;
  deleteProfilePhoto: () => Promise<void>;
  upsertSkill: (skill: SkillItem) => Promise<void>;
  reorderSkills: (updatedSubset: SkillItem[], successMessage?: string) => Promise<void>;
  removeSkill: (id: string) => Promise<void>;
  updateCodingProfile: (cp: CodingProfile) => Promise<void>;
  reorderCodingProfiles: (updated: CodingProfile[], successMessage?: string) => Promise<void>;
  upsertProject: (project: ProjectItem) => Promise<void>;
  reorderProjects: (updated: ProjectItem[], successMessage?: string) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  updateEducation: (edu: EducationProfile) => Promise<void>;
  updateSemester: (sem: SemesterRecord) => Promise<void>;
  upsertCertificate: (cert: CertificateItem) => Promise<void>;
  removeCertificate: (id: string) => Promise<void>;
  updateResume: (resume: ResumeDocument) => Promise<void>;
  toggleResumeVisibility: (isPublic: boolean) => Promise<void>;
  refreshResumeStatus: () => Promise<void>;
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

const INITIAL_AUTH_STATUS: OwnerAuthStatus = {
  ownerEmail: OWNER_EMAIL,
  configured: false,
  canClaimFirstRun: false,
  source: 'unconfigured',
};

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeRoute, setActiveRoute] = useState<AppRoute>(normalizeRouteFromLocation);
  const [isLoading, setIsLoading] = useState(true);
  const [hasRemoteProfile, setHasRemoteProfile] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<OwnerAuthStatus>(INITIAL_AUTH_STATUS);
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [editVerifiedUntil, setEditVerifiedUntil] = useState<number | null>(null);
  const [editSessionRemainingMs, setEditSessionRemainingMs] = useState<number>(0);
  const [verificationModalOpen, setVerificationModalOpen] = useState(false);
  const ownerEmailRef = useRef<string | null>(null);
  const editVerifiedUntilRef = useRef<number | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const [adminAuthNotice, setAdminAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<PortfolioProfile>(DEFAULT_PROFILE);
  const [profilePhoto, setProfilePhoto] = useState<SharedProfilePhoto>({
    url: DEFAULT_PROFILE.avatarUrl || null,
    source: DEFAULT_PROFILE.avatarUrl ? 'default' : 'deleted',
  });
  const [profilePhotoLoading, setProfilePhotoLoading] = useState(true);
  const profilePhotoObjectUrlRef = useRef<string | null>(null);

  const [skills, setSkills] = useState<SkillItem[]>(DEFAULT_SKILLS);
  const skillsRef = useRef<SkillItem[]>(DEFAULT_SKILLS);
  useEffect(() => {
    skillsRef.current = skills;
  }, [skills]);
  const [codingProfiles, setCodingProfiles] = useState<CodingProfile[]>(DEFAULT_CODING_PROFILES);
  const codingProfilesRef = useRef<CodingProfile[]>(DEFAULT_CODING_PROFILES);
  useEffect(() => {
    codingProfilesRef.current = codingProfiles;
  }, [codingProfiles]);
  const [projects, setProjects] = useState<ProjectItem[]>(DEFAULT_PROJECTS);
  const projectsRef = useRef<ProjectItem[]>(DEFAULT_PROJECTS);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);
  const [education, setEducation] = useState<EducationProfile>(DEFAULT_EDUCATION);
  const [semesters, setSemesters] = useState<SemesterRecord[]>(DEFAULT_SEMESTERS);
  const [certificates, setCertificates] = useState<CertificateItem[]>(DEFAULT_CERTIFICATES);
  const [resume, setResume] = useState<ResumeDocument>(DEFAULT_RESUME);
  const [resumeExists, setResumeExists] = useState(false);
  const [resumeIsPublic, setResumeIsPublic] = useState(true);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const isEditVerified = Boolean(
    ownerEmail === OWNER_EMAIL &&
      getOwnerSessionToken() &&
      editVerifiedUntil !== null &&
      editSessionRemainingMs > 0,
  );
  const isAdmin = ownerEmail === OWNER_EMAIL && isEditVerified;
  const technicalSkills = useMemo(
    () =>
      skills
        .filter((s) => s.category === 'technical')
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [skills],
  );
  const activePage: PageId =
    activeRoute === 'admin-login' || activeRoute === 'admin-dashboard' ? 'home' : activeRoute;

  const clearProfilePhotoObjectUrl = useCallback(() => {
    if (profilePhotoObjectUrlRef.current) {
      URL.revokeObjectURL(profilePhotoObjectUrlRef.current);
      profilePhotoObjectUrlRef.current = null;
    }
  }, []);

  const applyPhotoRecord = useCallback(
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
        source: record.storagePath ? 'cloud' : 'local',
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

  const navigateTo = useCallback((route: AppRoute) => {
    setActiveRoute(route);
    const nextUrl = getRouteUrl(route);
    window.history.pushState(null, '', nextUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      setActiveRoute(normalizeRouteFromLocation());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Enforce strict 15-minute in-memory owner editing session timeout
  useEffect(() => {
    if (!editVerifiedUntil) {
      setEditSessionRemainingMs(0);
      return;
    }

    const updateRemaining = () => {
      const remaining = editVerifiedUntil - Date.now();
      if (remaining <= 0) {
        editVerifiedUntilRef.current = null;
        ownerEmailRef.current = null;
        clearOwnerSessionToken();
        setEditVerifiedUntil(null);
        setEditSessionRemainingMs(0);
        setMessages([]);
        setOwnerEmail(null);
        showToast('Owner editing session expired after 15 minutes. Verify again to edit.');
        return false;
      }
      setEditSessionRemainingMs(remaining);
      return true;
    };

    if (!updateRemaining()) return;

    const expiryTimer = window.setTimeout(() => {
      updateRemaining();
    }, Math.max(0, editVerifiedUntil - Date.now()) + 20);

    const tickInterval = window.setInterval(() => {
      updateRemaining();
    }, 15000);

    return () => {
      window.clearTimeout(expiryTimer);
      window.clearInterval(tickInterval);
    };
  }, [editVerifiedUntil, showToast]);

  // Protect /admin/dashboard strictly in-memory
  useEffect(() => {
    if (!authReady) return;

    if (activeRoute === 'admin-dashboard' && !isEditVerified) {
      setActiveRoute('admin-login');
      window.history.replaceState(null, '', '/admin/login');
    } else if (activeRoute === 'admin-login' && isEditVerified) {
      setActiveRoute('admin-dashboard');
      window.history.replaceState(null, '', '/admin/dashboard');
    }
  }, [activeRoute, authReady, isEditVerified]);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await fetchOwnerAuthStatus();
      setAuthStatus(status);
    } catch {
      // Keep previous auth status on transient network failure
    }
  }, []);

  const refreshResumeStatus = useCallback(async () => {
    const status = await getPublicResumeStatus().catch(() => ({
      exists: false,
      isPublic: true,
    }));
    setResumeExists(status.exists);
    setResumeIsPublic(status.isPublic);
  }, []);

  const refreshPortfolio = useCallback(
    async (ownerOverride?: boolean) => {
      const effectiveOwner = ownerOverride ?? isAdmin;
      setIsLoading(true);
      setProfilePhotoLoading(true);
      try {
        const [data, photoRec, resumeStatus] = await Promise.all([
          fetchPublicPortfolioData(effectiveOwner),
          getPrivateResumePhoto().catch(() => null),
          getPublicResumeStatus().catch(() => ({ exists: false, isPublic: true })),
        ]);

        setProfile(data.profile);
        setSkills(data.skills);
        setCodingProfiles(data.codingProfiles);
        setProjects(data.projects);
        setEducation(data.education);
        setSemesters(data.semesters);
        setCertificates(data.certificates);
        setResume(data.resume);
        setHasRemoteProfile(data.hasRemoteProfile);
        setResumeExists(resumeStatus.exists);
        setResumeIsPublic(resumeStatus.isPublic);

        if (photoRec && !photoRec.deleted && photoRec.blob) {
          applyPhotoRecord(photoRec);
        } else if (data.profile.avatarUrl) {
          clearProfilePhotoObjectUrl();
          setProfilePhoto({
            url: data.profile.avatarUrl,
            source: data.hasRemoteProfile ? 'cloud' : 'default',
          });
        } else if (photoRec?.deleted) {
          applyPhotoRecord(photoRec);
          setProfile((prev) => ({ ...prev, avatarUrl: '' }));
        } else {
          clearProfilePhotoObjectUrl();
          setProfilePhoto({ url: null, source: 'deleted' });
        }
      } finally {
        setIsLoading(false);
        setProfilePhotoLoading(false);
      }
    },
    [applyPhotoRecord, clearProfilePhotoObjectUrl, isAdmin],
  );

  // Initialize server auth status and public portfolio on load
  useEffect(() => {
    let mounted = true;
    Promise.all([refreshAuthStatus(), refreshPortfolio(false)]).finally(() => {
      if (mounted) {
        setAuthReady(true);
      }
    });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activateVerifiedSession = useCallback(
    (session: { token: string; expiresAt: number; expiresInMs: number; ownerEmail: string }) => {
      setOwnerSessionToken(session.token, session.expiresAt);
      ownerEmailRef.current = session.ownerEmail;
      editVerifiedUntilRef.current = session.expiresAt;
      setOwnerEmail(session.ownerEmail);
      setEditVerifiedUntil(session.expiresAt);
      setEditSessionRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    },
    [],
  );

  const signInOwner = useCallback(
    async (email: string, password: string) => {
      const normalized = email.trim().toLowerCase();
      if (normalized !== OWNER_EMAIL) {
        throw new Error('Unauthorized email address. This admin portal is restricted to the portfolio owner.');
      }

      setAdminAuthNotice(null);
      const session = await verifyOwnerOnServer(password, normalized);
      activateVerifiedSession(session);
      void refreshPortfolio(true);
      showToast('Owner session verified for 15 minutes. Welcome to Admin Dashboard.');
      navigateTo('admin-dashboard');
    },
    [activateVerifiedSession, navigateTo, refreshPortfolio, showToast],
  );

  const claimOwnerPassword = useCallback(
    async (email: string, password: string, setupToken?: string) => {
      const normalized = email.trim().toLowerCase();
      if (normalized !== OWNER_EMAIL) {
        throw new Error('Unauthorized email address. This admin portal is restricted to the portfolio owner.');
      }

      setAdminAuthNotice(null);
      const session = await claimInitialOwnerPasswordOnServer(password, normalized, setupToken);
      activateVerifiedSession(session);
      await refreshAuthStatus();
      void refreshPortfolio(true);
      setVerificationModalOpen(false);
      showToast('Owner password configured. Editing unlocked for 15 minutes.');

      const pendingAction = pendingActionRef.current;
      pendingActionRef.current = null;
      if (pendingAction) {
        pendingAction();
      } else if (activeRoute === 'admin-login') {
        navigateTo('admin-dashboard');
      }
    },
    [activateVerifiedSession, activeRoute, navigateTo, refreshAuthStatus, refreshPortfolio, showToast],
  );

  const verifyOwnerPasscode = useCallback(
    async (password: string) => {
      if (!password) {
        throw new Error('Please enter your owner password.');
      }

      const session = await verifyOwnerOnServer(password, OWNER_EMAIL);
      activateVerifiedSession(session);
      void refreshPortfolio(true);
      setVerificationModalOpen(false);
      showToast('Owner verified. Editing unlocked for 15 minutes.');

      const pendingAction = pendingActionRef.current;
      pendingActionRef.current = null;
      if (pendingAction) {
        pendingAction();
      }
    },
    [activateVerifiedSession, refreshPortfolio, showToast],
  );

  const changeOwnerPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const session = await changeOwnerPasswordOnServer(currentPassword, newPassword);
      activateVerifiedSession(session);
      await refreshAuthStatus();
      showToast('Owner password updated successfully.');
    },
    [activateVerifiedSession, refreshAuthStatus, showToast],
  );

  const requestOwnerAction = useCallback((action: () => void) => {
    const verifiedUntil = editVerifiedUntilRef.current;
    const token = getOwnerSessionToken();
    const hasActiveSession =
      ownerEmailRef.current === OWNER_EMAIL &&
      Boolean(token) &&
      verifiedUntil !== null &&
      Date.now() < verifiedUntil;

    if (hasActiveSession) {
      action();
      return;
    }

    if (verifiedUntil !== null && (Date.now() >= verifiedUntil || !token)) {
      editVerifiedUntilRef.current = null;
      ownerEmailRef.current = null;
      clearOwnerSessionToken();
      setEditVerifiedUntil(null);
      setEditSessionRemainingMs(0);
      setOwnerEmail(null);
    }

    pendingActionRef.current = action;
    setVerificationModalOpen(true);
  }, []);

  const openVerificationModal = useCallback(() => {
    pendingActionRef.current = null;
    setVerificationModalOpen(true);
  }, []);

  const closeVerificationModal = useCallback(() => {
    pendingActionRef.current = null;
    setVerificationModalOpen(false);
  }, []);

  const signOutAdmin = useCallback(async () => {
    await logoutOwnerOnServer();
    pendingActionRef.current = null;
    editVerifiedUntilRef.current = null;
    ownerEmailRef.current = null;
    setEditVerifiedUntil(null);
    setEditSessionRemainingMs(0);
    setOwnerEmail(null);
    setMessages([]);
    setAdminAuthNotice(null);
    void refreshPortfolio(false);
    showToast('Owner editing session locked and signed out.');
    if (activeRoute === 'admin-dashboard') {
      navigateTo('admin-login');
    }
  }, [activeRoute, navigateTo, refreshPortfolio, showToast]);

  const lockEditSession = useCallback(async () => {
    await signOutAdmin();
  }, [signOutAdmin]);

  const clearAdminNotice = useCallback(() => setAdminAuthNotice(null), []);

  const assertOwner = useCallback(() => {
    const verifiedUntil = editVerifiedUntilRef.current;
    const token = getOwnerSessionToken();
    if (
      ownerEmailRef.current !== OWNER_EMAIL ||
      !token ||
      !verifiedUntil ||
      Date.now() >= verifiedUntil
    ) {
      throw new Error('Owner verification required to modify portfolio content.');
    }
  }, []);

  const initializeDatabase = useCallback(async () => {
    assertOwner();
    await seedInitialPortfolioToServer();
    await refreshPortfolio(true);
    showToast('Portfolio defaults saved to server storage.');
  }, [assertOwner, refreshPortfolio, showToast]);

  const migrateLocalData = useCallback(async () => {
    assertOwner();
    const summary = await migrateLocalDocumentsToServer();
    await refreshPortfolio(true);
    return summary;
  }, [assertOwner, refreshPortfolio]);

  const updateProfile = useCallback(
    async (next: PortfolioProfile) => {
      assertOwner();
      await savePortfolioProfile(next);
      const nextAvatar = next.avatarUrl.trim();
      const prevAvatar = profile.avatarUrl.trim();
      if (nextAvatar !== prevAvatar) {
        if (nextAvatar && !nextAvatar.startsWith('/api/documents/')) {
          await markPrivateResumePhotoDeleted().catch(() => undefined);
          clearProfilePhotoObjectUrl();
          setProfilePhoto({ url: nextAvatar, source: 'cloud' });
        } else if (
          !nextAvatar &&
          (profilePhoto.source === 'default' || (!profilePhoto.fileName && profilePhoto.url === prevAvatar))
        ) {
          clearProfilePhotoObjectUrl();
          setProfilePhoto({ url: null, source: 'deleted' });
        }
      }
      setProfile(next);
      setHasRemoteProfile(true);
      showToast('Profile details saved.');
    },
    [
      assertOwner,
      clearProfilePhotoObjectUrl,
      profile.avatarUrl,
      profilePhoto.fileName,
      profilePhoto.source,
      profilePhoto.url,
      showToast,
    ],
  );

  const uploadProfilePhoto = useCallback(
    async (file: File) => {
      assertOwner();
      const validation = validateProfilePhoto(file);
      if (!validation.valid) {
        throw new Error(validation.error);
      }

      const hadExisting = Boolean(profilePhoto.url);
      const saved = await savePrivateResumePhoto(file);
      applyPhotoRecord(saved);

      const nextProfile: PortfolioProfile = { ...profile, avatarUrl: '' };
      await savePortfolioProfile(nextProfile).catch(() => undefined);
      setHasRemoteProfile(true);
      setProfile(nextProfile);

      showToast(
        hadExisting
          ? 'Profile photo replaced across Resume, Home, and About.'
          : 'Profile photo uploaded across Resume, Home, and About.',
      );
    },
    [applyPhotoRecord, assertOwner, profile, profilePhoto.url, showToast],
  );

  const deleteProfilePhoto = useCallback(async () => {
    assertOwner();
    await markPrivateResumePhotoDeleted();
    clearProfilePhotoObjectUrl();
    setProfilePhoto({ url: null, source: 'deleted' });
    setProfile((prev) => ({ ...prev, avatarUrl: '' }));

    await savePortfolioProfile({ ...profile, avatarUrl: '' }).catch(() => undefined);
    setHasRemoteProfile(true);

    showToast('Profile photo deleted across Resume, Home, and About.');
  }, [assertOwner, clearProfilePhotoObjectUrl, profile, showToast]);

  const upsertSkill = useCallback(
    async (skill: SkillItem) => {
      assertOwner();
      await saveSkillItem(skill);
      setSkills((prev) => {
        const exists = prev.some((s) => s.id === skill.id);
        const updated = exists
          ? prev.map((s) => (s.id === skill.id ? skill : s))
          : [...prev, skill];
        return updated.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      });
      showToast(`Saved skill: ${skill.name}`);
    },
    [assertOwner, showToast],
  );

  const reorderSkills = useCallback(
    async (updatedSubset: SkillItem[], successMessage = 'Order saved.') => {
      assertOwner();
      if (updatedSubset.length === 0) return;

      const previousSkills = skillsRef.current;
      const orderById = new Map(updatedSubset.map((item) => [item.id, item.order]));
      const nextSkills = previousSkills
        .map((item) => {
          const nextOrder = orderById.get(item.id);
          return nextOrder !== undefined ? { ...item, order: nextOrder } : item;
        })
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

      skillsRef.current = nextSkills;
      setSkills(nextSkills);

      try {
        await saveSkillsOrder(
          updatedSubset.map((skill) => ({
            id: skill.id,
            order: skill.order,
            skill,
          })),
        );
        showToast(successMessage);
      } catch (err) {
        skillsRef.current = previousSkills;
        setSkills(previousSkills);
        const msg = err instanceof Error && err.message ? err.message : 'Unable to save order.';
        showToast(msg);
        throw err;
      }
    },
    [assertOwner, showToast],
  );

  const removeSkill = useCallback(
    async (id: string) => {
      assertOwner();
      await deleteSkillItem(id);
      setSkills((prev) => prev.filter((s) => s.id !== id));
      showToast('Skill removed.');
    },
    [assertOwner, showToast],
  );

  const updateCodingProfile = useCallback(
    async (cp: CodingProfile) => {
      assertOwner();
      await saveCodingProfile(cp);
      setCodingProfiles((prev) =>
        prev
          .map((item) => (item.id === cp.id ? cp : item))
          .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
      );
      showToast(`Updated ${cp.platform} profile.`);
    },
    [assertOwner, showToast],
  );

  const reorderCodingProfiles = useCallback(
    async (updated: CodingProfile[], successMessage = 'Coding profile order saved.') => {
      assertOwner();
      if (updated.length === 0) return;

      const previousProfiles = codingProfilesRef.current;
      const updatesById = new Map(updated.map((item) => [item.id, item]));
      const nextProfiles = previousProfiles
        .map((item) => updatesById.get(item.id) ?? item)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

      codingProfilesRef.current = nextProfiles;
      setCodingProfiles(nextProfiles);

      try {
        await saveCodingProfilesOrder(
          updated.map((codingProfile) => ({
            id: codingProfile.id,
            order: codingProfile.order,
            codingProfile,
          })),
        );
        showToast(successMessage);
      } catch (err) {
        codingProfilesRef.current = previousProfiles;
        setCodingProfiles(previousProfiles);
        const msg =
          err instanceof Error && err.message ? err.message : 'Unable to save coding profile order.';
        showToast(msg);
        throw err;
      }
    },
    [assertOwner, showToast],
  );

  const upsertProject = useCallback(
    async (project: ProjectItem) => {
      assertOwner();
      await saveProjectItem(project);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === project.id);
        const updated = exists
          ? prev.map((p) => (p.id === project.id ? project : p))
          : [...prev, project];
        return updated.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      });
      showToast(`Saved project: ${project.title}`);
    },
    [assertOwner, showToast],
  );

  const reorderProjects = useCallback(
    async (updated: ProjectItem[], successMessage = 'Project order saved.') => {
      assertOwner();
      if (updated.length === 0) return;

      const previousProjects = projectsRef.current;
      const updatesById = new Map(updated.map((item) => [item.id, item]));
      const nextProjects = previousProjects
        .map((item) => updatesById.get(item.id) ?? item)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

      projectsRef.current = nextProjects;
      setProjects(nextProjects);

      try {
        await saveProjectsOrder(
          updated.map((project) => ({
            id: project.id,
            order: project.order,
            project,
          })),
        );
        showToast(successMessage);
      } catch (err) {
        projectsRef.current = previousProjects;
        setProjects(previousProjects);
        const msg =
          err instanceof Error && err.message ? err.message : 'Unable to save project order.';
        showToast(msg);
        throw err;
      }
    },
    [assertOwner, showToast],
  );

  const removeProject = useCallback(
    async (id: string) => {
      assertOwner();
      await deleteProjectItem(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      showToast('Project deleted.');
    },
    [assertOwner, showToast],
  );

  const updateEducation = useCallback(
    async (edu: EducationProfile) => {
      assertOwner();
      await saveEducationProfile(edu);
      setEducation(edu);
      showToast('Education details updated.');
    },
    [assertOwner, showToast],
  );

  const updateSemester = useCallback(
    async (sem: SemesterRecord) => {
      assertOwner();
      await saveSemesterRecord(sem);
      setSemesters((prev) =>
        prev.map((s) => (s.semesterNumber === sem.semesterNumber ? sem : s)),
      );
      showToast(`Semester ${sem.semesterNumber} record saved.`);
    },
    [assertOwner, showToast],
  );

  const upsertCertificate = useCallback(
    async (cert: CertificateItem) => {
      assertOwner();
      setCertificates((prev) => {
        const exists = prev.some((c) => c.id === cert.id);
        return exists ? prev.map((c) => (c.id === cert.id ? cert : c)) : [cert, ...prev];
      });
      showToast(`Saved entry: ${cert.title}`);
    },
    [assertOwner, showToast],
  );

  const removeCertificate = useCallback(
    async (id: string) => {
      assertOwner();
      await deleteCertificateItem(id);
      setCertificates((prev) => prev.filter((c) => c.id !== id));
      showToast('Certificate entry deleted.');
    },
    [assertOwner, showToast],
  );

  const updateResume = useCallback(
    async (nextResume: ResumeDocument) => {
      assertOwner();
      setResume(nextResume);
      showToast(nextResume.fileName ? 'Resume updated.' : 'Resume cleared.');
    },
    [assertOwner, showToast],
  );

  const toggleResumeVisibility = useCallback(
    async (isPublic: boolean) => {
      assertOwner();
      await setResumeVisibility(isPublic);
      setResumeIsPublic(isPublic);
      showToast(
        isPublic
          ? 'Resume is publicly visible to portfolio visitors.'
          : 'Resume set to private (owner-only).',
      );
    },
    [assertOwner, showToast],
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
      assertOwner();
      await deleteContactMessage(id);
      setMessages((prev) => prev.filter((m) => m.id !== id));
      showToast('Message removed.');
    },
    [assertOwner, showToast],
  );

  return (
    <PortfolioContext.Provider
      value={{
        activeRoute,
        activePage,
        navigateTo,
        isLoading,
        hasRemoteProfile,
        authReady,
        authStatus,
        ownerEmail,
        isAdmin,
        isEditVerified,
        editVerifiedUntil,
        editSessionRemainingMs,
        verificationModalOpen,
        adminAuthNotice,
        refreshAuthStatus,
        signInOwner,
        claimOwnerPassword,
        verifyOwnerPasscode,
        changeOwnerPassword,
        requestOwnerAction,
        openVerificationModal,
        closeVerificationModal,
        lockEditSession,
        signOutAdmin,
        clearAdminNotice,
        assertOwner,
        profile,
        profilePhoto,
        profilePhotoLoading,
        skills,
        technicalSkills,
        codingProfiles,
        projects,
        education,
        semesters,
        certificates,
        resume,
        resumeExists,
        resumeIsPublic,
        messages,
        toastMessage,
        showToast,
        refreshPortfolio: () => refreshPortfolio(),
        initializeDatabase,
        migrateLocalData,
        updateProfile,
        uploadProfilePhoto,
        deleteProfilePhoto,
        upsertSkill,
        reorderSkills,
        removeSkill,
        updateCodingProfile,
        reorderCodingProfiles,
        upsertProject,
        reorderProjects,
        removeProject,
        updateEducation,
        updateSemester,
        upsertCertificate,
        removeCertificate,
        updateResume,
        toggleResumeVisibility,
        refreshResumeStatus,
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
