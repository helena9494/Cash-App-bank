import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Lock, ShieldCheck, Wallet } from 'lucide-react';
import cardHeroImg from '../assets/images/pocketpay_card_hero_1797847353836.jpg';
import vaultBgImg from '../assets/images/pocketpay_vault_bg_1797847355027.jpg';
import { BrandMark } from './BrandMark';

interface AuthScreenProps {
  onSignIn: (intent: 'user' | 'admin') => Promise<void>;
  loading: boolean;
  error: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSignIn, loading, error }) => {
  const [intent, setIntent] = useState<'user' | 'admin'>('user');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [bgImgFailed, setBgImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0A120E] flex flex-col">
      <header className="h-16 px-6 lg:px-12 border-b border-black/[0.08] bg-white/85 backdrop-blur-sm flex items-center justify-between gap-8 sticky top-0 z-20">
        <BrandMark tone="dark" />
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#435249]">
          <a href="#features" className="hover:text-[#0A120E] transition-colors whitespace-nowrap shrink-0">
            Wallet
          </a>
          <a href="#transfers" className="hover:text-[#0A120E] transition-colors whitespace-nowrap shrink-0">
            Transfers
          </a>
          <a href="#controls" className="hover:text-[#0A120E] transition-colors whitespace-nowrap shrink-0">
            Security
          </a>
        </nav>
        <button
          type="button"
          onClick={() => void onSignIn(intent)}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {loading ? 'Connecting…' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 flex flex-col justify-center">
        <div className="w-full max-w-[1280px] mx-auto px-6 lg:px-12 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs font-semibold tracking-[0.08em] text-[#0B4D2B] uppercase mb-3">
                Digital banking &amp; payments
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.06] text-[#0A120E] text-balance mb-5">
                Move money cleanly, control every wallet.
              </h1>
              <p className="text-[16px] leading-[1.6] text-[#435249] max-w-[50ch] mb-8">
                Cash App brings peer-to-peer wallet transfers, real-time balance tracking, withdrawal approvals, and role-based administrative controls into one focused workspace.
              </p>

              <div className="w-full max-w-[440px] bg-white border border-black/[0.09] rounded-2xl p-6 shadow-[0_12px_32px_-20px_rgba(10,18,14,0.22)]">
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFF3F1] mb-5"
                  role="tablist"
                  aria-label="Account sign-in type"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={intent === 'user'}
                    onClick={() => setIntent('user')}
                    className={`min-h-[40px] rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                      intent === 'user'
                        ? 'bg-white text-[#0A120E] shadow-sm'
                        : 'text-[#435249] hover:text-[#0A120E]'
                    }`}
                  >
                    <Wallet className="w-4 h-4" />
                    Personal wallet
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={intent === 'admin'}
                    onClick={() => setIntent('admin')}
                    className={`min-h-[40px] rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                      intent === 'admin'
                        ? 'bg-white text-[#0A120E] shadow-sm'
                        : 'text-[#435249] hover:text-[#0A120E]'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Admin panel
                  </button>
                </div>

                <p className="text-sm text-[#435249] leading-relaxed mb-5">
                  {intent === 'user'
                    ? 'Sign in or register a Cash App account with Google. New accounts start at $0.00 with a unique $username and Wallet ID.'
                    : 'Restricted exclusively to marryni625@gmail.com. Record verified deposits, settle withdrawal requests, freeze or unlock wallets, and review audit logs.'}
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium leading-relaxed"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void onSignIn(intent)}
                  disabled={loading}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-[#0B0F0D] text-white text-sm font-semibold hover:bg-[#0B4D2B] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <span>
                    {loading
                      ? 'Opening sign-in…'
                      : intent === 'user'
                        ? 'Continue with Google'
                        : 'Admin sign in with Google'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="mt-4 pt-4 border-t border-black/[0.07] flex items-center justify-between text-xs text-[#6C7A72]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Role-based access enforced
                  </span>
                  <span>Live Firestore ledger</span>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative rounded-3xl overflow-hidden bg-[#0B0F0D] min-h-[340px] lg:min-h-[500px] flex flex-col justify-end"
            >
              {!heroImgFailed ? (
                <img
                  src={cardHeroImg}
                  alt="Cash App matte obsidian and dark forest green metal wallet card"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-[#0B4D2B] via-[#0B0F0D] to-[#040806]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

              <div className="relative z-10 p-7 sm:p-9 text-white">
                <p className="text-xs font-medium text-white/75 mb-2">
                  Instant P2P · Unique Wallet ID · Immutable Audit Trail
                </p>
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <div>
                    <p className="text-xs text-white/70 mb-1">Starting account balance</p>
                    <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight">
                      $0.00
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-white/70 mb-1">Wallet handle format</p>
                    <p className="text-sm font-mono text-white/95">PP-XXXX-XXXX</p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          <div
            id="features"
            className="mt-12 lg:mt-16 pt-10 border-t border-black/[0.08] grid grid-cols-1 md:grid-cols-3 gap-8"
          >
            <div id="transfers">
              <p className="text-xs font-semibold text-[#0B4D2B] mb-2">01. Instant transfers</p>
              <h2 className="text-lg font-bold text-[#0A120E] tracking-tight mb-1.5">
                Send by $username or ID
              </h2>
              <p className="text-sm text-[#435249] leading-relaxed">
                Look up registered accounts without exposing emails or balances, attach notes, and execute atomic ledger transfers.
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#0B4D2B] mb-2">02. Verified ledger</p>
              <h2 className="text-lg font-bold text-[#0A120E] tracking-tight mb-1.5">
                Available vs. frozen balances
              </h2>
              <p className="text-sm text-[#435249] leading-relaxed">
                Every account begins at $0.00. Only authorized deposits and peer transfers add funds, while withdrawals track settlement status.
              </p>
            </div>
            <div id="controls" className="relative">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#0B4D2B] mb-2">03. Wallet freeze &amp; unlock</p>
                  <h2 className="text-lg font-bold text-[#0A120E] tracking-tight mb-1.5">
                    Six-digit admin authorization
                  </h2>
                  <p className="text-sm text-[#435249] leading-relaxed">
                    Restrictions immediately block outgoing transfers in Firestore security rules until cleared by the authorized administrator.
                  </p>
                </div>
                {!bgImgFailed && (
                  <img
                    src={vaultBgImg}
                    alt="Architectural green glass layers"
                    referrerPolicy="no-referrer"
                    onError={() => setBgImgFailed(true)}
                    className="hidden xl:block w-14 h-20 rounded-xl object-cover shrink-0 border border-black/[0.08]"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="px-6 lg:px-12 py-5 border-t border-black/[0.07] bg-white">
        <div className="max-w-[1280px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#6C7A72]">
          <span>Cash App · Digital wallet &amp; ledger application</span>
          <span>External ACH/card settlement requires connecting a licensed banking provider</span>
        </div>
      </footer>
    </div>
  );
};
