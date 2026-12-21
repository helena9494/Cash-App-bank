import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  History,
  Home,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  QrCode,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Snowflake,
  Unlock,
  User as UserIcon,
} from 'lucide-react';
import type {
  DirectoryEntry,
  NotificationItem,
  TransactionRecord,
  TransactionStatus,
  UserTab,
  UserWallet,
} from '../types/pocketpay';
import {
  formatCurrency,
  formatCurrencyWholeAndCents,
  formatRelativeTime,
  formatShortDate,
  formatTimestamp,
  getFriendlyError,
  MAX_NOTE_LENGTH,
  parseDollarInputToCents,
} from '../lib/format';
import {
  lookupRecipient,
  markAllNotificationsRead,
  markNotificationRead,
  recordFailedTransferAttempt,
  sendMoney,
  updateProfileSettings,
  userVerifyCodeAndUnlock,
} from '../lib/pocketpayService';
import { BrandMark } from './BrandMark';
import {
  CashMoveModal,
  ReceiveModal,
  TransactionDetailModal,
  WalletQrPattern,
} from './WalletModals';

interface UserDashboardProps {
  wallet: UserWallet;
  transactions: TransactionRecord[];
  notifications: NotificationItem[];
  contacts: DirectoryEntry[];
  isAdmin: boolean;
  onSwitchToAdmin: () => void;
  onSignOut: () => void;
  onToast: (message: string) => void;
}

const NAV_ITEMS: { id: UserTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Wallet', icon: Home },
  { id: 'send', label: 'Send', icon: Send },
  { id: 'activity', label: 'Activity', icon: History },
  { id: 'notifications', label: 'Alerts', icon: Bell },
  { id: 'settings', label: 'Profile', icon: Settings },
];

export const UserDashboard: React.FC<UserDashboardProps> = ({
  wallet,
  transactions,
  notifications,
  contacts,
  isAdmin,
  onSwitchToAdmin,
  onSignOut,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<UserTab>('overview');
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [cashModal, setCashModal] = useState<'deposit' | 'withdraw' | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Send Money state
  const [recipientQuery, setRecipientQuery] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<DirectoryEntry | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState('50.00');
  const [noteInput, setNoteInput] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Activity filter state
  const [txFilter, setTxFilter] = useState<'all' | TransactionStatus>('all');
  const [txSearch, setTxSearch] = useState('');

  // Notifications filter state
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');

  // Settings form state
  const [displayNameDraft, setDisplayNameDraft] = useState(wallet.displayName);
  const [notifyReceiveDraft, setNotifyReceiveDraft] = useState(wallet.notifyOnReceive);
  const [notifySecurityDraft, setNotifySecurityDraft] = useState(wallet.notifyOnSecurity);
  const [twoFactorDraft, setTwoFactorDraft] = useState(wallet.twoFactorEnabled);
  const [savingSettings, setSavingSettings] = useState(false);

  // Unlock funds with admin-generated 6-digit code
  const [unlockCodeInput, setUnlockCodeInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  React.useEffect(() => {
    setDisplayNameDraft(wallet.displayName);
    setNotifyReceiveDraft(wallet.notifyOnReceive);
    setNotifySecurityDraft(wallet.notifyOnSecurity);
    setTwoFactorDraft(wallet.twoFactorEnabled);
  }, [wallet.displayName, wallet.notifyOnReceive, wallet.notifyOnSecurity, wallet.twoFactorEnabled]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const isFrozen = wallet.status === 'frozen';
  const availParts = formatCurrencyWholeAndCents(wallet.availableBalanceCents);
  const totalCents = wallet.availableBalanceCents + wallet.frozenBalanceCents;

  // Build cash-flow series for Recharts
  const chartData = useMemo(() => {
    const completed = [...transactions]
      .filter((t) => t.status === 'completed')
      .reverse();

    if (completed.length === 0) {
      return [
        { label: 'Start', balance: Number((wallet.availableBalanceCents / 100).toFixed(2)) },
        { label: 'Today', balance: Number((totalCents / 100).toFixed(2)) },
      ];
    }

    let running = totalCents;
    const points: { label: string; balance: number }[] = [];
    for (let i = completed.length - 1; i >= 0; i -= 1) {
      const tx = completed[i];
      points.push({
        label: formatShortDate(tx.createdAt),
        balance: Number((Math.max(0, running) / 100).toFixed(2)),
      });
      const isIncoming = tx.type === 'deposit' || (tx.recipientUid === wallet.uid && tx.senderUid !== wallet.uid);
      running = isIncoming ? running - tx.amountCents : running + tx.amountCents;
    }
    points.push({
      label: 'Opening',
      balance: Number((Math.max(0, running) / 100).toFixed(2)),
    });
    return points.reverse();
  }, [transactions, totalCents, wallet.availableBalanceCents, wallet.uid]);

  const filteredTxs = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txFilter !== 'all' && tx.status !== txFilter) return false;
      if (!q) return true;
      return (
        tx.note.toLowerCase().includes(q) ||
        tx.senderDisplayName.toLowerCase().includes(q) ||
        tx.senderUsername.toLowerCase().includes(q) ||
        tx.recipientDisplayName.toLowerCase().includes(q) ||
        tx.recipientUsername.toLowerCase().includes(q) ||
        tx.txId.toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, txSearch]);

  const filteredNotifs = useMemo(
    () => (notifFilter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [notifications, notifFilter],
  );

  const handleCopyWalletId = async () => {
    try {
      await navigator.clipboard.writeText(wallet.walletId);
      setCopiedId(true);
      onToast('Wallet ID copied to clipboard');
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLookupError(null);
    setSendError(null);
    if (!recipientQuery.trim()) {
      setLookupError('Enter a $username or Wallet ID (PP-XXXX-XXXX).');
      return;
    }
    setLookupBusy(true);
    try {
      const found = await lookupRecipient(recipientQuery);
      if (!found) {
        setSelectedRecipient(null);
        setLookupError('No Cash App wallet matched that username or Wallet ID.');
      } else if (found.uid === wallet.uid) {
        setSelectedRecipient(null);
        setLookupError('That is your own wallet. Choose another recipient.');
      } else {
        setSelectedRecipient(found);
      }
    } catch (err) {
      setLookupError(getFriendlyError(err));
    } finally {
      setLookupBusy(false);
    }
  };

  const handleReviewSend = (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);
    if (!selectedRecipient) {
      setSendError('Select or look up a recipient first.');
      return;
    }
    const cents = parseDollarInputToCents(amountInput);
    if (!cents) {
      setSendError('Enter a valid amount greater than $0.00.');
      return;
    }
    if (isFrozen) {
      setSendError('Your wallet is frozen. Outgoing transfers are paused.');
      void recordFailedTransferAttempt({
        sender: wallet,
        recipientLabel: `$${selectedRecipient.username}`,
        recipientWalletId: selectedRecipient.walletId,
        amountCents: cents,
        note: noteInput,
        reason: 'Wallet is currently frozen',
      });
      return;
    }
    if (cents > wallet.availableBalanceCents) {
      setSendError('Insufficient available balance for this transfer.');
      void recordFailedTransferAttempt({
        sender: wallet,
        recipientLabel: `$${selectedRecipient.username}`,
        recipientWalletId: selectedRecipient.walletId,
        amountCents: cents,
        note: noteInput,
        reason: 'Insufficient available balance',
      });
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmSend = async () => {
    if (!selectedRecipient) return;
    const cents = parseDollarInputToCents(amountInput);
    if (!cents) return;
    setSending(true);
    setSendError(null);
    try {
      const result = await sendMoney({
        sender: wallet,
        recipient: selectedRecipient,
        amountCents: cents,
        note: noteInput,
      });
      setConfirmStep(false);
      setNoteInput('');
      setAmountInput('50.00');
      onToast(
        result.status === 'pending'
          ? `Pending transfer of ${formatCurrency(cents)} to $${selectedRecipient.username}`
          : `Sent ${formatCurrency(cents)} to $${selectedRecipient.username}`,
      );
      setSelectedRecipient(null);
      setRecipientQuery('');
      setActiveTab('activity');
    } catch (err) {
      setSendError(getFriendlyError(err));
      setConfirmStep(false);
    } finally {
      setSending(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateProfileSettings({
        uid: wallet.uid,
        walletId: wallet.walletId,
        displayName: displayNameDraft,
        notifyOnReceive: notifyReceiveDraft,
        notifyOnSecurity: notifySecurityDraft,
        twoFactorEnabled: twoFactorDraft,
      });
      onToast('Profile preferences saved');
    } catch (err) {
      onToast(getFriendlyError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUnlockFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const cleaned = unlockCodeInput.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setUnlockError('Enter the 6-digit authorization code issued by your administrator.');
      return;
    }
    setUnlocking(true);
    try {
      const restoredCents = await userVerifyCodeAndUnlock({
        user: wallet,
        userEmail: wallet.email,
        codeInput: cleaned,
      });
      setUnlockCodeInput('');
      onToast(`Unlocked ${formatCurrency(restoredCents)} — your funds are now available`);
    } catch (err) {
      setUnlockError(getFriendlyError(err));
    } finally {
      setUnlocking(false);
    }
  };

  const renderTxRow = (tx: TransactionRecord) => {
    const isIncoming =
      tx.type === 'deposit' || (tx.recipientUid === wallet.uid && tx.senderUid !== wallet.uid);
    const counterpartName =
      tx.type === 'deposit'
        ? tx.senderDisplayName || 'Verified Deposit'
        : tx.type === 'withdrawal'
          ? tx.recipientDisplayName || 'Withdrawal Request'
          : isIncoming
            ? tx.senderDisplayName
            : tx.recipientDisplayName;
    const counterpartHandle =
      tx.type === 'deposit'
        ? tx.senderWalletId || 'TREASURY'
        : tx.type === 'withdrawal'
          ? tx.recipientWalletId || 'EXTERNAL-ACH'
          : isIncoming
            ? `$${tx.senderUsername}`
            : `$${tx.recipientUsername}`;
    const signed = isIncoming ? tx.amountCents : -tx.amountCents;

    return (
      <button
        key={tx.txId}
        type="button"
        onClick={() => setSelectedTx(tx)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F6F8F7] transition-colors text-left"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              tx.status === 'failed'
                ? 'bg-[#B42318]/[0.08] text-[#B42318]'
                : tx.status === 'pending'
                  ? 'bg-[#B45309]/[0.1] text-[#B45309]'
                  : isIncoming
                    ? 'bg-[#0B4D2B]/[0.1] text-[#0B4D2B]'
                    : 'bg-[#0B0F0D]/[0.06] text-[#0A120E]'
            }`}
          >
            {isIncoming ? (
              <ArrowDownLeft className="w-4 h-4" />
            ) : (
              <ArrowUpRight className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0A120E] truncate">{counterpartName}</p>
            <p className="text-xs text-[#6C7A72] truncate">
              <span className="font-mono">{counterpartHandle}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{tx.note}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{formatRelativeTime(tx.createdAt)}</span>
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p
            className={`text-sm font-bold font-mono tabular-nums ${
              tx.status === 'failed'
                ? 'text-[#6C7A72] line-through'
                : isIncoming
                  ? 'text-[#0B4D2B]'
                  : 'text-[#0A120E]'
            }`}
          >
            {formatCurrency(signed, { signed: true })}
          </p>
          <p
            className={`text-xs font-medium capitalize ${
              tx.status === 'failed'
                ? 'text-[#B42318]'
                : tx.status === 'pending'
                  ? 'text-[#B45309]'
                  : 'text-[#6C7A72]'
            }`}
          >
            {tx.status}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0A120E] pb-24 lg:pb-12">
      {/* Desktop & Mobile Top Navigation */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-10 bg-white/90 backdrop-blur-md border-b border-black/[0.08] flex items-center justify-between gap-6">
        <BrandMark tone="dark" />

        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary wallet navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0B4D2B]/[0.09] text-[#0B4D2B] font-semibold'
                    : 'text-[#435249] hover:text-[#0A120E] hover:bg-black/[0.03]'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-[#0B4D2B]">
                    ({unreadCount})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={onSwitchToAdmin}
              className="px-3.5 py-2 rounded-xl bg-[#0B0F0D] text-white text-xs font-semibold hover:bg-[#0B4D2B] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin console</span>
              <span className="sm:hidden">Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('send')}
            disabled={isFrozen}
            className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4D2B] text-white text-xs font-semibold hover:bg-[#083B21] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Send money
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#435249] hover:bg-[#EFF3F1] hover:text-[#0A120E] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 lg:pt-8">
        {/* Frozen Wallet Alert + Unlock Code Column */}
        {isFrozen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="mb-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            <div className="lg:col-span-7 rounded-2xl bg-[#B42318] text-white p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Snowflake className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold tracking-tight">Wallet status: Frozen</h2>
                  <p className="text-sm text-white/90 mt-0.5 leading-relaxed">
                    Outgoing transfers and withdrawals are paused. Reason: {wallet.freezeReason || 'Administrative review'}. Frozen balance:{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCurrency(wallet.frozenBalanceCents)}
                    </span>
                    . Cash App never charges fees to unlock funds.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <div>
                  <button
                    type="button"
                    onClick={onSwitchToAdmin}
                    className="px-4 py-2 rounded-xl bg-white text-[#B42318] text-xs font-bold hover:bg-white/90 transition-colors whitespace-nowrap"
                  >
                    Open admin unlock center
                  </button>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleUnlockFunds(e)}
              className="lg:col-span-5 rounded-2xl bg-white border border-black/[0.09] p-5 sm:p-6 flex flex-col justify-between gap-3 shadow-sm"
            >
              <div>
                <div className="flex items-center gap-2 text-[#0B4D2B] mb-1">
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <h3 className="text-sm font-bold text-[#0A120E]">Unlock funds</h3>
                </div>
                <p className="text-xs text-[#6C7A72] leading-relaxed">
                  Enter the 6-digit code generated by your administrator to unlock{' '}
                  <span className="font-mono font-semibold text-[#0A120E] tabular-nums">
                    {formatCurrency(wallet.frozenBalanceCents)}
                  </span>
                  .
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="pp-user-unlock-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={unlockCodeInput}
                  onChange={(e) => {
                    setUnlockCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setUnlockError(null);
                  }}
                  placeholder="000000"
                  aria-label="6-digit unlock authorization code"
                  className="flex-1 h-11 px-3 rounded-xl bg-[#F6F8F7] border border-black/[0.12] text-center text-lg font-bold font-mono tracking-[0.26em] text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                />
                <button
                  type="submit"
                  disabled={unlocking || unlockCodeInput.length !== 6}
                  className="h-11 px-4 rounded-xl bg-[#0B4D2B] text-white text-xs font-semibold hover:bg-[#083B21] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {unlocking ? 'Unlocking…' : 'Unlock'}
                </button>
              </div>

              {unlockError && (
                <p className="text-xs font-medium text-[#B42318]">{unlockError}</p>
              )}
            </form>
          </motion.div>
        )}

        {/* Partial Reserve Hold Notice (Account Remains Active) */}
        {!isFrozen && wallet.frozenBalanceCents > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mb-6 rounded-2xl bg-[#FFFBEB] border border-[#B45309]/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#B45309]/10 text-[#B45309] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#0A120E]">
                  Reserve hold: <span className="font-mono tabular-nums text-[#B45309]">{formatCurrency(wallet.frozenBalanceCents)}</span>
                </h2>
                <p className="text-xs text-[#435249] mt-0.5 leading-relaxed">
                  Your remaining <span className="font-mono font-semibold text-[#0B4D2B] tabular-nums">{formatCurrency(wallet.availableBalanceCents)}</span> is active and ready to use. Reason: {wallet.freezeReason || 'Pending settlement review'}. No fees are ever charged to release held funds.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Primary Balance Hero Card */}
              <section className="lg:col-span-7 rounded-3xl bg-[#0B0F0D] text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden">
                <div
                  className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#0B4D2B]/50 blur-3xl"
                  aria-hidden="true"
                />
                <div className="relative z-10 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-white/70">
                      Available balance
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className={isFrozen ? 'text-red-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                        {isFrozen ? 'Frozen' : 'Active'}
                      </span>
                    </p>
                    <p className="mt-2 text-4xl sm:text-5xl font-extrabold font-mono tabular-nums tracking-tight">
                      ${availParts.whole}
                      <span className="text-2xl sm:text-3xl text-white/60">.{availParts.frac}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyWalletId()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-mono text-white/90 transition-colors whitespace-nowrap shrink-0"
                    title="Copy Wallet ID"
                  >
                    <span>{wallet.walletId}</span>
                    {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Frozen / Handle Breakdown */}
                <div className="relative z-10 mt-6 pt-5 border-t border-white/10 grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-white/60">Frozen balance</p>
                    <p className={`text-base font-bold font-mono tabular-nums mt-0.5 ${wallet.frozenBalanceCents > 0 ? 'text-amber-300' : 'text-white'}`}>
                      {formatCurrency(wallet.frozenBalanceCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-white/60">Total balance</p>
                    <p className="text-base font-bold font-mono tabular-nums mt-0.5 text-white">
                      {formatCurrency(totalCents)}
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-xs text-white/60">Username</p>
                    <p className="text-base font-semibold font-mono mt-0.5 text-emerald-300 truncate">
                      ${wallet.username}
                    </p>
                  </div>
                </div>

                {/* Action Strip */}
                <div className="relative z-10 mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('send')}
                    className="min-h-[44px] rounded-xl bg-[#0E6B3B] hover:bg-[#128047] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiveOpen(true)}
                    className="min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Receive
                  </button>
                  <button
                    type="button"
                    onClick={() => setCashModal('deposit')}
                    className="min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add funds
                  </button>
                  <button
                    type="button"
                    onClick={() => setCashModal('withdraw')}
                    className="min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Cash out
                  </button>
                </div>
              </section>

              {/* Balance Trend Chart */}
              <section className="lg:col-span-5 bg-white border border-black/[0.08] rounded-3xl p-6 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-[#0A120E]">Balance history</h2>
                    <p className="text-xs text-[#6C7A72]">USD ledger balance</p>
                  </div>
                  <span className="text-xs font-mono text-[#0B4D2B] font-semibold tabular-nums">
                    {transactions.length} txns
                  </span>
                </div>
                <div className="flex-1 min-h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="ppBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0B4D2B" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="#0B4D2B" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(10,18,14,0.06)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#6C7A72', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: '#6C7A72', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `$${v}`}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [formatCurrency(Number(value) * 100), 'Balance']}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid rgba(10,18,14,0.1)',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="balance"
                        stroke="#0B4D2B"
                        strokeWidth={2.25}
                        fill="url(#ppBalanceGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>

            {/* Quick Contacts Strip */}
            {contacts.length > 0 && (
              <section className="bg-white border border-black/[0.08] rounded-3xl p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold text-[#0A120E]">Quick send</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('send')}
                    className="text-xs font-semibold text-[#0B4D2B] hover:underline"
                  >
                    Find anyone
                  </button>
                </div>
                <div className="flex items-center gap-3 overflow-x-auto pb-1">
                  {contacts.slice(0, 8).map((c) => (
                    <button
                      key={c.walletId}
                      type="button"
                      onClick={() => {
                        setSelectedRecipient(c);
                        setRecipientQuery(`$${c.username}`);
                        setActiveTab('send');
                      }}
                      className="flex flex-col items-center gap-1.5 min-w-[76px] p-2 rounded-2xl hover:bg-[#F6F8F7] transition-colors shrink-0"
                    >
                      <span
                        className="w-11 h-11 rounded-full text-white text-xs font-bold flex items-center justify-center"
                        style={{ backgroundColor: c.avatarColor || '#0B4D2B' }}
                      >
                        {c.initials}
                      </span>
                      <span className="text-xs font-medium text-[#0A120E] truncate max-w-[72px]">
                        {c.displayName.split(' ')[0]}
                      </span>
                      <span className="text-[11px] font-mono text-[#6C7A72] truncate max-w-[72px]">
                        ${c.username}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Recent Activity */}
            <section className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden">
              <div className="px-5 sm:px-6 py-4 border-b border-black/[0.07] flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#0A120E]">Recent activity</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('activity')}
                  className="text-xs font-semibold text-[#0B4D2B] hover:underline"
                >
                  View all
                </button>
              </div>
              {transactions.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-[#0A120E]">No transactions yet</p>
                  <p className="text-xs text-[#6C7A72] mt-1 mb-4">
                    Send funds to another registered Cash App user or share your Wallet ID to receive money.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('send')}
                    className="px-4 py-2 rounded-xl bg-[#0B4D2B] text-white text-xs font-semibold hover:bg-[#083B21] transition-colors"
                  >
                    Send first transfer
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06]">
                  {transactions.slice(0, 6).map(renderTxRow)}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {/* TAB 2: SEND & RECEIVE */}
        {activeTab === 'send' && (
          <motion.div
            key="send"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <section className="lg:col-span-7 bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-8">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h1 className="text-xl font-bold text-[#0A120E] tracking-tight">Send money</h1>
                  <p className="text-xs text-[#6C7A72] mt-0.5">
                    Available balance:{' '}
                    <span className="font-mono font-semibold text-[#0A120E] tabular-nums">
                      {formatCurrency(wallet.availableBalanceCents)}
                    </span>
                  </p>
                </div>
                {isFrozen && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42318]">
                    <Lock className="w-3.5 h-3.5" /> Frozen
                  </span>
                )}
              </div>

              {/* Lookup Recipient */}
              <form onSubmit={(e) => void handleLookup(e)} className="mb-5">
                <label htmlFor="pp-recipient" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                  Recipient $username or Wallet ID
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#6C7A72] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="pp-recipient"
                      type="text"
                      value={recipientQuery}
                      onChange={(e) => {
                        setRecipientQuery(e.target.value);
                        setLookupError(null);
                      }}
                      placeholder="$username or PP-0000-0000"
                      className="w-full h-11 pl-10 pr-3 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm font-mono text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={lookupBusy}
                    className="h-11 px-4 rounded-xl bg-[#0B0F0D] text-white text-xs font-semibold hover:bg-[#0B4D2B] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {lookupBusy ? 'Finding…' : 'Look up'}
                  </button>
                </div>
                {lookupError && (
                  <p className="text-xs text-[#B42318] mt-2 font-medium">{lookupError}</p>
                )}
              </form>

              {/* Selected Recipient Chip */}
              {selectedRecipient && (
                <div className="mb-5 p-4 rounded-2xl bg-[#0B4D2B]/[0.06] border border-[#0B4D2B]/15 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                      style={{ backgroundColor: selectedRecipient.avatarColor || '#0B4D2B' }}
                    >
                      {selectedRecipient.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0A120E] truncate">
                        {selectedRecipient.displayName}
                      </p>
                      <p className="text-xs font-mono text-[#0B4D2B]">
                        ${selectedRecipient.username} · {selectedRecipient.walletId}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRecipient(null)}
                    className="text-xs font-semibold text-[#435249] hover:text-[#0A120E]"
                  >
                    Change
                  </button>
                </div>
              )}

              {/* Directory suggestions */}
              {!selectedRecipient && contacts.length > 0 && (
                <div className="mb-6">
                  <p className="text-xs font-medium text-[#6C7A72] mb-2">Directory contacts</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {contacts.slice(0, 6).map((c) => (
                      <button
                        key={c.walletId}
                        type="button"
                        onClick={() => {
                          setSelectedRecipient(c);
                          setRecipientQuery(`$${c.username}`);
                          setLookupError(null);
                        }}
                        className="p-3 rounded-xl bg-[#F6F8F7] hover:bg-[#EFF3F1] transition-colors flex items-center gap-3 text-left"
                      >
                        <span
                          className="w-9 h-9 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: c.avatarColor || '#0B4D2B' }}
                        >
                          {c.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0A120E] truncate">{c.displayName}</p>
                          <p className="text-[11px] font-mono text-[#6C7A72] truncate">
                            ${c.username}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Transfer Form or Confirmation */}
              {!confirmStep ? (
                <form onSubmit={handleReviewSend} className="space-y-4">
                  <div>
                    <label htmlFor="pp-send-amount" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                      Amount (USD)
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-[#6C7A72]">
                        $
                      </span>
                      <input
                        id="pp-send-amount"
                        type="text"
                        inputMode="decimal"
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="w-full h-14 pl-10 pr-4 rounded-2xl bg-[#F6F8F7] border border-black/[0.1] text-2xl font-bold font-mono tabular-nums text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2.5">
                      {['25.00', '50.00', '100.00', '250.00'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmountInput(val)}
                          className={`h-9 rounded-xl text-xs font-semibold font-mono tabular-nums transition-colors ${
                            amountInput === val
                              ? 'bg-[#0B0F0D] text-white'
                              : 'bg-[#EFF3F1] text-[#0A120E] hover:bg-[#E1E8E4]'
                          }`}
                        >
                          ${val.replace('.00', '')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1.5">
                      <label htmlFor="pp-send-note" className="text-xs font-semibold text-[#0A120E]">
                        Note
                      </label>
                      <span className="text-xs text-[#6C7A72] font-mono tabular-nums">
                        {noteInput.length}/{MAX_NOTE_LENGTH}
                      </span>
                    </div>
                    <input
                      id="pp-send-note"
                      type="text"
                      maxLength={MAX_NOTE_LENGTH}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="What is this payment for?"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                    />
                  </div>

                  {sendError && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium">
                      {sendError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full h-12 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    Review transfer
                  </button>
                </form>
              ) : (
                <div className="space-y-4 pt-2 border-t border-black/[0.08]">
                  <p className="text-xs font-semibold text-[#0B4D2B]">Confirm transfer details</p>
                  <div className="p-5 rounded-2xl bg-[#F6F8F7] space-y-2.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[#6C7A72]">Recipient</span>
                      <span className="font-semibold text-[#0A120E]">
                        {selectedRecipient?.displayName} (${selectedRecipient?.username})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C7A72]">Amount</span>
                      <span className="font-bold font-mono tabular-nums text-[#0A120E]">
                        {formatCurrency(parseDollarInputToCents(amountInput) ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C7A72]">Settlement</span>
                      <span className="text-[#0A120E]">Instant ledger transfer</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6C7A72]">Note</span>
                      <span className="text-[#0A120E]">{noteInput || 'Cash App transfer'}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setConfirmStep(false)}
                      className="h-12 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4] transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmSend()}
                      disabled={sending}
                      className="h-12 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors disabled:opacity-60"
                    >
                      {sending ? 'Sending…' : 'Confirm & send'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Receive Card */}
            <section className="lg:col-span-5 bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-8 flex flex-col items-center text-center justify-center">
              <p className="text-xs font-semibold text-[#0B4D2B] mb-2">Receive money</p>
              <h2 className="text-lg font-bold text-[#0A120E] tracking-tight mb-5">
                Your Cash App code
              </h2>
              <WalletQrPattern seed={`${wallet.walletId}:${wallet.username}`} />
              <p className="mt-5 text-xl font-bold font-mono text-[#0B4D2B]">${wallet.username}</p>
              <p className="text-sm font-mono text-[#435249] mt-1">{wallet.walletId}</p>
              <button
                type="button"
                onClick={() => void handleCopyWalletId()}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#EFF3F1] hover:bg-[#E1E8E4] text-xs font-semibold text-[#0A120E] transition-colors"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-[#0B4D2B]" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Wallet ID
              </button>
            </section>
          </motion.div>
        )}

        {/* TAB 3: ACTIVITY */}
        {activeTab === 'activity' && (
          <motion.section
            key="activity"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden"
          >
            <div className="p-5 sm:p-6 border-b border-black/[0.07] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#0A120E] tracking-tight">Transaction history</h1>
                  <p className="text-xs text-[#6C7A72] mt-0.5 tabular-nums">
                    {filteredTxs.length} of {transactions.length} records
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#6C7A72] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Search note, user, or ID"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F6F8F7] border border-black/[0.09] text-xs text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#EFF3F1] rounded-xl w-fit overflow-x-auto max-w-full">
                {(['all', 'completed', 'pending', 'failed'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setTxFilter(status)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                      txFilter === status
                        ? 'bg-white text-[#0A120E] shadow-sm'
                        : 'text-[#435249] hover:text-[#0A120E]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredTxs.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-semibold text-[#0A120E]">No matching transactions</p>
                <p className="text-xs text-[#6C7A72] mt-1">
                  Try changing the status filter or clearing your search.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {filteredTxs.map(renderTxRow)}
              </div>
            )}
          </motion.section>
        )}

        {/* TAB 4: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <motion.section
            key="notifications"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden"
          >
            <div className="p-5 sm:p-6 border-b border-black/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-[#0A120E] tracking-tight">Notification center</h1>
                <p className="text-xs text-[#6C7A72] mt-0.5 tabular-nums">
                  {unreadCount} unread updates
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-[#EFF3F1] rounded-xl">
                  {(['all', 'unread'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setNotifFilter(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                        notifFilter === f
                          ? 'bg-white text-[#0A120E] shadow-sm'
                          : 'text-[#435249]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = notifications.filter((n) => !n.read).map((n) => n.notifId);
                      void markAllNotificationsRead(ids);
                      onToast('All notifications marked as read');
                    }}
                    className="text-xs font-semibold text-[#0B4D2B] hover:underline whitespace-nowrap"
                  >
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            {filteredNotifs.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-semibold text-[#0A120E]">You are all caught up</p>
                <p className="text-xs text-[#6C7A72] mt-1">
                  Transfer receipts and wallet security alerts will appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06]">
                {filteredNotifs.map((n) => (
                  <button
                    key={n.notifId}
                    type="button"
                    onClick={() => {
                      if (!n.read) void markNotificationRead(n.notifId);
                    }}
                    className={`w-full px-5 sm:px-6 py-4 text-left flex items-start justify-between gap-4 hover:bg-[#F6F8F7] transition-colors ${
                      !n.read ? 'bg-[#0B4D2B]/[0.03]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0A120E]">{n.title}</p>
                      <p className="text-xs text-[#435249] mt-0.5 leading-relaxed">{n.body}</p>
                      <p className="text-[11px] text-[#6C7A72] mt-1.5 capitalize">
                        {n.category}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatTimestamp(n.createdAt)}
                        {!n.read && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="text-[#0B4D2B] font-semibold">Unread</span>
                          </>
                        )}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </motion.section>
        )}

        {/* TAB 5: PROFILE & SETTINGS */}
        {activeTab === 'settings' && (
          <motion.div
            key="settings"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <section className="lg:col-span-5 bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-7">
              <div className="flex items-center gap-4 mb-6">
                <div className="w-14 h-14 rounded-2xl bg-[#0B4D2B] text-white flex items-center justify-center text-lg font-bold shrink-0">
                  <UserIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-[#0A120E] truncate">{wallet.displayName}</h1>
                  <p className="text-sm font-mono text-[#0B4D2B]">${wallet.username}</p>
                </div>
              </div>

              <dl className="space-y-3 text-sm border-t border-black/[0.07] pt-5">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#6C7A72]">Wallet ID</dt>
                  <dd className="font-mono font-semibold text-[#0A120E]">{wallet.walletId}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#6C7A72]">Email</dt>
                  <dd className="text-[#0A120E] truncate">{wallet.email}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#6C7A72]">Account status</dt>
                  <dd className={`font-semibold capitalize ${isFrozen ? 'text-[#B42318]' : 'text-[#0B4D2B]'}`}>
                    {wallet.status}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#6C7A72]">Role</dt>
                  <dd className="font-medium capitalize text-[#0A120E]">
                    {isAdmin ? 'Administrator' : wallet.role}
                  </dd>
                </div>
              </dl>

              <div className="mt-6 pt-5 border-t border-black/[0.07] flex flex-col gap-2.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onSwitchToAdmin}
                    className="w-full h-11 rounded-xl bg-[#0B0F0D] text-white text-sm font-semibold hover:bg-[#0B4D2B] transition-colors flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Switch to Admin Console
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full h-11 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4] transition-colors flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </section>

            <section className="lg:col-span-7 bg-white border border-black/[0.08] rounded-3xl p-6 sm:p-7">
              <h2 className="text-lg font-bold text-[#0A120E] tracking-tight mb-5">
                Account preferences
              </h2>
              <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-5">
                <div>
                  <label htmlFor="pp-set-name" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                    Display name
                  </label>
                  <input
                    id="pp-set-name"
                    type="text"
                    required
                    maxLength={60}
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
                    <div>
                      <p className="text-sm font-semibold text-[#0A120E]">Payment alerts</p>
                      <p className="text-xs text-[#6C7A72]">Receive notifications when funds arrive.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifyReceiveDraft}
                      onChange={(e) => setNotifyReceiveDraft(e.target.checked)}
                      className="w-4 h-4 accent-[#0B4D2B]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 py-2 cursor-pointer border-t border-black/[0.06]">
                    <div>
                      <p className="text-sm font-semibold text-[#0A120E]">Security notices</p>
                      <p className="text-xs text-[#6C7A72]">Get alerted on wallet freeze or unlock changes.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifySecurityDraft}
                      onChange={(e) => setNotifySecurityDraft(e.target.checked)}
                      className="w-4 h-4 accent-[#0B4D2B]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 py-2 cursor-pointer border-t border-black/[0.06]">
                    <div>
                      <p className="text-sm font-semibold text-[#0A120E]">Extra verification preference</p>
                      <p className="text-xs text-[#6C7A72]">Request additional verification checks on sensitive account changes.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={twoFactorDraft}
                      onChange={(e) => setTwoFactorDraft(e.target.checked)}
                      className="w-4 h-4 accent-[#0B4D2B]"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 h-11 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors disabled:opacity-60"
                >
                  {savingSettings ? 'Saving…' : 'Save preferences'}
                </button>
              </form>
            </section>
          </motion.div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile wallet navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-black/[0.09] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors relative ${
                  active ? 'text-[#0B4D2B]' : 'text-[#6C7A72]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.7]'}`} />
                <span className="text-[10px] font-semibold tracking-tight">{item.label}</span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="absolute top-1.5 right-3.5 text-[9px] font-mono font-bold text-[#0B4D2B]">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <ReceiveModal open={receiveOpen} onClose={() => setReceiveOpen(false)} wallet={wallet} />
      <CashMoveModal
        open={cashModal !== null}
        mode={cashModal ?? 'deposit'}
        onClose={() => setCashModal(null)}
        wallet={wallet}
        onSuccess={onToast}
      />
      <TransactionDetailModal
        tx={selectedTx}
        currentUid={wallet.uid}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
};
