import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { usePortfolio } from '../context/PortfolioContext';
import { OWNER_EMAIL } from '../lib/ownerAuth';

export const AdminLoginPage: React.FC = () => {
  const {
    authStatus,
    adminAuthNotice,
    signInOwner,
    claimOwnerPassword,
    navigateTo,
    clearAdminNotice,
  } = usePortfolio();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isFirstRunClaim = authStatus.canClaimFirstRun;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    clearAdminNotice();

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your owner email and password.');
      return;
    }

    setBusy(true);
    try {
      await signInOwner(email, password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Incorrect owner password');
    } finally {
      setBusy(false);
    }
  };

  const handleFirstRunClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    clearAdminNotice();

    const targetEmail = email.trim() || OWNER_EMAIL;
    if (password.length < 8) {
      setErrorMsg('Owner password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please confirm your owner password.');
      return;
    }

    setBusy(true);
    try {
      await claimOwnerPassword(targetEmail, password, setupToken || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save owner password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[78vh] flex items-center justify-center py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md space-y-6"
      >
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#726155] hover:text-[#2C1E16] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to Portfolio
        </button>

        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-8 space-y-6 shadow-[0_14px_40px_rgba(44,30,22,0.06)]">
          <div className="space-y-2 border-b border-[#E3DACD] pb-5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8F6D36]">
              <ShieldCheck className="w-4 h-4 text-[#B89352]" />
              <span>Owner Administration</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#2C1E16]">
              {isFirstRunClaim ? 'Set Initial Owner Password' : 'Owner Login'}
            </h1>
            <p className="text-xs text-[#726155] leading-relaxed">
              {isFirstRunClaim
                ? 'Configure an initial password for the authorized owner account to unlock portfolio management.'
                : 'Authorized portfolio owner access only. Credentials are verified securely on the server.'}
            </p>
          </div>

          {isFirstRunClaim && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#C5A265]/60 bg-[#F3EDE2] p-4 text-xs text-[#5A4A3F] leading-relaxed">
              <KeyRound className="w-4 h-4 text-[#8F6D36] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#2C1E16]">First-Run Owner Setup</p>
                <p>
                  No <span className="font-mono">OWNER_PASSWORD</span> environment variable is set
                  on the server. Set your password below (stored as a salted scrypt hash), or set{' '}
                  <span className="font-mono">OWNER_PASSWORD</span> in your deployment environment.
                </p>
              </div>
            </div>
          )}

          {(errorMsg || adminAuthNotice) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] p-3.5 text-xs text-[#8E3B2E] leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg || adminAuthNotice}</span>
            </div>
          )}

          {isFirstRunClaim ? (
            <form onSubmit={(e) => void handleFirstRunClaim(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="owner-claim-email">
                  Authorized Owner Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#8A786B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="owner-claim-email"
                    type="email"
                    required
                    autoComplete="email"
                    disabled={busy}
                    value={email || OWNER_EMAIL}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="owner-claim-pass">
                  New Owner Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8A786B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="owner-claim-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    disabled={busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] pl-10 pr-10 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#726155] hover:text-[#2C1E16]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  className="text-xs font-medium text-[#726155]"
                  htmlFor="owner-claim-confirm"
                >
                  Confirm Owner Password
                </label>
                <input
                  id="owner-claim-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  disabled={busy}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter owner password"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                />
              </div>

              {authStatus.claimTokenRequired && (
                <div className="space-y-1.5">
                  <label
                    className="text-xs font-medium text-[#726155]"
                    htmlFor="owner-claim-setup-token"
                  >
                    Setup Authorization Token
                  </label>
                  <input
                    id="owner-claim-setup-token"
                    type="password"
                    required
                    disabled={busy}
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    placeholder="Enter server CLAIM_SETUP_TOKEN"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                {busy ? 'Configuring Owner Access...' : 'Set Password & Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="owner-email">
                  Owner Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#8A786B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="owner-email"
                    type="email"
                    required
                    autoComplete="email"
                    disabled={busy}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="owner-password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8A786B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="owner-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    disabled={busy}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter owner password"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] pl-10 pr-10 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#2C1E16]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#726155] hover:text-[#2C1E16]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                {busy ? 'Verifying Owner Session...' : 'Sign In as Owner'}
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};
