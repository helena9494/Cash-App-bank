import { useState } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import {
  depositLocalFunds,
  loadLocalState,
  markAllLocalNotifsRead,
  markLocalNotifRead,
  recordLocalFailedAttempt,
  resetLocalState,
  saveLocalState,
  sendLocalTransfer,
  updateLocalProfile,
  withdrawLocalFunds,
  type LocalAppState,
} from './lib/localWalletStore';
import type { DirectoryEntry } from './types/pocketpay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { UserDashboard } from './components/UserDashboard';

export default function App() {
  const [view, setView] = useState<'landing' | 'dashboard'>('landing');
  const [state, setState] = useState<LocalAppState>(() => loadLocalState());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  const commit = (updater: (prev: LocalAppState) => LocalAppState) => {
    setState((prev) => {
      const next = updater(prev);
      saveLocalState(next);
      return next;
    });
  };

  const handleDeposit = (params: { amountCents: number; sourceLabel: string; note?: string }) => {
    commit((prev) => depositLocalFunds(prev, params));
  };

  const handleWithdraw = (params: { amountCents: number; destination: string }) => {
    commit((prev) => withdrawLocalFunds(prev, params));
  };

  const handleSend = (params: { recipient: DirectoryEntry; amountCents: number; note: string }) => {
    commit((prev) => sendLocalTransfer(prev, params));
  };

  const handleFailedAttempt = (params: {
    recipientLabel: string;
    recipientWalletId: string;
    amountCents: number;
    note: string;
    reason: string;
  }) => {
    commit((prev) => recordLocalFailedAttempt(prev, params));
  };

  const handleUpdateSettings = (params: {
    displayName: string;
    notifyOnReceive: boolean;
    notifyOnSecurity: boolean;
    twoFactorEnabled: boolean;
  }) => {
    commit((prev) => updateLocalProfile(prev, params));
  };

  const handleMarkNotificationRead = (notifId: string) => {
    commit((prev) => markLocalNotifRead(prev, notifId));
  };

  const handleMarkAllRead = () => {
    commit((prev) => markAllLocalNotifsRead(prev));
  };

  const handleResetLocalWallet = () => {
    const fresh = resetLocalState();
    setState(fresh);
    showToast('Local wallet reset to $0.00');
  };

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div
          role="note"
          className="w-full px-4 py-1.5 bg-[#0B0F0D] text-white/90 border-b border-white/10 text-center text-[11px] font-medium leading-snug"
        >
          <span className="font-semibold text-emerald-300">Prototype / Simulated funds only</span>
          <span className="mx-1.5 text-white/40" aria-hidden="true">·</span>
          <span>No real money is involved, and no payment or fee is ever required to release held funds.</span>
        </div>

        {view === 'landing' ? (
          <AuthScreen
            onOpenDashboard={() => setView('dashboard')}
            currentBalanceCents={state.wallet.availableBalanceCents}
            walletId={state.wallet.walletId}
          />
        ) : (
          <UserDashboard
            wallet={state.wallet}
            transactions={state.transactions}
            notifications={state.notifications}
            contacts={state.contacts}
            onDeposit={handleDeposit}
            onWithdraw={handleWithdraw}
            onSend={handleSend}
            onFailedAttempt={handleFailedAttempt}
            onUpdateSettings={handleUpdateSettings}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllRead}
            onResetLocalWallet={handleResetLocalWallet}
            onExitToLanding={() => setView('landing')}
            onToast={showToast}
          />
        )}

        {/* Toast Notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18 }}
              role="status"
              className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-[#0B0F0D] text-white text-xs font-semibold shadow-xl flex items-center gap-2 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  );
}
