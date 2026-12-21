import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Copy, X, AlertTriangle, ArrowUpRight, Landmark } from 'lucide-react';
import type { TransactionRecord, UserWallet } from '../types/pocketpay';
import {
  formatCurrency,
  formatTimestamp,
  getFriendlyError,
  parseDollarInputToCents,
} from '../lib/format';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          onClick={onClose}
        />
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full sm:max-w-[460px] bg-white rounded-t-3xl sm:rounded-3xl border border-black/[0.08] p-6 sm:p-7 shadow-2xl max-h-[90vh] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-lg font-bold text-[#0A120E] tracking-tight">{title}</h2>
              {subtitle && <p className="text-xs text-[#6C7A72] mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#435249] hover:bg-[#EFF3F1] hover:text-[#0A120E] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {children}
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export const WalletQrPattern: React.FC<{ seed: string }> = ({ seed }) => {
  const cells = useMemo(() => {
    const size = 11;
    const grid: boolean[] = [];
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const inCorner =
          (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
        if (inCorner) {
          const isOuter =
            r === 0 || r === 2 || r === size - 1 || r === size - 3 ||
            c === 0 || c === 2 || c === size - 1 || c === size - 3;
          grid.push(isOuter || (r === 1 && c === 1) || (r === 1 && c === size - 2) || (r === size - 2 && c === 1));
        } else {
          const symC = c < size / 2 ? c : size - 1 - c;
          const v = Math.imul(h ^ (r * 37 + symC * 17), 2246822507) >>> 0;
          grid.push((v & 1) === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-black/[0.06] inline-block">
      <div className="grid grid-cols-11 gap-1 w-[156px] h-[156px]">
        {cells.map((on, i) => (
          <div
            key={i}
            className={`rounded-[2px] ${on ? 'bg-[#0B4D2B]' : 'bg-white'}`}
          />
        ))}
      </div>
    </div>
  );
};

export const ReceiveModal: React.FC<{
  open: boolean;
  onClose: () => void;
  wallet: UserWallet;
}> = ({ open, onClose, wallet }) => {
  const [copiedField, setCopiedField] = useState<'username' | 'walletId' | null>(null);

  const copy = async (value: string, field: 'username' | 'walletId') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Receive money"
      subtitle="Share your username or Wallet ID to receive funds into your ClearLedger account."
    >
      <div className="flex flex-col items-center text-center py-2">
        <WalletQrPattern seed={`${wallet.walletId}:${wallet.username}`} />
        <p className="mt-4 text-lg font-bold font-mono text-[#0B4D2B]">${wallet.username}</p>
        <p className="text-sm text-[#435249]">{wallet.displayName}</p>
      </div>

      <div className="mt-5 space-y-2.5">
        <button
          type="button"
          onClick={() => void copy(`$${wallet.username}`, 'username')}
          className="w-full px-4 py-3 rounded-xl bg-[#F6F8F7] hover:bg-[#EFF3F1] transition-colors flex items-center justify-between text-left"
        >
          <div>
            <p className="text-xs text-[#6C7A72]">Username</p>
            <p className="text-sm font-mono font-semibold text-[#0A120E]">${wallet.username}</p>
          </div>
          {copiedField === 'username' ? (
            <Check className="w-4 h-4 text-[#0B4D2B]" />
          ) : (
            <Copy className="w-4 h-4 text-[#435249]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void copy(wallet.walletId, 'walletId')}
          className="w-full px-4 py-3 rounded-xl bg-[#F6F8F7] hover:bg-[#EFF3F1] transition-colors flex items-center justify-between text-left"
        >
          <div>
            <p className="text-xs text-[#6C7A72]">Wallet ID</p>
            <p className="text-sm font-mono font-semibold text-[#0A120E]">{wallet.walletId}</p>
          </div>
          {copiedField === 'walletId' ? (
            <Check className="w-4 h-4 text-[#0B4D2B]" />
          ) : (
            <Copy className="w-4 h-4 text-[#435249]" />
          )}
        </button>
      </div>
    </ModalShell>
  );
};

export const CashMoveModal: React.FC<{
  open: boolean;
  mode: 'deposit' | 'withdraw';
  onClose: () => void;
  wallet: UserWallet;
  onDeposit: (params: { amountCents: number; sourceLabel: string; note?: string }) => void;
  onWithdraw: (params: { amountCents: number; destination: string }) => void;
  onSuccess: (message: string) => void;
}> = ({ open, mode, onClose, wallet, onDeposit, onWithdraw, onSuccess }) => {
  const [amount, setAmount] = useState('50');
  const [sourceLabel, setSourceLabel] = useState('Simulated Deposit');
  const [note, setNote] = useState('');
  const [destination, setDestination] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isWithdraw = mode === 'withdraw';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cents = parseDollarInputToCents(amount);
    if (!cents) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }

    try {
      if (isWithdraw) {
        if (!destination.trim()) {
          setError('Enter your payout destination label (for example, Checking ending in 4821).');
          return;
        }
        onWithdraw({ amountCents: cents, destination });
        onSuccess(`Withdrew ${formatCurrency(cents)} (simulated).`);
        setDestination('');
        onClose();
      } else {
        onDeposit({
          amountCents: cents,
          sourceLabel: sourceLabel.trim() || 'Simulated Deposit',
          note: note.trim(),
        });
        onSuccess(`Added ${formatCurrency(cents)} to your local wallet.`);
        setNote('');
        onClose();
      }
    } catch (err) {
      setError(getFriendlyError(err));
    }
  };

  if (!isWithdraw) {
    return (
      <ModalShell
        open={open}
        onClose={onClose}
        title="Add simulated funds"
        subtitle="Adds a local-only simulated balance entry to this browser."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-black/[0.06] flex items-start gap-2.5">
            <Landmark className="w-4 h-4 text-[#0B4D2B] shrink-0 mt-0.5" />
            <p className="text-xs text-[#435249] leading-relaxed">
              This is a simulated balance for testing layouts and transfers locally. No real money is moved.
            </p>
          </div>

          <div>
            <label htmlFor="pp-deposit-amt" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Amount (USD)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-[#6C7A72]">
                $
              </span>
              <input
                id="pp-deposit-amt"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full h-14 pl-10 pr-4 rounded-2xl bg-[#F6F8F7] border border-black/[0.1] text-2xl font-bold font-mono tabular-nums text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
              />
            </div>
            <div className="grid grid-cols-4 gap-2 mt-2.5">
              {['25', '100', '250', '1000'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`h-9 rounded-xl text-xs font-semibold font-mono tabular-nums transition-colors ${
                    amount === preset
                      ? 'bg-[#0B0F0D] text-white'
                      : 'bg-[#EFF3F1] text-[#0A120E] hover:bg-[#E1E8E4]'
                  }`}
                >
                  +${preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="pp-deposit-source" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Source label
            </label>
            <input
              id="pp-deposit-source"
              type="text"
              maxLength={60}
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Simulated Deposit"
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
            />
          </div>

          <div>
            <label htmlFor="pp-deposit-note" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
              Note (optional)
            </label>
            <input
              id="pp-deposit-note"
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reference note"
              className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
            />
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="w-full h-12 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            Add simulated funds
          </button>
        </form>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Request withdrawal"
      subtitle={`Available: ${formatCurrency(wallet.availableBalanceCents)}`}
    >
      {wallet.status === 'frozen' && (
        <div className="mb-4 p-3.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Your wallet is frozen. Withdrawals are disabled until an administrator removes the restriction.</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="pp-cash-amt" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
            Amount (USD)
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-[#6C7A72]">
              $
            </span>
            <input
              id="pp-cash-amt"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={wallet.status === 'frozen'}
              className="w-full h-14 pl-10 pr-4 rounded-2xl bg-[#F6F8F7] border border-black/[0.1] text-2xl font-bold font-mono tabular-nums text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pp-withdraw-dest" className="block text-xs font-semibold text-[#0A120E] mb-1.5">
            Destination account label
          </label>
          <input
            id="pp-withdraw-dest"
            type="text"
            maxLength={60}
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            disabled={wallet.status === 'frozen'}
            placeholder="e.g. Checking ending in 4821"
            className="w-full h-11 px-3.5 rounded-xl bg-[#F6F8F7] border border-black/[0.1] text-sm text-[#0A120E] focus:bg-white focus:border-[#0B4D2B] outline-none"
          />
          <p className="text-[11px] text-[#6C7A72] mt-1.5">
            Do not enter real bank account or routing numbers. This logs a simulated payout locally.
          </p>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={wallet.status === 'frozen'}
          className="w-full h-12 rounded-xl bg-[#0B4D2B] text-white text-sm font-semibold hover:bg-[#083B21] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ArrowUpRight className="w-4 h-4" />
          Record withdrawal
        </button>
      </form>
    </ModalShell>
  );
};

export const TransactionDetailModal: React.FC<{
  tx: TransactionRecord | null;
  currentUid?: string;
  onClose: () => void;
}> = ({ tx, currentUid, onClose }) => {
  if (!tx) return null;
  const isIncoming = currentUid ? tx.recipientUid === currentUid && tx.senderUid !== currentUid : false;
  const signedAmount =
    tx.type === 'deposit' || isIncoming
      ? tx.amountCents
      : -tx.amountCents;

  return (
    <ModalShell
      open={Boolean(tx)}
      onClose={onClose}
      title="Transaction receipt"
      subtitle={tx.txId}
    >
      <div className="text-center py-4 border-b border-black/[0.08]">
        <p className={`text-3xl font-extrabold font-mono tabular-nums tracking-tight ${
          tx.status === 'failed'
            ? 'text-[#6C7A72] line-through'
            : signedAmount > 0
              ? 'text-[#0B4D2B]'
              : 'text-[#0A120E]'
        }`}>
          {currentUid ? formatCurrency(signedAmount, { signed: true }) : formatCurrency(tx.amountCents)}
        </p>
        <p className="text-xs font-medium text-[#435249] mt-2">
          <span className="capitalize">{tx.status}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span className="capitalize">{tx.type}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{formatTimestamp(tx.createdAt)}</span>
        </p>
      </div>

      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-[#6C7A72]">From</dt>
          <dd className="text-right font-medium text-[#0A120E]">
            {tx.senderDisplayName} <span className="font-mono text-xs text-[#6C7A72]">(${tx.senderUsername})</span>
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#6C7A72]">To</dt>
          <dd className="text-right font-medium text-[#0A120E]">
            {tx.recipientDisplayName} <span className="font-mono text-xs text-[#6C7A72]">(${tx.recipientUsername})</span>
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#6C7A72]">Note</dt>
          <dd className="text-right text-[#0A120E]">{tx.note}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#6C7A72]">Wallet route</dt>
          <dd className="text-right font-mono text-xs text-[#435249]">
            {tx.senderWalletId} → {tx.recipientWalletId}
          </dd>
        </div>
        {tx.failureReason && (
          <div className="p-3 rounded-xl bg-[#B42318]/[0.08] text-[#B42318] text-xs font-medium">
            Reason: {tx.failureReason}
          </div>
        )}
      </dl>
    </ModalShell>
  );
};
