import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { VERTICAL_THEMES } from '../config/verticalThemes';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { useTranslations } from '../i18n/translations';
import type { Invoice, LanguageCode, LedgerEntry, Product, StoreProfile } from '../types';
import {
  computeGstReport,
  exportGstr1Csv,
  exportTallyXml,
  formatCurrency,
  getEffectiveDateObj,
  matchesDateRange,
} from '../utils/gstAndExport';

interface GstReportsViewProps {
  mode: 'gst' | 'reports';
  store: StoreProfile;
  lang: LanguageCode;
  products: Product[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
}

type HsnSortField = 'hsnCode' | 'totalQty' | 'taxableValue' | 'totalTax';
type CatSortField = 'category' | 'invoiceCount' | 'unitsSold' | 'taxableSales' | 'estMargin';

export const GstReportsView: React.FC<GstReportsViewProps> = ({
  mode,
  store,
  lang,
  products,
  invoices,
  ledgerEntries,
}) => {
  const t = useTranslations(lang);
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const theme = VERTICAL_THEMES[store.businessType];

  // Shared Report Filters
  const [partyFilter, setPartyFilter] = useState('');
  const [invoiceNumberFilter, setInvoiceNumberFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [supplyFilter, setSupplyFilter] = useState<'all' | 'intra_state' | 'inter_state' | 'b2b' | 'b2c'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Table Sorting
  const [hsnSortField, setHsnSortField] = useState<HsnSortField>('taxableValue');
  const [hsnSortDir, setHsnSortDir] = useState<'asc' | 'desc'>('desc');
  const [catSortField, setCatSortField] = useState<CatSortField>('taxableSales');
  const [catSortDir, setCatSortDir] = useState<'asc' | 'desc'>('desc');

  const hasFilters =
    partyFilter !== '' ||
    invoiceNumberFilter !== '' ||
    productFilter !== '' ||
    categoryFilter !== 'all' ||
    supplyFilter !== 'all' ||
    dateFrom !== '' ||
    dateTo !== '';

  const resetFilters = () => {
    setPartyFilter('');
    setInvoiceNumberFilter('');
    setProductFilter('');
    setCategoryFilter('all');
    setSupplyFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const filteredInvoices = useMemo(() => {
    const pq = partyFilter.trim().toLowerCase();
    const nq = invoiceNumberFilter.trim().toLowerCase();
    const prodQ = productFilter.trim().toLowerCase();

    return invoices.filter((inv) => {
      if (!matchesDateRange(getEffectiveDateObj(inv.billDate, inv.createdAt), dateFrom, dateTo)) return false;

      if (pq && !inv.customerName.toLowerCase().includes(pq) && !inv.customerGstin.toLowerCase().includes(pq)) {
        return false;
      }
      if (nq && !inv.invoiceNo.toLowerCase().includes(nq)) return false;

      if (supplyFilter === 'intra_state' && inv.supplyType !== 'intra_state') return false;
      if (supplyFilter === 'inter_state' && inv.supplyType !== 'inter_state') return false;
      if (supplyFilter === 'b2b' && inv.customerGstin.trim().length < 10) return false;
      if (supplyFilter === 'b2c' && inv.customerGstin.trim().length >= 10) return false;

      if (categoryFilter !== 'all' && !inv.items.some((it) => it.category === categoryFilter)) {
        return false;
      }

      if (
        prodQ &&
        !inv.items.some(
          (it) =>
            it.name.toLowerCase().includes(prodQ) ||
            it.sku.toLowerCase().includes(prodQ) ||
            it.hsnCode.toLowerCase().includes(prodQ)
        )
      ) {
        return false;
      }

      return true;
    });
  }, [invoices, partyFilter, invoiceNumberFilter, productFilter, categoryFilter, supplyFilter, dateFrom, dateTo]);

  const gstReport = useMemo(() => computeGstReport(filteredInvoices), [filteredInvoices]);

  const sortedHsnRows = useMemo(() => {
    const mult = hsnSortDir === 'asc' ? 1 : -1;
    return [...gstReport.hsnRows].sort((a, b) => {
      if (hsnSortField === 'hsnCode') return a.hsnCode.localeCompare(b.hsnCode) * mult;
      return (a[hsnSortField] - b[hsnSortField]) * mult;
    });
  }, [gstReport.hsnRows, hsnSortField, hsnSortDir]);

  const categoryAnalytics = useMemo(() => {
    const productCostMap = new Map(products.map((p) => [p.id, p.purchasePrice]));
    const stats = new Map<
      string,
      { category: string; unitsSold: number; taxableSales: number; gstCollected: number; estMargin: number; invoiceCount: number }
    >();

    for (const cat of vertical.categories) {
      if (categoryFilter === 'all' || categoryFilter === cat) {
        stats.set(cat, { category: cat, unitsSold: 0, taxableSales: 0, gstCollected: 0, estMargin: 0, invoiceCount: 0 });
      }
    }

    const prodQ = productFilter.trim().toLowerCase();

    for (const inv of filteredInvoices) {
      if (inv.voucherType !== 'sales') continue;
      const seenCats = new Set<string>();
      for (const item of inv.items) {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) continue;
        if (
          prodQ &&
          !item.name.toLowerCase().includes(prodQ) &&
          !item.sku.toLowerCase().includes(prodQ) &&
          !item.hsnCode.toLowerCase().includes(prodQ)
        ) {
          continue;
        }
        const key = item.category || 'General';
        const cur = stats.get(key) ?? {
          category: key,
          unitsSold: 0,
          taxableSales: 0,
          gstCollected: 0,
          estMargin: 0,
          invoiceCount: 0,
        };
        cur.unitsSold += item.qty;
        cur.taxableSales += item.taxableAmount;
        cur.gstCollected += item.cgstAmount + item.sgstAmount + item.igstAmount;
        const cost = (productCostMap.get(item.productId) ?? item.unitPrice * 0.75) * item.qty;
        cur.estMargin += item.taxableAmount - cost;
        if (!seenCats.has(key)) {
          cur.invoiceCount += 1;
          seenCats.add(key);
        }
        stats.set(key, cur);
      }
    }

    const mult = catSortDir === 'asc' ? 1 : -1;
    return Array.from(stats.values()).sort((a, b) => {
      if (catSortField === 'category') return a.category.localeCompare(b.category) * mult;
      return (a[catSortField] - b[catSortField]) * mult;
    });
  }, [filteredInvoices, products, vertical.categories, categoryFilter, productFilter, catSortField, catSortDir]);

  const paymentBreakdown = useMemo(() => {
    const map = { cash: 0, upi: 0, card: 0, credit: 0 };
    for (const inv of filteredInvoices) {
      if (inv.voucherType === 'sales') {
        map[inv.paymentMode] += inv.grandTotal;
      }
    }
    return map;
  }, [filteredInvoices]);

  const toggleHsnSort = (field: HsnSortField) => {
    if (hsnSortField === field) setHsnSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setHsnSortField(field);
      setHsnSortDir(field === 'hsnCode' ? 'asc' : 'desc');
    }
  };

  const toggleCatSort = (field: CatSortField) => {
    if (catSortField === field) setCatSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setCatSortField(field);
      setCatSortDir(field === 'category' ? 'asc' : 'desc');
    }
  };

  const SortArrow = ({ active, dir }: { active: boolean; dir: 'asc' | 'desc' }) => {
    if (!active) return <ArrowUpDown className="w-3 h-3 text-slate-400 inline ml-1" />;
    return dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-teal-700 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-teal-700 inline ml-1" />
    );
  };

  const filterBar = (
    <div className="no-print bg-white border border-slate-200 border-t-2 border-t-sky-500 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs shadow-2xs">
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Seller / Buyer Name</label>
        <input
          type="text"
          value={partyFilter}
          onChange={(e) => setPartyFilter(e.target.value)}
          placeholder="Party name or GSTIN..."
          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
        />
      </div>
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Invoice Number</label>
        <input
          type="text"
          value={invoiceNumberFilter}
          onChange={(e) => setInvoiceNumberFilter(e.target.value)}
          placeholder="INV-2026..."
          className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
        />
      </div>
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Product / SKU / HSN</label>
        <input
          type="text"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          placeholder="Item, SKU, HSN..."
          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
        />
      </div>
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Category</label>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Categories</option>
          {vertical.categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Supply / GST Type</label>
        <select
          value={supplyFilter}
          onChange={(e) => setSupplyFilter(e.target.value as typeof supplyFilter)}
          className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
        >
          <option value="all">All Supplies</option>
          <option value="b2b">B2B (With GSTIN)</option>
          <option value="b2c">B2C (Retail)</option>
          <option value="intra_state">Intra-State (CGST+SGST)</option>
          <option value="inter_state">Inter-State (IGST)</option>
        </select>
      </div>
      <div>
        <label className="block font-semibold text-slate-600 mb-1">Date Range</label>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
          />
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 shrink-0"
              title="Reset Filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (mode === 'gst') {
    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Automated GST Reporting (GSTR-1 &amp; GSTR-3B)</h2>
            <p className="text-xs text-slate-500">
              GSTIN: <span className="font-mono">{store.gstin || 'Unregistered / Composition'}</span> · Region {store.stateCode} ·{' '}
              <span className="font-mono">{filteredInvoices.length}</span> matching vouchers
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => exportGstr1Csv(store, filteredInvoices)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
            >
              <Download className="w-3.5 h-3.5" />
              {t.exportGstr1}
            </button>
            <button
              type="button"
              onClick={() => exportTallyXml(store, filteredInvoices, ledgerEntries)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-700" />
              {t.exportTallyXml}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 bg-sky-50/80 border border-sky-200 hover:bg-sky-100 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5 text-sky-700" />
              Print Return
            </button>
          </div>
        </div>

        {filterBar}

        {/* GSTR-3B Liability Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-5 shadow-2xs">
            <div className="text-xs font-medium text-indigo-700">GSTR-1 B2B Supplies ({gstReport.outwardB2BCount})</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(gstReport.outwardB2BTaxable, store.currency)}
            </div>
            <div className="text-xs text-slate-500 font-mono mt-1">
              Tax: {formatCurrency(gstReport.outwardB2BTax, store.currency)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-sky-500 rounded-xl p-5 shadow-2xs">
            <div className="text-xs font-medium text-sky-700">GSTR-1 B2C Supplies ({gstReport.outwardB2CCount})</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(gstReport.outwardB2CTaxable, store.currency)}
            </div>
            <div className="text-xs text-slate-500 font-mono mt-1">
              Tax: {formatCurrency(gstReport.outwardB2CTax, store.currency)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl p-5 shadow-2xs">
            <div className="text-xs font-medium text-emerald-700">Eligible Input Tax Credit (ITC)</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatCurrency(gstReport.inwardInputTaxCredit, store.currency)}
            </div>
            <div className="text-xs text-slate-500 font-mono mt-1">
              On {formatCurrency(gstReport.inwardPurchaseTaxable, store.currency)} purchases
            </div>
          </div>

          <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-xl p-5 shadow-2xs">
            <div className="text-xs font-medium text-amber-700">Net GSTR-3B Payable</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-800 mt-1">
              {formatCurrency(gstReport.netPayableTax, store.currency)}
            </div>
            <div className="text-xs text-slate-500 font-mono mt-1">
              CGST {formatCurrency(gstReport.totalCgstOutput, store.currency)} · SGST {formatCurrency(gstReport.totalSgstOutput, store.currency)}
            </div>
          </div>
        </div>

        {/* HSN Summary Table with Sorting */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">HSN / SAC Wise Outward Summary (Table 12)</h3>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-4 py-3">
                  <button type="button" onClick={() => toggleHsnSort('hsnCode')} className="hover:text-slate-900 whitespace-nowrap">
                    HSN Code <SortArrow active={hsnSortField === 'hsnCode'} dir={hsnSortDir} />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">Category / Description</th>
                <th className="text-right font-semibold px-3 py-3">
                  <button type="button" onClick={() => toggleHsnSort('totalQty')} className="hover:text-slate-900 whitespace-nowrap">
                    Qty <SortArrow active={hsnSortField === 'totalQty'} dir={hsnSortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-3 py-3">Rate%</th>
                <th className="text-right font-semibold px-3 py-3">
                  <button type="button" onClick={() => toggleHsnSort('taxableValue')} className="hover:text-slate-900 whitespace-nowrap">
                    Taxable Value <SortArrow active={hsnSortField === 'taxableValue'} dir={hsnSortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-3 py-3">CGST</th>
                <th className="text-right font-semibold px-3 py-3">SGST</th>
                <th className="text-right font-semibold px-3 py-3">IGST</th>
                <th className="text-right font-semibold px-4 py-3">
                  <button type="button" onClick={() => toggleHsnSort('totalTax')} className="hover:text-slate-900 whitespace-nowrap">
                    Total Tax <SortArrow active={hsnSortField === 'totalTax'} dir={hsnSortDir} />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedHsnRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No matching sales invoices to compute HSN summary.
                  </td>
                </tr>
              ) : (
                sortedHsnRows.map((row) => (
                  <tr key={`${row.hsnCode}-${row.gstRate}`} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{row.hsnCode}</td>
                    <td className="px-3 py-3 text-slate-700">{row.description}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{row.totalQty} {row.uqc}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{row.gstRate}%</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{formatCurrency(row.taxableValue, store.currency)}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{formatCurrency(row.cgstAmount, store.currency)}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{formatCurrency(row.sgstAmount, store.currency)}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{formatCurrency(row.igstAmount, store.currency)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatCurrency(row.totalTax, store.currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Automated Sales Reporting per Store Category
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Automated Sales Reporting — {vertical.shortLabel}
          </h2>
          <p className="text-xs text-slate-500">
            Real-time category margins, units moved, GST impact, and tender split ({filteredInvoices.length} matching vouchers).
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 rounded-lg"
        >
          <Printer className="w-3.5 h-3.5 text-indigo-700" />
          Print Report
        </button>
      </div>

      {filterBar}

      <div className="grid sm:grid-cols-4 gap-4">
        {(
          [
            { label: 'UPI / QR Sales', val: paymentBreakdown.upi, top: 'border-t-emerald-500', text: 'text-emerald-700' },
            { label: 'Cash Sales', val: paymentBreakdown.cash, top: 'border-t-sky-500', text: 'text-sky-700' },
            { label: 'Card / Terminal', val: paymentBreakdown.card, top: 'border-t-indigo-500', text: 'text-indigo-700' },
            { label: 'Credit Ledger Sales', val: paymentBreakdown.credit, top: 'border-t-amber-500', text: 'text-amber-700' },
          ] as const
        ).map((m) => (
          <div key={m.label} className={`bg-white border border-slate-200 border-t-2 ${m.top} rounded-xl p-4 shadow-2xs`}>
            <div className={`text-xs font-medium ${m.text}`}>{m.label}</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(m.val, store.currency)}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Category-Wise Profitability &amp; Volume</h3>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="text-left font-semibold px-4 py-3">
                <button type="button" onClick={() => toggleCatSort('category')} className="hover:text-slate-900 whitespace-nowrap">
                  Store Category <SortArrow active={catSortField === 'category'} dir={catSortDir} />
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleCatSort('invoiceCount')} className="hover:text-slate-900 whitespace-nowrap">
                  Invoices <SortArrow active={catSortField === 'invoiceCount'} dir={catSortDir} />
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleCatSort('unitsSold')} className="hover:text-slate-900 whitespace-nowrap">
                  Units Sold <SortArrow active={catSortField === 'unitsSold'} dir={catSortDir} />
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleCatSort('taxableSales')} className="hover:text-slate-900 whitespace-nowrap">
                  Taxable Revenue <SortArrow active={catSortField === 'taxableSales'} dir={catSortDir} />
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">GST Collected</th>
              <th className="text-right font-semibold px-4 py-3">
                <button type="button" onClick={() => toggleCatSort('estMargin')} className="hover:text-slate-900 whitespace-nowrap">
                  Est. Gross Margin <SortArrow active={catSortField === 'estMargin'} dir={catSortDir} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categoryAnalytics.map((cat) => (
              <tr key={cat.category} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-semibold text-slate-900">{cat.category}</td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">{cat.invoiceCount}</td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">{cat.unitsSold}</td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                  {formatCurrency(cat.taxableSales, store.currency)}
                </td>
                <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                  {formatCurrency(cat.gstCollected, store.currency)}
                </td>
                <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${cat.estMargin >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {formatCurrency(cat.estMargin, store.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
