import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudDownload,
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Shield,
  Sliders,
  Trash2,
  Upload,
  Webhook,
  X,
} from 'lucide-react';
import {
  getDefaultPermissions,
  PERMISSION_DEFINITIONS,
  resolveMemberPermissions,
} from '../config/permissions';
import { VERTICAL_THEMES, pickAvatarTile } from '../config/verticalThemes';
import { useTranslations } from '../i18n/translations';
import {
  removeStoreMember,
  restoreFromBackupJson,
  saveIntegration,
  saveStoreMember,
  testDispatchIntegration,
  updateStoreSettings,
} from '../services/firestoreService';
import type {
  AuditLog,
  Customer,
  IntegrationConfig,
  Invoice,
  LanguageCode,
  LedgerEntry,
  MemberPermissions,
  Product,
  StoreMember,
  StoreProfile,
  UserRole,
} from '../types';
import {
  exportFullBackupJson,
  formatEventDate,
  getEffectiveDateObj,
  matchesDateRange,
} from '../utils/gstAndExport';
import { getMemberDependencies } from '../utils/referentialIntegrity';
import { ForeignKeyGuardModal } from './ForeignKeyGuardModal';

interface AdminSecurityViewProps {
  store: StoreProfile;
  role: UserRole;
  permissions: MemberPermissions;
  lang: LanguageCode;
  currentUserUid?: string;
  members: StoreMember[];
  auditLogs: AuditLog[];
  integrations: IntegrationConfig[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
  hasPendingWrites: boolean;
  isOnline: boolean;
  onSyncNow?: () => Promise<void>;
  syncingNow?: boolean;
}

export const AdminSecurityView: React.FC<AdminSecurityViewProps> = ({
  store,
  role,
  permissions,
  lang,
  currentUserUid,
  members,
  auditLogs,
  integrations,
  products,
  customers,
  invoices,
  ledgerEntries,
  hasPendingWrites,
  isOnline,
  onSyncNow,
  syncingNow = false,
}) => {
  const t = useTranslations(lang);
  const theme = VERTICAL_THEMES[store.businessType];
  const isOwner = role === 'owner';
  const isManager = role === 'owner' || role === 'manager';

  const [section, setSection] = useState<'rbac' | 'integrations' | 'backup' | 'audit' | 'settings'>('rbac');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Member form + granular permissions
  const [memberUid, setMemberUid] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('cashier');
  const [memberPerms, setMemberPerms] = useState<MemberPermissions>(getDefaultPermissions('cashier'));

  // Edit existing member permissions modal
  const [editingPermsMember, setEditingPermsMember] = useState<StoreMember | null>(null);
  const [draftPerms, setDraftPerms] = useState<MemberPermissions>(getDefaultPermissions('cashier'));

  // Member delete / revoke foreign-key guard modal
  const [memberGuardTarget, setMemberGuardTarget] = useState<{
    member: StoreMember;
    intent: 'delete' | 'revoke';
  } | null>(null);
  const [memberGuardError, setMemberGuardError] = useState<string | null>(null);

  const memberDependencyReport = useMemo(() => {
    if (!memberGuardTarget) return null;
    const rawReport = getMemberDependencies(
      memberGuardTarget.member,
      { invoices, ledgerEntries, products, customers, integrations, auditLogs },
      store.currency
    );
    if (memberGuardTarget.intent === 'revoke') {
      // Revoking access preserves foreign-key references, so allow confirmation after showing tagged records
      return {
        ...rawReport,
        blocked: false,
        blockReason: undefined,
        groups: rawReport.groups.map((g) => ({ ...g, blocking: false })),
      };
    }
    return rawReport;
  }, [
    memberGuardTarget,
    invoices,
    ledgerEntries,
    products,
    customers,
    integrations,
    auditLogs,
    store.currency,
  ]);

  // Integration form
  const [intName, setIntName] = useState('');
  const [intProvider, setIntProvider] = useState<IntegrationConfig['provider']>('webhook');
  const [intUrl, setIntUrl] = useState('');
  const [intTrigger, setIntTrigger] = useState<IntegrationConfig['eventTrigger']>('invoice_created');

  // Store settings form
  const [storeName, setStoreName] = useState(store.name);
  const [storeGstin, setStoreGstin] = useState(store.gstin);
  const [storeState, setStoreState] = useState(store.stateCode);
  const [storeAddress, setStoreAddress] = useState(store.address);
  const [storePhone, setStorePhone] = useState(store.phone);
  const [taxInclusive, setTaxInclusive] = useState(store.defaultTaxInclusive);

  useEffect(() => {
    setStoreName(store.name);
    setStoreGstin(store.gstin);
    setStoreState(store.stateCode);
    setStoreAddress(store.address);
    setStorePhone(store.phone);
    setTaxInclusive(store.defaultTaxInclusive);
  }, [
    store.storeId,
    store.name,
    store.gstin,
    store.stateCode,
    store.address,
    store.phone,
    store.defaultTaxInclusive,
  ]);

  // Audit Log filters & sort
  const [auditQuery, setAuditQuery] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState<'all' | UserRole>('all');
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');
  const [auditSort, setAuditSort] = useState<'date_desc' | 'date_asc' | 'actor_asc' | 'action_asc'>('date_desc');

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    const list = auditLogs.filter((log) => {
      if (auditRoleFilter !== 'all' && log.actorRole !== auditRoleFilter) return false;
      if (!matchesDateRange(getEffectiveDateObj(log.eventDate, log.createdAt), auditDateFrom, auditDateTo)) return false;
      if (q) {
        const hit =
          log.actorName.toLowerCase().includes(q) ||
          log.action.toLowerCase().includes(q) ||
          log.summary.toLowerCase().includes(q) ||
          log.entityId.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      switch (auditSort) {
        case 'date_asc':
          return (
            (getEffectiveDateObj(a.eventDate, a.createdAt)?.getTime() ?? 0) -
            (getEffectiveDateObj(b.eventDate, b.createdAt)?.getTime() ?? 0)
          );
        case 'actor_asc':
          return a.actorName.localeCompare(b.actorName);
        case 'action_asc':
          return a.action.localeCompare(b.action);
        default:
          return (
            (getEffectiveDateObj(b.eventDate, b.createdAt)?.getTime() ?? 0) -
            (getEffectiveDateObj(a.eventDate, a.createdAt)?.getTime() ?? 0)
          );
      }
    });
  }, [auditLogs, auditQuery, auditRoleFilter, auditDateFrom, auditDateTo, auditSort]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await saveStoreMember(
        store.storeId,
        {
          uid: memberUid.trim(),
          displayName: memberName.trim(),
          email: memberEmail.trim(),
          role: memberRole,
          status: 'active',
          permissions: memberPerms,
        },
        role,
        false
      );
      setMemberUid('');
      setMemberName('');
      setMemberEmail('');
      setMemberPerms(getDefaultPermissions(memberRole));
      setFeedback('Staff member granted custom role & access permissions.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add team member');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMemberStatus = async (
    m: StoreMember,
    nextRole?: UserRole,
    nextStatus?: 'active' | 'revoked',
    nextPerms?: MemberPermissions
  ) => {
    if (!isOwner) return;
    setErrorMsg(null);
    const resolvedRole = nextRole ?? m.role;
    const effectivePerms =
      nextPerms ??
      (nextRole && nextRole !== m.role
        ? getDefaultPermissions(resolvedRole)
        : resolveMemberPermissions(m, resolvedRole));
    try {
      await saveStoreMember(
        store.storeId,
        {
          uid: m.uid,
          displayName: m.displayName,
          email: m.email,
          role: resolvedRole,
          status: nextStatus ?? m.status,
          permissions: effectivePerms,
        },
        role,
        true
      );
      setFeedback(`Updated access permissions for ${m.displayName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update member');
    }
  };

  const handleConfirmMemberGuard = async () => {
    if (!isOwner || !memberGuardTarget) return;
    setBusy(true);
    setMemberGuardError(null);
    setErrorMsg(null);
    try {
      if (memberGuardTarget.intent === 'delete') {
        if (memberDependencyReport?.blocked) return;
        await removeStoreMember(store.storeId, memberGuardTarget.member, role);
        setFeedback(`Removed unused team member ${memberGuardTarget.member.displayName}.`);
      } else {
        await handleToggleMemberStatus(
          memberGuardTarget.member,
          memberGuardTarget.member.role,
          'revoked'
        );
      }
      setMemberGuardTarget(null);
    } catch (err) {
      setMemberGuardError(err instanceof Error ? err.message : 'Unable to update team member');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInsteadOfDelete = async () => {
    if (!isOwner || !memberGuardTarget) return;
    setBusy(true);
    setMemberGuardError(null);
    try {
      await handleToggleMemberStatus(
        memberGuardTarget.member,
        memberGuardTarget.member.role,
        'revoked'
      );
      setMemberGuardTarget(null);
    } catch (err) {
      setMemberGuardError(err instanceof Error ? err.message : 'Unable to revoke member');
    } finally {
      setBusy(false);
    }
  };

  const openMemberPermissions = (m: StoreMember) => {
    setEditingPermsMember(m);
    setDraftPerms(resolveMemberPermissions(m, m.role));
  };

  const handleSaveMemberPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !editingPermsMember) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveStoreMember(
        store.storeId,
        {
          uid: editingPermsMember.uid,
          displayName: editingPermsMember.displayName,
          email: editingPermsMember.email,
          role: editingPermsMember.role,
          status: editingPermsMember.status,
          permissions: draftPerms,
        },
        role,
        true
      );
      setFeedback(`Saved granular access rights for ${editingPermsMember.displayName}.`);
      setEditingPermsMember(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save permissions');
    } finally {
      setBusy(false);
    }
  };

  const handleAddIntegration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveIntegration(
        store.storeId,
        {
          name: intName.trim(),
          provider: intProvider,
          endpointUrl: intUrl.trim(),
          eventTrigger: intTrigger,
          enabled: true,
          lastTriggeredAt: 'Never',
          lastStatus: 'Configured',
        },
        role
      );
      setIntName('');
      setIntUrl('');
      setFeedback('API connector saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save integration');
    } finally {
      setBusy(false);
    }
  };

  const handleTestWebhook = async (cfg: IntegrationConfig) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await testDispatchIntegration(store.storeId, cfg, role);
      if (res.delivered) {
        setFeedback(`Webhook "${cfg.name}" delivered (HTTP ${res.statusCode ?? 200}).`);
      } else {
        setErrorMsg(`Webhook dispatch failed: ${res.error || `HTTP ${res.statusCode}`}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to dispatch test webhook');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isManager) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { products?: Partial<Product>[]; customers?: Partial<Customer>[] };
      const res = await restoreFromBackupJson(store.storeId, parsed, role);
      setFeedback(`Restored ${res.restoredProducts} inventory items and ${res.restoredCustomers} customer ledgers.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid backup JSON file');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManager) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await updateStoreSettings(
        store.storeId,
        {
          name: storeName,
          gstin: storeGstin,
          stateCode: storeState,
          address: storeAddress,
          phone: storePhone,
          defaultTaxInclusive: taxInclusive,
        },
        role
      );
      setFeedback('Store profile settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update settings');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
          {(
            [
              { id: 'rbac', label: t.teamRbac, icon: Shield, iconTint: 'text-indigo-600' },
              { id: 'integrations', label: t.integrationsApi, icon: Webhook, iconTint: 'text-sky-600' },
              { id: 'backup', label: 'Cloud Backup & Sync', icon: CloudDownload, iconTint: 'text-emerald-600' },
              { id: 'audit', label: t.auditLogs, icon: History, iconTint: 'text-amber-600' },
              { id: 'settings', label: 'Store Settings', icon: Settings, iconTint: 'text-rose-600' },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setSection(tab.id); setFeedback(null); setErrorMsg(null); }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${tab.iconTint}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {section === 'rbac' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Store Access Control &amp; User Permissions
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Share Store ID{' '}
                  <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                    {store.storeId}
                  </span>{' '}
                  with staff, then grant exact module &amp; bill/stock access below.
                </p>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Team Member</th>
                  <th className="text-left font-semibold px-3 py-3">Role</th>
                  <th className="text-left font-semibold px-3 py-3">Granted Access</th>
                  <th className="text-left font-semibold px-3 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => {
                  const mPerms = resolveMemberPermissions(m, m.role);
                  const activeLabels = PERMISSION_DEFINITIONS.filter((d) => mPerms[d.key]).map(
                    (d) => d.label
                  );
                  return (
                    <tr key={m.uid} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className={`w-8 h-8 rounded-lg border flex items-center justify-center text-[11px] font-bold shrink-0 ${pickAvatarTile(m.displayName || m.email || m.uid)}`}>
                            {(m.displayName || 'U').slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <div className="font-semibold text-slate-900">{m.displayName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {m.email || m.uid}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {isOwner && m.role !== 'owner' ? (
                          <select
                            value={m.role}
                            onChange={(e) =>
                              void handleToggleMemberStatus(
                                m,
                                e.target.value as UserRole,
                                m.status
                              )
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white text-xs capitalize"
                          >
                            <option value="manager">Manager</option>
                            <option value="cashier">Cashier</option>
                            <option value="accountant">Accountant</option>
                          </select>
                        ) : (
                          <span className="capitalize font-semibold text-indigo-700">{m.role}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 max-w-[220px]">
                        {m.role === 'owner' ? (
                          <span className="text-emerald-700 font-medium">Full Store Owner Access (All 9)</span>
                        ) : (
                          <div className="text-[11px] text-slate-600">
                            <div className="flex items-center justify-between gap-2">
                              <span>
                                <span className="font-mono font-semibold text-indigo-700">
                                  {activeLabels.length}/{PERMISSION_DEFINITIONS.length}
                                </span>{' '}
                                enabled
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                              <div
                                className="h-full bg-indigo-600 rounded-full"
                                style={{ width: `${Math.round((activeLabels.length / PERMISSION_DEFINITIONS.length) * 100)}%` }}
                              />
                            </div>
                            <div className="text-slate-400 truncate mt-1">
                              {[
                                mPerms.editBills ? 'Edit Bills' : null,
                                mPerms.deleteBills ? 'Delete Bills' : null,
                                mPerms.adjustStock ? 'Stock Adjust' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'View / Standard Only'}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={
                            m.status === 'active'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-rose-700 font-semibold'
                          }
                        >
                          {m.status === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isOwner && m.role !== 'owner' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openMemberPermissions(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded"
                            >
                              <Sliders className="w-3 h-3" />
                              Permissions
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (m.status === 'active') {
                                  setMemberGuardError(null);
                                  setMemberGuardTarget({ member: m, intent: 'revoke' });
                                } else {
                                  void handleToggleMemberStatus(m, m.role, 'active');
                                }
                              }}
                              className="px-2.5 py-1 text-xs border border-slate-200 rounded hover:bg-slate-50"
                            >
                              {m.status === 'active' ? 'Revoke' : 'Restore'}
                            </button>
                            {m.uid !== currentUserUid && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMemberGuardError(null);
                                  setMemberGuardTarget({ member: m, intent: 'delete' });
                                }}
                                className="p-1.5 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50"
                                title="Inspect Linked Records & Delete Employee"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Lock className="w-3 h-3" />
                            Admin
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-5 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </span>
              <span>Assign Staff &amp; Feature Access</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Choose a base role and toggle exact permissions (Edit Bills, Delete Bills, Stock Adjustment, Accounts, Audit Logs) for each user.
            </p>
            {isOwner ? (
              <form onSubmit={(e) => void handleAddMember(e)} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Staff User UID *</label>
                  <input
                    type="text"
                    required
                    value={memberUid}
                    onChange={(e) => setMemberUid(e.target.value)}
                    placeholder="Firebase UID shown on staff onboarding screen"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Display Name *</label>
                    <input
                      type="text"
                      required
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      placeholder="e.g. Priya Verma"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Staff Email</label>
                    <input
                      type="email"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="staff@store.in"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Base Role Preset</label>
                  <select
                    value={memberRole}
                    onChange={(e) => {
                      const nextR = e.target.value as UserRole;
                      setMemberRole(nextR);
                      setMemberPerms(getDefaultPermissions(nextR));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="manager">Manager (Stock, Edit Bills, Reports)</option>
                    <option value="cashier">Cashier (POS Billing &amp; Parties)</option>
                    <option value="accountant">Accountant (GST, Daybook &amp; Audit)</option>
                  </select>
                </div>

                <div className="border border-slate-200 rounded-lg p-3 space-y-2 bg-slate-50/70">
                  <div className="text-[11px] font-semibold text-slate-700">
                    Customize User Permissions
                  </div>
                  <div className="grid sm:grid-cols-2 gap-1.5">
                    {PERMISSION_DEFINITIONS.map((def) => (
                      <label
                        key={def.key}
                        className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={memberPerms[def.key]}
                          onChange={(e) =>
                            setMemberPerms({ ...memberPerms, [def.key]: e.target.checked })
                          }
                          className="mt-0.5 rounded border-slate-300 text-teal-700"
                        />
                        <span>{def.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
                >
                  Grant Access
                </button>
              </form>
            ) : (
              <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-600">
                Only the store Owner can modify role and permission assignments.
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'integrations' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Configured API &amp; Webhook Connectors</h3>
            {integrations.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No third-party connectors configured yet. Add an HTTPS webhook endpoint to automate Tally bridges, WhatsApp low-stock alerts, or GST filing sync.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {integrations.map((cfg) => (
                  <div key={cfg.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">
                        {cfg.name} · <span className="font-normal text-slate-500">{cfg.provider}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 truncate max-w-md">
                        {cfg.endpointUrl}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Trigger: {cfg.eventTrigger} · Last status: {cfg.lastStatus}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy || !permissions.manageIntegrations}
                        onClick={() => void handleTestWebhook(cfg)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 text-slate-700"
                      >
                        <Send className="w-3 h-3" />
                        Test
                      </button>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() =>
                            void saveIntegration(
                              store.storeId,
                              { ...cfg, enabled: !cfg.enabled },
                              role,
                              cfg.id
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-md font-medium ${
                            cfg.enabled ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {cfg.enabled ? 'Enabled' : 'Paused'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Add Third-Party API Connector</h3>
            {isOwner ? (
              <form onSubmit={(e) => void handleAddIntegration(e)} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Connector Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={intName}
                    onChange={(e) => setIntName(e.target.value)}
                    placeholder="e.g. ERP Warehouse Sync"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Connector Type</label>
                  <select
                    value={intProvider}
                    onChange={(e) => setIntProvider(e.target.value as IntegrationConfig['provider'])}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="webhook">REST Webhook (HTTPS)</option>
                    <option value="tally_bridge">Tally / Marg Bridge</option>
                    <option value="whatsapp_alert">WhatsApp Business Alert</option>
                    <option value="gst_portal">GST Suvidha / E-Invoice API</option>
                    <option value="erp_sync">External ERP Sync</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">HTTPS Endpoint URL *</label>
                  <input
                    type="url"
                    required
                    maxLength={240}
                    value={intUrl}
                    onChange={(e) => setIntUrl(e.target.value)}
                    placeholder="https://api.example.com/webhooks/do-account-racker"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Event Trigger</label>
                  <select
                    value={intTrigger}
                    onChange={(e) => setIntTrigger(e.target.value as IntegrationConfig['eventTrigger'])}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="invoice_created">On Invoice Created</option>
                    <option value="low_stock">On Low-Stock Alert</option>
                    <option value="gstr_exported">On GSTR Export</option>
                    <option value="all">All Store Events</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Connector
                </button>
              </form>
            ) : (
              <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-600">
                Only Store Owners can register new third-party API endpoints.
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'backup' && (
        <div className="grid sm:grid-cols-2 gap-6">
          <div className={`border rounded-xl p-6 space-y-4 shadow-2xs ${isOnline ? 'bg-gradient-to-br from-white to-emerald-50/50 border-emerald-200 border-t-2 border-t-emerald-500' : 'bg-gradient-to-br from-white to-amber-50/50 border-amber-200 border-t-2 border-t-amber-500'}`}>
            <h3 className="text-sm font-semibold text-slate-900">Real-Time Cloud &amp; Offline Sync</h3>
            <div className="space-y-2 text-xs text-slate-600">
              <div>
                Network Status:{' '}
                <strong className={isOnline ? 'text-emerald-700' : 'text-amber-700'}>
                  {isOnline ? 'Online — Cloud Firestore Connected' : 'Offline — IndexedDB Local Cache Active'}
                </strong>
              </div>
              <div>
                Pending Sync Queue:{' '}
                <strong className="font-mono text-indigo-700">{hasPendingWrites ? 'Local writes queued for sync' : 'All changes synchronized'}</strong>
              </div>
              <div className="pt-2 text-slate-500">
                Data Stored: {products.length} SKUs · {customers.length} Ledgers · {invoices.length} Invoices · {ledgerEntries.length} Daybook Entries
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  exportFullBackupJson({
                    store,
                    products,
                    customers,
                    invoices,
                    ledgerEntries,
                  })
                }
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                <CloudDownload className="w-4 h-4" />
                {t.backupJson}
              </button>
              {onSyncNow && (
                <button
                  type="button"
                  disabled={!isOnline || syncingNow}
                  onClick={() => void onSyncNow()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 disabled:opacity-50 rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                  {syncingNow ? 'Syncing...' : 'Sync Cloud Now'}
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-6 space-y-4 shadow-2xs">
            <h3 className="text-sm font-semibold text-slate-900">Restore from Cloud Backup JSON</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Upload a previously exported DO-account-RAcker JSON snapshot to restore inventory SKUs and customer/supplier ledgers into this store.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleRestoreFile(e)}
              disabled={!isManager || busy}
              className="hidden"
            />
            <button
              type="button"
              disabled={!isManager || busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 disabled:opacity-50 rounded-lg"
            >
              <Upload className="w-4 h-4" />
              {busy ? 'Restoring...' : 'Select Backup JSON File'}
            </button>
          </div>
        </div>
      )}

      {section === 'audit' && (
        !permissions.viewAuditLogs ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-600">
            Audit Log access is currently disabled for your user account. Ask the store Owner to enable &ldquo;View Security Audit Logs&rdquo; in Team &amp; Access Control.
          </div>
        ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="lg:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">Search Actor, Action, or Summary</label>
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="User name, INVOICE_CREATED, SKU..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Role</label>
              <select
                value={auditRoleFilter}
                onChange={(e) => setAuditRoleFilter(e.target.value as 'all' | UserRole)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Roles</option>
                <option value="owner">Owner</option>
                <option value="manager">Manager</option>
                <option value="cashier">Cashier</option>
                <option value="accountant">Accountant</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Date Range</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={auditDateFrom}
                  onChange={(e) => setAuditDateFrom(e.target.value)}
                  className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="date"
                  value={auditDateTo}
                  onChange={(e) => setAuditDateTo(e.target.value)}
                  className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Sort By</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={auditSort}
                  onChange={(e) => setAuditSort(e.target.value as typeof auditSort)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="date_desc">Timestamp (Newest)</option>
                  <option value="date_asc">Timestamp (Oldest)</option>
                  <option value="actor_asc">Actor Name (A–Z)</option>
                  <option value="action_asc">Action (A–Z)</option>
                </select>
                {(auditQuery || auditRoleFilter !== 'all' || auditDateFrom || auditDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditQuery('');
                      setAuditRoleFilter('all');
                      setAuditDateFrom('');
                      setAuditDateTo('');
                    }}
                    className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 shrink-0"
                    title="Reset Filters"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Immutable Security &amp; Activity Audit Trail</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Showing {filteredAuditLogs.length} of {auditLogs.length} append-only entries.
                </p>
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Timestamp</th>
                  <th className="text-left font-semibold px-3 py-3">Actor &amp; Role</th>
                  <th className="text-left font-semibold px-3 py-3">Action</th>
                  <th className="text-left font-semibold px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                      No audit events match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log) => {
                    const actionColor = log.action.includes('DELETE') || log.action.includes('REVOKE')
                      ? 'text-rose-700'
                      : log.action.includes('CREATE') || log.action.includes('RESTORE')
                      ? 'text-emerald-700'
                      : log.action.includes('UPDATE') || log.action.includes('ADJUST') || log.action.includes('EDIT')
                      ? 'text-sky-700'
                      : 'text-indigo-700';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatEventDate(log.eventDate, log.createdAt)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{log.actorName}</div>
                          <div className="text-[11px] text-slate-500 capitalize">{log.actorRole}</div>
                        </td>
                        <td className={`px-3 py-3 font-mono font-semibold text-[11px] ${actionColor}`}>{log.action}</td>
                        <td className="px-4 py-3 text-slate-700">{log.summary}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        )
      )}

      {section === 'settings' && (
        <form onSubmit={(e) => void handleSaveSettings(e)} className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4 text-xs">
          <h3 className="text-sm font-semibold text-slate-900">Store Profile &amp; Tax Preferences</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Store Name</label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                disabled={!isManager}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                maxLength={15}
                value={storeGstin}
                onChange={(e) => setStoreGstin(e.target.value.toUpperCase())}
                disabled={!isManager}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">State Code</label>
              <input
                type="text"
                value={storeState}
                onChange={(e) => setStoreState(e.target.value)}
                disabled={!isManager}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={storePhone}
                onChange={(e) => setStorePhone(e.target.value)}
                disabled={!isManager}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Address</label>
              <input
                type="text"
                value={storeAddress}
                onChange={(e) => setStoreAddress(e.target.value)}
                disabled={!isManager}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={taxInclusive}
              onChange={(e) => setTaxInclusive(e.target.checked)}
              disabled={!isManager}
              className="rounded border-slate-300 text-teal-700"
            />
            <span>Default POS billing uses tax-inclusive MRP pricing</span>
          </label>
          {isManager && (
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {busy ? 'Saving...' : 'Update Store Settings'}
            </button>
          )}
        </form>
      )}

      {/* Granular Per-User Permissions Editor Modal */}
      {editingPermsMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveMemberPermissions(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  User Access Rights · {editingPermsMember.displayName}
                </h3>
                <div className="text-xs text-slate-500 font-mono">
                  Role: {editingPermsMember.role} · {editingPermsMember.email || editingPermsMember.uid}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPermsMember(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Select exact actions this user is allowed to perform:
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftPerms(getDefaultPermissions(editingPermsMember.role))}
                  className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50 text-slate-700"
                >
                  Role Default
                </button>
                <button
                  type="button"
                  onClick={() => setDraftPerms(getDefaultPermissions('owner'))}
                  className="px-2.5 py-1 border border-teal-200 bg-teal-50 rounded hover:bg-teal-100 text-teal-800"
                >
                  Enable All
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {PERMISSION_DEFINITIONS.map((def) => (
                <label
                  key={def.key}
                  className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50/70 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={draftPerms[def.key]}
                    onChange={(e) =>
                      setDraftPerms({ ...draftPerms, [def.key]: e.target.checked })
                    }
                    className="mt-0.5 rounded border-slate-300 text-teal-700"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">{def.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{def.description}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingPermsMember(null)}
                className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {busy ? 'Saving...' : 'Save User Access'}
              </button>
            </div>
          </form>
        </div>
      )}

      {memberGuardTarget && memberDependencyReport && (
        <ForeignKeyGuardModal
          title={
            memberGuardTarget.intent === 'delete'
              ? 'Delete Employee & Tagged Records Check'
              : 'Revoke Employee Access & Tagged Records'
          }
          subtitle={`${memberGuardTarget.member.displayName} · ${memberGuardTarget.member.role.toUpperCase()} (${memberGuardTarget.member.email || memberGuardTarget.member.uid})`}
          report={memberDependencyReport}
          confirmLabel={
            memberGuardTarget.intent === 'delete' ? 'Delete Employee' : 'Confirm Revoke Access'
          }
          confirmTone={memberGuardTarget.intent === 'revoke' ? 'amber' : 'danger'}
          busy={busy}
          errorMsg={memberGuardError}
          secondaryAction={
            memberGuardTarget.intent === 'delete' &&
            memberDependencyReport.blocked &&
            memberGuardTarget.member.status === 'active'
              ? {
                  label: 'Revoke Access Instead',
                  tone: 'amber',
                  onClick: () => void handleRevokeInsteadOfDelete(),
                }
              : undefined
          }
          onConfirm={() => void handleConfirmMemberGuard()}
          onClose={() => {
            setMemberGuardError(null);
            setMemberGuardTarget(null);
          }}
        />
      )}
    </div>
  );
};

