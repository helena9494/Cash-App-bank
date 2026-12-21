import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Check,
  Copy,
  FileText,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  Trash2,
  Unlock,
  Users,
  Wallet,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AdminTab,
  AuditLog,
  TransactionRecord,
  TransactionStatus,
  UnlockCode,
  UserWallet,
} from '../types/pocketpay';
import {
  formatCurrency,
  formatShortDate,
  formatTimestamp,
  getFriendlyError,
  parseDollarInputToCents,
} from '../lib/format';
import {
  adminFreezeWallet,
  adminGenerateUnlockCode,
  adminRecordDeposit,
  adminReleaseHold,
  adminResetAllData,
  adminRevokeUnlockCode,
  adminSettleWithdrawal,
  adminVerifyCodeAndUnlock,
} from '../lib/pocketpayService';
import { BrandMark } from './BrandMark';
import { ModalShell, TransactionDetailModal } from './WalletModals';

interface AdminDashboardProps {
  adminUser: User;
  users: UserWallet[];
  transactions: TransactionRecord[];
  unlockCodes: UnlockCode[];
  auditLogs: AuditLog[];
  hasOwnWallet: boolean;
  onSwitchToUser: () => void;
  onSignOut: () => void;
  onToast: (message: string) => void;
}

const SIDEBAR_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'unlock', label: 'Freeze & unlock', icon: KeyRound },
  { id: 'logs', label: 'Audit logs', icon: FileText },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminUser,
  users,
  transactions,
  unlockCodes,
  auditLogs,
  hasOwnWallet,
  onSwitchToUser,
  onSignOut,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [addMoneyOpen, setAddMoneyOpen] = useState(false);
  const [depositTargetUid, setDepositTargetUid] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [depositTxName, setDepositTxName] = useState('');
  const [depositRef, setDepositRef] = useState('');
  const [depositCreditTarget, setDepositCreditTarget] = useState<'available' | 'frozen'>('available');
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositing, setDepositing] = useState(false);
  const [settlingTxId, setSettlingTxId] = useState<string | null>(null);

  // User management
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'frozen'>('all');
  const [freezeTarget, setFreezeTarget] = useState<UserWallet | null>(null);
  const [freezeReason, setFreezeReason] = useState('Administrative review');
  const [freezing, setFreezing] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState<UserWallet | null>(null);
  const [releasePercent, setReleasePercent] = useState('100');
  const [releaseNote, setReleaseNote] = useState('Review completed');
  const [releasing, setReleasing] = useState(false);

  // Full data reset
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Transactions
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);

  // Freeze & Unlock Center
  const [selectedFrozenUid, setSelectedFrozenUid] = useState<string>('');
  const [codeNote, setCodeNote] = useState('Verified identity review (prototype)');
  const [generatingCode, setGeneratingCode] = useState(false);
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const frozenUsers = useMemo(() => users.filter((u) => u.status === 'frozen'), [users]);
  const selectedFrozenUser = useMemo(
    () => frozenUsers.find((u) => u.uid === selectedFrozenUid) ?? frozenUsers[0] ?? null,
    [frozenUsers, selectedFrozenUid],
  );
  const depositTarget = useMemo(
    () => users.find((u) => u.uid === depositTargetUid) ?? users[0] ?? null,
    [users, depositTargetUid],
  );
  const parsedDepositCents = useMemo(() => parseDollarInputToCents(depositAmount), [depositAmount]);

  const totalVolumeCents = useMemo(
    () =>
      transactions
        .filter((t) => t.status === 'completed')
        .reduce((sum, t) => sum + t.amountCents, 0),
    [transactions],
  );

  const totalFrozenCents = useMemo(
    () => users.reduce((sum, u) => sum + u.frozenBalanceCents, 0),
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userStatusFilter !== 'all' && u.status !== userStatusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.walletId.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userStatusFilter]);

  const filteredTxs = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txStatusFilter !== 'all' && t.status !== txStatusFilter) return false;
      if (!q) return true;
      return (
        t.txId.toLowerCase().includes(q) ||
        t.senderUsername.toLowerCase().includes(q) ||
        t.senderDisplayName.toLowerCase().includes(q) ||
        t.recipientUsername.toLowerCase().includes(q) ||
        t.note.toLowerCase().includes(q)
      );
    });
  }, [transactions, txSearch, txStatusFilter]);

  const volumeChartData = useMemo(() => {
    const buckets = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.status !== 'completed') continue;
      const key = formatShortDate(tx.createdAt);
      buckets.set(key, (buckets.get(key) ?? 0) + tx.amountCents / 100);
    }
    if (buckets.size === 0) {
      return [
        { day: 'Completed', volume: 0 },
        { day: 'Pending', volume: 0 },
      ];
    }
    return Array.from(buckets.entries()).map(([day, volume]) => ({
      day,
      volume: Number(volume.toFixed(2)),
    }));
  }, [transactions]);

  const openAddMoneyModal = (user?: UserWallet) => {
    const nextUser = user ?? users[0] ?? null;
    setDepositTargetUid(nextUser?.uid ?? '');
    setDepositAmount('');
    setDepositTxName('');
    setDepositRef('');
    setDepositCreditTarget('available');
    setDepositError(null);
    setAddMoneyOpen(true);
  };

  const handleConfirmDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositError(null);
    if (!depositTarget) {
      setDepositError('Select a registered user wallet first.');
      return;
    }
    const cents = parseDollarInputToCents(depositAmount);
    if (!cents) {
      setDepositError('Enter a valid amount greater than $0.00 (up to 2 decimals).');
      return;
    }
    const cleanTxName = depositTxName.trim();
    if (!cleanTxName) {
      setDepositError('Enter a transaction name to display on the receipt.');
      return;
    }
    setDepositing(true);
    try {
      const targetBucket = depositTarget.status === 'frozen' ? depositCreditTarget : 'available';
      await adminRecordDeposit({
        adminUser,
        target: depositTarget,
        amountCents: cents,
        transactionName: cleanTxName,
        reference: depositRef,
        creditTarget: targetBucket,
      });
      onToast(
        `Added ${formatCurrency(cents)} (${cleanTxName}) to $${depositTarget.username}${targetBucket === 'frozen' ? ' (frozen balance)' : ''}`,
      );
      setAddMoneyOpen(false);
      setDepositAmount('');
      setDepositTxName('');
      setDepositRef('');
      setDepositCreditTarget('available');
    } catch (err) {
      const msg = getFriendlyError(err);
      setDepositError(msg);
      onToast(msg);
    } finally {
      setDepositing(false);
    }
  };

  const handleSettleWithdrawal = async (tx: TransactionRecord, outcome: 'completed' | 'failed') => {
    setSettlingTxId(tx.txId);
    try {
      await adminSettleWithdrawal({
        adminUser,
        txRecord: tx,
        outcome,
        reason: outcome === 'failed' ? 'Returned by administrator' : undefined,
      });
      onToast(
        outcome === 'completed'
          ? `Marked withdrawal ${tx.txId.slice(-6)} settled`
          : `Refunded withdrawal ${tx.txId.slice(-6)} to $${tx.senderUsername}`,
      );
    } catch (err) {
      onToast(getFriendlyError(err));
    } finally {
      setSettlingTxId(null);
    }
  };

  const parsedReleasePct = useMemo(() => {
    const val = Number(releasePercent);
    if (!Number.isFinite(val) || val <= 0 || val > 100) return null;
    return val;
  }, [releasePercent]);

  const handleConfirmFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTarget) return;
    setFreezing(true);
    try {
      await adminFreezeWallet({
        adminUser,
        target: freezeTarget,
        reason: freezeReason,
      });
      onToast(`Locked full balance for $${freezeTarget.username}`);
      setSelectedFrozenUid(freezeTarget.uid);
      setFreezeTarget(null);
    } catch (err) {
      onToast(getFriendlyError(err));
    } finally {
      setFreezing(false);
    }
  };

  const handleConfirmRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTarget) return;
    if (!parsedReleasePct) {
      onToast('Enter a release percentage between 1% and 100%.');
      return;
    }
    setReleasing(true);
    try {
      const result = await adminReleaseHold({
        adminUser,
        target: releaseTarget,
        percentage: parsedReleasePct,
        note: releaseNote,
      });
      onToast(
        `Released ${formatCurrency(result.releasedCents)} back to $${releaseTarget.username}`,
      );
      setReleaseTarget(null);
    } catch (err) {
      onToast(getFriendlyError(err));
    } finally {
      setReleasing(false);
    }
  };

  const handleConfirmResetAllData = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') {
      setResetError('Type RESET to confirm clearing all records.');
      return;
    }
    setResetting(true);
    try {
      const deletedCount = await adminResetAllData(adminUser);
      setResetModalOpen(false);
      setResetConfirmText('');
      setSelectedTx(null);
      setSelectedFrozenUid('');
      setDepositTargetUid('');
      onToast(
        deletedCount > 0
          ? `Reset complete — cleared ${deletedCount} record${deletedCount === 1 ? '' : 's'}`
          : 'All collections are already empty',
      );
    } catch (err) {
      const msg = getFriendlyError(err);
      setResetError(msg);
      onToast(msg);
    } finally {
      setResetting(false);
    }
  };

  const handleGenerateCode = async () => {
    if (!selectedFrozenUser) return;
    setGeneratingCode(true);
    setUnlockError(null);
    try {
      const created = await adminGenerateUnlockCode({
        adminUser,
        target: selectedFrozenUser,
        note: codeNote,
      });
      setVerifyCodeInput(created.code);
      onToast(`Generated temporary code ${created.code}`);
    } catch (err) {
      setUnlockError(getFriendlyError(err));
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleVerifyUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFrozenUser) return;
    setVerifyingCode(true);
    setUnlockError(null);
    try {
      await adminVerifyCodeAndUnlock({
        adminUser,
        target: selectedFrozenUser,
        codeInput: verifyCodeInput,
      });
      setVerifyCodeInput('');
      onToast(`Wallet unlocked for $${selectedFrozenUser.username}`);
    } catch (err) {
      setUnlockError(getFriendlyError(err));
    } finally {
      setVerifyingCode(false);
    }
  };

  const copyCode = async (code: string, id: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(id);
      setVerifyCodeInput(code);
      setTimeout(() => setCopiedCodeId(null), 1600);
    } catch {
      // Ignored
    }
  };

  const activeCodesForSelected = useMemo(
    () =>
      selectedFrozenUser
        ? unlockCodes.filter(
            (c) => c.targetUid === selectedFrozenUser.uid && c.status === 'active',
          )
        : [],
    [unlockCodes, selectedFrozenUser],
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0F0D] text-white">
      <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between">
        <BrandMark tone="light" size="sm" />
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-white/70 hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-4">
        <p className="px-2 text-[11px] font-medium text-white/50 mb-2">Administration</p>
        <nav className="space-y-1" aria-label="Admin sidebar navigation">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#0E6B3B] text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.id === 'unlock' && frozenUsers.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-white/90">
                    {frozenUsers.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto p-4 border-t border-white/10 space-y-2">
        <p className="px-2 text-xs text-white/55 truncate" title={adminUser.email ?? ''}>
          {adminUser.email}
        </p>
        <button
          type="button"
          onClick={onSwitchToUser}
          className="w-full min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors"
        >
          <Wallet className="w-3.5 h-3.5" />
          {hasOwnWallet ? 'My personal wallet' : 'Create personal wallet'}
        </button>
        <button
          type="button"
          onClick={() => {
            setResetConfirmText('');
            setResetError(null);
            setResetModalOpen(true);
            setMobileNavOpen(false);
          }}
          className="w-full min-h-[38px] px-3 rounded-xl text-xs font-medium text-red-300 hover:text-white hover:bg-[#B42318]/80 flex items-center justify-center gap-2 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Reset all data
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[40px] px-3 rounded-xl text-xs font-medium text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0A120E] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[260px] h-full relative z-10">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 bg-white border-b border-black/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-[#0A120E] hover:bg-[#EFF3F1]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#0A120E] truncate capitalize">
                {SIDEBAR_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Admin Console'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openAddMoneyModal()}
              className="h-9 px-3.5 rounded-xl bg-[#0B4D2B] text-white hover:bg-[#083B21] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add money
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#435249]">
              <ShieldCheck className="w-4 h-4 text-[#0B4D2B]" />
              marryni625@gmail.com
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <motion.div
              key="admin-overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                  <p className="text-xs font-medium text-[#6C7A72]">Total users</p>
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0A120E]">
                    {users.length}
                  </p>
                  <p className="text-xs text-[#6C7A72] mt-1">
                    {users.length - frozenUsers.length} active · {frozenUsers.length} frozen
                  </p>
                </div>

                <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                  <p className="text-xs font-medium text-[#6C7A72]">Settled volume</p>
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0B4D2B]">
                    {formatCurrency(totalVolumeCents, { compact: true })}
                  </p>
                  <p className="text-xs text-[#6C7A72] mt-1">Completed transfers &amp; deposits</p>
                </div>

                <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                  <p className="text-xs font-medium text-[#6C7A72]">Frozen balances</p>
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#B42318]">
                    {formatCurrency(totalFrozenCents, { compact: true })}
                  </p>
                  <p className="text-xs text-[#6C7A72] mt-1">
                    {frozenUsers.length} wallet{frozenUsers.length === 1 ? '' : 's'} restricted
                  </p>
                </div>

                <div className="bg-white border border-black/[0.08] rounded-2xl p-5">
                  <p className="text-xs font-medium text-[#6C7A72]">Transactions</p>
                  <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0A120E]">
                    {transactions.length}
                  </p>
                  <p className="text-xs text-[#6C7A72] mt-1">
                    {transactions.filter((t) => t.status === 'pending').length} pending ·{' '}
                    {transactions.filter((t) => t.status === 'failed').length} failed
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 bg-white border border-black/[0.08] rounded-3xl p-6">
                  <div className="mb-4">
                    <h2 className="text-sm font-bold text-[#0A120E]">Transaction volume</h2>
                    <p className="text-xs text-[#6C7A72]">Completed USD ledger flow</p>
                  </div>
                  <div className="h-[240px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={volumeChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(10,18,14,0.06)" vertical={false} />
                        <XAxis
                          dataKey="day"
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
                          formatter={(v: unknown) => [formatCurrency(Number(v) * 100), 'Volume']}
                          contentStyle={{
                            borderRadius: '12px',
                            border: '1px solid rgba(10,18,14,0.1)',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="volume" fill="#0B4D2B" radius={[8, 8, 0, 0]} maxBarSize={52} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-5 bg-white border border-black/[0.08] rounded-3xl overflow-hidden flex flex-col">
                  <div className="px-6 py-4 border-b border-black/[0.07] flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[#0A120E]">Recent admin activity</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('logs')}
                      className="text-xs font-semibold text-[#0B4D2B] hover:underline"
                    >
                      All logs
                    </button>
                  </div>
                  {auditLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#6C7A72]">
                      Administrative actions will appear here automatically.
                    </div>
                  ) : (
                    <div className="divide-y divide-black/[0.06] flex-1">
                      {auditLogs.slice(0, 5).map((log) => (
                        <div key={log.logId} className="px-6 py-3.5">
                          <p className="text-xs font-semibold text-[#0A120E] capitalize">
                            {log.action.replace(/_/g, ' ')}
                            <span className="mx-1.5 font-normal text-[#6C7A72]">·</span>
                            <span className="font-mono text-[#0B4D2B]">{log.targetWalletId}</span>
                          </p>
                          <p className="text-xs text-[#435249] mt-0.5 line-clamp-2">{log.details}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </motion.div>
          )}

          {/* USERS MANAGEMENT */}
          {activeTab === 'users' && (
            <motion.section
              key="admin-users"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-black/[0.07] flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#0A120E] tracking-tight">User wallets</h2>
                  <p className="text-xs text-[#6C7A72] mt-0.5">
                    Search by name, username, email, or Wallet ID.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#6C7A72] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users…"
                      className="h-10 w-56 pl-9 pr-3 rounded-xl bg-[#F6F8F7] border border-black/[0.09] text-xs text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFF3F1]">
                    {(['all', 'active', 'frozen'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setUserStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                          userStatusFilter === st
                            ? 'bg-white text-[#0A120E] shadow-sm'
                            : 'text-[#435249]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.07] text-[11px] font-semibold text-[#6C7A72]">
                      <th className="py-3 px-6">User</th>
                      <th className="py-3 px-4">Wallet ID</th>
                      <th className="py-3 px-4 text-right">Available</th>
                      <th className="py-3 px-4 text-right">Frozen</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] text-sm">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 px-6 text-center text-xs text-[#6C7A72]">
                          No registered wallets match your filter. Real users appear here as soon as they create a ClearLedger account.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-[#F6F8F7] transition-colors">
                          <td className="py-3.5 px-6">
                            <p className="font-semibold text-[#0A120E]">{u.displayName}</p>
                            <p className="text-xs text-[#6C7A72]">
                              <span className="font-mono text-[#0B4D2B]">${u.username}</span>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>{u.email}</span>
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#435249] whitespace-nowrap">
                            {u.walletId}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#0A120E] whitespace-nowrap">
                            {formatCurrency(u.availableBalanceCents)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-[#B42318] whitespace-nowrap">
                            {formatCurrency(u.frozenBalanceCents)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold capitalize ${
                                u.status === 'frozen'
                                  ? 'text-[#B42318]'
                                  : u.frozenBalanceCents > 0
                                    ? 'text-[#B45309]'
                                    : 'text-[#0B4D2B]'
                              }`}
                            >
                              {u.status === 'frozen'
                                ? 'frozen'
                                : u.frozenBalanceCents > 0
                                  ? 'partial hold'
                                  : 'active'}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openAddMoneyModal(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B4D2B] text-white hover:bg-[#083B21] text-xs font-semibold transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add money
                              </button>
                              {(u.status === 'active' || u.availableBalanceCents > 0) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFreezeTarget(u);
                                    setFreezeReason('Administrative review');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B42318]/[0.09] text-[#B42318] hover:bg-[#B42318]/[0.15] text-xs font-semibold transition-colors"
                                >
                                  <Snowflake className="w-3.5 h-3.5" />
                                  Freeze
                                </button>
                              )}
                              {u.frozenBalanceCents > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReleaseTarget(u);
                                    setReleasePercent('100');
                                    setReleaseNote('Review completed');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B4D2B]/[0.1] text-[#0B4D2B] hover:bg-[#0B4D2B]/[0.16] text-xs font-semibold transition-colors"
                                >
                                  <Unlock className="w-3.5 h-3.5" />
                                  Release
                                </button>
                              )}
                              {u.status === 'frozen' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedFrozenUid(u.uid);
                                    setActiveTab('unlock');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EFF3F1] text-[#0A120E] hover:bg-[#E1E8E4] text-xs font-semibold transition-colors"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Code
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}

          {/* TRANSACTIONS LEDGER */}
          {activeTab === 'transactions' && (
            <motion.section
              key="admin-txs"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-black/[0.07] flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#0A120E] tracking-tight">Transaction ledger</h2>
                  <p className="text-xs text-[#6C7A72] mt-0.5 tabular-nums">
                    Showing {filteredTxs.length} of {transactions.length} ledger records
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#6C7A72] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Search TX ID, user, note…"
                      className="h-10 w-56 pl-9 pr-3 rounded-xl bg-[#F6F8F7] border border-black/[0.09] text-xs text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFF3F1]">
                    {(['all', 'completed', 'pending', 'failed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTxStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                          txStatusFilter === st
                            ? 'bg-white text-[#0A120E] shadow-sm'
                            : 'text-[#435249]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.07] text-[11px] font-semibold text-[#6C7A72]">
                      <th className="py-3 px-6">Sender → Recipient</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-6 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] text-sm">
                    {filteredTxs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 px-6 text-center text-xs text-[#6C7A72]">
                          No transactions match these filters.
                        </td>
                      </tr>
                    ) : (
                      filteredTxs.map((tx) => (
                        <tr
                          key={tx.txId}
                          onClick={() => setSelectedTx(tx)}
                          className="hover:bg-[#F6F8F7] transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-6">
                            <p className="font-semibold text-[#0A120E]">
                              {tx.type === 'deposit'
                                ? `${tx.senderDisplayName} → $${tx.recipientUsername}`
                                : `$${tx.senderUsername} → $${tx.recipientUsername}`}
                            </p>
                            <p className="text-xs text-[#6C7A72] truncate max-w-[300px]">{tx.note}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs capitalize text-[#435249]">
                            {tx.type}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-xs font-semibold capitalize ${
                                tx.status === 'failed'
                                  ? 'text-[#B42318]'
                                  : tx.status === 'pending'
                                    ? 'text-[#B45309]'
                                    : 'text-[#0B4D2B]'
                              }`}
                            >
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6C7A72] whitespace-nowrap">
                            {formatTimestamp(tx.createdAt)}
                          </td>
                          <td className="py-3.5 px-6 text-right font-mono font-semibold tabular-nums text-[#0A120E] whitespace-nowrap">
                            <div>{formatCurrency(tx.amountCents)}</div>
                            {tx.type === 'withdrawal' && tx.status === 'pending' && (
                              <div
                                className="mt-1.5 inline-flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={settlingTxId === tx.txId}
                                  onClick={() => void handleSettleWithdrawal(tx, 'completed')}
                                  className="px-2 py-1 rounded-md bg-[#0B4D2B] text-white text-[11px] font-sans font-semibold hover:bg-[#083B21] disabled:opacity-50"
                                >
                                  Settle
                                </button>
                                <button
                                  type="button"
                                  disabled={settlingTxId === tx.txId}
                                  onClick={() => void handleSettleWithdrawal(tx, 'failed')}
                                  className="px-2 py-1 rounded-md bg-[#B42318]/[0.1] text-[#B42318] text-[11px] font-sans font-semibold hover:bg-[#B42318]/[0.16] disabled:opacity-50"
                                >
                                  Refund
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}

          {/* FREEZE & 6-DIGIT UNLOCK CENTER */}
          {activeTab === 'unlock' && (
            <motion.div
              key="admin-unlock"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-6"
            >
              <div className="p-4 rounded-2xl bg-[#0B0F0D] text-white text-xs leading-relaxed flex items-start gap-3">
                <Lock className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <p className="text-white/90">
                  <strong className="text-white">Security notice:</strong> Only the authorized administrator (<span className="font-mono">marryni625@gmail.com</span>) can generate temporary 6-digit unlock codes. Share the code with the user so they can unlock their frozen funds directly from their dashboard, or verify it here. ClearLedger never charges fees to unlock funds.
                </p>
              </div>

              {frozenUsers.length === 0 ? (
                <div className="bg-white border border-black/[0.08] rounded-3xl p-12 text-center">
                  <Unlock className="w-8 h-8 text-[#0B4D2B] mx-auto mb-3" />
                  <h2 className="text-base font-bold text-[#0A120E]">No frozen wallets right now</h2>
                  <p className="text-xs text-[#6C7A72] mt-1 mb-5">
                    Freeze any wallet from the Users tab to test generating and verifying a 6-digit unlock authorization code.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('users')}
                    className="px-4 py-2 rounded-xl bg-[#0B4D2B] text-white text-xs font-semibold hover:bg-[#083B21] transition-colors"
                  >
                    Go to Users
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Frozen Wallet Picker */}
                  <section className="lg:col-span-4 bg-white border border-black/[0.08] rounded-3xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-black/[0.07]">
                      <h2 className="text-sm font-bold text-[#0A120E]">
                        Frozen wallets ({frozenUsers.length})
                      </h2>
                    </div>
                    <div className="divide-y divide-black/[0.06]">
                      {frozenUsers.map((u) => {
                        const selected = selectedFrozenUser?.uid === u.uid;
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => {
                              setSelectedFrozenUid(u.uid);
                              setUnlockError(null);
                            }}
                            className={`w-full px-5 py-4 text-left transition-colors ${
                              selected ? 'bg-[#0B4D2B]/[0.07]' : 'hover:bg-[#F6F8F7]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-bold text-[#0A120E] truncate">{u.displayName}</p>
                              <span className="text-xs font-mono font-semibold text-[#B42318] tabular-nums">
                                {formatCurrency(u.frozenBalanceCents)}
                              </span>
                            </div>
                            <p className="text-xs font-mono text-[#6C7A72] mt-0.5">
                              ${u.username} · {u.walletId}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Generate & Verify Workflow */}
                  {selectedFrozenUser && (
                    <section className="lg:col-span-8 space-y-6">
                      {/* Step 1: Generate Temporary 6-Digit Code */}
                      <div className="bg-white border border-black/[0.08] rounded-3xl p-6">
                        <p className="text-xs font-semibold text-[#0B4D2B] mb-1">Step 1 · Generate code</p>
                        <h2 className="text-lg font-bold text-[#0A120E] tracking-tight">
                          {selectedFrozenUser.displayName} (${selectedFrozenUser.username})
                        </h2>
                        <p className="text-xs text-[#435249] mt-1">
                          Frozen reason: {selectedFrozenUser.freezeReason || 'Administrative review'} · Frozen balance:{' '}
                          <span className="font-mono font-semibold text-[#B42318] tabular-nums">
                            {formatCurrency(selectedFrozenUser.frozenBalanceCents)}
                          </span>
                        </p>

                        <div className="mt-4 flex flex-col sm:flex-row gap-3">
                          <input
                            type="text"
                            maxLength={190}
                            value={codeNote}
                            onChange={(e) => setCodeNote(e.target.value)}
                            placeholder="Reason or verification note"
                            className="flex-1 h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleGenerateCode()}
                            disabled={generatingCode}
                            className="h-11 px-5 rounded-xl bg-[#0B0F0D] text-white text-xs font-semibold hover:bg-[#0B4D2B] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
                          >
                            <KeyRound className="w-4 h-4" />
                            {generatingCode ? 'Generating…' : 'Generate 6-digit code'}
                          </button>
                        </div>

                        {activeCodesForSelected.length > 0 && (
                          <div className="mt-5 pt-4 border-t border-black/[0.07] space-y-2.5">
                            <p className="text-xs font-semibold text-[#6C7A72]">Active temporary codes (15-min window)</p>
                            {activeCodesForSelected.map((c) => {
                              const minsLeft = Math.max(0, Math.round((c.expiresAtMs - Date.now()) / 60000));
                              return (
                                <div
                                  key={c.codeId}
                                  className="px-4 py-3 rounded-2xl bg-[#F6F8F7] flex flex-wrap items-center justify-between gap-3"
                                >
                                  <div>
                                    <p className="text-2xl font-extrabold font-mono tracking-[0.22em] text-[#0B4D2B]">
                                      {c.code}
                                    </p>
                                    <p className="text-[11px] text-[#6C7A72] mt-0.5">
                                      {minsLeft > 0 ? `Expires in ~${minsLeft} min` : 'Expired'} · {c.note}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void copyCode(c.code, c.codeId)}
                                      className="px-3 py-1.5 rounded-lg bg-white border border-black/[0.09] text-xs font-semibold text-[#0A120E] hover:bg-[#EFF3F1] inline-flex items-center gap-1.5"
                                    >
                                      {copiedCodeId === c.codeId ? (
                                        <Check className="w-3.5 h-3.5 text-[#0B4D2B]" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      Use code
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void adminRevokeUnlockCode(adminUser, c).then(() => onToast('Code revoked'))}
                                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#B42318] hover:bg-[#B42318]/[0.08]"
                                    >
                                      Revoke
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Step 2: Verify Authorization Code & Remove Restriction */}
                      <form
                        onSubmit={(e) => void handleVerifyUnlock(e)}
                        className="bg-white border border-black/[0.08] rounded-3xl p-6"
                      >
                        <p className="text-xs font-semibold text-[#0B4D2B] mb-1">Step 2 · Verify &amp; unlock</p>
                        <h3 className="text-base font-bold text-[#0A120E] mb-4">
                          Enter 6-digit authorization code
                        </h3>
                        <div className="flex flex-col sm:flex-row gap-3">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={verifyCodeInput}
                            onChange={(e) => {
                              setVerifyCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                              setUnlockError(null);
                            }}
                            placeholder="000000"
                            className="sm:w-52 h-12 px-4 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-center text-xl font-bold font-mono tracking-[0.28em] text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
                          />
                          <button
                            type="submit"
                            disabled={verifyingCode || verifyCodeInput.length !== 6}
                            className="h-12 px-6 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            <Unlock className="w-4 h-4" />
                            {verifyingCode ? 'Verifying…' : 'Verify & unlock wallet'}
                          </button>
                        </div>
                        {unlockError && (
                          <p className="text-xs font-medium text-[#B42318] mt-3">{unlockError}</p>
                        )}
                      </form>
                    </section>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* IMMUTABLE AUDIT LOGS */}
          {activeTab === 'logs' && (
            <motion.section
              key="admin-logs"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white border border-black/[0.08] rounded-3xl overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-black/[0.07]">
                <h2 className="text-lg font-bold text-[#0A120E] tracking-tight">Admin audit logs</h2>
                <p className="text-xs text-[#6C7A72] mt-0.5">
                  Append-only record of every freeze, unlock, code verification, and administrative action.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.07] text-[11px] font-semibold text-[#6C7A72]">
                      <th className="py-3 px-6">Action</th>
                      <th className="py-3 px-4">Target wallet</th>
                      <th className="py-3 px-4">Details</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-6 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06] text-xs">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 px-6 text-center text-[#6C7A72]">
                          No audit log entries recorded yet.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.logId} className="hover:bg-[#F6F8F7]">
                          <td className="py-3.5 px-6 font-semibold capitalize text-[#0A120E] whitespace-nowrap">
                            {log.action.replace(/_/g, ' ')}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[#0B4D2B] whitespace-nowrap">
                            {log.targetWalletId}
                          </td>
                          <td className="py-3.5 px-4 text-[#435249] max-w-[360px]">
                            {log.details}
                          </td>
                          <td className="py-3.5 px-4 text-[#6C7A72] whitespace-nowrap">
                            {log.actorEmail}
                          </td>
                          <td className="py-3.5 px-6 text-right text-[#6C7A72] whitespace-nowrap">
                            {formatTimestamp(log.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}
        </main>
      </div>

      {/* Lock / Freeze Wallet Modal */}
      <ModalShell
        open={freezeTarget !== null}
        onClose={() => setFreezeTarget(null)}
        title="Freeze entire wallet balance"
        subtitle={
          freezeTarget
            ? `${freezeTarget.displayName} ($${freezeTarget.username}) · Available ${formatCurrency(freezeTarget.availableBalanceCents)}`
            : undefined
        }
      >
        <form onSubmit={(e) => void handleConfirmFreeze(e)} className="space-y-4">
          <p className="text-xs text-[#435249] leading-relaxed">
            Locking makes the <strong>entire balance</strong> unavailable ($0.00 available to send or withdraw) while keeping the full <strong>Total balance</strong> and <strong>Frozen balance</strong> visible on the user&apos;s dashboard. No fees or payments are ever required to unlock funds.
          </p>

          {freezeTarget && (
            <div className="p-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.06] space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#435249]">Total locked after freeze</span>
                <span className="font-mono font-bold tabular-nums text-[#B42318]">
                  {formatCurrency(freezeTarget.availableBalanceCents + freezeTarget.frozenBalanceCents)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#435249]">Available to spend / withdraw</span>
                <span className="font-mono font-bold tabular-nums text-[#0A120E]">
                  $0.00
                </span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="pp-freeze-reason" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Lock reason
            </label>
            <textarea
              id="pp-freeze-reason"
              rows={2}
              required
              maxLength={230}
              value={freezeReason}
              onChange={(e) => setFreezeReason(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#B42318] outline-none resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFreezeTarget(null)}
              className="h-11 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={freezing}
              className="h-11 rounded-xl bg-[#B42318] text-white text-sm font-semibold hover:bg-[#911C13] disabled:opacity-60"
            >
              {freezing ? 'Locking…' : 'Freeze wallet'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Release Held Balance Modal (No Fee) */}
      <ModalShell
        open={releaseTarget !== null}
        onClose={() => setReleaseTarget(null)}
        title="Release held funds"
        subtitle={
          releaseTarget
            ? `${releaseTarget.displayName} ($${releaseTarget.username}) · Held ${formatCurrency(releaseTarget.frozenBalanceCents)}`
            : undefined
        }
      >
        <form onSubmit={(e) => void handleConfirmRelease(e)} className="space-y-4">
          <p className="text-xs text-[#435249] leading-relaxed">
            Return a percentage (or all) of this wallet&apos;s held balance back to available funds immediately. No payment or fee is ever charged.
          </p>

          <div>
            <label htmlFor="pp-release-pct" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Percentage of held balance to release (%)
            </label>
            <input
              id="pp-release-pct"
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={releasePercent}
              onChange={(e) => setReleasePercent(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm font-mono font-bold tabular-nums text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
            />
            <div className="grid grid-cols-5 gap-2 mt-2">
              {['10', '20', '25', '50', '100'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReleasePercent(preset)}
                  className={`h-8 rounded-lg text-xs font-semibold font-mono transition-colors ${
                    releasePercent === preset
                      ? 'bg-[#0B4D2B] text-white'
                      : 'bg-[#EFF3F1] text-[#0A120E] hover:bg-[#E1E8E4]'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>

          {releaseTarget && parsedReleasePct && releaseTarget.frozenBalanceCents > 0 && (() => {
            const relCents =
              parsedReleasePct >= 100
                ? releaseTarget.frozenBalanceCents
                : Math.min(
                    releaseTarget.frozenBalanceCents,
                    Math.max(1, Math.round(releaseTarget.frozenBalanceCents * (parsedReleasePct / 100))),
                  );
            const leftFrozen = releaseTarget.frozenBalanceCents - relCents;
            return (
              <div className="p-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.06] space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#435249]">Returning to available ({parsedReleasePct}%)</span>
                  <span className="font-mono font-bold tabular-nums text-[#0B4D2B]">
                    {formatCurrency(relCents)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#435249]">Remaining on hold</span>
                  <span className="font-mono font-bold tabular-nums text-[#0A120E]">
                    {formatCurrency(leftFrozen)}
                  </span>
                </div>
              </div>
            );
          })()}

          <div>
            <label htmlFor="pp-release-note" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Release note <span className="font-normal text-[#6C7A72]">(optional)</span>
            </label>
            <input
              id="pp-release-note"
              type="text"
              maxLength={180}
              value={releaseNote}
              onChange={(e) => setReleaseNote(e.target.value)}
              placeholder="Reason for release"
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setReleaseTarget(null)}
              className="h-11 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={releasing}
              className="h-11 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] disabled:opacity-60"
            >
              {releasing
                ? 'Releasing…'
                : parsedReleasePct && parsedReleasePct < 100
                  ? `Release ${parsedReleasePct}%`
                  : 'Release all'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Add Money to User Account Modal */}
      <ModalShell
        open={addMoneyOpen}
        onClose={() => setAddMoneyOpen(false)}
        title="Add money to user account"
        subtitle={
          depositTarget
            ? `${depositTarget.displayName} ($${depositTarget.username}) · ${depositTarget.walletId}`
            : 'Select a registered ClearLedger wallet'
        }
      >
        {users.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-[#435249] leading-relaxed">
              No registered user wallets exist yet. As soon as a user creates a ClearLedger account, they will appear here so you can add funds to their balance.
            </p>
            <button
              type="button"
              onClick={() => setAddMoneyOpen(false)}
              className="w-full h-11 rounded-xl bg-[#0B0F0D] text-white text-sm font-semibold hover:bg-[#0B4D2B] transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleConfirmDeposit(e)} className="space-y-4">
            <div>
              <label htmlFor="pp-admin-dep-user" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                Recipient user
              </label>
              <select
                id="pp-admin-dep-user"
                value={depositTarget?.uid ?? ''}
                onChange={(e) => {
                  setDepositTargetUid(e.target.value);
                  setDepositCreditTarget('available');
                  setDepositError(null);
                }}
                className="w-full h-11 px-3 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
              >
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} (${u.username}) · {formatCurrency(u.availableBalanceCents)}
                    {u.status === 'frozen' ? ' [Frozen]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="pp-admin-dep-amt" className="block text-xs font-semibold text-[#0A120E]">
                  Amount (USD)
                </label>
              </div>
              <input
                id="pp-admin-dep-amt"
                type="text"
                inputMode="decimal"
                required
                value={depositAmount}
                onChange={(e) => {
                  setDepositAmount(e.target.value);
                  setDepositError(null);
                }}
                placeholder="250.00"
                className="w-full h-12 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-lg font-bold font-mono tabular-nums text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
              />
              <div className="grid grid-cols-5 gap-2 mt-2">
                {['25', '50', '100', '500', '1000'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDepositAmount(preset);
                      setDepositError(null);
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold font-mono transition-colors ${
                      depositAmount === preset
                        ? 'bg-[#0B4D2B] text-white'
                        : 'bg-[#EFF3F1] text-[#0A120E] hover:bg-[#E1E8E4]'
                    }`}
                  >
                    +${preset}
                  </button>
                ))}
              </div>
            </div>

            {depositTarget?.status === 'frozen' && (
              <div className="p-3 rounded-xl bg-[#B42318]/[0.06] border border-[#B42318]/20 space-y-2">
                <p className="text-xs font-semibold text-[#B42318]">
                  This wallet is currently frozen. Choose which balance to credit:
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDepositCreditTarget('available')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                      depositCreditTarget === 'available'
                        ? 'bg-[#0B4D2B] text-white'
                        : 'bg-white border border-black/[0.1] text-[#0A120E]'
                    }`}
                  >
                    Available balance
                  </button>
                  <button
                    type="button"
                    onClick={() => setDepositCreditTarget('frozen')}
                    className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                      depositCreditTarget === 'frozen'
                        ? 'bg-[#B42318] text-white'
                        : 'bg-white border border-black/[0.1] text-[#0A120E]'
                    }`}
                  >
                    Frozen balance
                  </button>
                </div>
              </div>
            )}

            {depositTarget && parsedDepositCents && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#F6F8F7] border border-black/[0.06] flex items-center justify-between text-xs">
                <span className="text-[#435249]">
                  New{' '}
                  {depositTarget.status === 'frozen' && depositCreditTarget === 'frozen'
                    ? 'frozen'
                    : 'available'}{' '}
                  balance
                </span>
                <span className="font-mono font-bold tabular-nums text-[#0B4D2B]">
                  {formatCurrency(
                    (depositTarget.status === 'frozen' && depositCreditTarget === 'frozen'
                      ? depositTarget.frozenBalanceCents
                      : depositTarget.availableBalanceCents) + parsedDepositCents,
                  )}
                </span>
              </div>
            )}

            <div>
              <label htmlFor="pp-admin-dep-name" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                Transaction name
              </label>
              <input
                id="pp-admin-dep-name"
                type="text"
                required
                maxLength={60}
                value={depositTxName}
                onChange={(e) => {
                  setDepositTxName(e.target.value);
                  setDepositError(null);
                }}
                placeholder="e.g. Direct Deposit, Payroll, Refund"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
              />
            </div>

            <div>
              <label htmlFor="pp-admin-dep-ref" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
                Reference / note <span className="font-normal text-[#6C7A72]">(optional)</span>
              </label>
              <input
                id="pp-admin-dep-ref"
                type="text"
                maxLength={140}
                value={depositRef}
                onChange={(e) => setDepositRef(e.target.value)}
                placeholder="Reason or confirmation #"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
              />
            </div>

            {depositError && (
              <p className="text-xs font-medium text-[#B42318]">{depositError}</p>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setAddMoneyOpen(false)}
                className="h-11 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={depositing || !depositTarget}
                className="h-11 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] disabled:opacity-60"
              >
                {depositing
                  ? 'Adding…'
                  : parsedDepositCents
                    ? `Add ${formatCurrency(parsedDepositCents)}`
                    : 'Add money'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      <ModalShell
        open={resetModalOpen}
        onClose={() => !resetting && setResetModalOpen(false)}
        title="Reset all application data"
        subtitle="Permanent action · Admin only"
      >
        <form onSubmit={(e) => void handleConfirmResetAllData(e)} className="space-y-4">
          <p className="text-xs text-[#435249] leading-relaxed">
            This will permanently delete all <strong>user wallets, balances, transactions, holds, unlock codes, usernames, directory listings, notifications, and audit logs</strong> from Firestore. Google Sign-In accounts remain intact and users will start fresh at $0.00 during onboarding.
          </p>
          <div>
            <label htmlFor="pp-reset-confirm" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Type <span className="font-mono text-[#B42318]">RESET</span> to confirm
            </label>
            <input
              id="pp-reset-confirm"
              type="text"
              autoComplete="off"
              value={resetConfirmText}
              onChange={(e) => {
                setResetConfirmText(e.target.value);
                setResetError(null);
              }}
              placeholder="RESET"
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.12] text-sm font-mono uppercase text-[#0A120E] focus:bg-white focus:border-[#B42318] outline-none"
            />
          </div>
          {resetError && (
            <p className="text-xs font-medium text-[#B42318]">{resetError}</p>
          )}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={resetting}
              onClick={() => setResetModalOpen(false)}
              className="h-11 rounded-xl bg-[#EFF3F1] text-[#0A120E] text-sm font-semibold hover:bg-[#E1E8E4] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resetting || resetConfirmText.trim().toUpperCase() !== 'RESET'}
              className="h-11 rounded-xl bg-[#B42318] text-white text-sm font-semibold hover:bg-[#911C13] disabled:opacity-50"
            >
              {resetting ? 'Resetting…' : 'Delete all data'}
            </button>
          </div>
        </form>
      </ModalShell>

      <TransactionDetailModal tx={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  );
};
