import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Camera,
  Code2,
  Database,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Home,
  Inbox,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { usePortfolio } from '../context/PortfolioContext';
import {
  AchievementMeta,
  CertificateMeta,
  deletePrivateAchievement,
  deletePrivateCertificate,
  deletePrivateWorkshop,
  formatCertFileSize,
  getKeyHighlightsConfig,
  listPrivateAchievements,
  listPrivateCertificates,
  listPrivateWorkshops,
  saveProblemsSolvedCount,
  WorkshopMeta,
} from '../services/certificateStorage';
import {
  ACCEPTED_MARKSHEET_INPUT,
  deletePrivateMarksheet,
  formatFileSize,
  getPrivateMarksheetRecord,
  listPrivateMarksheets,
  MarksheetMetadata,
  savePrivateMarksheet,
} from '../services/marksheetStorage';
import {
  ACCEPTED_PHOTO_INPUT,
  ACCEPTED_RESUME_INPUT,
  deletePrivateResume,
  formatResumeDate,
  formatResumeFileSize,
  getPrivateResume,
  ResumeMetadata,
  savePrivateResume,
} from '../services/resumeStorage';
import {
  EducationProfile,
  HomeSecondaryTarget,
  PageId,
  PortfolioProfile,
  ProjectItem,
  SKILL_LEVELS,
  SkillCategory,
  SkillItem,
  SkillLevel,
  TechnicalSubGroup,
} from '../types/portfolio';

type DashboardTab =
  | 'home'
  | 'about'
  | 'skills'
  | 'learning'
  | 'projects'
  | 'education'
  | 'credentials'
  | 'resume'
  | 'inbox';

const TABS: { id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home & Hero', icon: Home },
  { id: 'about', label: 'About', icon: User },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'learning', label: 'Learning & Coding', icon: Code2 },
  { id: 'projects', label: 'Projects', icon: Briefcase },
  { id: 'education', label: 'Education & Marksheets', icon: GraduationCap },
  { id: 'credentials', label: 'Certs & Achievements', icon: Award },
  { id: 'resume', label: 'Resume & Photo', icon: FileText },
  { id: 'inbox', label: 'Contact Inbox', icon: Inbox },
];

export const AdminDashboardPage: React.FC = () => {
  const {
    ownerEmail,
    isAdmin,
    hasRemoteProfile,
    profile,
    profilePhoto,
    skills,
    codingProfiles,
    projects,
    education,
    semesters,
    messages,
    navigateTo,
    signOutAdmin,
    initializeDatabase,
    migrateLocalData,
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
    resumeIsPublic,
    refreshResumeStatus,
    loadAdminMessages,
    removeAdminMessage,
    showToast,
  } = usePortfolio();

  const [activeTab, setActiveTab] = useState<DashboardTab>('home');
  const [syncingSchema, setSyncingSchema] = useState(false);
  const [migratingLocal, setMigratingLocal] = useState(false);

  // Home & About drafts
  const [profileDraft, setProfileDraft] = useState<PortfolioProfile>(profile);
  const [interestsText, setInterestsText] = useState(profile.technicalInterests.join('\n'));
  const [strengthsText, setStrengthsText] = useState(profile.strengths.join('\n'));
  const [savingProfile, setSavingProfile] = useState(false);

  // Skills form
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState<SkillCategory>('technical');
  const [newSkillSubGroup, setNewSkillSubGroup] = useState<TechnicalSubGroup>('languages');
  const [newSkillLevel, setNewSkillLevel] = useState<SkillLevel>('Intermediate');
  const [newSkillDesc, setNewSkillDesc] = useState('');
  const [savingSkill, setSavingSkill] = useState(false);

  // Education & Marksheets
  const [eduDraft, setEduDraft] = useState<EducationProfile>(education);
  const [savingEdu, setSavingEdu] = useState(false);
  const [marksheets, setMarksheets] = useState<Record<string, MarksheetMetadata>>({});
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [previewPdfBlob, setPreviewPdfBlob] = useState<{ title: string; fileName: string; blob: Blob } | null>(null);

  // Credentials & Highlights
  const [certs, setCerts] = useState<CertificateMeta[]>([]);
  const [achievements, setAchievements] = useState<AchievementMeta[]>([]);
  const [workshops, setWorkshops] = useState<WorkshopMeta[]>([]);
  const [problemsSolved, setProblemsSolved] = useState('');
  const [savingProblems, setSavingProblems] = useState(false);
  const [busyCredKey, setBusyCredKey] = useState<string | null>(null);

  // Resume & Photo
  const [resumeMeta, setResumeMeta] = useState<ResumeMetadata | null>(null);
  const [resumeBlob, setResumeBlob] = useState<Blob | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Projects inline add/edit
  const [editingProj, setEditingProj] = useState<ProjectItem | null>(null);
  const [savingProj, setSavingProj] = useState(false);

  useEffect(() => {
    setProfileDraft(profile);
    setInterestsText(profile.technicalInterests.join('\n'));
    setStrengthsText(profile.strengths.join('\n'));
  }, [profile]);

  useEffect(() => {
    setEduDraft(education);
  }, [education]);

  const loadOwnerAssets = useCallback(async () => {
    if (!isAdmin) return;
    const [msMap, certRes, achRes, workRes, highlights, resumeRec] = await Promise.all([
      listPrivateMarksheets().catch(() => ({})),
      listPrivateCertificates().catch(() => ({ items: [] })),
      listPrivateAchievements().catch(() => ({ items: [] })),
      listPrivateWorkshops().catch(() => ({ items: [] })),
      getKeyHighlightsConfig().catch(() => null),
      getPrivateResume().catch(() => null),
    ]);
    setMarksheets(msMap);
    setCerts(certRes.items);
    setAchievements(achRes.items);
    setWorkshops(workRes.items);
    setProblemsSolved(highlights?.problemsSolved || '');
    if (resumeRec) {
      setResumeMeta({
        id: resumeRec.id,
        fileName: resumeRec.fileName,
        mimeType: resumeRec.mimeType,
        sizeBytes: resumeRec.sizeBytes,
        updatedAt: resumeRec.updatedAt,
        isPublic: resumeRec.isPublic,
        storagePath: resumeRec.storagePath,
      });
      setResumeBlob(resumeRec.blob);
    } else {
      setResumeMeta(null);
      setResumeBlob(null);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadOwnerAssets();
  }, [loadOwnerAssets]);

  useEffect(() => {
    if (activeTab === 'inbox' && isAdmin) {
      void loadAdminMessages().catch(() => undefined);
    }
  }, [activeTab, isAdmin, loadAdminMessages]);

  if (!isAdmin) {
    return (
      <div className="py-20 text-center space-y-4">
        <Lock className="w-8 h-8 text-[#8F6D36] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#2C1E16]">Owner Session Required</h1>
        <p className="text-sm text-[#726155]">Redirecting to owner login...</p>
      </div>
    );
  }

  const handleSeedSchema = async () => {
    setSyncingSchema(true);
    try {
      await initializeDatabase();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to seed schema.');
    } finally {
      setSyncingSchema(false);
    }
  };

  const handleMigrateLocal = async () => {
    setMigratingLocal(true);
    try {
      const res = await migrateLocalData();
      await loadOwnerAssets();
      showToast(
        `Synced ${res.marksheets} marksheet(s), ${res.credentials} credential(s)${res.resume ? ', resume' : ''}${res.photo ? ', photo' : ''} to server storage.`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Migration failed.');
    } finally {
      setMigratingLocal(false);
    }
  };

  const handleSaveProfileSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        ...profileDraft,
        technicalInterests: interestsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        strengths: strengthsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newSkillName.trim();
    if (!trimmedName) return;

    const duplicate = skills.some(
      (s) =>
        s.category === newSkillCategory &&
        s.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      showToast(`${trimmedName} is already in this category.`);
      return;
    }

    setSavingSkill(true);
    try {
      const nextSkill: SkillItem = {
        id: `${newSkillCategory}-${Date.now()}`,
        name: trimmedName,
        category: newSkillCategory,
        subGroup: newSkillCategory === 'technical' ? newSkillSubGroup : undefined,
        level: newSkillLevel,
        description: newSkillDesc.trim(),
        learningCategory: newSkillCategory === 'learning' ? 'Core Computer Science' : undefined,
        learningStatus: newSkillCategory === 'learning' ? 'Currently Learning' : undefined,
        order: skills.length + 1,
        isPublic: true,
      };
      await upsertSkill(nextSkill);
      setNewSkillName('');
      setNewSkillDesc('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save skill.');
    } finally {
      setSavingSkill(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProj || !editingProj.title.trim()) return;
    setSavingProj(true);
    try {
      await upsertProject(editingProj);
      setEditingProj(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSavingProj(false);
    }
  };

  const handleSaveEducation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdu(true);
    try {
      await updateEducation(eduDraft);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update education.');
    } finally {
      setSavingEdu(false);
    }
  };

  const handleMarksheetUpload = async (slotId: string, file: File) => {
    setBusySlot(slotId);
    try {
      const saved = await savePrivateMarksheet(slotId, file);
      setMarksheets((prev) => ({ ...prev, [slotId]: saved }));
      showToast(`Saved marksheet for ${slotId}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload marksheet.');
    } finally {
      setBusySlot(null);
    }
  };

  const handlePreviewMarksheet = async (slotId: string, label: string) => {
    setBusySlot(slotId);
    try {
      const rec = await getPrivateMarksheetRecord(slotId);
      if (!rec || !rec.blob) {
        showToast('Marksheet file not found.');
        return;
      }
      if (rec.mimeType === 'application/pdf') {
        setPreviewPdfBlob({ title: label, fileName: rec.fileName, blob: rec.blob });
      } else {
        const url = URL.createObjectURL(rec.blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = rec.fileName;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to preview marksheet.');
    } finally {
      setBusySlot(null);
    }
  };

  const handleDeleteMarksheet = async (slotId: string) => {
    setBusySlot(slotId);
    try {
      await deletePrivateMarksheet(slotId);
      setMarksheets((prev) => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });
      showToast(`Deleted marksheet ${slotId}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete marksheet.');
    } finally {
      setBusySlot(null);
    }
  };

  const handleDeleteCredential = async (
    kind: 'certificate' | 'achievement' | 'workshop',
    id: string,
  ) => {
    const key = `${kind}:${id}`;
    setBusyCredKey(key);
    try {
      if (kind === 'certificate') {
        await deletePrivateCertificate(id);
        setCerts((prev) => prev.filter((c) => c.id !== id));
      } else if (kind === 'achievement') {
        await deletePrivateAchievement(id);
        setAchievements((prev) => prev.filter((a) => a.id !== id));
      } else {
        await deletePrivateWorkshop(id);
        setWorkshops((prev) => prev.filter((w) => w.id !== id));
      }
      showToast('Entry deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete entry.');
    } finally {
      setBusyCredKey(null);
    }
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setUploadingResume(true);
    try {
      const targetIsPublic = resumeMeta?.isPublic ?? resumeIsPublic;
      const saved = await savePrivateResume(file, undefined, targetIsPublic);
      setResumeMeta({
        id: saved.id,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        updatedAt: saved.updatedAt,
        isPublic: saved.isPublic,
        storagePath: saved.storagePath,
      });
      setResumeBlob(saved.blob);
      await refreshResumeStatus();
      showToast('Resume PDF updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Resume upload failed.');
    } finally {
      setUploadingResume(false);
    }
  };

  const handleDeleteResume = async () => {
    try {
      await deletePrivateResume();
      setResumeMeta(null);
      setResumeBlob(null);
      await refreshResumeStatus();
      showToast('Resume PDF deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete resume.');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      await uploadProfilePhoto(file);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const marksheetSlots: { id: string; label: string }[] = [
    ...Array.from({ length: 8 }, (_, idx) => ({
      id: `sem-${idx + 1}`,
      label: `Semester ${idx + 1}`,
    })),
    { id: 'tenth', label: '10th Standard' },
    { id: 'twelfth', label: '12th Standard' },
  ];

  return (
    <div className="space-y-8 pt-8 sm:pt-10">
      {/* Admin Header */}
      <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-[0_8px_30px_rgba(44,30,22,0.03)]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#8F6D36]">
            <ShieldCheck className="w-4 h-4 text-[#B89352]" />
            <span>Authenticated Owner CMS</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            Portfolio Admin Dashboard
          </h1>
          <p className="text-xs text-[#726155]">
            Signed in as <span className="font-mono text-[#2C1E16]">{ownerEmail}</span>. Portfolio
            documents are publicly accessible while all edits require verified owner authentication.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!hasRemoteProfile && (
            <button
              type="button"
              disabled={syncingSchema}
              onClick={() => void handleSeedSchema()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50"
            >
              <Database className={`w-3.5 h-3.5 ${syncingSchema ? 'animate-spin' : ''}`} />
              {syncingSchema ? 'Seeding...' : 'Seed Portfolio Defaults'}
            </button>
          )}

          <button
            type="button"
            disabled={migratingLocal}
            onClick={() => void handleMigrateLocal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${migratingLocal ? 'animate-spin' : ''}`} />
            {migratingLocal ? 'Syncing Files...' : 'Sync Local Browser Files'}
          </button>

          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Site
          </button>

          <button
            type="button"
            onClick={() => void signOutAdmin()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      {/* Section Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E3DACD] pb-4">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#2C1E16] text-[#FBF8F3]'
                  : 'border border-[#D6CABB] bg-[#FFFDF9] text-[#5A4A3F] hover:border-[#2C1E16] hover:text-[#2C1E16]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: HOME & HERO                                                */}
      {/* ================================================================= */}
      {activeTab === 'home' && (
        <form
          onSubmit={(e) => void handleSaveProfileSection(e)}
          className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#E3DACD] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#2C1E16]">Home &amp; Hero Content</h2>
              <p className="text-xs text-[#726155]">
                Updates name, role, headline, intro, social links, highlights, and action buttons.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingProfile ? 'Saving...' : 'Save Home Content'}
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Name</label>
              <input
                type="text"
                required
                value={profileDraft.name}
                onChange={(e) => setProfileDraft({ ...profileDraft, name: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Professional Title</label>
              <input
                type="text"
                required
                value={profileDraft.role}
                onChange={(e) => setProfileDraft({ ...profileDraft, role: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Hero Headline</label>
              <input
                type="text"
                required
                value={profileDraft.headline}
                onChange={(e) => setProfileDraft({ ...profileDraft, headline: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Location</label>
              <input
                type="text"
                required
                value={profileDraft.location}
                onChange={(e) => setProfileDraft({ ...profileDraft, location: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#726155]">Introduction / Description</label>
            <textarea
              rows={3}
              required
              value={profileDraft.intro}
              onChange={(e) => setProfileDraft({ ...profileDraft, intro: e.target.value })}
              className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Public Contact Email</label>
              <input
                type="email"
                required
                value={profileDraft.email}
                onChange={(e) => setProfileDraft({ ...profileDraft, email: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">GitHub URL</label>
              <input
                type="url"
                value={profileDraft.githubUrl}
                onChange={(e) => setProfileDraft({ ...profileDraft, githubUrl: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">LinkedIn URL</label>
              <input
                type="url"
                value={profileDraft.linkedinUrl}
                onChange={(e) => setProfileDraft({ ...profileDraft, linkedinUrl: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Primary Button Label</label>
              <input
                type="text"
                value={profileDraft.primaryCtaLabel || ''}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, primaryCtaLabel: e.target.value })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Primary Button Page</label>
              <select
                value={profileDraft.primaryCtaTarget || 'projects'}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, primaryCtaTarget: e.target.value as PageId })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              >
                <option value="projects">Projects</option>
                <option value="about">About</option>
                <option value="skills">Skills</option>
                <option value="resume">Resume</option>
                <option value="contact">Contact</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Secondary Button Label</label>
              <input
                type="text"
                value={profileDraft.secondaryCtaLabel || ''}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, secondaryCtaLabel: e.target.value })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Secondary Button Target</label>
              <select
                value={profileDraft.secondaryCtaTarget || 'resume-download'}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    secondaryCtaTarget: e.target.value as HomeSecondaryTarget,
                  })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              >
                <option value="resume-download">Download Resume</option>
                <option value="resume">Resume Page</option>
                <option value="contact">Contact Page</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Photo Cohort Label</label>
              <input
                type="text"
                value={profileDraft.heroCohortLabel || ''}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, heroCohortLabel: e.target.value })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Availability Strip Label</label>
              <input
                type="text"
                value={profileDraft.heroHighlightAvailability || ''}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, heroHighlightAvailability: e.target.value })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ABOUT                                                      */}
      {/* ================================================================= */}
      {activeTab === 'about' && (
        <form
          onSubmit={(e) => void handleSaveProfileSection(e)}
          className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-[#E3DACD] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#2C1E16]">About Page Content</h2>
              <p className="text-xs text-[#726155]">
                Edit biography, career goals, interests, and strengths.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {savingProfile ? 'Saving...' : 'Save About Content'}
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#726155]">Biography</label>
            <textarea
              rows={5}
              required
              value={profileDraft.bio}
              onChange={(e) => setProfileDraft({ ...profileDraft, bio: e.target.value })}
              className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#726155]">Career Goals</label>
            <textarea
              rows={3}
              required
              value={profileDraft.careerGoals}
              onChange={(e) => setProfileDraft({ ...profileDraft, careerGoals: e.target.value })}
              className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#726155]">Detailed Availability</label>
            <input
              type="text"
              value={profileDraft.availability}
              onChange={(e) => setProfileDraft({ ...profileDraft, availability: e.target.value })}
              className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">
                Technical Interests (one per line)
              </label>
              <textarea
                rows={5}
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">
                Personal Strengths (one per line)
              </label>
              <textarea
                rows={5}
                value={strengthsText}
                onChange={(e) => setStrengthsText(e.target.value)}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* TAB 3: SKILLS (TECHNICAL & SOFT)                                  */}
      {/* ================================================================= */}
      {activeTab === 'skills' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleAddSkill(e)}
            className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Add Skill or Topic</h2>
            <div className="grid sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                placeholder="Skill name (e.g., TypeScript)"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-xs"
              />
              <select
                value={newSkillCategory}
                onChange={(e) => setNewSkillCategory(e.target.value as SkillCategory)}
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              >
                <option value="technical">Technical Skill</option>
                <option value="soft">Soft Skill</option>
                <option value="learning">Currently Exploring</option>
              </select>
              {newSkillCategory === 'technical' ? (
                <select
                  value={newSkillSubGroup}
                  onChange={(e) => setNewSkillSubGroup(e.target.value as TechnicalSubGroup)}
                  className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
                >
                  <option value="languages">Programming Languages</option>
                  <option value="frontend">Frontend &amp; Web</option>
                  <option value="database">Database &amp; Backend</option>
                  <option value="other">Other</option>
                </select>
              ) : (
                <div />
              )}
              <select
                value={newSkillLevel}
                onChange={(e) => setNewSkillLevel(e.target.value as SkillLevel)}
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              >
                {SKILL_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={newSkillDesc}
                onChange={(e) => setNewSkillDesc(e.target.value)}
                placeholder="Short description..."
                className="flex-1 rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={savingSkill}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingSkill ? 'Adding...' : 'Add Skill'}
              </button>
            </div>
          </form>

          <div className="grid md:grid-cols-2 gap-6">
            {(['technical', 'soft'] as const).map((cat) => (
              <div
                key={cat}
                className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4"
              >
                <h3 className="font-display text-lg font-semibold text-[#2C1E16] capitalize">
                  {cat === 'technical' ? 'Technical Skills' : 'Soft Skills'}
                </h3>
                <div className="divide-y divide-[#E3DACD]">
                  {skills
                    .filter((s) => s.category === cat)
                    .map((skill) => (
                      <div key={skill.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#2C1E16] truncate">{skill.name}</p>
                          <p className="text-xs text-[#726155]">
                            {skill.level}
                            {skill.subGroup ? ` · ${skill.subGroup}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label={`Proficiency for ${skill.name}`}
                            value={skill.level}
                            onChange={(e) =>
                              void upsertSkill({ ...skill, level: e.target.value as SkillLevel })
                            }
                            className="rounded-lg border border-[#D6CABB] bg-[#FBF8F3] px-2 py-1 text-[11px]"
                          >
                            {SKILL_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void removeSkill(skill.id)}
                            aria-label={`Remove ${skill.name}`}
                            className="p-1.5 text-[#8E3B2E] hover:bg-[#FAF1EE] rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: CURRENTLY EXPLORING & CODING PROFILES                      */}
      {/* ================================================================= */}
      {activeTab === 'learning' && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Currently Exploring</h2>
            <div className="divide-y divide-[#E3DACD]">
              {skills
                .filter((s) => s.category === 'learning')
                .map((topic) => (
                  <div key={topic.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#2C1E16] truncate">{topic.name}</p>
                      <p className="text-xs text-[#726155]">
                        {topic.learningCategory || 'Topic'} · {topic.learningStatus || 'Active'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={topic.learningStatus || 'Currently Learning'}
                        onChange={(e) =>
                          void upsertSkill({
                            ...topic,
                            learningStatus: e.target.value as SkillItem['learningStatus'],
                          })
                        }
                        className="rounded-lg border border-[#D6CABB] bg-[#FBF8F3] px-2 py-1 text-[11px]"
                      >
                        <option value="Currently Learning">Currently Learning</option>
                        <option value="Currently Exploring">Currently Exploring</option>
                        <option value="Completed">Completed</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void removeSkill(topic.id)}
                        className="p-1.5 text-[#8E3B2E] hover:bg-[#FAF1EE] rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Coding Profiles</h2>
            <div className="space-y-3">
              {codingProfiles.map((cp) => (
                <div
                  key={cp.id}
                  className="rounded-xl border border-[#E3DACD] bg-[#FBF8F3] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#2C1E16]">{cp.platform}</p>
                    <button
                      type="button"
                      onClick={() => void updateCodingProfile(cp)}
                      className="text-[11px] font-medium text-[#8F6D36] hover:text-[#2C1E16]"
                    >
                      Save
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      defaultValue={cp.username}
                      onBlur={(e) =>
                        e.target.value !== cp.username &&
                        void updateCodingProfile({ ...cp, username: e.target.value })
                      }
                      placeholder="Username"
                      className="rounded-lg border border-[#D6CABB] bg-[#FFFDF9] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="url"
                      defaultValue={cp.profileUrl}
                      onBlur={(e) =>
                        e.target.value !== cp.profileUrl &&
                        void updateCodingProfile({ ...cp, profileUrl: e.target.value })
                      }
                      placeholder="Profile URL"
                      className="rounded-lg border border-[#D6CABB] bg-[#FFFDF9] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: PROJECTS                                                   */}
      {/* ================================================================= */}
      {activeTab === 'projects' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#2C1E16]">Projects</h2>
            <button
              type="button"
              onClick={() =>
                setEditingProj({
                  id: `proj-${Date.now()}`,
                  title: '',
                  shortDescription: '',
                  fullDetails: '',
                  technologies: [],
                  status: 'Working Prototype',
                  githubUrl: '',
                  liveUrl: '',
                  imageUrl: '',
                  featured: false,
                  order: projects.length + 1,
                  isPublic: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Project
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#8F6D36]">
                        {proj.status} {proj.featured ? '· Featured' : ''}
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#2C1E16]">
                        {proj.title}
                      </h3>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                        proj.isPublic
                          ? 'bg-[#F3EDE2] text-[#8F6D36]'
                          : 'bg-[#FAF1EE] text-[#8E3B2E]'
                      }`}
                    >
                      {proj.isPublic ? 'Public' : 'Hidden'}
                    </span>
                  </div>
                  <p className="text-xs text-[#726155] line-clamp-3">{proj.shortDescription}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#E3DACD]">
                  <button
                    type="button"
                    onClick={() => setEditingProj(proj)}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] hover:border-[#2C1E16]"
                  >
                    Edit Project
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeProject(proj.id)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium rounded-full text-[#8E3B2E] border border-[#E3DACD] hover:border-[#8E3B2E]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {editingProj && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4">
              <form
                onSubmit={(e) => void handleSaveProject(e)}
                className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
                  <h3 className="font-display text-lg font-bold text-[#2C1E16]">Save Project</h3>
                  <button type="button" onClick={() => setEditingProj(null)}>
                    <X className="w-4 h-4 text-[#726155]" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">Title</label>
                  <input
                    type="text"
                    required
                    value={editingProj.title}
                    onChange={(e) => setEditingProj({ ...editingProj, title: e.target.value })}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">Short Description</label>
                  <textarea
                    rows={3}
                    required
                    value={editingProj.shortDescription}
                    onChange={(e) =>
                      setEditingProj({ ...editingProj, shortDescription: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#726155]">Status</label>
                    <input
                      type="text"
                      value={editingProj.status}
                      onChange={(e) => setEditingProj({ ...editingProj, status: e.target.value })}
                      className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#726155]">
                      Technologies (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={editingProj.technologies.join(', ')}
                      onChange={(e) =>
                        setEditingProj({
                          ...editingProj,
                          technologies: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="url"
                    value={editingProj.githubUrl}
                    onChange={(e) => setEditingProj({ ...editingProj, githubUrl: e.target.value })}
                    placeholder="GitHub URL"
                    className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
                  />
                  <input
                    type="url"
                    value={editingProj.liveUrl}
                    onChange={(e) => setEditingProj({ ...editingProj, liveUrl: e.target.value })}
                    placeholder="Live Demo URL"
                    className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center gap-6">
                  <label className="inline-flex items-center gap-2 text-xs text-[#2C1E16]">
                    <input
                      type="checkbox"
                      checked={editingProj.featured}
                      onChange={(e) =>
                        setEditingProj({ ...editingProj, featured: e.target.checked })
                      }
                    />
                    Featured on Home
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[#2C1E16]">
                    <input
                      type="checkbox"
                      checked={editingProj.isPublic}
                      onChange={(e) =>
                        setEditingProj({ ...editingProj, isPublic: e.target.checked })
                      }
                    />
                    Visible to Visitors
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E3DACD]">
                  <button
                    type="button"
                    onClick={() => setEditingProj(null)}
                    className="px-4 py-2 text-xs rounded-full border border-[#D6CABB]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProj}
                    className="px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
                  >
                    {savingProj ? 'Saving...' : 'Save Project'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 6: EDUCATION & MARKSHEETS                                     */}
      {/* ================================================================= */}
      {activeTab === 'education' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSaveEducation(e)}
            className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <h2 className="font-display text-lg font-bold text-[#2C1E16]">
                Academic Standing &amp; School Scores
              </h2>
              <button
                type="submit"
                disabled={savingEdu}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
              >
                <Save className="w-3.5 h-3.5" />
                {savingEdu ? 'Saving...' : 'Save Education'}
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <input
                type="text"
                value={eduDraft.collegeName}
                onChange={(e) => setEduDraft({ ...eduDraft, collegeName: e.target.value })}
                placeholder="College Name"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={eduDraft.degree}
                onChange={(e) => setEduDraft({ ...eduDraft, degree: e.target.value })}
                placeholder="Degree"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={eduDraft.currentCgpa}
                onChange={(e) => setEduDraft({ ...eduDraft, currentCgpa: e.target.value })}
                placeholder="Current CGPA"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                value={eduDraft.tenthSchoolName}
                onChange={(e) => setEduDraft({ ...eduDraft, tenthSchoolName: e.target.value })}
                placeholder="10th School"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={eduDraft.tenthPercentage}
                onChange={(e) => setEduDraft({ ...eduDraft, tenthPercentage: e.target.value })}
                placeholder="10th %"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                value={eduDraft.twelfthSchoolName}
                onChange={(e) => setEduDraft({ ...eduDraft, twelfthSchoolName: e.target.value })}
                placeholder="12th School"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={eduDraft.twelfthPercentage}
                onChange={(e) => setEduDraft({ ...eduDraft, twelfthPercentage: e.target.value })}
                placeholder="12th %"
                className="rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E3DACD]">
              {semesters.map((sem) => (
                <div key={sem.id} className="space-y-1">
                  <label className="text-[11px] text-[#726155]">
                    Semester {sem.semesterNumber} SGPA
                  </label>
                  <input
                    type="text"
                    defaultValue={sem.sgpa}
                    onBlur={(e) => {
                      if (e.target.value !== sem.sgpa) {
                        void updateSemester({ ...sem, sgpa: e.target.value });
                      }
                    }}
                    placeholder="Pending"
                    className="w-full rounded-lg border border-[#D6CABB] bg-[#FBF8F3] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </form>

          {/* Academic Marksheets */}
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#8F6D36]" />
                <h2 className="font-display text-lg font-bold text-[#2C1E16]">
                  Academic Marksheets
                </h2>
              </div>
              <span className="text-xs text-[#726155]">Private Storage · Owner Access Only</span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {marksheetSlots.map((slot) => {
                const meta = marksheets[slot.id];
                const isBusy = busySlot === slot.id;
                return (
                  <div
                    key={slot.id}
                    className="rounded-xl border border-[#E3DACD] bg-[#FBF8F3] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#2C1E16]">{slot.label}</p>
                      <p className="text-[11px] text-[#726155] truncate mt-0.5">
                        {meta
                          ? `${meta.fileName} (${formatFileSize(meta.sizeBytes)})`
                          : 'Not uploaded'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] cursor-pointer hover:border-[#2C1E16]">
                        <Upload className="w-3 h-3" />
                        {isBusy ? '...' : meta ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept={ACCEPTED_MARKSHEET_INPUT}
                          disabled={isBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.currentTarget.value = '';
                            if (f) void handleMarksheetUpload(slot.id, f);
                          }}
                          className="sr-only"
                        />
                      </label>

                      {meta && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePreviewMarksheet(slot.id, slot.label)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded-full bg-[#2C1E16] text-[#FBF8F3]"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteMarksheet(slot.id)}
                            aria-label={`Delete ${slot.label} marksheet`}
                            className="p-1.5 text-[#8E3B2E] hover:bg-[#FAF1EE] rounded-full"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 7: CREDENTIALS & KEY HIGHLIGHTS                               */}
      {/* ================================================================= */}
      {activeTab === 'credentials' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#2C1E16]">
                Key Highlights · Problems Solved
              </h2>
              <p className="text-xs text-[#726155]">
                Configure the public Problems Solved metric displayed on the Certifications page.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={problemsSolved}
                onChange={(e) => setProblemsSolved(e.target.value)}
                placeholder="e.g., 150+"
                className="w-36 rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={savingProblems}
                onClick={async () => {
                  setSavingProblems(true);
                  try {
                    await saveProblemsSolvedCount(problemsSolved);
                    showToast('Problems Solved count saved.');
                  } finally {
                    setSavingProblems(false);
                  }
                }}
                className="px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
              >
                Save
              </button>
            </div>
          </div>

          {/* Certificates, Workshops, Achievements */}
          {(
            [
              {
                kind: 'certificate' as const,
                heading: 'My Certificates',
                icon: Award,
                items: certs.map((c) => ({
                  id: c.id,
                  title: c.title,
                  sub: `${c.organization} · ${c.issueDate} (${formatCertFileSize(c.sizeBytes)})`,
                  isPublic: c.isPublic,
                })),
              },
              {
                kind: 'workshop' as const,
                heading: 'Workshops & Trainings',
                icon: BookOpen,
                items: workshops.map((w) => ({
                  id: w.id,
                  title: w.title,
                  sub: `${w.entryType} · ${w.organization}`,
                  isPublic: w.isPublic,
                })),
              },
              {
                kind: 'achievement' as const,
                heading: 'Achievements',
                icon: Trophy,
                items: achievements.map((a) => ({
                  id: a.id,
                  title: a.title,
                  sub: `${a.organization} · ${a.date}`,
                  isPublic: a.isPublic,
                })),
              },
            ] as const
          ).map((group) => {
            const Icon = group.icon;
            return (
              <div
                key={group.kind}
                className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#B89352]" />
                    <h3 className="font-display text-lg font-bold text-[#2C1E16]">{group.heading}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('certificates')}
                    className="text-xs font-medium text-[#8F6D36] hover:text-[#2C1E16]"
                  >
                    Manage Uploads on Certificates Page →
                  </button>
                </div>

                {group.items.length === 0 ? (
                  <p className="text-xs text-[#726155]">No entries uploaded yet.</p>
                ) : (
                  <div className="divide-y divide-[#E3DACD]">
                    {group.items.map((item) => {
                      const busy = busyCredKey === `${group.kind}:${item.id}`;
                      return (
                        <div
                          key={item.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#2C1E16] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#726155] truncate">{item.sub}</p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteCredential(group.kind, item.id)}
                              className="p-1.5 text-[#8E3B2E] hover:bg-[#FAF1EE] rounded-lg"
                              aria-label={`Delete ${item.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 8: RESUME & PROFILE PHOTO                                     */}
      {/* ================================================================= */}
      {activeTab === 'resume' && (
        <div className="space-y-6">
          <input
            ref={resumeInputRef}
            type="file"
            accept={ACCEPTED_RESUME_INPUT}
            onChange={(e) => void handleResumeUpload(e)}
            className="sr-only"
          />
          <input
            ref={photoInputRef}
            type="file"
            accept={ACCEPTED_PHOTO_INPUT}
            onChange={(e) => void handlePhotoUpload(e)}
            className="sr-only"
          />

          {/* Shared Profile Photo Card */}
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] overflow-hidden flex items-center justify-center shrink-0">
                {profilePhoto.url ? (
                  <img
                    src={profilePhoto.url}
                    alt="Profile"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-6 h-6 text-[#8F6D36]" />
                )}
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-bold text-[#2C1E16]">
                  Centralized Profile Photo
                </h2>
                <p className="text-xs text-[#726155]">
                  Shared across Resume, Home, and About pages.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
              >
                <Camera className="w-3.5 h-3.5" />
                {uploadingPhoto
                  ? 'Uploading...'
                  : profilePhoto.url
                    ? 'Replace Photo'
                    : 'Upload Photo'}
              </button>
              {profilePhoto.url && (
                <button
                  type="button"
                  onClick={() => void deleteProfilePhoto()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#E3DACD] text-[#8E3B2E] hover:border-[#8E3B2E]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Photo
                </button>
              )}
            </div>
          </div>

          {/* Resume PDF Card */}
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E3DACD] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#2C1E16]">Resume PDF</h2>
                <p className="text-xs text-[#726155]">
                  {resumeMeta
                    ? `${resumeMeta.fileName} · ${formatResumeFileSize(resumeMeta.sizeBytes)} · Updated ${formatResumeDate(resumeMeta.updatedAt)}`
                    : 'No resume PDF uploaded yet.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={uploadingResume}
                  onClick={() => resumeInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingResume ? 'Uploading...' : resumeMeta ? 'Update Resume' : 'Upload PDF'}
                </button>

                {resumeMeta && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteResume()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#E3DACD] text-[#8E3B2E]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>

            {resumeBlob && resumeMeta && (
              <div className="h-[60vh] min-h-[420px] rounded-xl overflow-hidden border border-[#E3DACD] bg-[#F3EDE2]">
                <PdfPreviewViewer blob={resumeBlob} fileName={resumeMeta.fileName} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 9: CONTACT INBOX                                              */}
      {/* ================================================================= */}
      {activeTab === 'inbox' && (
        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-[#B89352]" />
              <h2 className="font-display text-lg font-bold text-[#2C1E16]">Contact Inbox</h2>
            </div>
            <button
              type="button"
              onClick={() => void loadAdminMessages()}
              className="inline-flex items-center gap-1.5 text-xs text-[#726155] hover:text-[#2C1E16]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          {messages.length === 0 ? (
            <p className="text-sm text-[#726155] py-8 text-center">No visitor messages yet.</p>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => (
                <article
                  key={msg.id}
                  className="rounded-xl border border-[#E3DACD] bg-[#FBF8F3] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#2C1E16]">{msg.subject}</p>
                      <p className="text-xs text-[#726155]">
                        {msg.name} · <span className="font-mono">{msg.email}</span> ·{' '}
                        {msg.createdAtLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeAdminMessage(msg.id)}
                      className="p-1.5 text-[#8E3B2E] hover:bg-[#FAF1EE] rounded-lg"
                      aria-label={`Delete message from ${msg.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[#2C1E16] whitespace-pre-wrap leading-relaxed">
                    {msg.message}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inline PDF Preview Modal for Marksheets */}
      {previewPdfBlob && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPdfBlob(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl h-[85vh] rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-[#E3DACD] bg-[#FBF8F3]">
              <p className="text-sm font-semibold text-[#2C1E16]">{previewPdfBlob.title}</p>
              <button
                type="button"
                onClick={() => setPreviewPdfBlob(null)}
                className="p-1.5 rounded-full border border-[#D6CABB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 bg-[#F3EDE2]">
              <PdfPreviewViewer blob={previewPdfBlob.blob} fileName={previewPdfBlob.fileName} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
