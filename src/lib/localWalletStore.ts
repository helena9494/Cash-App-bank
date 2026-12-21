import type { Timestamp } from 'firebase/firestore';
import type {
  DirectoryEntry,
  NotificationItem,
  TransactionRecord,
  UserWallet,
} from '../types/pocketpay';
import {
  formatCurrency,
  generateId,
  generateWalletId,
  getInitials,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  normalizeUsername,
  normalizeWalletId,
  USERNAME_PATTERN,
  WALLET_ID_PATTERN,
} from './format';

const STORAGE_KEY = 'clearledger_local_state_v1';

interface StoredTimestamp {
  ms: number;
}

interface StoredWallet extends Omit<UserWallet, 'createdAt' | 'updatedAt'> {
  createdAtMs: number;
  updatedAtMs: number;
}

interface StoredTx extends Omit<TransactionRecord, 'createdAt'> {
  createdAtMs: number;
}

interface StoredNotif extends Omit<NotificationItem, 'createdAt'> {
  createdAtMs: number;
}

interface StoredContact extends Omit<DirectoryEntry, 'createdAt'> {
  createdAtMs: number;
}

interface StoredState {
  wallet: StoredWallet;
  transactions: StoredTx[];
  notifications: StoredNotif[];
  contacts: StoredContact[];
}

export interface LocalAppState {
  wallet: UserWallet;
  transactions: TransactionRecord[];
  notifications: NotificationItem[];
  contacts: DirectoryEntry[];
}

const AVATAR_PALETTE = ['#0B4D2B', '#14532D', '#0F4C5C', '#1D3557', '#3D405B', '#2F3E46'];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function makeTimestamp(ms: number): Timestamp {
  return {
    toDate: () => new Date(ms),
    toMillis: () => ms,
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
  } as Timestamp;
}

function createInitialStoredState(): StoredState {
  const now = Date.now();
  return {
    wallet: {
      uid: 'local_user',
      email: 'local@clearledger.local',
      displayName: 'Local Wallet',
      username: 'my_wallet',
      usernameLower: 'my_wallet',
      walletId: generateWalletId(),
      role: 'user',
      availableBalanceCents: 0,
      frozenBalanceCents: 0,
      status: 'active',
      freezeReason: '',
      currency: 'USD',
      isDemo: true,
      notifyOnReceive: true,
      notifyOnSecurity: true,
      twoFactorEnabled: false,
      createdAtMs: now,
      updatedAtMs: now,
    },
    transactions: [],
    notifications: [],
    contacts: [],
  };
}

function hydrate(raw: StoredState): LocalAppState {
  return {
    wallet: {
      ...raw.wallet,
      createdAt: makeTimestamp(raw.wallet.createdAtMs),
      updatedAt: makeTimestamp(raw.wallet.updatedAtMs),
    },
    transactions: raw.transactions.map(({ createdAtMs, ...rest }) => ({
      ...rest,
      createdAt: makeTimestamp(createdAtMs),
    })),
    notifications: raw.notifications.map(({ createdAtMs, ...rest }) => ({
      ...rest,
      createdAt: makeTimestamp(createdAtMs),
    })),
    contacts: raw.contacts.map(({ createdAtMs, ...rest }) => ({
      ...rest,
      createdAt: makeTimestamp(createdAtMs),
    })),
  };
}

function dehydrate(state: LocalAppState): StoredState {
  const toMs = (ts: Timestamp | StoredTimestamp | null | undefined): number => {
    if (!ts) return Date.now();
    if ('toMillis' in ts && typeof ts.toMillis === 'function') return ts.toMillis();
    if ('ms' in ts && typeof ts.ms === 'number') return ts.ms;
    return Date.now();
  };

  return {
    wallet: {
      uid: state.wallet.uid,
      email: state.wallet.email,
      displayName: state.wallet.displayName,
      username: state.wallet.username,
      usernameLower: state.wallet.usernameLower,
      walletId: state.wallet.walletId,
      role: state.wallet.role,
      availableBalanceCents: state.wallet.availableBalanceCents,
      frozenBalanceCents: state.wallet.frozenBalanceCents,
      status: state.wallet.status,
      freezeReason: state.wallet.freezeReason,
      currency: state.wallet.currency,
      isDemo: state.wallet.isDemo,
      notifyOnReceive: state.wallet.notifyOnReceive,
      notifyOnSecurity: state.wallet.notifyOnSecurity,
      twoFactorEnabled: state.wallet.twoFactorEnabled,
      createdAtMs: toMs(state.wallet.createdAt),
      updatedAtMs: toMs(state.wallet.updatedAt),
    },
    transactions: state.transactions.map(({ createdAt, ...rest }) => ({
      ...rest,
      createdAtMs: toMs(createdAt),
    })),
    notifications: state.notifications.map(({ createdAt, ...rest }) => ({
      ...rest,
      createdAtMs: toMs(createdAt),
    })),
    contacts: state.contacts.map(({ createdAt, ...rest }) => ({
      ...rest,
      createdAtMs: toMs(createdAt),
    })),
  };
}

export function loadLocalState(): LocalAppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialStoredState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return hydrate(initial);
    }
    const parsed = JSON.parse(raw) as StoredState;
    if (!parsed?.wallet?.walletId || !Array.isArray(parsed.transactions)) {
      throw new Error('Corrupt local wallet state');
    }
    return hydrate({
      wallet: parsed.wallet,
      transactions: parsed.transactions,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
    });
  } catch {
    const initial = createInitialStoredState();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    } catch {
      // Storage unavailable
    }
    return hydrate(initial);
  }
}

export function saveLocalState(state: LocalAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dehydrate(state)));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetLocalState(): LocalAppState {
  const initial = createInitialStoredState();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // Ignore storage errors
  }
  return hydrate(initial);
}

export function createLocalRecipient(rawInput: string): DirectoryEntry {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Enter a $username or Wallet ID (PP-XXXX-XXXX).');
  }
  const upper = normalizeWalletId(trimmed);
  const now = makeTimestamp(Date.now());
  if (WALLET_ID_PATTERN.test(upper)) {
    return {
      walletId: upper,
      uid: `local_ext_${upper}`,
      username: upper.toLowerCase().replace(/-/g, '_'),
      usernameLower: upper.toLowerCase().replace(/-/g, '_'),
      displayName: `Wallet ${upper}`,
      initials: upper.slice(3, 5),
      avatarColor: pickAvatarColor(upper),
      isDemo: true,
      createdAt: now,
    };
  }
  const clean = normalizeUsername(trimmed);
  if (!USERNAME_PATTERN.test(clean)) {
    throw new Error('Use 3–20 letters, numbers, or underscores, or a Wallet ID (PP-0000-0000).');
  }
  const lower = clean.toLowerCase();
  const displayName = clean
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    walletId: generateWalletId(),
    uid: `local_ext_${lower}`,
    username: clean,
    usernameLower: lower,
    displayName,
    initials: getInitials(displayName),
    avatarColor: pickAvatarColor(lower),
    isDemo: true,
    createdAt: now,
  };
}

export function depositLocalFunds(
  state: LocalAppState,
  params: { amountCents: number; sourceLabel: string; note?: string },
): LocalAppState {
  const cents = Math.round(params.amountCents);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Enter a valid amount greater than $0.00.');
  }
  const label = (params.sourceLabel.trim() || 'Simulated Deposit').slice(0, MAX_DISPLAY_NAME_LENGTH);
  const handle = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'deposit';
  const note = (params.note?.trim() || 'Simulated local deposit').slice(0, MAX_NOTE_LENGTH);
  const now = makeTimestamp(Date.now());
  const txId = generateId('tx');
  const notifId = generateId('ntf');

  const tx: TransactionRecord = {
    txId,
    type: 'deposit',
    status: 'completed',
    amountCents: cents,
    note,
    senderUid: 'local_deposit',
    senderUsername: handle,
    senderDisplayName: label,
    senderWalletId: 'LOCAL-DEPOSIT',
    recipientUid: state.wallet.uid,
    recipientUsername: state.wallet.username,
    recipientDisplayName: state.wallet.displayName,
    recipientWalletId: state.wallet.walletId,
    participants: [state.wallet.uid],
    failureReason: '',
    isDemo: true,
    createdAt: now,
  };

  const notif: NotificationItem = {
    notifId,
    recipientUid: state.wallet.uid,
    title: `Added ${formatCurrency(cents)}`,
    body: `${label} · ${note} (simulated local balance).`,
    category: 'transfer',
    read: false,
    relatedTxId: txId,
    createdAt: now,
  };

  return {
    ...state,
    wallet: {
      ...state.wallet,
      availableBalanceCents: state.wallet.availableBalanceCents + cents,
      updatedAt: now,
    },
    transactions: [tx, ...state.transactions].slice(0, 120),
    notifications: [notif, ...state.notifications].slice(0, 60),
  };
}

export function withdrawLocalFunds(
  state: LocalAppState,
  params: { amountCents: number; destination: string },
): LocalAppState {
  const cents = Math.round(params.amountCents);
  const destination = params.destination.trim().slice(0, 60);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Enter a valid amount greater than $0.00.');
  }
  if (!destination) {
    throw new Error('Enter a payout destination label (for example, Checking ending in 4821).');
  }
  if (state.wallet.status === 'frozen') {
    throw new Error('Your wallet is frozen. Withdrawals are disabled.');
  }
  if (cents > state.wallet.availableBalanceCents) {
    throw new Error('Insufficient available balance for this withdrawal.');
  }
  const now = makeTimestamp(Date.now());
  const txId = generateId('tx');
  const notifId = generateId('ntf');

  const tx: TransactionRecord = {
    txId,
    type: 'withdrawal',
    status: 'completed',
    amountCents: cents,
    note: `Withdrawal to ${destination}`,
    senderUid: state.wallet.uid,
    senderUsername: state.wallet.username,
    senderDisplayName: state.wallet.displayName,
    senderWalletId: state.wallet.walletId,
    recipientUid: 'local_external',
    recipientUsername: 'external_bank',
    recipientDisplayName: destination,
    recipientWalletId: 'LOCAL-PAYOUT',
    participants: [state.wallet.uid],
    failureReason: '',
    isDemo: true,
    createdAt: now,
  };

  const notif: NotificationItem = {
    notifId,
    recipientUid: state.wallet.uid,
    title: `Withdrew ${formatCurrency(cents)}`,
    body: `Simulated payout recorded to ${destination}.`,
    category: 'wallet',
    read: false,
    relatedTxId: txId,
    createdAt: now,
  };

  return {
    ...state,
    wallet: {
      ...state.wallet,
      availableBalanceCents: state.wallet.availableBalanceCents - cents,
      updatedAt: now,
    },
    transactions: [tx, ...state.transactions].slice(0, 120),
    notifications: [notif, ...state.notifications].slice(0, 60),
  };
}

export function sendLocalTransfer(
  state: LocalAppState,
  params: { recipient: DirectoryEntry; amountCents: number; note: string },
): LocalAppState {
  const cents = Math.round(params.amountCents);
  const note = (params.note.trim() || 'ClearLedger simulated transfer').slice(0, MAX_NOTE_LENGTH);
  if (state.wallet.status === 'frozen') {
    throw new Error('Your wallet is frozen. Outgoing transfers are disabled.');
  }
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error('Enter a valid amount greater than $0.00.');
  }
  if (cents > state.wallet.availableBalanceCents) {
    throw new Error('Insufficient available balance for this transfer.');
  }
  const now = makeTimestamp(Date.now());
  const txId = generateId('tx');
  const notifId = generateId('ntf');

  const tx: TransactionRecord = {
    txId,
    type: 'transfer',
    status: 'completed',
    amountCents: cents,
    note,
    senderUid: state.wallet.uid,
    senderUsername: state.wallet.username,
    senderDisplayName: state.wallet.displayName,
    senderWalletId: state.wallet.walletId,
    recipientUid: params.recipient.uid,
    recipientUsername: params.recipient.username,
    recipientDisplayName: params.recipient.displayName,
    recipientWalletId: params.recipient.walletId,
    participants: [state.wallet.uid, params.recipient.uid],
    failureReason: '',
    isDemo: true,
    createdAt: now,
  };

  const notif: NotificationItem = {
    notifId,
    recipientUid: state.wallet.uid,
    title: `Sent ${formatCurrency(cents)}`,
    body: `To $${params.recipient.username} · ${note}.`,
    category: 'transfer',
    read: false,
    relatedTxId: txId,
    createdAt: now,
  };

  const existingContacts = state.contacts.filter(
    (c) => c.usernameLower !== params.recipient.usernameLower && c.walletId !== params.recipient.walletId,
  );

  return {
    ...state,
    wallet: {
      ...state.wallet,
      availableBalanceCents: state.wallet.availableBalanceCents - cents,
      updatedAt: now,
    },
    transactions: [tx, ...state.transactions].slice(0, 120),
    notifications: [notif, ...state.notifications].slice(0, 60),
    contacts: [params.recipient, ...existingContacts].slice(0, 12),
  };
}

export function recordLocalFailedAttempt(
  state: LocalAppState,
  params: {
    recipientLabel: string;
    recipientWalletId: string;
    amountCents: number;
    note: string;
    reason: string;
  },
): LocalAppState {
  const now = makeTimestamp(Date.now());
  const txId = generateId('tx');
  const tx: TransactionRecord = {
    txId,
    type: 'transfer',
    status: 'failed',
    amountCents: Math.max(0, Math.round(params.amountCents)),
    note: (params.note.trim() || 'Transfer attempt').slice(0, MAX_NOTE_LENGTH),
    senderUid: state.wallet.uid,
    senderUsername: state.wallet.username,
    senderDisplayName: state.wallet.displayName,
    senderWalletId: state.wallet.walletId,
    recipientUid: 'blocked',
    recipientUsername: params.recipientLabel.replace(/^\$/, ''),
    recipientDisplayName: params.recipientLabel,
    recipientWalletId: params.recipientWalletId || 'UNKNOWN',
    participants: [state.wallet.uid],
    failureReason: params.reason.slice(0, 120),
    isDemo: true,
    createdAt: now,
  };
  return {
    ...state,
    transactions: [tx, ...state.transactions].slice(0, 120),
  };
}

export function updateLocalProfile(
  state: LocalAppState,
  params: {
    displayName: string;
    notifyOnReceive: boolean;
    notifyOnSecurity: boolean;
    twoFactorEnabled: boolean;
  },
): LocalAppState {
  const cleanName = params.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  if (cleanName.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }
  const now = makeTimestamp(Date.now());
  return {
    ...state,
    wallet: {
      ...state.wallet,
      displayName: cleanName,
      notifyOnReceive: params.notifyOnReceive,
      notifyOnSecurity: params.notifyOnSecurity,
      twoFactorEnabled: params.twoFactorEnabled,
      updatedAt: now,
    },
  };
}

export function markLocalNotifRead(state: LocalAppState, notifId: string): LocalAppState {
  return {
    ...state,
    notifications: state.notifications.map((n) =>
      n.notifId === notifId ? { ...n, read: true } : n,
    ),
  };
}

export function markAllLocalNotifsRead(state: LocalAppState): LocalAppState {
  return {
    ...state,
    notifications: state.notifications.map((n) => (n.read ? n : { ...n, read: true })),
  };
}
