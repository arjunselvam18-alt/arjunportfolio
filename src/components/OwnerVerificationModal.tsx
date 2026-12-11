import React, { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { OWNER_EMAIL } from '../lib/ownerAuth';

export const OwnerVerificationModal: React.FC = () => {
  const {
    authStatus,
    verificationModalOpen,
    closeVerificationModal,
    verifyOwnerPasscode,
    claimOwnerPassword,
  } = usePortfolio();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFirstRunClaim = authStatus.canClaimFirstRun;

  useEffect(() => {
    setPassword('');
    setConfirmPassword('');
    setSetupToken('');
    setShowPassword(false);
    setError(null);
    if (verificationModalOpen) {
      setVerifying(false);
    }
  }, [verificationModalOpen]);

  useEffect(() => {
    if (!verificationModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !verifying) {
        closeVerificationModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [verificationModalOpen, verifying, closeVerificationModal]);

  if (!verificationModalOpen) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    setError(null);

    if (isFirstRunClaim) {
      if (password.length < 8) {
        setError('Owner password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please confirm your owner password.');
        return;
      }
    }

    setVerifying(true);
    try {
      if (isFirstRunClaim) {
        await claimOwnerPassword(OWNER_EMAIL, password, setupToken || undefined);
      } else {
        await verifyOwnerPasscode(password);
      }
      setPassword('');
      setConfirmPassword('');
      setSetupToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect owner password');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-verification-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-7 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.20)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E3DACD] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EFE6D8] border border-[#DFD3C1] text-[#8F6D36] flex items-center justify-center shrink-0">
              {isFirstRunClaim ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2
                id="owner-verification-title"
                className="font-display text-lg font-semibold text-[#2C1E16]"
              >
                Owner Verification
              </h2>
              <p className="text-xs text-[#726155] mt-0.5 leading-relaxed">
                {isFirstRunClaim
                  ? 'Set your initial owner password to claim editing access for 15 minutes.'
                  : 'Enter your owner password to unlock editing for 15 minutes.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={verifying}
            onClick={closeVerificationModal}
            aria-label="Close Owner Verification"
            className="p-1.5 text-[#726155] hover:text-[#2C1E16] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#E6DDD0] bg-[#FBF8F3] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#5A4A3F]">
          <Lock className="w-3.5 h-3.5 text-[#8F6D36] shrink-0" />
          <span className="truncate">Authorized Owner: {OWNER_EMAIL}</span>
        </div>

        {isFirstRunClaim && (
          <div className="flex items-start gap-2 rounded-xl border border-[#C5A265]/60 bg-[#F3EDE2] px-3.5 py-2.5 text-xs text-[#5A4A3F] leading-relaxed">
            <AlertCircle className="w-4 h-4 text-[#8F6D36] shrink-0 mt-0.5" />
            <span>
              No server <span className="font-mono">OWNER_PASSWORD</span> environment variable is set
              yet. Create an owner password below (stored hashed on the server).
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3.5 py-2.5 text-xs text-[#8E3B2E]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="owner-verify-password" className="text-xs font-medium text-[#5A4A3F]">
              {isFirstRunClaim ? 'Create Owner Password' : 'Owner Password'}
            </label>
            <div className="relative">
              <input
                id="owner-verify-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={isFirstRunClaim ? 8 : undefined}
                autoFocus
                disabled={verifying}
                autoComplete={isFirstRunClaim ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={isFirstRunClaim ? 'Minimum 8 characters' : 'Enter owner password'}
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] pl-3.5 pr-11 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#8F6D36] disabled:opacity-60"
              />
              <button
                type="button"
                disabled={verifying}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#726155] hover:text-[#2C1E16] disabled:opacity-40"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isFirstRunClaim && (
            <div className="space-y-1.5">
              <label
                htmlFor="owner-verify-confirm-password"
                className="text-xs font-medium text-[#5A4A3F]"
              >
                Confirm Owner Password
              </label>
              <input
                id="owner-verify-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                disabled={verifying}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter owner password"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#8F6D36] disabled:opacity-60"
              />
            </div>
          )}

          {isFirstRunClaim && authStatus.claimTokenRequired && (
            <div className="space-y-1.5">
              <label
                htmlFor="owner-verify-setup-token"
                className="text-xs font-medium text-[#5A4A3F]"
              >
                Setup Authorization Token
              </label>
              <input
                id="owner-verify-setup-token"
                type="password"
                required
                disabled={verifying}
                value={setupToken}
                onChange={(e) => {
                  setSetupToken(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter server CLAIM_SETUP_TOKEN"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] focus:outline-none focus:border-[#8F6D36] disabled:opacity-60"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3DACD]">
          <button
            type="button"
            disabled={verifying}
            onClick={closeVerificationModal}
            className="px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] text-[#5A4A3F] hover:border-[#B89352] hover:text-[#2C1E16] disabled:opacity-40 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={verifying || !password || (isFirstRunClaim && !confirmPassword)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors"
          >
            {verifying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8B980]" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-[#D8B980]" />
            )}
            {verifying
              ? isFirstRunClaim
                ? 'Saving...'
                : 'Verifying...'
              : isFirstRunClaim
                ? 'Set Password & Verify'
                : 'Verify'}
          </button>
        </div>
      </form>
    </div>
  );
};
