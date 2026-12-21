import { useEffect, useRef, useState } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'framer-motion';
import { Check } from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  checkIsAdmin,
  ensureBootstrappedAdminRecord,
  loadDirectoryContacts,
} from './lib/pocketpayService';
import { getFriendlyError } from './lib/format';
import type {
  AuditLog,
  DirectoryEntry,
  NotificationItem,
  TransactionRecord,
  UnlockCode,
  UserWallet,
  WorkspaceMode,
} from './types/pocketpay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { UserDashboard } from './components/UserDashboard';
import { AdminDashboard } from './components/AdminDashboard';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('user');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const preserveAuthErrorRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);

  // User data
  const [walletLoaded, setWalletLoaded] = useState(false);
  const [wallet, setWallet] = useState<UserWallet | null>(null);
  const [userTxs, setUserTxs] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [contacts, setContacts] = useState<DirectoryEntry[]>([]);

  // Admin data
  const [adminUsers, setAdminUsers] = useState<UserWallet[]>([]);
  const [adminTxs, setAdminTxs] = useState<TransactionRecord[]>([]);
  const [unlockCodes, setUnlockCodes] = useState<UnlockCode[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (preserveAuthErrorRef.current) {
        preserveAuthErrorRef.current = false;
      } else {
        setAuthError(null);
      }

      if (!nextUser) {
        setIsAdmin(false);
        setWallet(null);
        setWalletLoaded(false);
        setUserTxs([]);
        setNotifications([]);
        setContacts([]);
        setAdminUsers([]);
        setAdminTxs([]);
        setUnlockCodes([]);
        setAuditLogs([]);
        setWorkspaceMode('user');
        setAuthReady(true);
        return;
      }

      try {
        const adminStatus = await checkIsAdmin(nextUser);
        setIsAdmin(adminStatus);
        if (adminStatus) {
          await ensureBootstrappedAdminRecord(nextUser, false);
        }
      } catch {
        setIsAdmin(false);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Subscribe to current user's wallet doc
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setWalletLoaded(false);
    const ref = doc(db, 'users', uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setWallet(snap.exists() ? (snap.data() as UserWallet) : null);
        setWalletLoaded(true);
      },
      (err) => {
        setWalletLoaded(true);
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      },
    );
    return unsub;
  }, [authReady, uid]);

  // Subscribe to user's transactions & notifications & load contacts
  useEffect(() => {
    if (!authReady || !uid || !wallet) return;

    const txQuery = query(
      collection(db, 'transactions'),
      where('participants', 'array-contains', uid),
      limit(100),
    );
    const unsubTx = onSnapshot(
      txQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as TransactionRecord)
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setUserTxs(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions'),
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(60),
    );
    const unsubNotif = onSnapshot(
      notifQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as NotificationItem)
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setNotifications(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
    );

    void loadDirectoryContacts(uid)
      .then(setContacts)
      .catch(() => setContacts([]));

    return () => {
      unsubTx();
      unsubNotif();
    };
  }, [authReady, uid, wallet?.walletId]);

  // Admin real-time subscriptions (only attached when authenticated & authorized admin & viewing admin console)
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || workspaceMode !== 'admin') return;

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserWallet)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setAdminUsers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
    );

    const unsubTxs = onSnapshot(
      query(collection(db, 'transactions'), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TransactionRecord)
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setAdminTxs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions'),
    );

    const unsubCodes = onSnapshot(
      query(collection(db, 'unlock_codes'), orderBy('expiresAtMs', 'desc'), limit(60)),
      (snap) => {
        setUnlockCodes(snap.docs.map((d) => d.data() as UnlockCode));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'unlock_codes'),
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'audit_logs'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AuditLog)
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs'),
    );

    return () => {
      unsubUsers();
      unsubTxs();
      unsubCodes();
      unsubLogs();
    };
  }, [authReady, uid, isAdmin, workspaceMode]);

  const handleSignIn = async (intent: 'user' | 'admin') => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const adminStatus = await checkIsAdmin(cred.user);
      setIsAdmin(adminStatus);

      if (intent === 'admin') {
        if (!adminStatus) {
          preserveAuthErrorRef.current = true;
          setAuthError('Access denied. The Cash App Admin Panel is restricted exclusively to marryni625@gmail.com.');
          setIsAdmin(false);
          setWorkspaceMode('user');
          await signOut(auth);
        } else {
          await ensureBootstrappedAdminRecord(cred.user, true);
          setWorkspaceMode('admin');
          showToast('Signed in to Cash App Admin Panel');
        }
      } else {
        setWorkspaceMode('user');
      }
    } catch (err) {
      setAuthError(getFriendlyError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Signed out');
  };

  const renderBody = () => {
    if (!authReady || (user && !walletLoaded)) {
      return (
        <div className="min-h-screen bg-[#F6F8F7] flex flex-col items-center justify-center p-6">
          <div className="w-10 h-10 rounded-xl bg-[#0B4D2B] text-white flex items-center justify-center font-bold text-lg mb-4">
            $
          </div>
          <p className="text-sm font-medium text-[#435249]">Loading Cash App…</p>
        </div>
      );
    }

    if (!user) {
      return (
        <AuthScreen
          onSignIn={handleSignIn}
          loading={authLoading}
          error={authError}
        />
      );
    }

    if (workspaceMode === 'admin' && isAdmin) {
      return (
        <AdminDashboard
          adminUser={user}
          users={adminUsers}
          transactions={adminTxs}
          unlockCodes={unlockCodes}
          auditLogs={auditLogs}
          hasOwnWallet={wallet !== null}
          onSwitchToUser={() => setWorkspaceMode('user')}
          onSignOut={() => void handleSignOut()}
          onToast={showToast}
        />
      );
    }

    if (!wallet) {
      return (
        <OnboardingScreen
          user={user}
          onComplete={(createdWallet) => {
            setWallet(createdWallet);
            showToast(`Wallet ${createdWallet.walletId} created`);
          }}
          onSignOut={() => void handleSignOut()}
        />
      );
    }

    return (
      <UserDashboard
        wallet={wallet}
        transactions={userTxs}
        notifications={notifications}
        contacts={contacts}
        isAdmin={isAdmin}
        onSwitchToAdmin={() => setWorkspaceMode('admin')}
        onSignOut={() => void handleSignOut()}
        onToast={showToast}
      />
    );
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
        {renderBody()}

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
