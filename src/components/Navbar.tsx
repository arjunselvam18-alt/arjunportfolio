import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { AppRoute, PageId } from '../types/portfolio';

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Skills' },
  { id: 'learning', label: 'Learning' },
  { id: 'projects', label: 'Projects' },
  { id: 'education', label: 'Education' },
  { id: 'certificates', label: 'Certificates' },
  { id: 'contact', label: 'Contact' },
];

export const Navbar: React.FC = () => {
  const { activePage, activeRoute, navigateTo, profile, isAdmin } = usePortfolio();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (route: AppRoute) => {
    navigateTo(route);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E3DACD] bg-[#FBF8F3]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="font-display text-lg font-semibold tracking-tight text-[#2C1E16] hover:text-[#726155] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89352] rounded"
        >
          {profile.name}
        </button>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-5 xl:gap-6">
          {NAV_ITEMS.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89352] rounded ${
                  active ? 'text-[#2C1E16]' : 'text-[#726155] hover:text-[#2C1E16]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[1.5px] bg-[#B89352]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleSelect('admin-dashboard')}
              className={`hidden lg:inline-flex items-center justify-center px-4 py-2 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
                activeRoute === 'admin-dashboard'
                  ? 'border-[#8F6D36] bg-[#F3EDE2] text-[#2C1E16]'
                  : 'border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36]'
              }`}
            >
              Dashboard
            </button>
          )}

          <button
            type="button"
            onClick={() => handleSelect('resume')}
            className={`hidden lg:inline-flex items-center justify-center px-5 py-2 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89352] ${
              activePage === 'resume' && activeRoute === 'resume'
                ? 'bg-[#B89352] text-[#FFFDF9]'
                : 'bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20]'
            }`}
          >
            Resume
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#E3DACD] bg-[#FBF8F3] px-6 py-4 space-y-1"
        >
          {[
            ...NAV_ITEMS,
            { id: 'resume' as AppRoute, label: 'Resume' },
            ...(isAdmin ? [{ id: 'admin-dashboard' as AppRoute, label: 'Admin Dashboard' }] : []),
          ].map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-colors flex items-center justify-between ${
                  active
                    ? 'bg-[#2C1E16] text-[#FBF8F3]'
                    : 'text-[#5A4A3F] hover:bg-[#F3EDE2] hover:text-[#2C1E16]'
                }`}
              >
                <span>{item.label}</span>
                {active && <span className="font-editorial text-xs text-[#DFC48F]">Active</span>}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
};
