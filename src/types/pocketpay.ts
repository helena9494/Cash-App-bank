import type { Timestamp } from 'firebase/firestore';

export type WalletStatus = 'active' | 'frozen';
export type UserRole = 'user' | 'admin';
export type TransactionType = 'transfer' | 'deposit' | 'withdrawal';
export type TransactionStatus = 'completed' | 'pending' | 'failed';
export type NotificationCategory = 'transfer' | 'security' | 'wallet' | 'system';
export type UnlockCodeStatus = 'active' | 'used' | 'expired' | 'revoked';
export type AuditAction =
  | 'wallet_freeze'
  | 'wallet_unfreeze'
  | 'wallet_deposit'
  | 'withdrawal_settled'
  | 'code_generated'
  | 'code_verified'
  | 'code_failed'
  | 'code_revoked'
  | 'admin_login';

export type UserTab = 'overview' | 'send' | 'activity' | 'notifications' | 'settings';
export type AdminTab = 'overview' | 'users' | 'transactions' | 'unlock' | 'logs';
export type WorkspaceMode = 'user' | 'admin';

export interface AdminRecord {
  uid: string;
  email: string;
  name: string;
  grantedBy: string;
  grantedAt: Timestamp | null;
}

export interface DirectoryEntry {
  walletId: string;
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  initials: string;
  avatarColor: string;
  isDemo: boolean;
  createdAt: Timestamp | null;
}

export interface UserWallet {
  uid: string;
  email: string;
  displayName: string;
  username: string;
  usernameLower: string;
  walletId: string;
  role: UserRole;
  availableBalanceCents: number;
  frozenBalanceCents: number;
  status: WalletStatus;
  freezeReason: string;
  currency: 'USD';
  isDemo: boolean;
  notifyOnReceive: boolean;
  notifyOnSecurity: boolean;
  twoFactorEnabled: boolean;
  lastUnlockCodeId?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TransactionRecord {
  txId: string;
  type: TransactionType;
  status: TransactionStatus;
  amountCents: number;
  note: string;
  senderUid: string;
  senderUsername: string;
  senderDisplayName: string;
  senderWalletId: string;
  recipientUid: string;
  recipientUsername: string;
  recipientDisplayName: string;
  recipientWalletId: string;
  participants: string[];
  failureReason: string;
  isDemo: boolean;
  createdAt: Timestamp | null;
}

export interface NotificationItem {
  notifId: string;
  recipientUid: string;
  title: string;
  body: string;
  category: NotificationCategory;
  read: boolean;
  relatedTxId: string;
  createdAt: Timestamp | null;
}

export interface UnlockCode {
  codeId: string;
  targetUid: string;
  targetUsername: string;
  targetWalletId: string;
  code: string;
  status: UnlockCodeStatus;
  createdByUid: string;
  createdByEmail: string;
  verifiedByUid: string;
  verifiedByEmail: string;
  note: string;
  expiresAtMs: number;
  createdAt: Timestamp | null;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: AuditAction;
  targetUid: string;
  targetUsername: string;
  targetWalletId: string;
  details: string;
  createdAt: Timestamp | null;
}
