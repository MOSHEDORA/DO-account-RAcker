import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  ReceiptText,
  SlidersHorizontal,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { CHART_BAR_COLORS, VERTICAL_THEMES, pickAvatarTile } from '../config/verticalThemes';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { useTranslations } from '../i18n/translations';
import type {
  Customer,
  Invoice,
  LanguageCode,
  LedgerEntry,
  Product,
  StoreProfile,
  UserRole,
  WidgetId,
} from '../types';
import { computeGstReport, formatCurrency, formatEventDate } from '../utils/gstAndExport';

interface DashboardViewProps {
  store: StoreProfile;
  role: UserRole;
  lang: LanguageCode;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
  onNavigate: (tab: 'pos' | 'stock' | 'customers' | 'accounts' | 'gst' | 'reports' | 'admin') => void;
  onSaveWidgets: (widgets: WidgetId[]) => Promise<void>;
}

const WIDGET_LABELS: Record<WidgetId, string> = {
  kpi_revenue: 'Sales & Revenue Summary',
  low_stock_alerts: 'Low-Stock Alerts',
  expiry_watch: 'Batch & Expiry Watch',
  category_sales: 'Category-Wise Sales Breakdown',
  gst_liability: 'GST Liability Snapshot',
  recent_invoices: 'Recent Invoices',
  top_receivables: 'Party Receivables & Credit',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  store,
  role,
  lang,
  products,
  customers,
  invoices,
  ledgerEntries,
  onNavigate,
  onSaveWidgets,
}) => {
  const t = useTranslations(lang);
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const theme = VERTICAL_THEMES[store.businessType];
  const [editingWidgets, setEditingWidgets] = useState(false);
  const [draftWidgets, setDraftWidgets] = useState<WidgetId[]>(store.widgetConfig || vertical.defaultWidgets);
  const [savingWidgets, setSavingWidgets] = useState(false);

  useEffect(() => {
    if (!editingWidgets) {
      setDraftWidgets(store.widgetConfig || vertical.defaultWidgets);
    }
  }, [store.storeId, store.widgetConfig, vertical.defaultWidgets, editingWidgets]);

  const canCustomize = role === 'owner' || role === 'manager';

  const metrics = useMemo(() => {
    const salesInvoices = invoices.filter((i) => i.voucherType === 'sales');
    const netSales = salesInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
    const gstReport = computeGstReport(invoices);
    const lowStock = products.filter((p) => p.stockQty <= p.minStockLevel);

    const now = Date.now();
    const soonWindowMs = store.businessType === 'vegetable_market' ? 5 * 86400000 : 45 * 86400000;
    const expiringSoon = products.filter((p) => {
      if (!p.expiryDate) return false;
      const tms = new Date(p.expiryDate).getTime();
      return !Number.isNaN(tms) && tms - now <= soonWindowMs;
    });

    const totalReceivable = customers
      .filter((c) => c.outstandingBalance > 0)
      .reduce((sum, c) => sum + c.outstandingBalance, 0);

    const wastageTotal = ledgerEntries
      .filter((l) => l.entryType === 'wastage')
      .reduce((sum, l) => sum + l.amount, 0);

    const catMap = new Map<string, { category: string; revenue: number; qty: number }>();
    for (const inv of salesInvoices) {
      for (const item of inv.items) {
        const prev = catMap.get(item.category) ?? { category: item.category, revenue: 0, qty: 0 };
        prev.revenue += item.lineTotal;
        prev.qty += item.qty;
        catMap.set(item.category, prev);
      }
    }
    const categorySales = Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue);
    const maxCatRev = Math.max(1, ...categorySales.map((c) => c.revenue));

    return {
      netSales,
      salesCount: salesInvoices.length,
      gstReport,
      lowStock,
      expiringSoon,
      totalReceivable,
      wastageTotal,
      categorySales,
      maxCatRev,
    };
  }, [invoices, products, customers, ledgerEntries, store.businessType]);

  const activeWidgets = store.widgetConfig?.length ? store.widgetConfig : vertical.defaultWidgets;

  const toggleWidget = (id: WidgetId) => {
    setDraftWidgets((prev) => (prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]));
  };

  const moveWidget = (index: number, dir: -1 | 1) => {
    setDraftWidgets((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSaveWidgets = async () => {
    setSavingWidgets(true);
    try {
      await onSaveWidgets(draftWidgets);
      setEditingWidgets(false);
    } finally {
      setSavingWidgets(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 shadow-2xs ${theme.heroGradient}`}>
        <div className="flex items-center gap-3.5 min-w-0">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${theme.brandIconBg}`}>
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className={`text-xs font-semibold ${theme.accentText}`}>
              {vertical.label} <span className="text-slate-400 font-normal">·</span>{' '}
              <span className="text-slate-500 font-normal">
                Store ID <span className="font-mono text-slate-700">{store.storeId}</span>
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-0.5 truncate">{store.name}</h2>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {canCustomize && (
            <button
              type="button"
              onClick={() => {
                setDraftWidgets(activeWidgets);
                setEditingWidgets((v) => !v);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
              {t.customizeWidgets}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
          >
            + {t.newInvoice}
          </button>
        </div>
      </div>

      {editingWidgets && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Customize Dashboard Widgets</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingWidgets(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingWidgets}
                onClick={() => void handleSaveWidgets()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {savingWidgets ? 'Saving...' : 'Save Layout'}
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(Object.keys(WIDGET_LABELS) as WidgetId[]).map((wid) => {
              const checked = draftWidgets.includes(wid);
              return (
                <label
                  key={wid}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer ${
                    checked ? 'border-teal-600 bg-teal-50/50 text-slate-900 font-medium' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleWidget(wid)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>{WIDGET_LABELS[wid]}</span>
                </label>
              );
            })}
          </div>

          {draftWidgets.length > 1 && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
              {draftWidgets.map((wid, idx) => (
                <div key={wid} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-md text-xs text-slate-700">
                  <span>{idx + 1}. {WIDGET_LABELS[wid]}</span>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 hover:text-slate-900 disabled:opacity-30"
                    aria-label="Move up"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === draftWidgets.length - 1}
                    className="p-0.5 hover:text-slate-900 disabled:opacity-30"
                    aria-label="Move down"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top KPI Row */}
      {activeWidgets.includes('kpi_revenue') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">{t.totalRevenue}</div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {formatCurrency(metrics.netSales, store.currency)}
                </div>
              </div>
              <span className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <IndianRupee className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xs text-emerald-700 font-medium mt-2.5">
              {metrics.salesCount} sales invoices recorded
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">{t.gstCollected}</div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {formatCurrency(metrics.gstReport.netPayableTax, store.currency)}
                </div>
              </div>
              <span className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-2.5">
              ITC Available: <span className="font-mono font-semibold text-indigo-700">{formatCurrency(metrics.gstReport.inwardInputTaxCredit, store.currency)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-xl p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">{t.lowStockAlerts}</div>
                <div className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${metrics.lowStock.length > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {metrics.lowStock.length}
                </div>
              </div>
              <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${metrics.lowStock.length > 0 ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                <AlertTriangle className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-2.5">
              <span className="font-mono font-semibold text-slate-700">{products.length}</span> total SKUs tracked
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-sky-500 rounded-xl p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  {store.businessType === 'vegetable_market' ? 'Receivables / Spoilage' : t.receivables}
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                  {formatCurrency(metrics.totalReceivable, store.currency)}
                </div>
              </div>
              <span className="w-9 h-9 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xs text-slate-500 mt-2.5">
              {store.businessType === 'vegetable_market'
                ? `Wastage logged: ${formatCurrency(metrics.wastageTotal, store.currency)}`
                : `${customers.filter((c) => c.outstandingBalance > 0).length} open credit accounts`}
            </div>
          </div>
        </div>
      )}

      {/* Configurable Operational Widgets Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {activeWidgets.includes('low_stock_alerts') && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">Real-Time Low-Stock Alerts</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                Manage Stock
              </button>
            </div>
            {metrics.lowStock.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                All {products.length} SKUs are above minimum reorder thresholds.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {metrics.lowStock.slice(0, 6).map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{item.name}</div>
                      <div className="text-slate-500 font-mono">
                        {item.sku} · {item.category}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-mono font-semibold tabular-nums ${item.stockQty <= 0 ? 'text-rose-700' : 'text-amber-700'}`}>
                        {item.stockQty} {item.unit} left
                      </div>
                      <div className="text-slate-400 font-mono tabular-nums">
                        Min: {item.minStockLevel} {item.unit}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeWidgets.includes('expiry_watch') && vertical.showExpiry && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">
                  {store.businessType === 'vegetable_market' ? 'Perishable Shelf-Life Watch' : 'Batch & Expiry Watch'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                Inspect Batches
              </button>
            </div>
            {metrics.expiringSoon.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No batches nearing expiry window.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {metrics.expiringSoon.slice(0, 6).map((item) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{item.name}</div>
                      <div className="text-slate-500 font-mono">
                        Batch: {item.batchNo || 'N/A'} · Qty: {item.stockQty} {item.unit}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono font-semibold text-rose-700 tabular-nums">
                      Exp: {item.expiryDate}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeWidgets.includes('category_sales') && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">Category-Wise Sales Performance</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                Full Analytics
              </button>
            </div>
            {metrics.categorySales.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Record your first POS bill to see automated category sales analytics.
              </div>
            ) : (
              <div className="space-y-3">
                {metrics.categorySales.slice(0, 5).map((cat, idx) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{cat.category}</span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        {formatCurrency(cat.revenue, store.currency)} · {cat.qty} units
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${CHART_BAR_COLORS[idx % CHART_BAR_COLORS.length]}`}
                        style={{ width: `${Math.max(4, (cat.revenue / metrics.maxCatRev) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeWidgets.includes('gst_liability') && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">Automated GST Return Summary</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('gst')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                Open GSTR Console
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-lg">
                <div className="text-indigo-800 font-medium">CGST + SGST Output</div>
                <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-1">
                  {formatCurrency(metrics.gstReport.totalCgstOutput + metrics.gstReport.totalSgstOutput, store.currency)}
                </div>
              </div>
              <div className="p-3 bg-sky-50/70 border border-sky-100 rounded-lg">
                <div className="text-sky-800 font-medium">IGST Output</div>
                <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-1">
                  {formatCurrency(metrics.gstReport.totalIgstOutput, store.currency)}
                </div>
              </div>
              <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-lg">
                <div className="text-emerald-800 font-medium">B2B Taxable ({metrics.gstReport.outwardB2BCount})</div>
                <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-1">
                  {formatCurrency(metrics.gstReport.outwardB2BTaxable, store.currency)}
                </div>
              </div>
              <div className="p-3 bg-amber-50/70 border border-amber-100 rounded-lg">
                <div className="text-amber-800 font-medium">B2C Taxable ({metrics.gstReport.outwardB2CCount})</div>
                <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-1">
                  {formatCurrency(metrics.gstReport.outwardB2CTaxable, store.currency)}
                </div>
              </div>
            </div>
          </section>
        )}

        {activeWidgets.includes('recent_invoices') && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <ReceiptText className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">Recent Invoices &amp; Vouchers</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                New Bill
              </button>
            </div>
            {invoices.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No invoices recorded yet. Create a sales or purchase voucher from POS &amp; Billing.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {invoices.slice(0, 5).map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{inv.customerName}</div>
                      <div className="text-slate-500 font-mono">
                        <span className={inv.voucherType === 'purchase' ? 'text-indigo-700 font-semibold' : inv.voucherType === 'credit_note' ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                          {inv.voucherType.toUpperCase()}
                        </span>{' '}
                        · {inv.invoiceNo} · {inv.paymentMode.toUpperCase()} · {formatEventDate(inv.billDate, inv.createdAt)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(inv.grandTotal, store.currency)}
                      </div>
                      <div className={inv.paymentStatus === 'paid' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                        {inv.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeWidgets.includes('top_receivables') && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900">Party Receivables &amp; Payables</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className={`text-xs font-medium ${theme.accentLink}`}
              >
                Customer Master
              </button>
            </div>
            {customers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No customer or supplier ledgers added yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {customers.slice(0, 5).map((cust) => (
                  <div key={cust.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-7 h-7 rounded-lg border flex items-center justify-center text-[11px] font-bold shrink-0 ${pickAvatarTile(cust.name)}`}>
                        {cust.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{cust.name}</div>
                        <div className="text-slate-500 capitalize">
                          {cust.ledgerType === 'supplier' ? 'Seller' : cust.ledgerType === 'customer' ? 'Buyer' : 'Both'} · {cust.phone || 'No phone'}
                        </div>
                      </div>
                    </div>
                    <div className={`font-mono font-semibold tabular-nums shrink-0 ${cust.outstandingBalance > 0 ? 'text-amber-700' : cust.outstandingBalance < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {formatCurrency(Math.abs(cust.outstandingBalance), store.currency)}{' '}
                      <span className="font-sans font-normal text-slate-500">
                        {cust.outstandingBalance > 0 ? 'Dr' : cust.outstandingBalance < 0 ? 'Cr' : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
