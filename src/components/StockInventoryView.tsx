import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Barcode,
  Boxes,
  Download,
  Edit3,
  IndianRupee,
  PackageX,
  Plus,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { VERTICAL_THEMES } from '../config/verticalThemes';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { useTranslations } from '../i18n/translations';
import { adjustProductStockAtomic, removeProduct, saveProduct } from '../services/firestoreService';
import type {
  Customer,
  IntegrationConfig,
  Invoice,
  LanguageCode,
  MemberPermissions,
  Product,
  StoreProfile,
  UserRole,
} from '../types';
import {
  downloadTextFile,
  formatCurrency,
  getEffectiveDateObj,
  getTodayInputDate,
  matchesDateRange,
  toInputDateValue,
} from '../utils/gstAndExport';
import { getProductDependencies } from '../utils/referentialIntegrity';
import { BillWisePurchaseModal } from './BillWisePurchaseModal';
import { ForeignKeyGuardModal } from './ForeignKeyGuardModal';

interface StockInventoryViewProps {
  store: StoreProfile;
  role: UserRole;
  permissions: MemberPermissions;
  lang: LanguageCode;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  integrations: IntegrationConfig[];
}

type StockSortField = 'name' | 'sku' | 'stockQty' | 'sellingPrice' | 'purchasePrice' | 'gstRate' | 'expiryDate' | 'updatedAt';

const ADJUSTMENT_REASONS = [
  'Physical Audit Count',
  'Damaged / Broken',
  'Expired / Spoilage',
  'Opening Balance Correction',
  'Internal Consumption',
  'Supplier Bonus / Free Goods',
  'Other',
];

export const StockInventoryView: React.FC<StockInventoryViewProps> = ({
  store,
  role,
  permissions,
  lang,
  products,
  customers,
  invoices,
  integrations,
}) => {
  const t = useTranslations(lang);
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const theme = VERTICAL_THEMES[store.businessType];
  const canManageProducts = permissions.manageProducts;
  const canAdjustStock = permissions.adjustStock;
  const canCreateBills = permissions.createBills;

  const [query, setQuery] = useState('');
  const [numberFilter, setNumberFilter] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'expiring'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [gstFilter, setGstFilter] = useState<string>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minQty, setMinQty] = useState('');
  const [maxQty, setMaxQty] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [sortField, setSortField] = useState<StockSortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [editing, setEditing] = useState<Product | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [labelItem, setLabelItem] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deletingProductReport = useMemo(() => {
    if (!deletingProduct) return null;
    return getProductDependencies(deletingProduct, { invoices }, store.currency);
  }, [deletingProduct, invoices, store.currency]);

  // Stock Adjustment Modal State
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showBillWiseModal, setShowBillWiseModal] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState('');
  const [adjustType, setAdjustType] = useState<'add' | 'subtract' | 'set'>('add');
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState<string>(ADJUSTMENT_REASONS[0]);
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustEventDate, setAdjustEventDate] = useState<string>(getTodayInputDate());
  const [adjustVoucherNo, setAdjustVoucherNo] = useState<string>('');
  const [recordWastageLedger, setRecordWastageLedger] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    category: vertical.categories[0],
    unit: vertical.units[0],
    purchasePrice: 0,
    sellingPrice: 0,
    mrp: 0,
    gstRate: store.businessType === 'vegetable_market' ? 0 : 12,
    hsnCode: '',
    stockQty: 0,
    minStockLevel: 10,
    batchNo: '',
    expiryDate: '',
    brandOrSalt: '',
    variantSpec: '',
    eventDate: getTodayInputDate(),
  });

  const openNewModal = () => {
    setEditing(null);
    const code = `${store.businessType.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    setForm({
      sku: code,
      barcode: `890${Math.floor(100000000 + Math.random() * 899999999)}`,
      name: '',
      category: vertical.categories[0],
      unit: vertical.units[0],
      purchasePrice: 0,
      sellingPrice: 0,
      mrp: 0,
      gstRate: store.businessType === 'vegetable_market' ? 0 : 12,
      hsnCode: '',
      stockQty: 0,
      minStockLevel: 10,
      batchNo: '',
      expiryDate: '',
      brandOrSalt: '',
      variantSpec: '',
      eventDate: getTodayInputDate(),
    });
    setShowModal(true);
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      category: p.category,
      unit: p.unit,
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      mrp: p.mrp,
      gstRate: p.gstRate,
      hsnCode: p.hsnCode,
      stockQty: p.stockQty,
      minStockLevel: p.minStockLevel,
      batchNo: p.batchNo,
      expiryDate: p.expiryDate,
      brandOrSalt: p.brandOrSalt,
      variantSpec: p.variantSpec,
      eventDate: toInputDateValue(p.eventDate || p.updatedAt, getTodayInputDate()),
    });
    setShowModal(true);
  };

  const toggleSort = (field: StockSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' || field === 'sku' || field === 'expiryDate' ? 'asc' : 'desc');
    }
  };

  const resetFilters = () => {
    setQuery('');
    setNumberFilter('');
    setFilterMode('all');
    setCategoryFilter('all');
    setGstFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setMinQty('');
    setMaxQty('');
    setDateFrom('');
    setDateTo('');
    setSortField('name');
    setSortDir('asc');
  };

  const hasActiveFilters =
    query !== '' ||
    numberFilter !== '' ||
    filterMode !== 'all' ||
    categoryFilter !== 'all' ||
    gstFilter !== 'all' ||
    minPrice !== '' ||
    maxPrice !== '' ||
    minQty !== '' ||
    maxQty !== '' ||
    dateFrom !== '' ||
    dateTo !== '';

  const inventoryStats = useMemo(() => {
    const totalValue = products.reduce(
      (sum, p) => sum + Math.max(0, p.stockQty) * p.purchasePrice,
      0
    );
    const lowStockCount = products.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.minStockLevel
    ).length;
    const outOfStockCount = products.filter((p) => p.stockQty <= 0).length;
    return {
      totalSkus: products.length,
      totalValue,
      lowStockCount,
      outOfStockCount,
    };
  }, [products]);

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const numQ = numberFilter.trim().toLowerCase();
    const now = Date.now();
    const minP = minPrice !== '' ? Number(minPrice) : null;
    const maxP = maxPrice !== '' ? Number(maxPrice) : null;
    const minQVal = minQty !== '' ? Number(minQty) : null;
    const maxQVal = maxQty !== '' ? Number(maxQty) : null;

    const list = products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (gstFilter !== 'all' && p.gstRate !== Number(gstFilter)) return false;

      if (filterMode === 'in_stock' && p.stockQty <= 0) return false;
      if (filterMode === 'low_stock' && (p.stockQty <= 0 || p.stockQty > p.minStockLevel)) return false;
      if (filterMode === 'out_of_stock' && p.stockQty > 0) return false;
      if (filterMode === 'expiring') {
        if (!p.expiryDate) return false;
        const d = new Date(p.expiryDate).getTime();
        if (Number.isNaN(d) || d - now > 45 * 86400000) return false;
      }

      if (minP !== null && Number.isFinite(minP) && p.sellingPrice < minP) return false;
      if (maxP !== null && Number.isFinite(maxP) && p.sellingPrice > maxP) return false;
      if (minQVal !== null && Number.isFinite(minQVal) && p.stockQty < minQVal) return false;
      if (maxQVal !== null && Number.isFinite(maxQVal) && p.stockQty > maxQVal) return false;

      if (dateFrom || dateTo) {
        const targetDate =
          vertical.showExpiry && p.expiryDate
            ? p.expiryDate
            : getEffectiveDateObj(p.eventDate, p.updatedAt);
        if (!matchesDateRange(targetDate, dateFrom, dateTo)) return false;
      }

      if (numQ) {
        const matchesNum =
          p.sku.toLowerCase().includes(numQ) ||
          p.barcode.toLowerCase().includes(numQ) ||
          p.hsnCode.toLowerCase().includes(numQ) ||
          p.batchNo.toLowerCase().includes(numQ);
        if (!matchesNum) return false;
      }

      if (q) {
        const matchesText =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.brandOrSalt.toLowerCase().includes(q) ||
          p.variantSpec.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q);
        if (!matchesText) return false;
      }

      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'name':
          return a.name.localeCompare(b.name) * mult;
        case 'sku':
          return a.sku.localeCompare(b.sku, undefined, { numeric: true }) * mult;
        case 'stockQty':
          return (a.stockQty - b.stockQty) * mult;
        case 'sellingPrice':
          return (a.sellingPrice - b.sellingPrice) * mult;
        case 'purchasePrice':
          return (a.purchasePrice - b.purchasePrice) * mult;
        case 'gstRate':
          return (a.gstRate - b.gstRate) * mult;
        case 'expiryDate': {
          const da = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.MAX_SAFE_INTEGER;
          return (da - db) * mult;
        }
        case 'updatedAt': {
          const ua = getEffectiveDateObj(a.eventDate, a.updatedAt)?.getTime() ?? 0;
          const ub = getEffectiveDateObj(b.eventDate, b.updatedAt)?.getTime() ?? 0;
          return (ua - ub) * mult;
        }
        default:
          return 0;
      }
    });
  }, [
    products,
    query,
    numberFilter,
    filterMode,
    categoryFilter,
    gstFilter,
    minPrice,
    maxPrice,
    minQty,
    maxQty,
    dateFrom,
    dateTo,
    sortField,
    sortDir,
    vertical.showExpiry,
  ]);

  const openAdjustModal = (targetProduct?: Product) => {
    const chosen = targetProduct ?? filteredAndSorted[0] ?? products[0] ?? null;
    if (!chosen) return;
    setAdjustProductId(chosen.id);
    setAdjustType('subtract');
    setAdjustQty(1);
    setAdjustReason(ADJUSTMENT_REASONS[0]);
    setAdjustNotes('');
    setAdjustEventDate(getTodayInputDate());
    setAdjustVoucherNo(`ADJ-${Date.now().toString().slice(-4)}`);
    setRecordWastageLedger(chosen.purchasePrice > 0);
    setAdjustError(null);
    setShowAdjustModal(true);
  };

  const adjustProduct = useMemo(
    () => products.find((p) => p.id === adjustProductId) ?? null,
    [products, adjustProductId]
  );

  const adjustPreview = useMemo(() => {
    if (!adjustProduct) return { nextQty: 0, delta: 0 };
    const clean = Number.isFinite(adjustQty) ? Math.max(0, adjustQty) : 0;
    let nextQty = adjustProduct.stockQty;
    if (adjustType === 'add') nextQty = Math.max(0, Number((adjustProduct.stockQty + clean).toFixed(3)));
    else if (adjustType === 'subtract') nextQty = Math.max(0, Number((adjustProduct.stockQty - clean).toFixed(3)));
    else nextQty = Math.max(0, Number(clean.toFixed(3)));
    const delta = Number((nextQty - adjustProduct.stockQty).toFixed(3));
    return { nextQty, delta };
  }, [adjustProduct, adjustType, adjustQty]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdjustStock || !adjustProduct) return;
    setSaving(true);
    setAdjustError(null);
    try {
      const updatedQty = await adjustProductStockAtomic({
        storeId: store.storeId,
        product: adjustProduct,
        adjustmentType: adjustType,
        qtyInput: adjustQty,
        reason: adjustReason,
        notes: adjustNotes,
        recordWastageLedger,
        actorRole: role,
        eventDate: adjustEventDate,
        voucherNo: adjustVoucherNo,
      });
      setAdjustFeedback(
        `Stock updated for "${adjustProduct.name}" (${adjustEventDate}): ${adjustProduct.stockQty} -> ${updatedQty} ${adjustProduct.unit}.`
      );
      setShowAdjustModal(false);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to adjust stock');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProducts) return;
    setSaving(true);
    try {
      await saveProduct(store.storeId, form, role, editing?.id);
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!canManageProducts || !deletingProduct || deletingProductReport?.blocked) return;
    setSaving(true);
    setDeleteError(null);
    try {
      await removeProduct(store.storeId, deletingProduct, role);
      setDeletingProduct(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete item');
    } finally {
      setSaving(false);
    }
  };

  const exportStockCsv = () => {
    const rows = [
      ['SKU', 'Barcode', 'Name', 'Category', 'Unit', 'StockQty', 'MinLevel', 'PurchasePrice', 'SellingPrice', 'GSTRate', 'HSN', 'Batch', 'Expiry'],
      ...filteredAndSorted.map((p) => [
        p.sku,
        p.barcode,
        p.name,
        p.category,
        p.unit,
        String(p.stockQty),
        String(p.minStockLevel),
        String(p.purchasePrice),
        String(p.sellingPrice),
        String(p.gstRate),
        p.hsnCode,
        p.batchNo,
        p.expiryDate,
      ]),
    ];
    downloadTextFile(
      `${store.name.replace(/\s+/g, '_')}_Inventory.csv`,
      rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    );
  };

  const renderSortIcon = (field: StockSortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-400 inline ml-1" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-teal-700 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-teal-700 inline ml-1" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Colorful Inventory Snapshot Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Tracked SKUs</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {inventoryStats.totalSkus}
            </div>
          </div>
          <span className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
            <Boxes className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Inventory Cost Value</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
              {formatCurrency(inventoryStats.totalValue, store.currency)}
            </div>
          </div>
          <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <IndianRupee className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Low Stock Items</div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-0.5">
              {inventoryStats.lowStockCount}
            </div>
          </div>
          <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-rose-500 rounded-xl p-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Out of Stock</div>
            <div className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-0.5">
              {inventoryStats.outOfStockCount}
            </div>
          </div>
          <span className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
            <PackageX className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search product name, brand, spec..."
              className={`pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white w-56 focus:outline-none focus:ring-2 ${theme.ringFocus}`}
            />
          </div>

          <input
            type="text"
            value={numberFilter}
            onChange={(e) => setNumberFilter(e.target.value)}
            placeholder="Filter SKU / Barcode / HSN / Batch #"
            className={`px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white w-52 focus:outline-none focus:ring-2 ${theme.ringFocus}`}
          />

          <div className="flex items-center p-1 bg-slate-200/80 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${products.length})` },
                { id: 'in_stock', label: 'In Stock' },
                { id: 'low_stock', label: 'Low Stock' },
                { id: 'out_of_stock', label: 'Out of Stock' },
                ...(vertical.showExpiry ? [{ id: 'expiring', label: 'Expiring' } as const] : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterMode === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              showAdvancedFilters || hasActiveFilters
                ? theme.softSurface + ' ' + theme.accentText
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters &amp; Sort
          </button>

          <button
            type="button"
            onClick={exportStockCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            Export CSV
          </button>
          {canAdjustStock && products.length > 0 && (
            <button
              type="button"
              onClick={() => openAdjustModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Adjust Stock
            </button>
          )}
          {canCreateBills && (
            <button
              type="button"
              onClick={() => setShowBillWiseModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              Add Bill-Wise (Stock In)
            </button>
          )}
          {canManageProducts && (
            <button
              type="button"
              onClick={openNewModal}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addProduct} (Stock-wise)
            </button>
          )}
        </div>
      </div>

      {adjustFeedback && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          <span>{adjustFeedback}</span>
          <button type="button" onClick={() => setAdjustFeedback(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expanded Filters & Sort Bar */}
      {showAdvancedFilters && (
        <div className="bg-white border border-slate-200 border-t-2 border-t-sky-500 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs shadow-2xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Product Category</label>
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
            <label className="block font-semibold text-slate-600 mb-1">GST Slab</label>
            <select
              value={gstFilter}
              onChange={(e) => setGstFilter(e.target.value)}
              className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All GST %</option>
              {[0, 5, 12, 18, 28].map((r) => (
                <option key={r} value={String(r)}>{r}% GST</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Sell Price Range</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                placeholder="Min"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min="0"
                placeholder="Max"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Stock Qty Range</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                placeholder="Min"
                value={minQty}
                onChange={(e) => setMinQty(e.target.value)}
                className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min="0"
                placeholder="Max"
                value={maxQty}
                onChange={(e) => setMaxQty(e.target.value)}
                className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">
              {vertical.showExpiry ? 'Expiry Date From / To' : 'Updated Date From / To'}
            </label>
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
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Sort By</label>
            <div className="flex items-center gap-1.5">
              <select
                value={`${sortField}:${sortDir}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split(':') as [StockSortField, 'asc' | 'desc'];
                  setSortField(f);
                  setSortDir(d);
                }}
                className="w-full px-2 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="name:asc">Product Name (A–Z)</option>
                <option value="name:desc">Product Name (Z–A)</option>
                <option value="sellingPrice:asc">Selling Price (Low–High)</option>
                <option value="sellingPrice:desc">Selling Price (High–Low)</option>
                <option value="purchasePrice:asc">Purchase Price (Low–High)</option>
                <option value="purchasePrice:desc">Purchase Price (High–Low)</option>
                <option value="stockQty:asc">Stock Qty (Low–High)</option>
                <option value="stockQty:desc">Stock Qty (High–Low)</option>
                <option value="sku:asc">SKU Number (Asc)</option>
                <option value="sku:desc">SKU Number (Desc)</option>
                {vertical.showExpiry && <option value="expiryDate:asc">Expiry Date (Soonest)</option>}
                <option value="updatedAt:desc">Recently Updated</option>
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset all filters"
                  className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Result Count Bar */}
      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>
          Showing <strong className="font-mono text-slate-800">{filteredAndSorted.length}</strong> of{' '}
          <strong className="font-mono text-slate-800">{products.length}</strong> products
        </span>
        {hasActiveFilters && (
          <button type="button" onClick={resetFilters} className="text-teal-700 hover:underline font-medium">
            Clear all filters
          </button>
        )}
      </div>

      {/* Data Table with Clickable Sortable Headers */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="text-left font-semibold px-4 py-3">
                <button type="button" onClick={() => toggleSort('name')} className="hover:text-slate-900 whitespace-nowrap">
                  Item &amp; SKU {renderSortIcon('name')}
                </button>
              </th>
              <th className="text-left font-semibold px-3 py-3">{vertical.brandOrSaltLabel}</th>
              <th className="text-left font-semibold px-3 py-3">{vertical.variantSpecLabel}</th>
              {vertical.showBatch && (
                <th className="text-left font-semibold px-3 py-3">
                  <button type="button" onClick={() => toggleSort('expiryDate')} className="hover:text-slate-900 whitespace-nowrap">
                    Batch / Expiry {renderSortIcon('expiryDate')}
                  </button>
                </th>
              )}
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleSort('stockQty')} className="hover:text-slate-900 whitespace-nowrap">
                  Stock Qty {renderSortIcon('stockQty')}
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleSort('sellingPrice')} className="hover:text-slate-900 whitespace-nowrap">
                  Sell Price {renderSortIcon('sellingPrice')}
                </button>
              </th>
              <th className="text-right font-semibold px-3 py-3">
                <button type="button" onClick={() => toggleSort('gstRate')} className="hover:text-slate-900 whitespace-nowrap">
                  GST% {renderSortIcon('gstRate')}
                </button>
              </th>
              <th className="text-right font-semibold px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={vertical.showBatch ? 8 : 7} className="px-4 py-12 text-center text-slate-500">
                  No inventory records match the active filters.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((p) => {
                const isOut = p.stockQty <= 0;
                const isLow = p.stockQty > 0 && p.stockQty <= p.minStockLevel;
                return (
                  <tr
                    key={p.id}
                    className={
                      isOut
                        ? 'bg-rose-50/30 hover:bg-rose-50/60'
                        : isLow
                        ? 'bg-amber-50/25 hover:bg-amber-50/50'
                        : 'hover:bg-slate-50/80'
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {p.sku} · {p.barcode || 'No barcode'} · HSN {p.hsnCode || 'N/A'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-700">{p.brandOrSalt || '—'}</td>
                    <td className="px-3 py-3 text-slate-600">{p.variantSpec || p.category}</td>
                    {vertical.showBatch && (
                      <td className="px-3 py-3 font-mono text-[11px] text-slate-600">
                        <div>{p.batchNo || '—'}</div>
                        {p.expiryDate && <div className="text-slate-500">Exp {p.expiryDate}</div>}
                      </td>
                    )}
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      <span className={isOut ? 'font-bold text-rose-700' : isLow ? 'font-bold text-amber-700' : 'font-semibold text-emerald-700'}>
                        {p.stockQty} {p.unit}
                      </span>
                      <div className="text-[10px] text-slate-400">Min {p.minStockLevel}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900">
                      <div className="font-semibold">{formatCurrency(p.sellingPrice, store.currency)}</div>
                      <div className="text-[10px] text-slate-400">Cost {formatCurrency(p.purchasePrice, store.currency)}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-indigo-700 font-medium">
                      {p.gstRate}%
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLabelItem(p)}
                          className="p-1.5 text-teal-700 hover:text-teal-900 rounded hover:bg-teal-50"
                          title="Barcode Label"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                        </button>
                        {canAdjustStock && (
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded"
                            title="Adjust Stock Quantity"
                          >
                            <ArrowUpDown className="w-3 h-3" />
                            Adjust
                          </button>
                        )}
                        {canManageProducts && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-1.5 text-sky-600 hover:text-sky-800 rounded hover:bg-sky-50"
                              title="Edit Item"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingProduct(p);
                              }}
                              className="p-1.5 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50"
                              title="Delete Item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Update Inventory SKU' : t.addProduct}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SKU Code *</label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Barcode (EAN / UPC)</label>
                <input
                  type="text"
                  maxLength={64}
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {vertical.categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {vertical.units.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{vertical.brandOrSaltLabel}</label>
                <input
                  type="text"
                  maxLength={120}
                  value={form.brandOrSalt}
                  onChange={(e) => setForm({ ...form, brandOrSalt: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{vertical.variantSpecLabel}</label>
                <input
                  type="text"
                  maxLength={120}
                  value={form.variantSpec}
                  onChange={(e) => setForm({ ...form, variantSpec: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Selling Price *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={form.sellingPrice}
                  onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Opening / Current Stock *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={form.stockQty}
                  onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Low-Stock Alert Threshold</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.minStockLevel}
                  onChange={(e) => setForm({ ...form, minStockLevel: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">GST Rate (%)</label>
                <select
                  value={form.gstRate}
                  onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}% GST</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">HSN / SAC Code</label>
                <input
                  type="text"
                  maxLength={16}
                  value={form.hsnCode}
                  onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              {vertical.showBatch && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Batch / Lot No.</label>
                  <input
                    type="text"
                    maxLength={48}
                    value={form.batchNo}
                    onChange={(e) => setForm({ ...form, batchNo: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              )}
              {vertical.showExpiry && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stock / Entry Date</label>
                <input
                  type="date"
                  value={form.eventDate}
                  onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {saving ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {showAdjustModal && adjustProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveAdjustment(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Stock Quantity Adjustment</h3>
                <p className="text-xs text-slate-500">
                  Update physical stock levels with full audit logging and optional Daybook wastage posting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdjustModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adjustError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {adjustError}
              </div>
            )}

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Product / SKU *</label>
                <select
                  value={adjustProductId}
                  onChange={(e) => {
                    const nextP = products.find((item) => item.id === e.target.value);
                    setAdjustProductId(e.target.value);
                    if (nextP) setRecordWastageLedger(nextP.purchasePrice > 0 && adjustType === 'subtract');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Current: {p.stockQty} {p.unit}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Adjustment Operation</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'add', label: 'Add Stock (+)', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                      { id: 'subtract', label: 'Reduce Stock (-)', activeCls: 'bg-rose-600 text-white border-rose-600' },
                      { id: 'set', label: 'Set Audit Count (=)', activeCls: 'bg-indigo-600 text-white border-indigo-600' },
                    ] as const
                  ).map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        setAdjustType(op.id);
                        if (op.id === 'set') setAdjustQty(adjustProduct.stockQty);
                        else if (adjustQty === adjustProduct.stockQty) setAdjustQty(1);
                        if (op.id === 'subtract' && adjustProduct.purchasePrice > 0) {
                          setRecordWastageLedger(true);
                        }
                      }}
                      className={`px-3 py-2 rounded-lg border font-medium text-center transition-colors ${
                        adjustType === op.id
                          ? op.activeCls
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {adjustType === 'set'
                      ? `New Physical Count (${adjustProduct.unit}) *`
                      : `Quantity to ${adjustType === 'add' ? 'Add' : 'Reduce'} (${adjustProduct.unit}) *`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
                  <select
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {ADJUSTMENT_REASONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live Before/After Preview */}
              <div className="bg-gradient-to-r from-slate-50 via-indigo-50/50 to-emerald-50/50 border border-indigo-200/70 rounded-lg p-3.5 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[11px] text-slate-500">Current Stock</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {adjustProduct.stockQty} {adjustProduct.unit}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Net Change</div>
                  <div
                    className={`font-mono font-bold tabular-nums mt-0.5 ${
                      adjustPreview.delta > 0
                        ? 'text-emerald-700'
                        : adjustPreview.delta < 0
                        ? 'text-rose-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {adjustPreview.delta >= 0 ? '+' : ''}
                    {adjustPreview.delta} {adjustProduct.unit}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Updated Stock</div>
                  <div className="font-mono font-bold text-indigo-800 tabular-nums mt-0.5">
                    {adjustPreview.nextQty} {adjustProduct.unit}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remarks / Reference Note</label>
                <input
                  type="text"
                  maxLength={160}
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="Optional batch, shelf check, or damage details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adjustment Date *</label>
                  <input
                    type="date"
                    required
                    value={adjustEventDate}
                    onChange={(e) => setAdjustEventDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adjustment Ref / Voucher #</label>
                  <input
                    type="text"
                    maxLength={48}
                    value={adjustVoucherNo}
                    onChange={(e) => setAdjustVoucherNo(e.target.value)}
                    placeholder="ADJ-1001"
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {adjustProduct.purchasePrice > 0 && adjustPreview.delta !== 0 && (
                <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordWastageLedger}
                    onChange={(e) => setRecordWastageLedger(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-teal-700"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">
                      Post inventory adjustment value to Daybook (
                      <span className="font-mono">
                        {formatCurrency(Math.abs(adjustPreview.delta) * adjustProduct.purchasePrice, store.currency)}
                      </span>
                      )
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Records {adjustPreview.delta < 0 ? 'a Wastage / Spoilage' : 'a Journal Adjustment'} entry at cost price.
                    </div>
                  </div>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAdjustModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
              >
                {saving ? 'Updating...' : 'Apply Stock Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Product Delete Modal with Foreign Key Check */}
      {deletingProduct && deletingProductReport && (
        <ForeignKeyGuardModal
          title="Delete Inventory Item & Linked Records Check"
          subtitle={`${deletingProduct.name} (${deletingProduct.sku || 'No SKU'}) · Stock: ${deletingProduct.stockQty} ${deletingProduct.unit}`}
          report={deletingProductReport}
          confirmLabel="Delete Inventory Item"
          busy={saving}
          errorMsg={deleteError}
          onConfirm={() => void handleConfirmDeleteProduct()}
          onClose={() => {
            setDeleteError(null);
            setDeletingProduct(null);
          }}
        />
      )}

      {/* Printable Barcode Sticker Modal */}
      {labelItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xs w-full text-center space-y-4">
            <div className="no-print flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Barcode Sticker Preview</span>
              <button type="button" onClick={() => setLabelItem(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="border border-dashed border-slate-300 p-4 rounded-lg space-y-2">
              <div className="text-[11px] font-semibold text-slate-900">{store.name}</div>
              <div className="text-xs font-bold text-slate-900">{labelItem.name}</div>
              <svg viewBox="0 0 180 48" className="w-full h-12 mx-auto" aria-label="Barcode">
                {(labelItem.barcode || labelItem.sku).split('').map((ch, i) => {
                  const w = (ch.charCodeAt(0) % 3) + 1;
                  return <rect key={i} x={10 + i * 11} y={4} width={w * 2} height={36} fill="#0F172A" />;
                })}
              </svg>
              <div className="font-mono text-xs tracking-widest">{labelItem.barcode || labelItem.sku}</div>
              <div className="font-mono text-xs font-bold">
                MRP {formatCurrency(labelItem.mrp || labelItem.sellingPrice, store.currency)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Barcode Label
            </button>
          </div>
        </div>
      )}
      {/* Bill-Wise Purchase Inward Modal */}
      {showBillWiseModal && (
        <BillWisePurchaseModal
          store={store}
          role={role}
          permissions={permissions}
          products={products}
          customers={customers}
          invoices={invoices}
          integrations={integrations}
          onClose={() => setShowBillWiseModal(false)}
          onSaved={({ invoiceNo, billDate, newSkuCount, updatedSkuCount }) =>
            setAdjustFeedback(
              `Purchase Bill ${invoiceNo} (${billDate}) saved: ${updatedSkuCount} existing item(s) updated and ${newSkuCount} new item(s) added to stock.`
            )
          }
        />
      )}
    </div>
  );
};
