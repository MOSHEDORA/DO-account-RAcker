import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  BookOpen,
  Check,
  Copy,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Store,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { auth, db, forceCloudSync, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { resolveMemberPermissions } from './config/permissions';
import { VERTICAL_THEMES } from './config/verticalThemes';
import { VERTICAL_CONFIGS } from './config/verticals';
import { SUPPORTED_LANGUAGES, useTranslations } from './i18n/translations';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  createStoreProfile,
  dismissUserJoinRequest,
  ensureStoreCode,
  ensureUserProfile,
  joinExistingStore,
  normalizeStoreCode,
  requestStoreAccess,
  syncOwnedStoreMembership,
  updateStoreSettings,
  updateUserPreferences,
} from './services/firestoreService';
import type {
  AssignableRole,
  AuditLog,
  BusinessType,
  Customer,
  IntegrationConfig,
  Invoice,
  LanguageCode,
  LedgerEntry,
  Product,
  StoreAccessRequest,
  StoreMember,
  StoreProfile,
  UserJoinRequest,
  UserMembership,
  UserProfile,
  UserRole,
  WidgetId,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen, StoreOnboarding } from './components/AuthOnboarding';
import { DashboardView } from './components/DashboardView';
import { PosBillingView } from './components/PosBillingView';
import { StockInventoryView } from './components/StockInventoryView';
import { CustomersAccountsView } from './components/CustomersAccountsView';
import { GstReportsView } from './components/GstReportsView';
import { AdminSecurityView } from './components/AdminSecurityView';
import { PWAInstallButton } from './components/PWAInstallButton';

type NavTab = 'dashboard' | 'pos' | 'stock' | 'customers' | 'accounts' | 'gst' | 'reports' | 'admin';

function MainWorkspace() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [lang, setLang] = useState<LanguageCode>('en');
  const t = useTranslations(lang);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [membershipsLoaded, setMembershipsLoaded] = useState(false);
  const [joinRequests, setJoinRequests] = useState<UserJoinRequest[]>([]);
  const [initialJoinCode, setInitialJoinCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const param = new URLSearchParams(window.location.search).get('join');
    return param ? normalizeStoreCode(param) : '';
  });

  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  const [showCreateStore, setShowCreateStore] = useState(() => Boolean(initialJoinCode));
  const [copiedSidebarCode, setCopiedSidebarCode] = useState(false);

  const [storeProfile, setStoreProfile] = useState<StoreProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [members, setMembers] = useState<StoreMember[]>([]);
  const [accessRequests, setAccessRequests] = useState<StoreAccessRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>([]);
  const [pendingByScope, setPendingByScope] = useState<Record<string, boolean>>({});
  const [syncingNow, setSyncingNow] = useState(false);

  const hasPendingWrites = useMemo(
    () => Object.values(pendingByScope).some(Boolean),
    [pendingByScope]
  );

  const setScopePending = useCallback((scope: string, pending: boolean) => {
    setPendingByScope((prev) => (prev[scope] === pending ? prev : { ...prev, [scope]: pending }));
  }, []);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const lastRemoteActiveStoreRef = useRef<string | null>(null);
  const preferredActiveStoreRef = useRef<string | null>(null);
  const autoJoinedApprovedRef = useRef<Set<string>>(new Set());
  const backfilledStoreCodeRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        try {
          await ensureUserProfile(lang);
        } catch {
          // Will reconcile on subsequent snapshot / reconnect
        }
      } else {
        setUserProfile(null);
        setMemberships([]);
        setJoinRequests([]);
        setMembershipsLoaded(false);
        setActiveStoreId(null);
        setStoreProfile(null);
        setAccessRequests([]);
        setPendingByScope({});
        lastRemoteActiveStoreRef.current = null;
        preferredActiveStoreRef.current = null;
        autoJoinedApprovedRef.current.clear();
        backfilledStoreCodeRef.current.clear();
      }
    });
    return () => unsub();
  }, []);

  // Auto-flush and reconcile cloud sync when returning online or focusing tab across devices
  useEffect(() => {
    if (!authReady || !user) return;
    const triggerSync = () => {
      if (navigator.onLine) {
        void forceCloudSync();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync();
      }
    };
    window.addEventListener('online', triggerSync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', triggerSync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authReady, user]);

  // Listen to User Profile, Memberships, and Owned Stores for full cross-device sync
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', user.uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setUserProfile(data);
          if (data.preferredLang) setLang(data.preferredLang);
          if (data.activeStoreId) {
            preferredActiveStoreRef.current = data.activeStoreId;
            if (data.activeStoreId !== lastRemoteActiveStoreRef.current) {
              lastRemoteActiveStoreRef.current = data.activeStoreId;
              setActiveStoreId(data.activeStoreId);
            }
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
    );

    const unsubMemberships = onSnapshot(
      collection(db, 'users', user.uid, 'memberships'),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserMembership);
        setMemberships(list);
        setMembershipsLoaded(true);
        if (list.length > 0) {
          setActiveStoreId((prev) => {
            if (prev && list.some((m) => m.storeId === prev)) return prev;
            const preferred = preferredActiveStoreRef.current;
            if (preferred && list.some((m) => m.storeId === preferred)) return preferred;
            return list[0].storeId;
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/memberships`)
    );

    const unsubOwnedStores = onSnapshot(
      query(collection(db, 'stores'), where('ownerId', '==', user.uid)),
      (snap) => {
        for (const d of snap.docs) {
          const ownedStore = d.data() as StoreProfile;
          void syncOwnedStoreMembership(ownedStore);
        }
      },
      () => {
        // Non-fatal fallback; membership listener remains primary
      }
    );

    const unsubJoinRequests = onSnapshot(
      collection(db, 'users', user.uid, 'joinRequests'),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserJoinRequest);
        setJoinRequests(list);
      },
      () => {
        // Non-fatal if offline before first request
      }
    );

    return () => {
      unsubProfile();
      unsubMemberships();
      unsubOwnedStores();
      unsubJoinRequests();
    };
  }, [authReady, user]);

  // Automatically unlock and connect approved join requests across devices
  useEffect(() => {
    if (!authReady || !user || !membershipsLoaded || joinRequests.length === 0) return;
    for (const req of joinRequests) {
      if (
        req.status === 'approved' &&
        !memberships.some((m) => m.storeId === req.storeId) &&
        !autoJoinedApprovedRef.current.has(req.storeId)
      ) {
        autoJoinedApprovedRef.current.add(req.storeId);
        void joinExistingStore(req.storeId)
          .then((joinedId) => {
            preferredActiveStoreRef.current = joinedId;
            lastRemoteActiveStoreRef.current = joinedId;
            setActiveStoreId(joinedId);
            if (memberships.length === 0) {
              setShowCreateStore(false);
            }
          })
          .catch(() => {
            autoJoinedApprovedRef.current.delete(req.storeId);
          });
      }
    }
  }, [authReady, user, membershipsLoaded, joinRequests, memberships]);

  // Listen to Active Store Core Collections
  useEffect(() => {
    if (!authReady || !user || !activeStoreId) return;

    setPendingByScope({});
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'stores', activeStoreId),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('store', snap.metadata.hasPendingWrites);
          if (snap.exists()) {
            setStoreProfile(snap.data() as StoreProfile);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `stores/${activeStoreId}`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stores', activeStoreId, 'products'), orderBy('name', 'asc')),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('products', snap.metadata.hasPendingWrites);
          setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/products`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stores', activeStoreId, 'customers'), orderBy('name', 'asc')),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('customers', snap.metadata.hasPendingWrites);
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/customers`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stores', activeStoreId, 'invoices'), orderBy('createdAt', 'desc'), limit(500)),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('invoices', snap.metadata.hasPendingWrites);
          setInvoices(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/invoices`)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stores', activeStoreId, 'ledgerEntries'), orderBy('createdAt', 'desc'), limit(500)),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('ledgerEntries', snap.metadata.hasPendingWrites);
          setLedgerEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/ledgerEntries`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'stores', activeStoreId, 'members'),
        { includeMetadataChanges: true },
        (snap) => {
          setScopePending('members', snap.metadata.hasPendingWrites);
          setMembers(snap.docs.map((d) => d.data() as StoreMember));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/members`)
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, user, activeStoreId, setScopePending]);

  const isAppAdmin = (user?.email || '').trim().toLowerCase() === 'pauljoshidoddi0@gmail.com';

  const activeMember = useMemo(
    () => members.find((m) => m.uid === user?.uid) ?? null,
    [members, user?.uid]
  );

  const activeRole: UserRole = useMemo(() => {
    if (activeMember) return activeMember.role;
    return memberships.find((m) => m.storeId === activeStoreId)?.role ?? 'owner';
  }, [activeMember, memberships, activeStoreId]);

  const activePermissions = useMemo(
    () => resolveMemberPermissions(activeMember, activeRole),
    [activeMember, activeRole]
  );

  const pendingRequestsCount = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending').length,
    [accessRequests]
  );

  // Ensure existing stores automatically receive an Easy Store Code once
  useEffect(() => {
    if (!authReady || !user || !storeProfile) return;
    const canBackfill = storeProfile.ownerId === user.uid || isAppAdmin;
    if (
      canBackfill &&
      !storeProfile.storeCode &&
      !backfilledStoreCodeRef.current.has(storeProfile.storeId)
    ) {
      backfilledStoreCodeRef.current.add(storeProfile.storeId);
      void ensureStoreCode(storeProfile);
    }
  }, [authReady, user, storeProfile, isAppAdmin]);

  // Listen to Audit Logs, Integrations, & Store Access Requests gated by role/permissions
  useEffect(() => {
    if (!authReady || !user || !activeStoreId) return;
    const unsubs: Array<() => void> = [];

    if (activeRole === 'owner' || activeRole === 'manager' || isAppAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'stores', activeStoreId, 'accessRequests'), orderBy('createdAt', 'desc'), limit(100)),
          { includeMetadataChanges: true },
          (snap) => {
            setScopePending('accessRequests', snap.metadata.hasPendingWrites);
            setAccessRequests(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StoreAccessRequest, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/accessRequests`)
        )
      );
    } else {
      setScopePending('accessRequests', false);
      setAccessRequests([]);
    }

    if (activePermissions.viewAuditLogs) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'stores', activeStoreId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200)),
          { includeMetadataChanges: true },
          (snap) => {
            setScopePending('auditLogs', snap.metadata.hasPendingWrites);
            setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/auditLogs`)
        )
      );
    } else {
      setScopePending('auditLogs', false);
      setAuditLogs([]);
    }

    if (activePermissions.manageIntegrations) {
      unsubs.push(
        onSnapshot(
          collection(db, 'stores', activeStoreId, 'integrations'),
          { includeMetadataChanges: true },
          (snap) => {
            setScopePending('integrations', snap.metadata.hasPendingWrites);
            setIntegrations(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IntegrationConfig, 'id'>) })));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `stores/${activeStoreId}/integrations`)
        )
      );
    } else {
      setScopePending('integrations', false);
      setIntegrations([]);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [
    authReady,
    user,
    activeStoreId,
    activeRole,
    isAppAdmin,
    activePermissions.viewAuditLogs,
    activePermissions.manageIntegrations,
    setScopePending,
  ]);

  const handleSyncNow = async () => {
    setSyncingNow(true);
    try {
      await forceCloudSync();
    } finally {
      setSyncingNow(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not authorized for Firebase Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangeLang = async (nextLang: LanguageCode) => {
    setLang(nextLang);
    if (user) {
      await updateUserPreferences({ preferredLang: nextLang });
    }
  };

  const clearJoinQueryParam = () => {
    if (typeof window !== 'undefined' && window.location.search.includes('join=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState({}, '', url.toString());
    }
    setInitialJoinCode('');
  };

  const handleCreateStore = async (params: {
    name: string;
    businessType: BusinessType;
    gstin: string;
    stateCode: string;
    currency: string;
    address: string;
    phone: string;
    defaultTaxInclusive: boolean;
  }) => {
    const newId = await createStoreProfile(params);
    preferredActiveStoreRef.current = newId;
    lastRemoteActiveStoreRef.current = newId;
    setActiveStoreId(newId);
    setShowCreateStore(false);
    clearJoinQueryParam();
  };

  const handleRequestOrJoinStore = async (params: {
    codeOrId: string;
    requestedRole: AssignableRole;
    message: string;
  }) => {
    const res = await requestStoreAccess(params);
    if (res.outcome === 'joined') {
      preferredActiveStoreRef.current = res.storeId;
      lastRemoteActiveStoreRef.current = res.storeId;
      setActiveStoreId(res.storeId);
      setShowCreateStore(false);
      clearJoinQueryParam();
    }
    return res;
  };

  const handleEnterApprovedStore = async (storeId: string) => {
    const joinedId = await joinExistingStore(storeId);
    preferredActiveStoreRef.current = joinedId;
    lastRemoteActiveStoreRef.current = joinedId;
    setActiveStoreId(joinedId);
    setShowCreateStore(false);
    clearJoinQueryParam();
  };

  const handleSwitchStore = async (storeId: string) => {
    preferredActiveStoreRef.current = storeId;
    lastRemoteActiveStoreRef.current = storeId;
    setActiveStoreId(storeId);
    await updateUserPreferences({ activeStoreId: storeId });
    setActiveTab('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Initializing DO-account-RAcker Workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onGoogleSignIn={handleGoogleSignIn}
        lang={lang}
        onChangeLang={(l) => void handleChangeLang(l)}
        authError={authError}
        busy={authBusy}
      />
    );
  }

  if (!membershipsLoaded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Loading Business Profiles...
      </div>
    );
  }

  if (memberships.length === 0 || showCreateStore) {
    return (
      <StoreOnboarding
        lang={lang}
        userEmail={user.email || ''}
        userUid={user.uid}
        joinRequests={joinRequests}
        initialJoinCode={initialJoinCode}
        hasExistingMemberships={memberships.length > 0}
        onBackToWorkspace={() => {
          setShowCreateStore(false);
          clearJoinQueryParam();
        }}
        onCreateStore={handleCreateStore}
        onRequestOrJoinStore={handleRequestOrJoinStore}
        onEnterApprovedStore={handleEnterApprovedStore}
        onDismissJoinRequest={dismissUserJoinRequest}
        onSignOut={() => signOut(auth)}
      />
    );
  }

  if (!storeProfile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Syncing Store Ledger...
      </div>
    );
  }

  const vertical = VERTICAL_CONFIGS[storeProfile.businessType];
  const theme = VERTICAL_THEMES[storeProfile.businessType];
  const dir = SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.dir ?? 'ltr';

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    iconTint: string;
  }> = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard, iconTint: 'text-sky-400' },
    { id: 'pos', label: t.navPos, icon: Receipt, iconTint: 'text-emerald-400' },
    { id: 'stock', label: t.navStock, icon: Package, iconTint: 'text-amber-400' },
    { id: 'customers', label: t.navCustomers, icon: Users, iconTint: 'text-teal-400' },
    { id: 'accounts', label: t.navAccounts, icon: BookOpen, iconTint: 'text-indigo-400' },
    { id: 'gst', label: t.navGst, icon: FileSpreadsheet, iconTint: 'text-violet-400' },
    { id: 'reports', label: t.navReports, icon: BarChart3, iconTint: 'text-rose-400' },
    { id: 'admin', label: t.navAdmin, icon: ShieldCheck, iconTint: 'text-cyan-400' },
  ];

  const currentTabLabel = navItems.find((n) => n.id === activeTab)?.label ?? t.navDashboard;

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex app-workspace" dir={dir}>
      {/* Sidebar Navigation */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-slate-100 flex flex-col border-r border-slate-800/80 transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-xs ${theme.brandIconBg}`}>
              <Store className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight font-display text-white leading-tight truncate">
                DO-account-RAcker
              </div>
              <div className="text-[10px] font-medium text-slate-400 truncate">
                {vertical.shortLabel}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Store Profile Switcher */}
        <div className="px-4 py-3 border-b border-slate-800/80 space-y-2">
          <label className="block text-[11px] font-medium text-slate-400" htmlFor="store-switcher">
            Active Store ({vertical.shortLabel})
          </label>
          <select
            id="store-switcher"
            value={activeStoreId || ''}
            onChange={(e) => {
              if (e.target.value === '__new__') {
                setShowCreateStore(true);
              } else {
                void handleSwitchStore(e.target.value);
              }
            }}
            className={`w-full px-2.5 py-2 text-xs font-medium bg-slate-800/90 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 ${theme.ringFocus}`}
          >
            {memberships.map((m) => (
              <option key={m.storeId} value={m.storeId}>
                {m.storeName} ({m.role})
              </option>
            ))}
            <option value="__new__">+ Create or Join Store</option>
          </select>
          {storeProfile.storeCode && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-slate-900/80 border border-slate-800 text-[11px]">
              <span className="text-slate-400 truncate">
                Code: <strong className="font-mono text-teal-300">{storeProfile.storeCode}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(storeProfile.storeCode || '');
                  setCopiedSidebarCode(true);
                  window.setTimeout(() => setCopiedSidebarCode(false), 1800);
                }}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white shrink-0"
                title="Copy Easy Store Code"
              >
                {copiedSidebarCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedSidebarCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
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
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? theme.activeNav
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.iconTint}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'admin' && pendingRequestsCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums shrink-0">
                    {pendingRequestsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 space-y-3 text-xs">
          <div className="flex items-start justify-between gap-2 text-slate-400">
            <div className="min-w-0">
              <div className="font-medium text-slate-100 truncate">{userProfile?.displayName || user.displayName}</div>
              <div className="text-[11px] capitalize">
                Role: <span className="text-slate-200 font-medium">{activeRole}</span> ·{' '}
                <span className={isOnline ? (hasPendingWrites ? 'text-amber-400' : 'text-emerald-400') : 'text-amber-400'}>
                  {isOnline ? (hasPendingWrites ? t.pendingSync : t.syncedCloud) : 'Offline'}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={!isOnline || syncingNow}
              onClick={() => void handleSyncNow()}
              title="Sync cloud data across devices"
              aria-label="Sync cloud data across devices"
              className="p-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white disabled:opacity-40 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-slate-800/90 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
        <header className={`no-print bg-white border-b border-slate-200 ${theme.headerTopRule} px-4 sm:px-8 py-3.5 flex items-center justify-between gap-8`}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
              {storeProfile.name} <span className={`font-medium ${theme.accentText}`}>/ {currentTabLabel}</span>
            </span>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs font-medium text-slate-600 shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => void handleChangeLang(e.target.value as LanguageCode)}
              className={`px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 ${theme.ringFocus}`}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
            <PWAInstallButton label={t.installApp} />
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <Plus className="w-3.5 h-3.5" />
              {t.newInvoice}
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center gap-2 text-xs font-medium text-amber-800">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>{t.offlineMode}</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              key={storeProfile.storeId}
              store={storeProfile}
              role={activeRole}
              lang={lang}
              products={products}
              customers={customers}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
              onNavigate={(tab) => setActiveTab(tab)}
              onSaveWidgets={(widgets: WidgetId[]) =>
                updateStoreSettings(storeProfile.storeId, { widgetConfig: widgets }, activeRole, storeProfile.storeCode)
              }
            />
          )}

          {activeTab === 'pos' && (
            <PosBillingView
              key={storeProfile.storeId}
              store={storeProfile}
              role={activeRole}
              permissions={activePermissions}
              lang={lang}
              products={products}
              customers={customers}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
              integrations={integrations}
            />
          )}

          {activeTab === 'stock' && (
            <StockInventoryView
              key={storeProfile.storeId}
              store={storeProfile}
              role={activeRole}
              permissions={activePermissions}
              lang={lang}
              products={products}
              customers={customers}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
              integrations={integrations}
            />
          )}

          {(activeTab === 'customers' || activeTab === 'accounts') && (
            <CustomersAccountsView
              key={`${storeProfile.storeId}_${activeTab}`}
              mode={activeTab}
              store={storeProfile}
              role={activeRole}
              permissions={activePermissions}
              lang={lang}
              products={products}
              customers={customers}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
            />
          )}

          {(activeTab === 'gst' || activeTab === 'reports') && (
            <GstReportsView
              key={`${storeProfile.storeId}_${activeTab}`}
              mode={activeTab}
              store={storeProfile}
              lang={lang}
              products={products}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
            />
          )}

          {activeTab === 'admin' && (
            <AdminSecurityView
              key={storeProfile.storeId}
              store={storeProfile}
              role={activeRole}
              permissions={activePermissions}
              lang={lang}
              currentUserUid={user.uid}
              currentUserEmail={user.email || ''}
              members={members}
              accessRequests={accessRequests}
              auditLogs={auditLogs}
              integrations={integrations}
              products={products}
              customers={customers}
              invoices={invoices}
              ledgerEntries={ledgerEntries}
              hasPendingWrites={hasPendingWrites}
              isOnline={isOnline}
              onSyncNow={handleSyncNow}
              syncingNow={syncingNow}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainWorkspace />
    </ErrorBoundary>
  );
}
