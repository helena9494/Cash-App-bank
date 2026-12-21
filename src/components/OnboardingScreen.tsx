import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import { BrandMark } from './BrandMark';
import { isUsernameAvailable, registerUserWallet } from '../lib/pocketpayService';
import { getFriendlyError, normalizeUsername, USERNAME_PATTERN } from '../lib/format';
import type { UserWallet } from '../types/pocketpay';

interface OnboardingScreenProps {
  user: User;
  onComplete: (wallet: UserWallet) => void;
  onSignOut: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  user,
  onComplete,
  onSignOut,
}) => {
  const defaultUsername = (user.email?.split('@')[0] ?? 'user')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .slice(0, 18);

  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [username, setUsername] = useState(
    defaultUsername.length >= 3 ? defaultUsername : `${defaultUsername}_pp`,
  );
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCheck = async (raw: string) => {
    const clean = normalizeUsername(raw);
    if (!USERNAME_PATTERN.test(clean)) {
      setAvailable(null);
      return;
    }
    setChecking(true);
    try {
      const ok = await isUsernameAvailable(clean);
      setAvailable(ok);
    } catch {
      setAvailable(null);
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = normalizeUsername(username);
    if (!USERNAME_PATTERN.test(clean)) {
      setError('Use 3–20 letters, numbers, or underscores for your username.');
      return;
    }
    setSubmitting(true);
    try {
      const wallet = await registerUserWallet({
        user,
        displayName,
        username: clean,
      });
      onComplete(wallet);
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col">
      <header className="h-16 px-6 lg:px-10 border-b border-black/[0.08] bg-white flex items-center justify-between">
        <BrandMark tone="dark" />
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#435249] hover:text-[#0A120E] transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[460px] bg-white border border-black/[0.09] rounded-3xl p-7 sm:p-9 shadow-[0_16px_40px_-24px_rgba(10,18,14,0.22)]"
        >
          <p className="text-xs font-semibold text-[#0B4D2B] mb-2">Wallet setup</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0A120E] mb-2">
            Claim your ClearLedger handle
          </h1>
          <p className="text-sm text-[#435249] leading-relaxed mb-6">
            Others can send you funds using your unique <span className="font-mono text-[#0A120E]">$username</span> or generated Wallet ID. New accounts start at <span className="font-semibold text-[#0A120E] tabular-nums">$0.00</span> until funded via transfer or verified deposit.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="pp-fullname" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                Full name
              </label>
              <input
                id="pp-fullname"
                type="text"
                required
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Jordan Avery"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] transition-colors outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="pp-username" className="text-xs font-semibold text-[#0A120E]">
                  Unique username
                </label>
                {checking && <span className="text-xs text-[#6C7A72]">Checking…</span>}
                {!checking && available === true && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4D2B]">
                    <Check className="w-3.5 h-3.5" /> Available
                  </span>
                )}
                {!checking && available === false && (
                  <span className="text-xs font-medium text-[#B42318]">Already taken</span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono font-semibold text-[#0B4D2B]">
                  $
                </span>
                <input
                  id="pp-username"
                  type="text"
                  required
                  maxLength={20}
                  value={username}
                  onChange={(e) => {
                    const next = e.target.value.replace(/^[@$]+/, '');
                    setUsername(next);
                    setAvailable(null);
                  }}
                  onBlur={() => void handleCheck(username)}
                  placeholder="jordan_a"
                  className="w-full h-11 pl-8 pr-20 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm font-mono text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] transition-colors outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCheck(username)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#0B4D2B] hover:bg-[#0B4D2B]/[0.08] transition-colors"
                >
                  Check
                </button>
              </div>
              <p className="text-xs text-[#6C7A72] mt-1.5">
                3–20 characters · Letters, numbers, and underscores only
              </p>
            </div>

            <div className="pt-1 text-xs text-[#6C7A72]">
              Signed in as <span className="text-[#0A120E] font-medium">{user.email}</span>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 mt-2 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? 'Creating wallet…' : 'Create ClearLedger wallet'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </motion.div>
      </main>
    </div>
  );
};
