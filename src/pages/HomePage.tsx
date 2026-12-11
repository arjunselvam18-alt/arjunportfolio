import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Download,
  Edit3,
  ExternalLink,
  Github,
  Linkedin,
  Mail,
  Save,
  User,
  X,
} from 'lucide-react';
import { FileAttachmentControl } from '../components/FileAttachmentControl';
import { usePortfolio } from '../context/PortfolioContext';
import { isValidPortfolioUrl } from '../services/portfolioService';
import { getPrivateResume } from '../services/resumeStorage';
import { HomeSecondaryTarget, PageId, PortfolioProfile } from '../types/portfolio';

const PAGE_TARGET_OPTIONS: { value: PageId; label: string }[] = [
  { value: 'projects', label: 'Projects Page' },
  { value: 'about', label: 'About Page' },
  { value: 'skills', label: 'Skills Page' },
  { value: 'learning', label: 'Learning Page' },
  { value: 'education', label: 'Education Page' },
  { value: 'certificates', label: 'Certificates Page' },
  { value: 'contact', label: 'Contact Page' },
  { value: 'resume', label: 'Resume Page' },
  { value: 'home', label: 'Home Page' },
];

const SECONDARY_TARGET_OPTIONS: { value: HomeSecondaryTarget; label: string }[] = [
  { value: 'resume-download', label: 'Download Resume PDF (Default)' },
  { value: 'resume', label: 'Resume Page' },
  { value: 'contact', label: 'Contact Page' },
  { value: 'projects', label: 'Projects Page' },
  { value: 'about', label: 'About Page' },
  { value: 'skills', label: 'Skills Page' },
  { value: 'education', label: 'Education Page' },
  { value: 'certificates', label: 'Certificates Page' },
];

export const HomePage: React.FC = () => {
  const {
    profile,
    profilePhoto,
    projects,
    education,
    resumeIsPublic,
    navigateTo,
    isEditVerified,
    requestOwnerAction,
    updateProfile,
    uploadProfilePhoto,
    showToast,
  } = usePortfolio();

  const [editingHero, setEditingHero] = useState(false);
  const [draft, setDraft] = useState<PortfolioProfile>(profile);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBroken, setPhotoBroken] = useState(false);

  useEffect(() => {
    setPhotoBroken(false);
  }, [profilePhoto.url]);

  const featuredProject = projects.find((p) => p.featured) || projects[0];

  const normalizeCtaLabel = (label: string | undefined, fallback: string): string => {
    const trimmed = (label || '').trim();
    if (!trimmed) return fallback;
    const lower = trimmed.toLowerCase();
    if (lower === 'profile' || lower === 'view profile' || lower === 'my profile') {
      return 'Resume';
    }
    return trimmed;
  };

  const normalizePrimaryTarget = (target: string | undefined): PageId => {
    if (!target || target.trim().toLowerCase() === 'profile') {
      return target?.trim().toLowerCase() === 'profile' ? 'resume' : 'projects';
    }
    return target as PageId;
  };

  const normalizeSecondaryTarget = (target: string | undefined): HomeSecondaryTarget => {
    if (!target) return 'resume-download';
    if (target.trim().toLowerCase() === 'profile') return 'resume';
    return target as HomeSecondaryTarget;
  };

  const primaryCtaLabel = normalizeCtaLabel(profile.primaryCtaLabel, 'Explore Projects');
  const primaryCtaTarget = normalizePrimaryTarget(profile.primaryCtaTarget);
  const secondaryCtaLabel = normalizeCtaLabel(profile.secondaryCtaLabel, 'Download Resume');
  const secondaryCtaTarget = normalizeSecondaryTarget(profile.secondaryCtaTarget);
  const heroCohortLabel = profile.heroCohortLabel || 'Class of 2029';
  const heroHighlightAvailability = profile.heroHighlightAvailability || 'Internships & Freelance';

  const openHeroEditor = () => {
    setDraft({
      ...profile,
      primaryCtaLabel,
      primaryCtaTarget,
      secondaryCtaLabel,
      secondaryCtaTarget,
      heroCohortLabel,
      heroHighlightAvailability,
    });
    setFormError(null);
    setEditingHero(true);
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      !draft.name.trim() ||
      !draft.role.trim() ||
      !draft.headline.trim() ||
      !draft.intro.trim() ||
      !draft.location.trim()
    ) {
      setFormError('Name, professional title, headline, intro, and location are required.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (
      !isValidPortfolioUrl(draft.githubUrl) ||
      !isValidPortfolioUrl(draft.linkedinUrl) ||
      !isValidPortfolioUrl(draft.avatarUrl)
    ) {
      setFormError('URLs must start with https:// or http:// (or be left blank).');
      return;
    }

    setSaving(true);
    try {
      await updateProfile(draft);
      setEditingHero(false);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Unable to save Home changes.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadResume = async () => {
    try {
      const record = await getPrivateResume();
      if (record?.blob) {
        const objectUrl = URL.createObjectURL(record.blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = record.fileName || 'Arjun_Selvam_Resume.pdf';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        return;
      }
    } catch {
      // Fallback to Resume page
    }
    navigateTo('resume');
  };

  const handleSecondaryCtaClick = () => {
    if (secondaryCtaTarget === 'resume-download') {
      handleDownloadResume();
    } else {
      navigateTo(secondaryCtaTarget);
    }
  };

  return (
    <div className="space-y-24">
      {/* Editorial Hero Section */}
      <section className="pt-10 sm:pt-16">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-7">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#726155] tracking-wide">
                  {profile.role} · <span className="text-[#8F6D36]">{profile.location}</span>
                </p>
                <button
                  type="button"
                  onClick={() => requestOwnerAction(openHeroEditor)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Home Content
                </button>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.75rem] font-bold tracking-tight text-[#2C1E16] leading-[1.06] text-balance">
                Hi, I&apos;m{' '}
                <span className="font-editorial text-[#8F6D36]">{profile.name}</span>
              </h1>

              <p className="text-lg sm:text-xl text-[#4B382C] font-medium leading-snug max-w-xl">
                {profile.headline}
              </p>
            </div>

            <p className="text-sm sm:text-base text-[#726155] leading-relaxed max-w-xl">
              {profile.intro}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={() => navigateTo(primaryCtaTarget)}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap shrink-0"
              >
                {primaryCtaLabel}
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleSecondaryCtaClick}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 text-[#8F6D36]" />
                {secondaryCtaLabel}
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#726155]">
              {profile.githubUrl && (
                <>
                  <a
                    href={profile.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 hover:text-[#2C1E16] transition-colors"
                  >
                    <Github className="w-4 h-4" />
                    <span>GitHub</span>
                  </a>
                  <span aria-hidden="true" className="text-[#D6CABB]">
                    /
                  </span>
                </>
              )}
              {profile.linkedinUrl && (
                <>
                  <a
                    href={profile.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 hover:text-[#2C1E16] transition-colors"
                  >
                    <Linkedin className="w-4 h-4" />
                    <span>LinkedIn</span>
                  </a>
                  <span aria-hidden="true" className="text-[#D6CABB]">
                    /
                  </span>
                </>
              )}
              {profile.email && (
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center gap-2 hover:text-[#2C1E16] transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>{profile.email}</span>
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between">
            <div className="relative flex-1 rounded-2xl overflow-hidden bg-[#F3EDE2] border border-[#E3DACD] shadow-[0_16px_48px_rgba(44,30,22,0.08)] min-h-[320px] max-h-[460px]">
              {profilePhoto.url && !photoBroken ? (
                <img
                  src={profilePhoto.url}
                  alt={`${profile.name} portrait`}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoBroken(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-12 h-12 rounded-full border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center text-[#8F6D36]">
                    <User className="w-5 h-5" />
                  </div>
                  <span className="mt-2.5 text-xs text-[#726155]">No profile photo uploaded</span>
                </div>
              )}
            </div>
            <p className="mt-3 text-xs text-[#726155] flex items-center justify-between gap-2">
              <span className="font-editorial text-sm text-[#5A4A3F] truncate">
                {education.degree}
              </span>
              <span className="font-mono tabular-nums text-[#8F6D36] shrink-0">
                {heroCohortLabel}
              </span>
            </p>
          </div>
        </div>

        {/* Full-width academic ledger strip (synced from Education & Home highlights) */}
        <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 border-y border-[#E3DACD] bg-[#F3EDE2]/60 px-4 sm:px-6 rounded-2xl divide-y lg:divide-y-0 lg:divide-x divide-[#E3DACD]">
          <div className="py-5 lg:pr-6 space-y-1">
            <p className="text-xs text-[#8A786B]">Degree Program</p>
            <p className="text-sm font-semibold text-[#2C1E16] truncate" title={education.degree}>
              {education.degree}
            </p>
          </div>
          <div className="py-5 lg:px-6 space-y-1">
            <p className="text-xs text-[#8A786B]">Institution</p>
            <p
              className="text-sm font-semibold text-[#2C1E16] truncate"
              title={education.collegeName}
            >
              {education.collegeName}
            </p>
          </div>
          <div className="py-5 lg:px-6 space-y-1">
            <p className="text-xs text-[#8A786B]">Academic Standing</p>
            <p className="text-sm font-semibold text-[#2C1E16] font-mono tabular-nums">
              {education.currentYear} · CGPA {education.currentCgpa}
            </p>
          </div>
          <div className="py-5 lg:pl-6 space-y-1">
            <p className="text-xs text-[#8A786B]">Availability</p>
            <p className="text-sm font-semibold text-[#8F6D36] truncate">
              {heroHighlightAvailability}
            </p>
          </div>
        </div>
      </section>

      {/* Featured Project Preview */}
      {featuredProject && (
        <section className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3DACD] pb-5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#8F6D36]">01. Featured Work</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#2C1E16]">
                Spotlight on{' '}
                <span className="font-editorial text-[#8F6D36]">{featuredProject.title}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('projects')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2C1E16] hover:text-[#8F6D36] transition-colors self-start sm:self-auto"
            >
              View All Projects
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7">
              {featuredProject.liveUrl ? (
                <a
                  href={featuredProject.liveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative block aspect-[16/10] rounded-2xl overflow-hidden border border-[#E3DACD] bg-[#FFFDF9] shadow-[0_14px_42px_rgba(44,30,22,0.07)]"
                >
                  <img
                    src={featuredProject.imageUrl}
                    alt={`${featuredProject.title} preview`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <span className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFFDF9]/95 text-xs font-medium text-[#2C1E16] border border-[#D6CABB] shadow-sm">
                    Open Live Website
                    <ExternalLink className="w-3.5 h-3.5" />
                  </span>
                </a>
              ) : (
                <div className="aspect-[16/10] rounded-2xl overflow-hidden border border-[#E3DACD] bg-[#FFFDF9] shadow-[0_14px_42px_rgba(44,30,22,0.07)]">
                  <img
                    src={featuredProject.imageUrl}
                    alt={`${featuredProject.title} preview`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-3">
                <p className="text-xs text-[#726155]">
                  <span className="text-[#8F6D36] font-medium">{featuredProject.status}</span>
                  <span aria-hidden="true"> · </span>
                  {featuredProject.technologies.join(' · ')}
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
                  {featuredProject.title}
                </h3>
                <p className="text-sm sm:text-base text-[#726155] leading-relaxed">
                  {featuredProject.shortDescription}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigateTo('projects')}
                  className="px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors"
                >
                  Inspect Project Details
                </button>
                {featuredProject.githubUrl && (
                  <a
                    href={featuredProject.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors"
                  >
                    <Github className="w-3.5 h-3.5" />
                    GitHub
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Owner-Only Edit Home Content Modal */}
      {editingHero && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Home Content"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSaveHero(e)}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                  Edit Home Content
                </h3>
                <p className="text-xs text-[#726155]">
                  Update hero text, photo, highlights, links, and button destinations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHero(false)}
                aria-label="Close editor"
                className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3.5 py-2.5 text-xs text-[#8E3B2E]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Main Heading / Name</label>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Professional Title</label>
                <input
                  type="text"
                  required
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Hero Headline</label>
                <input
                  type="text"
                  required
                  value={draft.headline}
                  onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Location</label>
                <input
                  type="text"
                  required
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">
                Introduction / Description
              </label>
              <textarea
                rows={3}
                required
                value={draft.intro}
                onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            {/* Highlights & Statistics Labels */}
            <div className="grid sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Photo Cohort Caption
                </label>
                <input
                  type="text"
                  value={draft.heroCohortLabel || ''}
                  onChange={(e) => setDraft({ ...draft, heroCohortLabel: e.target.value })}
                  placeholder="Class of 2029"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Availability Highlight
                </label>
                <input
                  type="text"
                  value={draft.heroHighlightAvailability || ''}
                  onChange={(e) =>
                    setDraft({ ...draft, heroHighlightAvailability: e.target.value })
                  }
                  placeholder="Internships & Freelance"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            {/* Button Labels & Destinations */}
            <div className="rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/50 p-4 space-y-3">
              <p className="text-xs font-medium text-[#2C1E16]">Hero Action Buttons</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#726155]">
                    Primary Button Label
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.primaryCtaLabel || ''}
                    onChange={(e) => setDraft({ ...draft, primaryCtaLabel: e.target.value })}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2C1E16]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#726155]">
                    Primary Button Destination
                  </label>
                  <select
                    value={draft.primaryCtaTarget || 'projects'}
                    onChange={(e) =>
                      setDraft({ ...draft, primaryCtaTarget: e.target.value as PageId })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2C1E16]"
                  >
                    {PAGE_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#726155]">
                    Secondary Button Label
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.secondaryCtaLabel || ''}
                    onChange={(e) => setDraft({ ...draft, secondaryCtaLabel: e.target.value })}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2C1E16]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#726155]">
                    Secondary Button Destination
                  </label>
                  <select
                    value={draft.secondaryCtaTarget || 'resume-download'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        secondaryCtaTarget: e.target.value as HomeSecondaryTarget,
                      })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2C1E16]"
                  >
                    {SECONDARY_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Social Media Links */}
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">GitHub URL</label>
                <input
                  type="url"
                  value={draft.githubUrl}
                  onChange={(e) => setDraft({ ...draft, githubUrl: e.target.value })}
                  placeholder="https://github.com/..."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">LinkedIn URL</label>
                <input
                  type="url"
                  value={draft.linkedinUrl}
                  onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Email Address</label>
                <input
                  type="email"
                  required
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                />
              </div>
            </div>

            {/* Profile Photo */}
            <div className="space-y-3 rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#2C1E16]">Profile Photo</p>
                {(draft.avatarUrl || profilePhoto.url) && (
                  <img
                    src={draft.avatarUrl || profilePhoto.url || ''}
                    alt="Portrait preview"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-[#D6CABB]"
                  />
                )}
              </div>
              <FileAttachmentControl
                folder="profile"
                accept="image/*"
                fileUrl={draft.avatarUrl}
                fileName={profilePhoto.fileName || (profilePhoto.url ? 'Profile Photo' : '')}
                urlLabel="Profile Image URL"
                onUploadFile={async (file) => {
                  await uploadProfilePhoto(file);
                  return { url: '', fileName: file.name };
                }}
                onChange={(url) => setDraft((prev) => ({ ...prev, avatarUrl: url }))}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditingHero(false)}
                className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
