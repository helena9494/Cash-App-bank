import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  generateId,
  generateSixDigitCode,
  generateWalletId,
  getInitials,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  normalizeUsername,
  normalizeWalletId,
  UNLOCK_CODE_PATTERN,
  USERNAME_PATTERN,
  WALLET_ID_PATTERN,
} from './format';
import type {
  AuditAction,
  DirectoryEntry,
  TransactionStatus,
  UnlockCode,
  UserWallet,
} from '../types/pocketpay';

const AVATAR_COLORS = ['#0B4D2B', '#14261C', '#1D5E3C', '#0F1713', '#234D38'];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (!user.emailVerified) return false;
  return user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
}

export async function ensureBootstrappedAdminRecord(
  user: User,
  logLogin = true,
): Promise<void> {
  if (!user.emailVerified) return;
  const email = user.email ?? '';
  if (email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return;

  const adminRef = doc(db, 'admins', user.uid);
  try {
    const snap = await getDoc(adminRef);
    if (!snap.exists()) {
      await setDoc(adminRef, {
        uid: user.uid,
        email,
        name: (user.displayName || 'ClearLedger Admin').slice(0, 80),
        grantedBy: 'system_bootstrap',
        grantedAt: serverTimestamp(),
      });
    }
    if (logLogin) {
      const logId = generateId('log');
      await setDoc(doc(db, 'audit_logs', logId), {
        logId,
        actorUid: user.uid,
        actorEmail: email,
        action: 'admin_login' satisfies AuditAction,
        targetUid: user.uid,
        targetUsername: 'admin',
        targetWalletId: 'SYSTEM',
        details: 'Administrator authenticated into the ClearLedger Admin Panel.',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }
}

export async function isUsernameAvailable(rawUsername: string): Promise<boolean> {
  const clean = normalizeUsername(rawUsername);
  if (!USERNAME_PATTERN.test(clean)) return false;
  const lower = clean.toLowerCase();
  try {
    const snap = await getDoc(doc(db, 'usernames', lower));
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${lower}`);
  }
}

export async function registerUserWallet(params: {
  user: User;
  displayName: string;
  username: string;
}): Promise<UserWallet> {
  const { user } = params;
  const displayName = params.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  const username = normalizeUsername(params.username);
  const usernameLower = username.toLowerCase();

  if (displayName.length < 2) {
    throw new Error('Please enter a full name (at least 2 characters).');
  }
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error('Username must be 3–20 characters using letters, numbers, or underscores.');
  }
  const email = user.email ?? '';
  if (!email) {
    throw new Error('Verified email is required to create a wallet.');
  }

  const walletId = generateWalletId();
  const initials = getInitials(displayName);
  const avatarColor = pickAvatarColor(usernameLower);
  const notifId = generateId('ntf');

  const userRef = doc(db, 'users', user.uid);
  const usernameRef = doc(db, 'usernames', usernameLower);
  const directoryRef = doc(db, 'directory', walletId);
  const notifRef = doc(db, 'notifications', notifId);

  try {
    await runTransaction(db, async (tx) => {
      const existingUsername = await tx.get(usernameRef);
      if (existingUsername.exists()) {
        throw new Error(`$${username} is already taken. Try another username.`);
      }
      const existingWallet = await tx.get(userRef);
      if (existingWallet.exists()) {
        return;
      }

      tx.set(usernameRef, {
        usernameLower,
        username,
        uid: user.uid,
        walletId,
        createdAt: serverTimestamp(),
      });

      tx.set(directoryRef, {
        walletId,
        uid: user.uid,
        username,
        usernameLower,
        displayName,
        initials,
        avatarColor,
        isDemo: false,
        createdAt: serverTimestamp(),
      });

      tx.set(userRef, {
        uid: user.uid,
        email,
        displayName,
        username,
        usernameLower,
        walletId,
        role: 'user',
        availableBalanceCents: 0,
        frozenBalanceCents: 0,
        status: 'active',
        freezeReason: '',
        currency: 'USD',
        isDemo: false,
        notifyOnReceive: true,
        notifyOnSecurity: true,
        twoFactorEnabled: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        notifId,
        recipientUid: user.uid,
        title: 'Welcome to ClearLedger',
        body: `Your wallet ${walletId} is active with a $0.00 balance. Share $${username} or ${walletId} to receive funds.`,
        category: 'system',
        read: false,
        relatedTxId: '',
        createdAt: serverTimestamp(),
      });
    });

    const createdSnap = await getDoc(userRef);
    return createdSnap.data() as UserWallet;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function loadDirectoryContacts(excludeUid: string): Promise<DirectoryEntry[]> {
  try {
    const q = query(
      collection(db, 'directory'),
      where('walletId', '>=', 'PP-'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DirectoryEntry)
      .filter((entry) => entry.uid !== excludeUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'directory');
  }
}

export async function lookupRecipient(rawInput: string): Promise<DirectoryEntry | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const upper = normalizeWalletId(trimmed);
  if (WALLET_ID_PATTERN.test(upper)) {
    try {
      const snap = await getDoc(doc(db, 'directory', upper));
      return snap.exists() ? (snap.data() as DirectoryEntry) : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `directory/${upper}`);
    }
  }

  const cleanUsername = normalizeUsername(trimmed).toLowerCase();
  if (!USERNAME_PATTERN.test(cleanUsername)) return null;

  try {
    const claimSnap = await getDoc(doc(db, 'usernames', cleanUsername));
    if (!claimSnap.exists()) return null;
    const claim = claimSnap.data() as { walletId: string };
    const dirSnap = await getDoc(doc(db, 'directory', claim.walletId));
    return dirSnap.exists() ? (dirSnap.data() as DirectoryEntry) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${cleanUsername}`);
  }
}

export async function sendMoney(params: {
  sender: UserWallet;
  recipient: DirectoryEntry;
  amountCents: number;
  note: string;
  simulatePending?: boolean;
}): Promise<{ txId: string; status: TransactionStatus }> {
  const { sender, recipient, simulatePending } = params;
  const amountCents = Math.round(params.amountCents);
  const note = params.note.trim().slice(0, MAX_NOTE_LENGTH);

  if (sender.uid === recipient.uid) {
    throw new Error('You cannot send funds to your own wallet.');
  }
  if (sender.status === 'frozen') {
    throw new Error('Your wallet is currently frozen. Outgoing transfers are disabled.');
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error('Enter a valid amount greater than $0.00.');
  }

  const txId = generateId('tx');
  const notifId = generateId('ntf');
  const senderRef = doc(db, 'users', sender.uid);
  const recipientRef = doc(db, 'users', recipient.uid);
  const txRef = doc(db, 'transactions', txId);
  const notifRef = doc(db, 'notifications', notifId);
  const status: TransactionStatus = 'completed';
  void simulatePending;

  try {
    await runTransaction(db, async (tx) => {
      const senderSnap = await tx.get(senderRef);
      const recipientSnap = await tx.get(recipientRef);

      if (!senderSnap.exists()) throw new Error('Sender wallet not found.');
      if (!recipientSnap.exists()) throw new Error('Recipient wallet not found.');

      const senderData = senderSnap.data() as UserWallet;
      const recipientData = recipientSnap.data() as UserWallet;

      if (senderData.status === 'frozen') {
        throw new Error('Your wallet is frozen. Transfers are blocked until unlocked by an administrator.');
      }
      if (senderData.availableBalanceCents < amountCents) {
        throw new Error('Insufficient available balance for this transfer.');
      }

      tx.update(senderRef, {
        availableBalanceCents: senderData.availableBalanceCents - amountCents,
        updatedAt: serverTimestamp(),
      });

        tx.update(recipientRef, {
          availableBalanceCents: recipientData.availableBalanceCents + amountCents,
          updatedAt: serverTimestamp(),
        });

      tx.set(txRef, {
        txId,
        type: 'transfer',
        status,
        amountCents,
        note: note || 'ClearLedger transfer',
        senderUid: senderData.uid,
        senderUsername: senderData.username,
        senderDisplayName: senderData.displayName,
        senderWalletId: senderData.walletId,
        recipientUid: recipient.uid,
        recipientUsername: recipient.username,
        recipientDisplayName: recipient.displayName,
        recipientWalletId: recipient.walletId,
        participants: [senderData.uid, recipient.uid],
        failureReason: '',
        isDemo: false,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        notifId,
        recipientUid: recipient.uid,
        title: `You received $${(amountCents / 100).toFixed(2)}`,
        body: note
          ? `${senderData.displayName} ($${senderData.username}) — "${note}"`
          : `${senderData.displayName} ($${senderData.username}) sent you funds.`,
        category: 'transfer',
        read: false,
        relatedTxId: txId,
        createdAt: serverTimestamp(),
      });
    });

    return { txId, status };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('frozen') ||
        err.message.includes('Insufficient') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'transactions');
  }
}

export async function recordFailedTransferAttempt(params: {
  sender: UserWallet;
  recipientLabel: string;
  recipientWalletId?: string;
  amountCents: number;
  note: string;
  reason: string;
}): Promise<void> {
  const { sender, recipientLabel, recipientWalletId, amountCents, note, reason } = params;
  const txId = generateId('tx');
  try {
    await setDoc(doc(db, 'transactions', txId), {
      txId,
      type: 'transfer',
      status: 'failed',
      amountCents: Math.max(100, Math.round(amountCents)),
      note: note.trim().slice(0, MAX_NOTE_LENGTH) || 'Attempted transfer',
      senderUid: sender.uid,
      senderUsername: sender.username,
      senderDisplayName: sender.displayName,
      senderWalletId: sender.walletId,
      recipientUid: 'unfulfilled',
      recipientUsername: recipientLabel.replace(/^[@$]+/, '').slice(0, 20) || 'unknown',
      recipientDisplayName: recipientLabel.slice(0, 50) || 'Recipient',
      recipientWalletId: recipientWalletId || 'N/A',
      participants: [sender.uid],
      failureReason: reason.slice(0, 195),
      isDemo: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit of failed attempt
  }
}

export async function requestWithdrawal(params: {
  wallet: UserWallet;
  amountCents: number;
  destination: string;
}): Promise<void> {
  const { wallet } = params;
  if (wallet.status === 'frozen') {
    throw new Error('Withdrawals are blocked while your wallet is frozen.');
  }
  const safeCents = Math.round(params.amountCents);
  if (!Number.isSafeInteger(safeCents) || safeCents <= 0) {
    throw new Error('Enter a valid withdrawal amount greater than $0.00.');
  }
  const destination = params.destination.trim().slice(0, 60) || 'External bank account';

  const txId = generateId('tx');
  const notifId = generateId('ntf');
  const userRef = doc(db, 'users', wallet.uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('Wallet not found.');
      const current = snap.data() as UserWallet;
      if (current.status === 'frozen') {
        throw new Error('Wallet is frozen. Withdrawals are disabled.');
      }
      if (current.availableBalanceCents < safeCents) {
        throw new Error('Insufficient available balance for withdrawal.');
      }
      tx.update(userRef, {
        availableBalanceCents: current.availableBalanceCents - safeCents,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'transactions', txId), {
        txId,
        type: 'withdrawal',
        status: 'pending',
        amountCents: safeCents,
        note: `Withdrawal request to ${destination}`.slice(0, MAX_NOTE_LENGTH),
        senderUid: wallet.uid,
        senderUsername: wallet.username,
        senderDisplayName: wallet.displayName,
        senderWalletId: wallet.walletId,
        recipientUid: 'external_bank',
        recipientUsername: 'bank_payout',
        recipientDisplayName: destination,
        recipientWalletId: 'EXTERNAL-ACH',
        participants: [wallet.uid],
        failureReason: '',
        isDemo: false,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: wallet.uid,
        title: `Withdrawal requested: $${(safeCents / 100).toFixed(2)}`,
        body: `Pending payout to ${destination}. An administrator will confirm settlement or return funds if rejected.`,
        category: 'wallet',
        read: false,
        relatedTxId: txId,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('frozen') || err.message.includes('Insufficient'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${wallet.uid}`);
  }
}

export async function updateProfileSettings(params: {
  uid: string;
  walletId: string;
  displayName: string;
  notifyOnReceive: boolean;
  notifyOnSecurity: boolean;
  twoFactorEnabled: boolean;
}): Promise<void> {
  const displayName = params.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  if (displayName.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.uid), {
    displayName,
    notifyOnReceive: params.notifyOnReceive,
    notifyOnSecurity: params.notifyOnSecurity,
    twoFactorEnabled: params.twoFactorEnabled,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'directory', params.walletId), {
    displayName,
    initials: getInitials(displayName),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function markAllNotificationsRead(notifIds: string[]): Promise<void> {
  if (notifIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of notifIds) {
    batch.update(doc(db, 'notifications', id), { read: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// =============================================================================
// ADMIN OPERATIONS — Freeze, 6-Digit Authorization Codes, Audit Logs, Seeding
// =============================================================================

export async function adminFreezeWallet(params: {
  adminUser: User;
  target: UserWallet;
  reason: string;
}): Promise<{ movedCents: number }> {
  const { adminUser, target } = params;
  const reason = params.reason.trim().slice(0, 230) || 'Administrative security review';
  const userRef = doc(db, 'users', target.uid);
  const notifId = generateId('ntf');
  const logId = generateId('log');

  try {
    let movedCents = 0;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User wallet not found.');
      const current = snap.data() as UserWallet;

      if (current.status === 'frozen' && current.availableBalanceCents === 0) {
        throw new Error('This wallet is already fully locked.');
      }

      movedCents = current.availableBalanceCents;
      const nextFrozen = current.frozenBalanceCents + movedCents;

      tx.update(userRef, {
        status: 'frozen',
        availableBalanceCents: 0,
        frozenBalanceCents: nextFrozen,
        freezeReason: reason,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: current.uid,
        title: 'Wallet locked by administrator',
        body: `All funds ($${(nextFrozen / 100).toFixed(2)}) are temporarily locked and unavailable for transfers or withdrawals. Reason: ${reason}. No fees are ever charged to unlock your wallet.`.slice(0, 240),
        category: 'security',
        read: false,
        relatedTxId: '',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        logId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'wallet_freeze' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Locked entire balance ($${(nextFrozen / 100).toFixed(2)} total frozen, $${(movedCents / 100).toFixed(2)} newly moved). Reason: ${reason}`.slice(0, 320),
        createdAt: serverTimestamp(),
      });
    });

    return { movedCents };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('already') || err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${target.uid}`);
  }
}

export async function adminReleaseHold(params: {
  adminUser: User;
  target: UserWallet;
  percentage: number;
  note?: string;
}): Promise<{ releasedCents: number; remainingFrozenCents: number }> {
  const { adminUser, target } = params;
  const pct = params.percentage;
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    throw new Error('Enter a release percentage between 1% and 100%.');
  }
  const note = (params.note ?? '').trim().slice(0, 180) || 'Administrative review completed';
  const userRef = doc(db, 'users', target.uid);
  const notifId = generateId('ntf');
  const logId = generateId('log');

  try {
    let releasedCents = 0;
    let remainingFrozenCents = 0;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User wallet not found.');
      const current = snap.data() as UserWallet;
      if (current.frozenBalanceCents <= 0) {
        throw new Error('This wallet has no held or frozen balance to release.');
      }

      releasedCents =
        pct >= 100
          ? current.frozenBalanceCents
          : Math.min(
              current.frozenBalanceCents,
              Math.max(1, Math.round(current.frozenBalanceCents * (pct / 100))),
            );
      remainingFrozenCents = current.frozenBalanceCents - releasedCents;
      const nextAvailable = current.availableBalanceCents + releasedCents;

      tx.update(userRef, {
        status: remainingFrozenCents === 0 ? 'active' : current.status,
        availableBalanceCents: nextAvailable,
        frozenBalanceCents: remainingFrozenCents,
        freezeReason: remainingFrozenCents === 0 ? '' : current.freezeReason,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: current.uid,
        title: remainingFrozenCents === 0 ? 'Reserve hold released' : `Partial hold released (${pct}%)`,
        body: `$${(releasedCents / 100).toFixed(2)} has been returned to your available balance. ${note}.`.slice(0, 240),
        category: 'security',
        read: false,
        relatedTxId: '',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        logId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'wallet_unfreeze' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Released $${(releasedCents / 100).toFixed(2)} (${pct}%) from hold to available balance. Remaining held: $${(remainingFrozenCents / 100).toFixed(2)}. Note: ${note}`.slice(0, 320),
        createdAt: serverTimestamp(),
      });
    });

    return { releasedCents, remainingFrozenCents };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('no held') || err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${target.uid}`);
  }
}

export async function adminGenerateUnlockCode(params: {
  adminUser: User;
  target: UserWallet;
  note: string;
}): Promise<UnlockCode> {
  const { adminUser, target } = params;
  const code = generateSixDigitCode();
  const codeId = `${target.uid}_${code}`;
  const logId = generateId('log');
  const expiresAtMs = Date.now() + 15 * 60 * 1000; // 15-minute temporary prototype code
  const note = params.note.trim().slice(0, 190) || 'Temporary unlock authorization';

  const batch = writeBatch(db);
  batch.set(doc(db, 'unlock_codes', codeId), {
    codeId,
    targetUid: target.uid,
    targetUsername: target.username,
    targetWalletId: target.walletId,
    code,
    status: 'active',
    createdByUid: adminUser.uid,
    createdByEmail: adminUser.email ?? 'admin',
    verifiedByUid: '',
    verifiedByEmail: '',
    note,
    expiresAtMs,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', logId), {
    logId,
    actorUid: adminUser.uid,
    actorEmail: adminUser.email ?? 'admin',
    action: 'code_generated' satisfies AuditAction,
    targetUid: target.uid,
    targetUsername: target.username,
    targetWalletId: target.walletId,
    details: `Generated temporary 6-digit prototype authorization code (expires in 15 min). Note: ${note}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      codeId,
      targetUid: target.uid,
      targetUsername: target.username,
      targetWalletId: target.walletId,
      code,
      status: 'active',
      createdByUid: adminUser.uid,
      createdByEmail: adminUser.email ?? 'admin',
      verifiedByUid: '',
      verifiedByEmail: '',
      note,
      expiresAtMs,
      createdAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'unlock_codes');
  }
}

export async function adminRevokeUnlockCode(adminUser: User, record: UnlockCode): Promise<void> {
  const batch = writeBatch(db);
  const logId = generateId('log');
  batch.update(doc(db, 'unlock_codes', record.codeId), {
    status: 'revoked',
    verifiedByUid: adminUser.uid,
    verifiedByEmail: adminUser.email ?? 'admin',
  });
  batch.set(doc(db, 'audit_logs', logId), {
    logId,
    actorUid: adminUser.uid,
    actorEmail: adminUser.email ?? 'admin',
    action: 'code_revoked' satisfies AuditAction,
    targetUid: record.targetUid,
    targetUsername: record.targetUsername,
    targetWalletId: record.targetWalletId,
    details: `Revoked temporary authorization code ${record.codeId.slice(-6)}.`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `unlock_codes/${record.codeId}`);
  }
}

export async function adminVerifyCodeAndUnlock(params: {
  adminUser: User;
  target: UserWallet;
  codeInput: string;
}): Promise<void> {
  const { adminUser, target } = params;
  const code = params.codeInput.trim();
  if (!UNLOCK_CODE_PATTERN.test(code)) {
    throw new Error('Enter a valid 6-digit numeric authorization code.');
  }

  try {
    const q = query(
      collection(db, 'unlock_codes'),
      where('targetUid', '==', target.uid),
      where('status', '==', 'active'),
      limit(20),
    );
    const snap = await getDocs(q);
    const matching = snap.docs
      .map((d) => d.data() as UnlockCode)
      .find((entry) => entry.code === code);

    if (!matching) {
      const failLogId = generateId('log');
      await setDoc(doc(db, 'audit_logs', failLogId), {
        logId: failLogId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'code_failed' satisfies AuditAction,
        targetUid: target.uid,
        targetUsername: target.username,
        targetWalletId: target.walletId,
        details: 'Failed unlock verification attempt: no matching active 6-digit code.',
        createdAt: serverTimestamp(),
      });
      throw new Error('Invalid authorization code for this wallet.');
    }

    if (matching.expiresAtMs < Date.now()) {
      const expBatch = writeBatch(db);
      const expLogId = generateId('log');
      expBatch.update(doc(db, 'unlock_codes', matching.codeId), {
        status: 'expired',
        verifiedByUid: adminUser.uid,
        verifiedByEmail: adminUser.email ?? 'admin',
      });
      expBatch.set(doc(db, 'audit_logs', expLogId), {
        logId: expLogId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'code_failed' satisfies AuditAction,
        targetUid: target.uid,
        targetUsername: target.username,
        targetWalletId: target.walletId,
        details: 'Authorization code rejected because it expired.',
        createdAt: serverTimestamp(),
      });
      await expBatch.commit();
      throw new Error('This authorization code has expired. Generate a new code.');
    }

    const userRef = doc(db, 'users', target.uid);
    const codeRef = doc(db, 'unlock_codes', matching.codeId);
    const notifId = generateId('ntf');
    const verifyLogId = generateId('log');
    const unlockLogId = generateId('log');

    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User wallet not found.');
      const current = userSnap.data() as UserWallet;
      const restoredCents = current.frozenBalanceCents;

      tx.update(codeRef, {
        status: 'used',
        verifiedByUid: adminUser.uid,
        verifiedByEmail: adminUser.email ?? 'admin',
      });

      tx.update(userRef, {
        status: 'active',
        availableBalanceCents: current.availableBalanceCents + restoredCents,
        frozenBalanceCents: 0,
        freezeReason: '',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: current.uid,
        title: 'Wallet restriction removed',
        body: `Your wallet is active again and $${(restoredCents / 100).toFixed(2)} has been restored to your available balance.`,
        category: 'security',
        read: false,
        relatedTxId: '',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', verifyLogId), {
        logId: verifyLogId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'code_verified' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Verified temporary 6-digit authorization code (${matching.codeId.slice(-6)}).`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', unlockLogId), {
        logId: unlockLogId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'wallet_unfreeze' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Restored $${(restoredCents / 100).toFixed(2)} to available balance after authorization.`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Invalid authorization') ||
        err.message.includes('expired') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `unlock_codes`);
  }
}

export async function userVerifyCodeAndUnlock(params: {
  user: UserWallet;
  userEmail: string;
  codeInput: string;
}): Promise<number> {
  const { user, userEmail } = params;
  const code = params.codeInput.trim();
  if (!UNLOCK_CODE_PATTERN.test(code)) {
    throw new Error('Enter a valid 6-digit numeric authorization code.');
  }

  const codeId = `${user.uid}_${code}`;
  const codeRef = doc(db, 'unlock_codes', codeId);
  const userRef = doc(db, 'users', user.uid);
  const notifId = generateId('ntf');
  const verifyLogId = generateId('log');
  const unlockLogId = generateId('log');

  try {
    let restoredCents = 0;
    await runTransaction(db, async (tx) => {
      const codeSnap = await tx.get(codeRef);
      if (!codeSnap.exists()) {
        throw new Error('Invalid authorization code. Check the 6-digit code from your administrator.');
      }
      const codeData = codeSnap.data() as UnlockCode;
      if (codeData.targetUid !== user.uid) {
        throw new Error('This authorization code does not belong to your wallet.');
      }
      if (codeData.status !== 'active') {
        throw new Error('This authorization code has already been used or revoked.');
      }
      if (codeData.expiresAtMs < Date.now()) {
        throw new Error('This authorization code has expired. Ask your administrator for a new code.');
      }

      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Wallet not found.');
      }
      const current = userSnap.data() as UserWallet;
      if (current.status !== 'frozen') {
        throw new Error('Your wallet is already active.');
      }
      restoredCents = current.frozenBalanceCents;

      tx.update(codeRef, {
        status: 'used',
        verifiedByUid: user.uid,
        verifiedByEmail: userEmail || current.email,
      });

      tx.update(userRef, {
        status: 'active',
        availableBalanceCents: current.availableBalanceCents + restoredCents,
        frozenBalanceCents: 0,
        freezeReason: '',
        lastUnlockCodeId: codeId,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: current.uid,
        title: 'Wallet unlocked',
        body: `Your 6-digit authorization code was verified. $${(restoredCents / 100).toFixed(2)} is now available in your balance.`,
        category: 'security',
        read: false,
        relatedTxId: '',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', verifyLogId), {
        logId: verifyLogId,
        actorUid: user.uid,
        actorEmail: userEmail || current.email,
        action: 'code_verified' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Wallet owner verified 6-digit unlock authorization code (${codeId.slice(-6)}).`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', unlockLogId), {
        logId: unlockLogId,
        actorUid: user.uid,
        actorEmail: userEmail || current.email,
        action: 'wallet_unfreeze' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Unlocked $${(restoredCents / 100).toFixed(2)} to available balance using admin-generated code.`,
        createdAt: serverTimestamp(),
      });
    });

    return restoredCents;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Invalid authorization') ||
        err.message.includes('does not belong') ||
        err.message.includes('already been used') ||
        err.message.includes('expired') ||
        err.message.includes('already active') ||
        err.message.includes('not found'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `unlock_codes/${codeId}`);
  }
}

export async function adminRecordDeposit(params: {
  adminUser: User;
  target: UserWallet;
  amountCents: number;
  transactionName: string;
  reference: string;
  creditTarget?: 'available' | 'frozen';
}): Promise<void> {
  const { adminUser, target } = params;
  const creditTarget = params.creditTarget === 'frozen' ? 'frozen' : 'available';
  const safeCents = Math.round(params.amountCents);
  if (!Number.isSafeInteger(safeCents) || safeCents <= 0) {
    throw new Error('Enter a valid amount greater than $0.00.');
  }
  const transactionName = params.transactionName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  if (!transactionName) {
    throw new Error('Enter a transaction name.');
  }
  const senderHandle =
    transactionName
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'deposit';
  const reference = params.reference.trim().slice(0, MAX_NOTE_LENGTH) || transactionName;
  const txId = generateId('tx');
  const notifId = generateId('ntf');
  const logId = generateId('log');
  const userRef = doc(db, 'users', target.uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) throw new Error('User wallet not found.');
      const current = snap.data() as UserWallet;

      const currentFieldCents =
        creditTarget === 'frozen' ? current.frozenBalanceCents : current.availableBalanceCents;
      const nextFieldCents = currentFieldCents + safeCents;
      if (!Number.isSafeInteger(nextFieldCents)) {
        throw new Error('Amount exceeds maximum supported numeric precision.');
      }

      tx.update(
        userRef,
        creditTarget === 'frozen'
          ? { frozenBalanceCents: nextFieldCents, updatedAt: serverTimestamp() }
          : { availableBalanceCents: nextFieldCents, updatedAt: serverTimestamp() },
      );

      tx.set(doc(db, 'transactions', txId), {
        txId,
        type: 'deposit',
        status: 'completed',
        amountCents: safeCents,
        note: reference,
        senderUid: adminUser.uid,
        senderUsername: senderHandle,
        senderDisplayName: transactionName,
        senderWalletId: 'TREASURY',
        recipientUid: current.uid,
        recipientUsername: current.username,
        recipientDisplayName: current.displayName,
        recipientWalletId: current.walletId,
        participants: [current.uid],
        failureReason: '',
        isDemo: false,
        createdAt: serverTimestamp(),
      });

      const balanceLabel = creditTarget === 'frozen' ? 'frozen balance' : 'available balance';
      tx.set(doc(db, 'notifications', notifId), {
        notifId,
        recipientUid: current.uid,
        title: `Funds added: $${(safeCents / 100).toFixed(2)}`.slice(0, 80),
        body: `${transactionName} — ${reference}. Credited to your ${balanceLabel}.`.slice(0, 240),
        category: 'wallet',
        read: false,
        relatedTxId: txId,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        logId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'wallet_deposit' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details: `Added $${(safeCents / 100).toFixed(2)} as "${transactionName}" to ${balanceLabel}. Reference: ${reference}`.slice(0, 320),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') || err.message.includes('exceed'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${target.uid}`);
  }
}

export async function adminSettleWithdrawal(params: {
  adminUser: User;
  txRecord: {
    txId: string;
    senderUid: string;
    senderUsername: string;
    senderWalletId: string;
    amountCents: number;
    note: string;
    status: string;
  };
  outcome: 'completed' | 'failed';
  reason?: string;
}): Promise<void> {
  const { adminUser, txRecord, outcome } = params;
  if (txRecord.status !== 'pending') {
    throw new Error('Only pending withdrawal requests can be settled.');
  }

  const txRef = doc(db, 'transactions', txRecord.txId);
  const userRef = doc(db, 'users', txRecord.senderUid);
  const notifId = generateId('ntf');
  const logId = generateId('log');
  const reason = (params.reason ?? '').trim().slice(0, 190) || 'Declined by administrator';

  try {
    await runTransaction(db, async (tx) => {
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) throw new Error('Transaction not found.');
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('User wallet not found.');
      const current = userSnap.data() as UserWallet;

      if (outcome === 'completed') {
        tx.update(txRef, { status: 'completed', failureReason: '' });
        tx.set(doc(db, 'notifications', notifId), {
          notifId,
          recipientUid: current.uid,
          title: `Withdrawal completed: $${(txRecord.amountCents / 100).toFixed(2)}`,
          body: 'Your payout request has been marked settled.',
          category: 'wallet',
          read: false,
          relatedTxId: txRecord.txId,
          createdAt: serverTimestamp(),
        });
      } else {
        tx.update(txRef, { status: 'failed', failureReason: reason });
        tx.update(userRef, {
          availableBalanceCents: current.availableBalanceCents + txRecord.amountCents,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'notifications', notifId), {
          notifId,
          recipientUid: current.uid,
          title: `Withdrawal returned: $${(txRecord.amountCents / 100).toFixed(2)}`,
          body: `Your payout request was not settled (${reason}). Funds have been returned to your available balance.`,
          category: 'wallet',
          read: false,
          relatedTxId: txRecord.txId,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'audit_logs', logId), {
        logId,
        actorUid: adminUser.uid,
        actorEmail: adminUser.email ?? 'admin',
        action: 'withdrawal_settled' satisfies AuditAction,
        targetUid: current.uid,
        targetUsername: current.username,
        targetWalletId: current.walletId,
        details:
          outcome === 'completed'
            ? `Settled withdrawal ${txRecord.txId.slice(-6)} ($${(txRecord.amountCents / 100).toFixed(2)}).`
            : `Declined & refunded withdrawal ${txRecord.txId.slice(-6)} ($${(txRecord.amountCents / 100).toFixed(2)}). Reason: ${reason}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `transactions/${txRecord.txId}`);
  }
}

export async function adminResetAllData(adminUser: User): Promise<number> {
  const authorized = await checkIsAdmin(adminUser);
  if (!authorized) {
    throw new Error('Only the authorized administrator can reset application data.');
  }

  const collectionsToClear = [
    'transactions',
    'notifications',
    'unlock_codes',
    'audit_logs',
    'directory',
    'usernames',
    'users',
    'meta',
  ] as const;

  let totalDeleted = 0;

  for (const colName of collectionsToClear) {
    try {
      while (true) {
        const snap = await getDocs(query(collection(db, colName), limit(400)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const docSnap of snap.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        totalDeleted += snap.size;
        if (snap.size < 400) break;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, colName);
    }
  }

  return totalDeleted;
}

