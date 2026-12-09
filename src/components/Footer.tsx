import React, { useState } from 'react';
import { Github, Inbox, Linkedin, Lock, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PageId } from '../types/portfolio';
import { AdminInboxModal } from './AdminInboxModal';

const FOOTER_PAGES: { id: PageId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Skills' },
  { id: 'learning', label: 'Learning' },
  { id: 'projects', label: 'Projects' },
  { id: 'education', label: 'Education' },
  { id: 'certificates', label: 'Certificates' },
  { id: 'contact', label: 'Contact' },
  { id: 'resume', label: 'Resume' },
];

export const Footer: React.FC = () => {
  const {
    profile,
    navigateTo,
    isAdmin,
    isEditVerified,
    editSessionRemainingMs,
    ownerEmail,
    hasRemoteProfile,
    adminAuthNotice,
    signOutAdmin,
    initializeDatabase,
    clearAdminNotice,
  } = usePortfolio();

  const remainingMinutes = Math.max(1, Math.ceil(editSessionRemainingMs / 60000));

  const [syncing, setSyncing] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await initializeDatabase();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <footer className="border-t border-[#E3DACD] bg-[#F3EDE2] mt-24">
      <div className="max-w-6xl mx-auto px-6 sm:px-8 py-14 space-y-10">
        {adminAuthNotice && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#C5A265] bg-[#FFFDF9] px-5 py-3.5 text-xs text-[#5A4A3F]">
            <span>{adminAuthNotice}</span>
            <div className="flex items-center gap-3 shrink-0">
              {ownerEmail && (
                <button
                  type="button"
                  onClick={() => void signOutAdmin()}
                  className="text-[#2C1E16] underline hover:opacity-75"
                >
                  Sign out
                </button>
              )}
              <button
                type="button"
                onClick={clearAdminNotice}
                className="text-[#726155] hover:text-[#2C1E16]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {isAdmin && isEditVerified && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-[#D6CABB] bg-[#FFFDF9] px-6 py-5 shadow-[0_4px_20px_rgba(44,30,22,0.04)]">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-[#B89352] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#2C1E16]">
                  Owner Mode Active · {remainingMinutes} min remaining
                </p>
                <p className="text-xs text-[#726155]">
                  Signed in as {ownerEmail}. Portfolio editing unlocks for 15 minutes per verification.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {!hasRemoteProfile && (
                <button
                  type="button"
                  onClick={() => void handleSync()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Seed Portfolio Defaults'}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateTo('admin-dashboard')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#8F6D36] bg-[#F3EDE2] text-[#2C1E16] hover:bg-[#EDE4D5] transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#8F6D36]" />
                Admin Dashboard
              </button>
              <button
                type="button"
                onClick={() => setInboxOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
              >
                <Inbox className="w-3.5 h-3.5" />
                Contact Inbox
              </button>
              <button
                type="button"
                onClick={() => void signOutAdmin()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-1.5">
            <p className="font-display text-lg font-semibold tracking-tight text-[#2C1E16]">
              {profile.name}
            </p>
            <p className="text-sm text-[#726155]">
              {profile.role} · <span className="font-editorial">{profile.location}</span>
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {FOOTER_PAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className="text-xs font-medium text-[#726155] hover:text-[#2C1E16] transition-colors whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href={profile.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub profile"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors"
            >
              <Github className="w-4 h-4" />
            </a>
            <a
              href={profile.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="LinkedIn profile"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors"
            >
              <Linkedin className="w-4 h-4" />
            </a>
            <a
              href={`mailto:${profile.email}`}
              aria-label="Send email"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors"
            >
              <Mail className="w-4 h-4" />
            </a>
          </div>
        </div>

        <div className="pt-8 border-t border-[#E3DACD] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#8A786B]">
          <p>© {new Date().getFullYear()} {profile.name}. All rights reserved.</p>
          {!isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('admin-login')}
              className="inline-flex items-center gap-1.5 text-[#726155] hover:text-[#2C1E16] transition-colors self-start sm:self-auto"
            >
              <Lock className="w-3.5 h-3.5" />
              Owner Login
            </button>
          )}
        </div>
      </div>

      {inboxOpen && <AdminInboxModal onClose={() => setInboxOpen(false)} />}
    </footer>
  );
};
