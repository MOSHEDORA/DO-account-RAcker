import React from 'react';
import { AlertTriangle, CheckCircle2, Link2, ShieldAlert, X } from 'lucide-react';
import type { DependencyReport } from '../utils/referentialIntegrity';

interface ForeignKeyGuardModalProps {
  title: string;
  subtitle?: string;
  report: DependencyReport;
  confirmLabel?: string;
  confirmTone?: 'danger' | 'amber';
  busy?: boolean;
  errorMsg?: string | null;
  secondaryAction?: {
    label: string;
    onClick: () => void;
    tone?: 'amber' | 'slate';
  };
  onConfirm?: () => void;
  onClose: () => void;
}

export const ForeignKeyGuardModal: React.FC<ForeignKeyGuardModalProps> = ({
  title,
  subtitle,
  report,
  confirmLabel = 'Confirm Delete',
  confirmTone = 'danger',
  busy = false,
  errorMsg = null,
  secondaryAction,
  onConfirm,
  onClose,
}) => {
  const confirmButtonClass =
    confirmTone === 'amber'
      ? 'bg-amber-700 hover:bg-amber-800 text-white'
      : 'bg-red-600 hover:bg-red-700 text-white';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-lg flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                report.blocked
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {report.blocked ? (
                <ShieldAlert className="w-4 h-4" />
              ) : (
                <Link2 className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">{title}</h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {subtitle ||
                  `${report.entityTypeLabel}: ${report.entityName}${
                    report.entityIdentifier ? ` · ${report.entityIdentifier}` : ''
                  }`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {report.blocked ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Foreign Key Constraint · Deletion Blocked</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">{report.blockReason}</p>
            </div>
          ) : report.totalLinkedCount > 0 ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="text-xs font-semibold text-slate-900">
                Linked Dependencies Found ({report.totalLinkedCount})
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Review every record tagged to <strong>{report.entityName}</strong> below before proceeding.
              </p>
            </div>
          ) : (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 leading-relaxed">
                No linked bills, daybook vouchers, inventory items, or audit dependencies are tagged to{' '}
                <strong>{report.entityName}</strong>. Safe to remove permanently.
              </div>
            </div>
          )}

          {report.groups.length > 0 && (
            <div className="space-y-3">
              {report.groups.map((group) => (
                <div key={group.key} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                        <span>{group.label}</span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          ({group.items.length})
                        </span>
                      </div>
                      {group.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{group.description}</div>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                        group.blocking
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-sky-50 text-sky-800 border-sky-200'
                      }`}
                    >
                      {group.blocking ? 'Blocking Reference' : 'Linked Impact'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] font-semibold text-indigo-700 shrink-0">
                              {item.code}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-slate-900 truncate">{item.title}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.subtitle}
                          </div>
                        </div>
                        {item.amountLabel && (
                          <div className="font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap shrink-0">
                            {item.amountLabel}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 px-6 py-4 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
          >
            {report.blocked ? 'Close' : 'Cancel'}
          </button>

          {secondaryAction && (
            <button
              type="button"
              disabled={busy}
              onClick={secondaryAction.onClick}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50 ${
                secondaryAction.tone === 'amber'
                  ? 'bg-amber-700 hover:bg-amber-800 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {busy ? 'Working...' : secondaryAction.label}
            </button>
          )}

          {!report.blocked && onConfirm && (
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap disabled:opacity-50 ${confirmButtonClass}`}
            >
              {busy ? 'Processing...' : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
