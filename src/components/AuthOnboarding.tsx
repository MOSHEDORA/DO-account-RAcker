import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  KeyRound,
  Leaf,
  Pill,
  ShieldCheck,
  Shirt,
  Store,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { VERTICAL_THEMES } from '../config/verticalThemes';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { SUPPORTED_LANGUAGES, useTranslations } from '../i18n/translations';
import { normalizeStoreCode, resolveStoreByCodeOrId } from '../services/firestoreService';
import type {
  AssignableRole,
  BusinessType,
  LanguageCode,
  UserJoinRequest,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  lang: LanguageCode;
  onChangeLang: (l: LanguageCode) => void;
  authError: string | null;
  busy: boolean;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onGoogleSignIn,
  lang,
  onChangeLang,
  authError,
  busy,
}) => {
  const t = useTranslations(lang);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F4F7FB] via-slate-50 to-teal-50/50 flex flex-col justify-between" dir={SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.dir ?? 'ltr'}>
      <header className="flex items-center justify-between gap-8 px-6 lg:px-12 py-4 bg-white border-b border-slate-200 border-t-[3px] border-t-teal-600">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
            <Store className="w-4 h-4" />
          </span>
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display">
            DO-account-RAcker
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label className="sr-only" htmlFor="auth-lang">Language</label>
          <select
            id="auth-lang"
            value={lang}
            onChange={(e) => onChangeLang(e.target.value as LanguageCode)}
            className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            {SUPPORTED_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeLabel}
              </option>
            ))}
          </select>
          <PWAInstallButton label={t.installApp} />
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="text-xs font-semibold text-indigo-700 tracking-wide">
            Accounts · Stock · Customer Master · Automated GST
          </div>
          <h1 className="text-3xl lg:text-5xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
            {t.signInTitle}
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            {t.signInSubtitle}
          </p>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            {(
              [
                {
                  id: 'vegetable_market',
                  icon: Leaf,
                  title: 'Vegetable Market',
                  desc: 'Weight-based POS, daily mandi rates & spoilage tracking',
                  cardAccent: 'border-t-2 border-t-emerald-500 bg-gradient-to-br from-white to-emerald-50/40',
                  iconStyle: 'bg-emerald-100 text-emerald-700',
                },
                {
                  id: 'medical_shop',
                  icon: Pill,
                  title: 'Medical Shop',
                  desc: 'Batch/expiry watch, salt search & Rx references',
                  cardAccent: 'border-t-2 border-t-sky-500 bg-gradient-to-br from-white to-sky-50/40',
                  iconStyle: 'bg-sky-100 text-sky-700',
                },
                {
                  id: 'hardware_store',
                  icon: Wrench,
                  title: 'Hardware Store',
                  desc: 'Gauge/dimension specs & contractor credit ledgers',
                  cardAccent: 'border-t-2 border-t-indigo-500 bg-gradient-to-br from-white to-indigo-50/40',
                  iconStyle: 'bg-indigo-100 text-indigo-700',
                },
                {
                  id: 'clothing_boutique',
                  icon: Shirt,
                  title: 'Clothing Boutique',
                  desc: 'Size/color variants, fabric tags & alteration notes',
                  cardAccent: 'border-t-2 border-t-rose-500 bg-gradient-to-br from-white to-rose-50/40',
                  iconStyle: 'bg-rose-100 text-rose-700',
                },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <div key={v.id} className={`p-4 border border-slate-200 rounded-xl shadow-2xs ${v.cardAccent}`}>
                  <div className="flex items-center gap-2.5 text-slate-900 font-semibold text-sm mb-1.5">
                    <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${v.iconStyle}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <span>{v.title}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{v.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 border-t-[3px] border-t-teal-600 rounded-xl p-8 space-y-6 shadow-sm">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Sign in to Workspace</h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified Google identity powers role-based access control, cloud backups, and multi-device offline sync.
              </p>
            </div>

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void onGoogleSignIn()}
              className="w-full flex items-center justify-center gap-3 py-3 px-5 text-sm font-semibold text-white bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 disabled:opacity-60 rounded-lg transition-all shadow-xs"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{busy ? 'Authenticating...' : t.signInGoogle}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>IndexedDB offline queue with automatic cloud reconciliation</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>Keyboard-wedge barcode scanner &amp; 80mm thermal print ready</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>GSTR-1, GSTR-3B &amp; Tally-compatible XML exports</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="px-6 lg:px-12 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
        <span>DO-account-RAcker Retail Accounting &amp; Inventory</span>
        <span className="flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-teal-600" />
          Multi-language · Offline PWA · RBAC Audit Trail
        </span>
      </footer>
    </div>
  );
};

interface OnboardingProps {
  lang: LanguageCode;
  userEmail: string;
  userUid: string;
  joinRequests: UserJoinRequest[];
  initialJoinCode?: string;
  hasExistingMemberships?: boolean;
  onBackToWorkspace?: () => void;
  onCreateStore: (params: {
    name: string;
    businessType: BusinessType;
    gstin: string;
    stateCode: string;
    currency: string;
    address: string;
    phone: string;
    defaultTaxInclusive: boolean;
  }) => Promise<void>;
  onRequestOrJoinStore: (params: {
    codeOrId: string;
    requestedRole: AssignableRole;
    message: string;
  }) => Promise<{
    outcome: 'joined' | 'requested';
    storeId: string;
    storeCode: string;
    storeName: string;
  }>;
  onEnterApprovedStore: (storeId: string) => Promise<void>;
  onDismissJoinRequest: (storeId: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const BUSINESS_ICONS: Record<BusinessType, React.FC<{ className?: string }>> = {
  vegetable_market: Leaf,
  medical_shop: Pill,
  hardware_store: Wrench,
  clothing_boutique: Shirt,
};

export const StoreOnboarding: React.FC<OnboardingProps> = ({
  lang,
  userEmail,
  userUid,
  joinRequests,
  initialJoinCode = '',
  hasExistingMemberships = false,
  onBackToWorkspace,
  onCreateStore,
  onRequestOrJoinStore,
  onEnterApprovedStore,
  onDismissJoinRequest,
  onSignOut,
}) => {
  const t = useTranslations(lang);
  const [mode, setMode] = useState<'create' | 'join'>(
    initialJoinCode || joinRequests.length > 0 ? 'join' : 'create'
  );
  const [businessType, setBusinessType] = useState<BusinessType>('medical_shop');
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27-MH');
  const [currency, setCurrency] = useState('INR');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [defaultTaxInclusive, setDefaultTaxInclusive] = useState(false);

  const [joinCodeOrId, setJoinCodeOrId] = useState(initialJoinCode);
  const [requestedRole, setRequestedRole] = useState<AssignableRole>('cashier');
  const [requestNote, setRequestNote] = useState('');
  const [resolvedPreview, setResolvedPreview] = useState<{
    storeId: string;
    storeCode: string;
    storeName: string;
    businessType: BusinessType | null;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialJoinCode) {
      setMode('join');
      setJoinCodeOrId(initialJoinCode);
    }
  }, [initialJoinCode]);

  useEffect(() => {
    const trimmed = joinCodeOrId.trim();
    if (!trimmed || trimmed.length < 4 || trimmed.startsWith('store_')) {
      setResolvedPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void resolveStoreByCodeOrId(trimmed)
        .then((res) => {
          if (res.matchedBy === 'code' && res.storeName) {
            setResolvedPreview({
              storeId: res.storeId,
              storeCode: res.storeCode,
              storeName: res.storeName,
              businessType: res.businessType,
            });
          } else {
            setResolvedPreview(null);
          }
        })
        .catch(() => setResolvedPreview(null));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [joinCodeOrId]);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter your business name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await onCreateStore({
        name: name.trim(),
        businessType,
        gstin: gstin.trim(),
        stateCode: stateCode.trim(),
        currency,
        address: address.trim(),
        phone: phone.trim(),
        defaultTaxInclusive,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create store profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeOrId.trim()) {
      setError('Enter the Easy Store Code (e.g. MED-4K8P) shared by your store Admin.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await onRequestOrJoinStore({
        codeOrId: joinCodeOrId.trim(),
        requestedRole,
        message: requestNote.trim(),
      });
      if (res.outcome === 'requested') {
        const label = res.storeCode ? `${res.storeName} (${res.storeCode})` : res.storeName;
        setSuccessMsg(
          `Access request sent to Admin for ${label}. Once Admin approves, your access unlocks automatically across all your devices.`
        );
        setRequestNote('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send store access request');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTheme = VERTICAL_THEMES[businessType];

  return (
    <div className="min-h-screen bg-[#F4F7FB] py-10 px-4 sm:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Signed in as <span className="text-slate-800 font-semibold">{userEmail}</span> · UID:{' '}
              <span className="font-mono text-indigo-700">{userUid}</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">{t.createStoreTitle}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {hasExistingMemberships && onBackToWorkspace && (
              <button
                type="button"
                onClick={onBackToWorkspace}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 bg-white rounded-lg whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Workspace
              </button>
            )}
            <div className="flex items-center p-1 bg-slate-200/80 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                New Business
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('join');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'join' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Join Team Store{joinRequests.length > 0 ? ` (${joinRequests.length})` : ''}
              </button>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg whitespace-nowrap shrink-0"
            >
              {t.signOut}
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mb-6 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
            {successMsg}
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={(e) => void handleSubmitCreate(e)} className={`bg-white border border-slate-200 ${selectedTheme.topAccentBorder} rounded-xl p-6 sm:p-8 space-y-8 shadow-xs`}>
            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-3">
                1. {t.selectBusinessType}
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                {(Object.keys(VERTICAL_CONFIGS) as BusinessType[]).map((key) => {
                  const cfg = VERTICAL_CONFIGS[key];
                  const cardTheme = VERTICAL_THEMES[key];
                  const Icon = BUSINESS_ICONS[key];
                  const active = businessType === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setBusinessType(key)}
                      className={`text-left p-4 rounded-xl border transition-all ${
                        active
                          ? cardTheme.cardSelected
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2.5 font-semibold text-sm text-slate-900">
                          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${cardTheme.iconBox}`}>
                            <Icon className="w-4 h-4" />
                          </span>
                          <span>{cfg.label}</span>
                        </div>
                        {active && <Check className={`w-4 h-4 shrink-0 ${cardTheme.accentText}`} />}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{cfg.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-name">
                  {t.storeName} *
                </label>
                <input
                  id="store-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`e.g. ${VERTICAL_CONFIGS[businessType].shortLabel} Center`}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-gstin">
                  {t.gstinLabel}
                </label>
                <input
                  id="store-gstin"
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27AABCU9603R1ZM"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-state">
                  State / Tax Region Code
                </label>
                <input
                  id="store-state"
                  type="text"
                  maxLength={20}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-currency">
                  Ledger Currency
                </label>
                <select
                  id="store-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 bg-white"
                >
                  <option value="INR">INR (₹) — Indian Rupee</option>
                  <option value="USD">USD ($) — US Dollar</option>
                  <option value="EUR">EUR (€) — Euro</option>
                  <option value="AED">AED — UAE Dirham</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-phone">
                  Business Phone
                </label>
                <input
                  id="store-phone"
                  type="text"
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98000 00000"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="store-address">
                  Store Address
                </label>
                <input
                  id="store-address"
                  type="text"
                  maxLength={240}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Shop / Building, Street, City"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-100">
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defaultTaxInclusive}
                    onChange={(e) => setDefaultTaxInclusive(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Prices include GST by default (MRP inclusive billing)</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 ${selectedTheme.primaryBtn}`}
              >
                <Building2 className="w-4 h-4" />
                <span>{submitting ? 'Provisioning...' : t.createStoreBtn}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={(e) => void handleSubmitJoin(e)} className="lg:col-span-7 bg-white border border-slate-200 border-t-[3px] border-t-teal-600 rounded-xl p-6 sm:p-8 space-y-5 shadow-xs">
              <div className="flex items-center gap-2.5 text-slate-900 font-semibold">
                <KeyRound className="w-4 h-4 text-teal-700" />
                <span>Request Access to an Existing Store</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Enter the short <strong className="text-slate-900">Easy Store Code</strong> (e.g. <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">MED-4K8P</span>) or Store ID from your Admin. Your request will go straight to the Admin for approval.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="join-store-id">
                  Easy Store Code or Store ID *
                </label>
                <input
                  id="join-store-id"
                  type="text"
                  required
                  value={joinCodeOrId}
                  onChange={(e) => setJoinCodeOrId(e.target.value)}
                  onBlur={() => {
                    if (joinCodeOrId.trim() && !joinCodeOrId.trim().startsWith('store_')) {
                      setJoinCodeOrId(normalizeStoreCode(joinCodeOrId));
                    }
                  }}
                  placeholder="MED-4K8P (or store_...)"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {resolvedPreview && (
                  <div className="mt-2 p-2.5 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900 flex items-center justify-between gap-2">
                    <span>
                      Matched Store: <strong>{resolvedPreview.storeName}</strong>
                      {resolvedPreview.businessType ? ` · ${VERTICAL_CONFIGS[resolvedPreview.businessType].shortLabel}` : ''}
                    </span>
                    <span className="font-mono font-semibold text-teal-800">{resolvedPreview.storeCode}</span>
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="join-role">
                    Requested Role
                  </label>
                  <select
                    id="join-role"
                    value={requestedRole}
                    onChange={(e) => setRequestedRole(e.target.value as AssignableRole)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="cashier">Cashier (POS Billing &amp; Parties)</option>
                    <option value="manager">Manager (Stock, Bills &amp; Reports)</option>
                    <option value="accountant">Accountant (GST, Daybook &amp; Audit)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="join-note">
                    Note for Admin (Optional)
                  </label>
                  <input
                    id="join-note"
                    type="text"
                    maxLength={240}
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                    placeholder="e.g. Evening counter billing staff"
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {submitting ? 'Sending Request...' : 'Send Access Request to Admin'}
              </button>
            </form>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  My Access Requests ({joinRequests.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Updates live across all your devices once Admin approves.
                </p>
              </div>

              {joinRequests.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg px-4">
                  No pending store requests yet. Enter a store&apos;s Easy Store Code on the left to request access.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {joinRequests.map((req) => (
                    <div key={req.storeId} className="py-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{req.storeName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {req.storeCode ? `Code: ${req.storeCode}` : req.storeId} · Requested: {req.requestedRole}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDismissJoinRequest(req.storeId)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded shrink-0"
                          title="Remove request"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {req.message && (
                        <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded">
                          &ldquo;{req.message}&rdquo;
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {req.status === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            Pending Admin Approval
                          </span>
                        )}
                        {req.status === 'approved' && (
                          <>
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              Approved ({req.approvedRole || req.requestedRole})
                            </span>
                            <button
                              type="button"
                              onClick={() => void onEnterApprovedStore(req.storeId)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap shrink-0"
                            >
                              Enter Store
                            </button>
                          </>
                        )}
                        {req.status === 'rejected' && (
                          <>
                            <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              Declined by Admin
                            </span>
                            <button
                              type="button"
                              onClick={() => setJoinCodeOrId(req.storeCode || req.storeId)}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
                            >
                              Request Again
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

