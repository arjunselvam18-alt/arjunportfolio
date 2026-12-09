import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  Code2,
  Compass,
  Edit3,
  GraduationCap,
  Laptop,
  Layers,
  MapPin,
  Save,
  Target,
  User,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PortfolioProfile } from '../types/portfolio';

function getSkillMonogram(name: string): string {
  const map: Record<string, string> = {
    Python: 'PY',
    C: 'C',
    Java: 'JV',
    HTML: 'H5',
    CSS: 'C3',
    JavaScript: 'JS',
    SQL: 'SQL',
  };
  return map[name] || name.slice(0, 2).toUpperCase();
}

function deriveGraduationDisplay(duration: string): string {
  const trimmed = duration.trim();
  if (!trimmed) return '2029';
  const match = trimmed.match(/(\d{4})\s*$/);
  return match ? match[1] : trimmed;
}

export const AboutPage: React.FC = () => {
  const {
    profile,
    profilePhoto,
    education,
    skills,
    projects,
    isEditVerified,
    requestOwnerAction,
    updateProfile,
    navigateTo,
    showToast,
  } = usePortfolio();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PortfolioProfile>(profile);
  const [interestsText, setInterestsText] = useState('');
  const [strengthsText, setStrengthsText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBroken, setPhotoBroken] = useState(false);

  useEffect(() => {
    setPhotoBroken(false);
  }, [profilePhoto.url]);

  const technicalSkills = skills.filter((s) => s.category === 'technical');
  const softSkills = skills.filter((s) => s.category === 'soft');
  const totalSkillsCount = technicalSkills.length + softSkills.length;
  const advancedSkills = technicalSkills.filter((s) => s.level === 'Advanced');
  const improvingSkills = technicalSkills.filter((s) => s.level !== 'Advanced');
  const graduationDisplay = deriveGraduationDisplay(education.duration);
  const collegeLocation = education.collegeLocation || 'Chennai, Tamil Nadu';

  const openEditor = () => {
    setDraft(profile);
    setInterestsText(profile.technicalInterests.join('\n'));
    setStrengthsText(profile.strengths.join('\n'));
    setFormError(null);
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!draft.bio.trim() || !draft.headline.trim() || !draft.role.trim()) {
      setFormError('Role, headline, and About Me bio are required.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        ...draft,
        technicalInterests: interestsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        strengths: strengthsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setEditing(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? 'Unable to save About changes. Please confirm you are signed in as Owner.'
          : 'Unable to save About changes.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-12 pt-8 sm:pt-12">
      {/* 1. Top Split Hero: About Me + Introduction + 4 Auto-Synced Highlight Boxes on Left, Profile Photo on Right */}
      <section className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8F6D36]">
                <User className="w-3.5 h-3.5 text-[#B89352]" />
                <span>Get to know me · {profile.location}</span>
              </div>

              <button
                type="button"
                onClick={() => requestOwnerAction(openEditor)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit About Details
              </button>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16] leading-[1.08]">
              About <span className="font-editorial text-[#8F6D36]">Me</span>
            </h1>

            <p className="font-display text-lg sm:text-xl font-medium text-[#4B382C] leading-snug max-w-2xl">
              {profile.role} — {profile.headline}
            </p>

            <div className="w-12 h-[2px] bg-[#B89352]" aria-hidden="true" />
          </div>

          <div className="space-y-3">
            <p className="text-[15px] sm:text-base text-[#4B382C] leading-[1.8] whitespace-pre-line max-w-2xl">
              {profile.bio}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#726155] pt-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#2C1E16]">
                <MapPin className="w-3.5 h-3.5 text-[#8F6D36]" />
                {profile.location}
              </span>
              <span aria-hidden="true">·</span>
              <span>{profile.availability}</span>
            </div>
          </div>

          {/* Four Auto-Synced Highlight Boxes below introduction (CGPA, Skills, Projects, Graduation) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-1">
            <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-4 shadow-[0_4px_18px_rgba(44,30,22,0.03)] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F3EDE2] border border-[#E3DACD] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4 text-[#8F6D36]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-lg font-bold text-[#2C1E16] font-mono tabular-nums leading-tight">
                  {education.currentCgpa}
                </p>
                <p className="text-xs text-[#726155] mt-0.5">CGPA</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-4 shadow-[0_4px_18px_rgba(44,30,22,0.03)] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F3EDE2] border border-[#E3DACD] flex items-center justify-center shrink-0">
                <Code2 className="w-4 h-4 text-[#8F6D36]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-lg font-bold text-[#2C1E16] font-mono tabular-nums leading-tight">
                  {totalSkillsCount}+
                </p>
                <p className="text-xs text-[#726155] mt-0.5">Skills</p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-4 shadow-[0_4px_18px_rgba(44,30,22,0.03)] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F3EDE2] border border-[#E3DACD] flex items-center justify-center shrink-0">
                <Laptop className="w-4 h-4 text-[#8F6D36]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-lg font-bold text-[#2C1E16] font-mono tabular-nums leading-tight">
                  {String(projects.length).padStart(2, '0')}
                </p>
                <p className="text-xs text-[#726155] mt-0.5">
                  {projects.length === 1 ? 'Project' : 'Projects'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-4 shadow-[0_4px_18px_rgba(44,30,22,0.03)] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F3EDE2] border border-[#E3DACD] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-[#8F6D36]" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-lg font-bold text-[#2C1E16] font-mono tabular-nums leading-tight">
                  {graduationDisplay}
                </p>
                <p className="text-xs text-[#726155] mt-0.5">Graduation</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Shared Profile Photograph */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl overflow-hidden border border-[#E3DACD] bg-[#F3EDE2] shadow-[0_16px_48px_rgba(44,30,22,0.08)] aspect-[4/5]">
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
          <p className="mt-3 text-xs text-[#726155] flex items-center justify-between">
            <span className="font-editorial text-sm text-[#5A4A3F]">{profile.name}</span>
            <span>{profile.location}</span>
          </p>
        </div>
      </section>

      {/* 2. Education Box (Left) & My Skills Box (Right) */}
      <section className="grid md:grid-cols-2 gap-6 items-stretch">
        {/* Education Box (Automatically synced from Education Page) */}
        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-7 flex flex-col justify-between gap-5 shadow-[0_4px_20px_rgba(44,30,22,0.03)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <GraduationCap className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-lg font-bold text-[#2C1E16]">Education</h2>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('education')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#8F6D36] hover:text-[#2C1E16] transition-colors whitespace-nowrap shrink-0"
            >
              View Details
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-[#8F6D36]" />
            </div>
            <div className="space-y-1.5 min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-[#2C1E16] leading-snug">
                {education.degree}
              </h3>
              <p className="text-xs sm:text-sm text-[#5A4A3F]">
                {education.collegeName} · {collegeLocation}
              </p>
              <p className="text-xs text-[#726155] font-mono tabular-nums pt-0.5">
                {education.duration} · {education.currentYear} · CGPA: {education.currentCgpa}
              </p>
              <p className="text-xs text-[#8A786B] font-mono tabular-nums">
                12th: {education.twelfthPercentage} · 10th: {education.tenthPercentage}
              </p>
            </div>
          </div>
        </div>

        {/* My Skills Box (Automatically synced from Skills Page) */}
        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-7 flex flex-col justify-between gap-5 shadow-[0_4px_20px_rgba(44,30,22,0.03)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-lg font-bold text-[#2C1E16]">My Skills</h2>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('skills')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#8F6D36] hover:text-[#2C1E16] transition-colors whitespace-nowrap shrink-0"
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-wrap gap-2.5">
              {technicalSkills.map((skill) => (
                <div
                  key={skill.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E3DACD] bg-[#FBF8F3] px-3 py-2"
                >
                  <span className="w-6 h-6 rounded-lg bg-[#F3EDE2] border border-[#E3DACD] flex items-center justify-center font-mono text-[10px] font-semibold text-[#8F6D36]">
                    {getSkillMonogram(skill.name)}
                  </span>
                  <span className="text-xs font-medium text-[#2C1E16] whitespace-nowrap">
                    {skill.name}
                  </span>
                </div>
              ))}
            </div>

            <p className="text-xs text-[#726155] leading-relaxed">
              Advanced: {advancedSkills.map((s) => s.name).join(', ') || 'None yet'} · In
              Progress: {improvingSkills.map((s) => `${s.name} (${s.level})`).join(', ') || 'None'}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Career Goals, Technical Interests & Personal Strengths */}
      <section className="grid md:grid-cols-3 gap-10 border-t border-[#E3DACD] pt-10">
        <div className="space-y-3.5">
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Career Goals</h2>
          </div>
          <p className="text-sm text-[#5A4A3F] leading-relaxed">{profile.careerGoals}</p>
        </div>

        <div className="space-y-3.5">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Technical Interests</h2>
          </div>
          <ul className="divide-y divide-[#E3DACD]">
            {profile.technicalInterests.map((interest) => (
              <li key={interest} className="text-sm text-[#4B382C] py-2.5">
                {interest}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-lg font-bold text-[#2C1E16]">Personal Strengths</h2>
          </div>
          <ul className="divide-y divide-[#E3DACD]">
            {profile.strengths.map((strength) => (
              <li key={strength} className="text-sm text-[#4B382C] py-2.5">
                {strength}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Bottom Contact CTA Box */}
      <section className="rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] px-6 py-7 sm:px-9 sm:py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#2C1E16]">
            Let&apos;s build something <span className="font-editorial text-[#8F6D36]">great</span>{' '}
            together!
          </h2>
          <p className="text-sm text-[#5A4A3F] leading-relaxed">{profile.availability}</p>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('contact')}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
          >
            Contact Me
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Owner-Only Edit About Details Modal */}
      {editing && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit About Details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                  Edit About Content
                </h3>
                <p className="text-xs text-[#726155]">
                  CGPA, Graduation, Education, Skills Count, and Projects Count sync automatically
                  from their respective pages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(false)}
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
                <label className="text-xs font-medium text-[#726155]">Professional Title</label>
                <input
                  type="text"
                  required
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value })}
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
              <label className="text-xs font-medium text-[#726155]">About Headline</label>
              <input
                type="text"
                required
                value={draft.headline}
                onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">About Me Bio</label>
              <textarea
                rows={4}
                required
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Career Goals</label>
              <textarea
                rows={3}
                value={draft.careerGoals}
                onChange={(e) => setDraft({ ...draft, careerGoals: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">
                Availability Statement
              </label>
              <input
                type="text"
                value={draft.availability}
                onChange={(e) => setDraft({ ...draft, availability: e.target.value })}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Technical Interests (one per line)
                </label>
                <textarea
                  rows={5}
                  value={interestsText}
                  onChange={(e) => setInterestsText(e.target.value)}
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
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
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditing(false)}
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
