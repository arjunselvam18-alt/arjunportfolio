import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { OwnerVerificationModal } from './components/OwnerVerificationModal';
import { PortfolioProvider, usePortfolio } from './context/PortfolioContext';
import { AboutPage } from './pages/AboutPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { CertificatesPage } from './pages/CertificatesPage';
import { ContactPage } from './pages/ContactPage';
import { EducationPage } from './pages/EducationPage';
import { HomePage } from './pages/HomePage';
import { LearningPage } from './pages/LearningPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ResumePage } from './pages/ResumePage';
import { SkillsPage } from './pages/SkillsPage';

const PortfolioShell: React.FC = () => {
  const { activeRoute, isAdmin, isEditVerified, toastMessage } = usePortfolio();

  const renderPage = () => {
    switch (activeRoute) {
      case 'admin-login':
        return <AdminLoginPage />;
      case 'admin-dashboard':
        return isAdmin && isEditVerified ? <AdminDashboardPage /> : <AdminLoginPage />;
      case 'home':
        return <HomePage />;
      case 'about':
        return <AboutPage />;
      case 'skills':
        return <SkillsPage />;
      case 'learning':
        return <LearningPage />;
      case 'projects':
        return <ProjectsPage />;
      case 'education':
        return <EducationPage />;
      case 'certificates':
        return <CertificatesPage />;
      case 'contact':
        return <ContactPage />;
      case 'resume':
        return <ResumePage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF8F3] text-[#2C1E16]">
      <Navbar />

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-8 pb-16">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer />
      <OwnerVerificationModal />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-full border border-[#B89352]/40 bg-[#2C1E16] px-5 py-3 text-xs font-medium text-[#FBF8F3] shadow-[0_10px_30px_rgba(44,30,22,0.18)]"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <PortfolioProvider>
        <PortfolioShell />
      </PortfolioProvider>
    </ErrorBoundary>
  );
}
