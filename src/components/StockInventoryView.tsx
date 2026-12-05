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
  FileCheck2,
  IndianRupee,
  Lock,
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
import {
  adjustProductStockAtomic,
  createInvoiceAtomic,
  createProductDraftId,
  removeProduct,
  saveProduct,
} from '../services/firestoreService';
import type {
  Customer,
  IntegrationConfig,
  Invoice,
  InvoiceLineItem,
  LanguageCode,
  LedgerEntry,
  MemberPermissions,
  Product,
  StoreProfile,
  UserRole,
} from '../types';
import {
  downloadTextFile,
  formatCurrency,
  formatEventDate,
  getEffectiveDateObj,
  getTodayInputDate,
  matchesDateRange,
  toInputDateValue,
} from '../utils/gstAndExport';
import { getProductDependencies } from '../utils/referentialIntegrity';
import { BillWisePurchaseModal } from './BillWisePurchaseModal';
import { ForeignKeyGuardModal } from './ForeignKeyGuardModal';
import { type PrintTarget, ReceiptPrintModal } from './ReceiptPrintModal';
import {
  ExistingSuggestInput,
  SearchableSelect,
  type SearchableOption,
} from './SearchableSelect';

interface StockInventoryViewProps {
  store: StoreProfile;
  role: UserRole;
  permissions: MemberPermissions;
  lang: LanguageCode;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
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
  ledgerEntries,
  integrations,
}) => {
  const t = useTranslations(lang);
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const theme = VERTICAL_THEMES[store.businessType];
  const canManageProducts = permissions.manageProducts;
  const canAdjustStock = permissions.adjustStock;
  const canCreateBills = permissions.createBills;

  const [viewSection, setViewSection] = useState<'inventory' | 'vouchers'>('inventory');
  const [voucherSearch, setVoucherSearch] = useState('');
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<'all' | 'purchase' | 'adjustment'>('all');
  const [voucherDateFrom, setVoucherDateFrom] = useState('');
  const [voucherDateTo, setVoucherDateTo] = useState('');
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);
  const [lastIssuedPrint, setLastIssuedPrint] = useState<{ label: string; target: PrintTarget } | null>(null);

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
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deletingProductReport = useMemo(() => {
    if (!deletingProduct) return null;
    return getProductDependencies(deletingProduct, { invoices }, store.currency);
  }, [deletingProduct, invoices, store.currency]);

  // Purchase Bill metadata for Stock-wise New Product Addition (required when stockQty > 0)
  const [newPurchaseBillNo, setNewPurchaseBillNo] = useState('');
  const [newPurchaseSupplierId, setNewPurchaseSupplierId] = useState('walkin');
  const [newPurchaseSupplyType, setNewPurchaseSupplyType] = useState<'intra_state' | 'inter_state'>('intra_state');
  const [newPurchasePaymentMode, setNewPurchasePaymentMode] = useState<'cash' | 'upi' | 'card' | 'credit'>('upi');
  const [newPurchaseNotes, setNewPurchaseNotes] = useState('');

  // Stock Adjustment Modal State
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showBillWiseModal, setShowBillWiseModal] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState('');
  const [adjustType, setAdjustType] = useState<'add' | 'subtract' | 'set'>('add');
  const [adjustTrackMode, setAdjustTrackMode] = useState<'adjustment_invoice' | 'purchase_bill'>('adjustment_invoice');
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState<string>(ADJUSTMENT_REASONS[0]);
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustEventDate, setAdjustEventDate] = useState<string>(getTodayInputDate());
  const [adjustVoucherNo, setAdjustVoucherNo] = useState<string>('');
  const [adjustSupplierId, setAdjustSupplierId] = useState<string>('walkin');
  const [adjustSupplyType, setAdjustSupplyType] = useState<'intra_state' | 'inter_state'>('intra_state');
  const [adjustPaymentMode, setAdjustPaymentMode] = useState<'cash' | 'upi' | 'card' | 'credit'>('upi');
  const [adjustUnitRate, setAdjustUnitRate] = useState<number>(0);
  const [recordWastageLedger, setRecordWastageLedger] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);

  const suggestPurchaseBillNo = () =>
    `PUR-${new Date().getFullYear()}-${String(invoices.filter((i) => i.voucherType === 'purchase').length + 101).padStart(4, '0')}`;

  const suggestAdjustmentInvoiceNo = () =>
    `ADJ-${new Date().getFullYear()}-${String(
      ledgerEntries.filter(
        (le) =>
          le.accountHead.toLowerCase().includes('stock adjustment') ||
          le.accountHead.toLowerCase().includes('inventory adjustment') ||
          le.entryType === 'wastage'
      ).length + 101
    ).padStart(4, '0')}`;

  const sortedSuppliers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const aPri = a.ledgerType === 'supplier' ? 0 : a.ledgerType === 'both' ? 1 : 2;
      const bPri = b.ledgerType === 'supplier' ? 0 : b.ledgerType === 'both' ? 1 : 2;
      if (aPri !== bPri) return aPri - bPri;
      return a.name.localeCompare(b.name);
    });
  }, [customers]);

  const [cloneSourceId, setCloneSourceId] = useState('');

  const existingCatalogStats = useMemo(() => {
    const catCounts = new Map<string, number>();
    for (const c of vertical.categories) catCounts.set(c, 0);
    const unitCounts = new Map<string, number>();
    for (const u of vertical.units) unitCounts.set(u, 0);
    const brandCounts = new Map<string, number>();
    const variantCounts = new Map<string, number>();
    const hsnMap = new Map<string, { gstRate: number; sampleName: string; count: number }>();

    for (const p of products) {
      if (p.category?.trim()) {
        catCounts.set(p.category.trim(), (catCounts.get(p.category.trim()) ?? 0) + 1);
      }
      if (p.unit?.trim()) {
        unitCounts.set(p.unit.trim(), (unitCounts.get(p.unit.trim()) ?? 0) + 1);
      }
      if (p.brandOrSalt?.trim()) {
        brandCounts.set(p.brandOrSalt.trim(), (brandCounts.get(p.brandOrSalt.trim()) ?? 0) + 1);
      }
      if (p.variantSpec?.trim()) {
        variantCounts.set(p.variantSpec.trim(), (variantCounts.get(p.variantSpec.trim()) ?? 0) + 1);
      }
      if (p.hsnCode?.trim()) {
        const key = p.hsnCode.trim();
        const prev = hsnMap.get(key);
        hsnMap.set(key, {
          gstRate: prev ? prev.gstRate : p.gstRate,
          sampleName: prev ? prev.sampleName : p.name,
          count: (prev?.count ?? 0) + 1,
        });
      }
    }

    const customReasons = new Set<string>(ADJUSTMENT_REASONS);
    for (const le of ledgerEntries) {
      if (
        le.accountHead.toLowerCase().includes('stock adjustment') ||
        le.accountHead.toLowerCase().includes('inventory adjustment') ||
        le.entryType === 'wastage'
      ) {
        const parts = le.narration.split('·').map((s) => s.trim());
        if (parts[1]) customReasons.add(parts[1]);
      }
    }

    const hsnGstLookup = new Map<string, number>();
    hsnMap.forEach((v, k) => hsnGstLookup.set(k.toLowerCase(), v.gstRate));

    return {
      allCategories: Array.from(catCounts.keys()),
      categorySuggestions: Array.from(catCounts.entries()).map(([value, count]) => ({
        value,
        hint: count > 0 ? `${count} existing` : 'Preset',
      })),
      unitSuggestions: Array.from(unitCounts.entries()).map(([value, count]) => ({
        value,
        hint: count > 0 ? `${count} existing` : 'Preset',
      })),
      brandSuggestions: Array.from(brandCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, hint: `${count} SKU${count === 1 ? '' : 's'}` })),
      variantSuggestions: Array.from(variantCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, hint: `${count} SKU${count === 1 ? '' : 's'}` })),
      hsnSuggestions: Array.from(hsnMap.entries()).map(([value, info]) => ({
        value,
        hint: `${info.gstRate}% GST · ${info.sampleName.slice(0, 22)}`,
      })),
      hsnGstLookup,
      reasonSuggestions: Array.from(customReasons).map((value) => ({
        value,
        hint: ADJUSTMENT_REASONS.includes(value) ? 'Standard' : 'Used before',
      })),
    };
  }, [products, ledgerEntries, vertical.categories, vertical.units]);

  const productOptions: SearchableOption[] = useMemo(() => {
    return [...products]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: [p.sku, p.category, p.brandOrSalt, p.hsnCode ? `HSN ${p.hsnCode}` : '']
          .filter(Boolean)
          .join(' · '),
        meta: `${p.stockQty} ${p.unit}`,
        metaTone: p.stockQty <= 0 ? 'rose' : p.stockQty <= p.minStockLevel ? 'amber' : 'emerald',
        filterGroup: p.stockQty <= 0 ? 'out' : p.stockQty <= p.minStockLevel ? 'low' : 'in',
        keywords: `${p.barcode} ${p.variantSpec} ${p.batchNo}`,
      }));
  }, [products]);

  const supplierOptions: SearchableOption[] = useMemo(() => {
    const walkinOpt: SearchableOption = {
      value: 'walkin',
      label: 'Cash / Direct Supplier',
      sublabel: 'Direct cash or unlinked purchase',
      filterGroup: 'always',
    };
    return [
      walkinOpt,
      ...sortedSuppliers.map((c): SearchableOption => ({
        value: c.id,
        label: c.name,
        sublabel: [
          c.ledgerType === 'supplier' ? 'Supplier' : c.ledgerType === 'both' ? 'Both' : 'Customer',
          c.phone,
          c.gstin,
        ]
          .filter(Boolean)
          .join(' · '),
        meta:
          Math.abs(c.outstandingBalance) > 0
            ? `${formatCurrency(Math.abs(c.outstandingBalance), store.currency)} ${
                c.outstandingBalance > 0 ? 'Dr' : 'Cr'
              }`
            : 'Settled',
        metaTone: c.outstandingBalance < 0 ? 'rose' : c.outstandingBalance > 0 ? 'amber' : 'emerald',
        filterGroup: c.ledgerType === 'customer' ? 'customer' : 'supplier',
        keywords: `${c.email} ${c.address}`,
      })),
    ];
  }, [sortedSuppliers, store.currency]);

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
    setCloneSourceId('');
    setSaveError(null);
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
    setNewPurchaseBillNo(suggestPurchaseBillNo());
    setNewPurchaseSupplierId('walkin');
    setNewPurchaseSupplyType('intra_state');
    setNewPurchasePaymentMode('upi');
    setNewPurchaseNotes('');
    setShowModal(true);
  };

  const openEditModal = (p: Product) => {
    setEditing(p);
    setCloneSourceId('');
    setSaveError(null);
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

  const computePurchaseBillLine = (params: {
    productId: string;
    sku: string;
    name: string;
    category: string;
    hsnCode: string;
    unit: string;
    qty: number;
    unitPrice: number;
    gstRate: number;
    batchNo: string;
    expiryDate: string;
    supplyType: 'intra_state' | 'inter_state';
  }): InvoiceLineItem => {
    const netAmount = Math.max(0, params.qty * params.unitPrice);
    let taxableAmount = netAmount;
    let totalTax = 0;
    if (store.defaultTaxInclusive && params.gstRate > 0) {
      taxableAmount = netAmount / (1 + params.gstRate / 100);
      totalTax = netAmount - taxableAmount;
    } else {
      totalTax = netAmount * (params.gstRate / 100);
    }
    const cgstAmount = params.supplyType === 'intra_state' ? totalTax / 2 : 0;
    const sgstAmount = params.supplyType === 'intra_state' ? totalTax / 2 : 0;
    const igstAmount = params.supplyType === 'inter_state' ? totalTax : 0;
    return {
      productId: params.productId,
      sku: params.sku,
      name: params.name,
      category: params.category,
      hsnCode: params.hsnCode,
      unit: params.unit,
      qty: params.qty,
      unitPrice: params.unitPrice,
      discountPct: 0,
      gstRate: params.gstRate,
      taxableAmount: Number(taxableAmount.toFixed(2)),
      cgstAmount: Number(cgstAmount.toFixed(2)),
      sgstAmount: Number(sgstAmount.toFixed(2)),
      igstAmount: Number(igstAmount.toFixed(2)),
      lineTotal: Number((taxableAmount + totalTax).toFixed(2)),
      batchNo: params.batchNo,
      expiryDate: params.expiryDate,
    };
  };

  const newProductBillPreview = useMemo(() => {
    if (editing || form.stockQty <= 0) return null;
    return computePurchaseBillLine({
      productId: 'preview',
      sku: form.sku,
      name: form.name.trim() || 'New Product',
      category: form.category,
      hsnCode: form.hsnCode,
      unit: form.unit,
      qty: Math.max(0, form.stockQty),
      unitPrice: Math.max(0, form.purchasePrice),
      gstRate: form.gstRate,
      batchNo: form.batchNo,
      expiryDate: form.expiryDate,
      supplyType: newPurchaseSupplyType,
    });
  }, [editing, form, newPurchaseSupplyType, store.defaultTaxInclusive]);

  const trackedStockDocuments = useMemo(() => {
    type TrackedDoc =
      | {
          id: string;
          docKind: 'purchase';
          docNo: string;
          dateVal: unknown;
          title: string;
          subtitle: string;
          amount: number;
          badgeText: string;
          statusText: string;
          invoice: Invoice;
        }
      | {
          id: string;
          docKind: 'adjustment';
          docNo: string;
          dateVal: unknown;
          title: string;
          subtitle: string;
          amount: number;
          badgeText: string;
          statusText: string;
          entry: LedgerEntry;
        };

    const purchaseDocs: TrackedDoc[] = invoices
      .filter((inv) => inv.voucherType === 'purchase')
      .map((inv) => ({
        id: `inv_${inv.id}`,
        docKind: 'purchase',
        docNo: inv.invoiceNo,
        dateVal: getEffectiveDateObj(inv.billDate, inv.createdAt),
        title: `${inv.customerName} (${inv.items.length} item${inv.items.length === 1 ? '' : 's'})`,
        subtitle: inv.items.map((it) => `${it.name} × ${it.qty} ${it.unit}`).join(', '),
        amount: inv.grandTotal,
        badgeText: 'Purchase Bill',
        statusText: `${inv.paymentMode.toUpperCase()} · ${inv.paymentStatus.toUpperCase()}`,
        invoice: inv,
      }));

    const adjustmentDocs: TrackedDoc[] = ledgerEntries
      .filter(
        (le) =>
          le.accountHead.toLowerCase().includes('stock adjustment') ||
          le.accountHead.toLowerCase().includes('inventory adjustment') ||
          le.entryType === 'wastage'
      )
      .map((le) => ({
        id: `led_${le.id}`,
        docKind: 'adjustment',
        docNo: le.voucherNo,
        dateVal: getEffectiveDateObj(le.eventDate, le.createdAt),
        title: le.partyName || 'Stock Adjustment',
        subtitle: le.narration,
        amount: le.amount,
        badgeText: le.entryType === 'wastage' ? 'Wastage Invoice' : 'Stock Adjustment Invoice',
        statusText: le.entryType === 'wastage' ? 'WASTAGE LEDGER' : 'AUDIT VOUCHER',
        entry: le,
      }));

    const combined = [...purchaseDocs, ...adjustmentDocs].sort((a, b) => {
      const ta = a.dateVal instanceof Date ? a.dateVal.getTime() : 0;
      const tb = b.dateVal instanceof Date ? b.dateVal.getTime() : 0;
      return tb - ta;
    });

    const q = voucherSearch.trim().toLowerCase();
    return combined.filter((doc) => {
      if (voucherTypeFilter !== 'all' && doc.docKind !== voucherTypeFilter) return false;
      if ((voucherDateFrom || voucherDateTo) && !matchesDateRange(doc.dateVal, voucherDateFrom, voucherDateTo)) {
        return false;
      }
      if (q) {
        const hay = `${doc.docNo} ${doc.title} ${doc.subtitle} ${doc.badgeText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, ledgerEntries, voucherSearch, voucherTypeFilter, voucherDateFrom, voucherDateTo]);

  const openAdjustModal = (targetProduct?: Product) => {
    const chosen = targetProduct ?? filteredAndSorted[0] ?? products[0] ?? null;
    if (!chosen) return;
    setAdjustProductId(chosen.id);
    setAdjustType('subtract');
    setAdjustTrackMode('adjustment_invoice');
    setAdjustQty(1);
    setAdjustReason(ADJUSTMENT_REASONS[0]);
    setAdjustNotes('');
    setAdjustEventDate(getTodayInputDate());
    setAdjustVoucherNo(suggestAdjustmentInvoiceNo());
    setAdjustSupplierId('walkin');
    setAdjustSupplyType('intra_state');
    setAdjustPaymentMode('upi');
    setAdjustUnitRate(chosen.purchasePrice);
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

  const adjustPurchasePreview = useMemo(() => {
    if (!adjustProduct || adjustType !== 'add' || adjustTrackMode !== 'purchase_bill') return null;
    const qtyToAdd = Math.max(0, adjustQty);
    return computePurchaseBillLine({
      productId: adjustProduct.id,
      sku: adjustProduct.sku,
      name: adjustProduct.name,
      category: adjustProduct.category,
      hsnCode: adjustProduct.hsnCode,
      unit: adjustProduct.unit,
      qty: qtyToAdd,
      unitPrice: Math.max(0, adjustUnitRate),
      gstRate: adjustProduct.gstRate,
      batchNo: adjustProduct.batchNo,
      expiryDate: adjustProduct.expiryDate,
      supplyType: adjustSupplyType,
    });
  }, [adjustProduct, adjustType, adjustTrackMode, adjustQty, adjustUnitRate, adjustSupplyType, store.defaultTaxInclusive]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdjustStock || !adjustProduct) return;
    if (!adjustVoucherNo.trim()) {
      setAdjustError(
        adjustType === 'add' && adjustTrackMode === 'purchase_bill'
          ? 'Purchase Bill Number is required.'
          : 'Stock Adjustment Invoice / Voucher # is required so every stock change is tracked.'
      );
      return;
    }
    if (!adjustEventDate) {
      setAdjustError('Adjustment / Bill Date is required.');
      return;
    }
    if (adjustPreview.delta === 0) {
      setAdjustError('Net stock change is 0. Enter a quantity change before issuing an invoice/voucher.');
      return;
    }

    setSaving(true);
    setAdjustError(null);
    try {
      if (adjustType === 'add' && adjustTrackMode === 'purchase_bill') {
        if (!canCreateBills) {
          throw new Error('Your role does not have permission to create Purchase Bills.');
        }
        const selectedSupplier =
          adjustSupplierId === 'walkin' ? null : customers.find((c) => c.id === adjustSupplierId) ?? null;
        const line = computePurchaseBillLine({
          productId: adjustProduct.id,
          sku: adjustProduct.sku,
          name: adjustProduct.name,
          category: adjustProduct.category,
          hsnCode: adjustProduct.hsnCode,
          unit: adjustProduct.unit,
          qty: adjustPreview.delta,
          unitPrice: Math.max(0, adjustUnitRate),
          gstRate: adjustProduct.gstRate,
          batchNo: adjustProduct.batchNo,
          expiryDate: adjustProduct.expiryDate,
          supplyType: adjustSupplyType,
        });
        const invoicePayload: Omit<Invoice, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          invoiceNo: adjustVoucherNo.trim(),
          voucherType: 'purchase',
          customerId: selectedSupplier?.id ?? 'walkin',
          customerName: selectedSupplier?.name ?? 'Cash / Direct Supplier',
          customerGstin: selectedSupplier?.gstin ?? '',
          supplyType: adjustSupplyType,
          paymentMode: adjustPaymentMode,
          paymentStatus: adjustPaymentMode === 'credit' ? 'unpaid' : 'paid',
          subtotal: line.taxableAmount,
          cgstTotal: line.cgstAmount,
          sgstTotal: line.sgstAmount,
          igstTotal: line.igstAmount,
          discountTotal: 0,
          grandTotal: line.lineTotal,
          items: [line],
          prescriptionRef: '',
          alterationNotes: adjustNotes.trim() || `Stock-inward purchase for ${adjustProduct.name}`,
          billDate: adjustEventDate,
        };
        const createdId = await createInvoiceAtomic({
          storeId: store.storeId,
          invoice: invoicePayload,
          catalogProducts: products,
          selectedCustomer: selectedSupplier,
          actorRole: role,
          integrations,
        });
        setLastIssuedPrint({
          label: `Print Purchase Bill (${invoicePayload.invoiceNo})`,
          target: {
            kind: 'invoice',
            invoice: {
              id: createdId,
              storeId: store.storeId,
              ...invoicePayload,
              createdBy: '',
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            customer: selectedSupplier,
          },
        });
        setAdjustFeedback(
          `Purchase Bill ${invoicePayload.invoiceNo} (${adjustEventDate}) recorded for "${adjustProduct.name}": ${adjustProduct.stockQty} -> ${adjustPreview.nextQty} ${adjustProduct.unit}.`
        );
        setShowAdjustModal(false);
      } else {
        const { nextQty, voucherNo, entryId } = await adjustProductStockAtomic({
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
        const isReduction = adjustPreview.delta < 0;
        const trackedCostAmount =
          recordWastageLedger && adjustProduct.purchasePrice > 0
            ? Number((Math.abs(adjustPreview.delta) * adjustProduct.purchasePrice).toFixed(2))
            : 0;
        const previewEntry: LedgerEntry = {
          id: entryId,
          storeId: store.storeId,
          voucherNo,
          entryType: isReduction && recordWastageLedger ? 'wastage' : 'journal',
          accountHead: 'Stock Adjustment Invoice',
          partyId: adjustProduct.id,
          partyName: `${adjustProduct.name} (${adjustProduct.sku})`,
          amount: trackedCostAmount,
          paymentMode: 'credit',
          narration: `${adjustProduct.stockQty} -> ${nextQty} ${adjustProduct.unit} (${adjustPreview.delta >= 0 ? '+' : ''}${adjustPreview.delta}) · ${adjustReason}${adjustNotes ? ` · ${adjustNotes}` : ''}`,
          eventDate: adjustEventDate,
          createdBy: '',
          createdAt: new Date(),
        };
        setLastIssuedPrint({
          label: `Print Adjustment Invoice (${voucherNo})`,
          target: { kind: 'voucher', entry: previewEntry },
        });
        setAdjustFeedback(
          `Stock Adjustment Invoice ${voucherNo} (${adjustEventDate}) issued for "${adjustProduct.name}": ${adjustProduct.stockQty} -> ${nextQty} ${adjustProduct.unit}.`
        );
        setShowAdjustModal(false);
      }
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to adjust stock');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProducts) return;
    setSaveError(null);

    if (editing) {
      setSaving(true);
      try {
        await saveProduct(
          store.storeId,
          { ...form, stockQty: editing.stockQty },
          role,
          editing.id
        );
        setAdjustFeedback(`Updated catalog details for "${form.name}". Stock quantity remains ${editing.stockQty} ${editing.unit}.`);
        setLastIssuedPrint(null);
        setShowModal(false);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Unable to save item');
      } finally {
        setSaving(false);
      }
      return;
    }

    // Creating a new product
    if (form.stockQty > 0) {
      if (!canCreateBills) {
        setSaveError('Creating an item with opening stock > 0 requires Purchase Bill creation permission. Set Opening Stock to 0 to create SKU metadata only.');
        return;
      }
      if (!newPurchaseBillNo.trim()) {
        setSaveError('Purchase Bill Number is required whenever opening/inward stock is greater than 0.');
        return;
      }
      if (!form.eventDate) {
        setSaveError('Purchase Bill Date is required.');
        return;
      }

      setSaving(true);
      try {
        const newProductId = createProductDraftId();
        const cleanSku = form.sku.trim() || newProductId.slice(-6).toUpperCase();
        const selectedSupplier =
          newPurchaseSupplierId === 'walkin'
            ? null
            : customers.find((c) => c.id === newPurchaseSupplierId) ?? null;

        const lineItem = computePurchaseBillLine({
          productId: newProductId,
          sku: cleanSku,
          name: form.name.trim(),
          category: form.category,
          hsnCode: form.hsnCode.trim(),
          unit: form.unit,
          qty: form.stockQty,
          unitPrice: Math.max(0, form.purchasePrice),
          gstRate: form.gstRate,
          batchNo: form.batchNo.trim(),
          expiryDate: form.expiryDate,
          supplyType: newPurchaseSupplyType,
        });

        const invoicePayload: Omit<Invoice, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          invoiceNo: newPurchaseBillNo.trim(),
          voucherType: 'purchase',
          customerId: selectedSupplier?.id ?? 'walkin',
          customerName: selectedSupplier?.name ?? 'Cash / Direct Supplier',
          customerGstin: selectedSupplier?.gstin ?? '',
          supplyType: newPurchaseSupplyType,
          paymentMode: newPurchasePaymentMode,
          paymentStatus: newPurchasePaymentMode === 'credit' ? 'unpaid' : 'paid',
          subtotal: lineItem.taxableAmount,
          cgstTotal: lineItem.cgstAmount,
          sgstTotal: lineItem.sgstAmount,
          igstTotal: lineItem.igstAmount,
          discountTotal: 0,
          grandTotal: lineItem.lineTotal,
          items: [lineItem],
          prescriptionRef: '',
          alterationNotes: newPurchaseNotes.trim() || `Opening stock-wise purchase inward for ${form.name.trim()}`,
          billDate: form.eventDate,
        };

        const createdId = await createInvoiceAtomic({
          storeId: store.storeId,
          invoice: invoicePayload,
          catalogProducts: products,
          newProducts: [
            {
              id: newProductId,
              sku: cleanSku,
              barcode: form.barcode.trim(),
              name: form.name.trim(),
              category: form.category,
              unit: form.unit,
              purchasePrice: Math.max(0, form.purchasePrice),
              sellingPrice: Math.max(0, form.sellingPrice),
              mrp: Math.max(0, form.mrp),
              gstRate: form.gstRate,
              hsnCode: form.hsnCode.trim(),
              stockQty: form.stockQty,
              minStockLevel: form.minStockLevel,
              batchNo: form.batchNo.trim(),
              expiryDate: form.expiryDate,
              brandOrSalt: form.brandOrSalt.trim(),
              variantSpec: form.variantSpec.trim(),
              eventDate: form.eventDate,
            },
          ],
          selectedCustomer: selectedSupplier,
          actorRole: role,
          integrations,
        });

        setLastIssuedPrint({
          label: `Print Purchase Bill (${invoicePayload.invoiceNo})`,
          target: {
            kind: 'invoice',
            invoice: {
              id: createdId,
              storeId: store.storeId,
              ...invoicePayload,
              createdBy: '',
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            customer: selectedSupplier,
          },
        });
        setAdjustFeedback(
          `Added "${form.name.trim()}" (${form.stockQty} ${form.unit}) and generated Purchase Bill ${invoicePayload.invoiceNo} (${form.eventDate}).`
        );
        setShowModal(false);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Unable to save item with purchase bill');
      } finally {
        setSaving(false);
      }
      return;
    }

    // New SKU with 0 opening stock -> catalog item only, no purchase bill needed
    setSaving(true);
    try {
      await saveProduct(store.storeId, { ...form, stockQty: 0 }, role);
      setLastIssuedPrint(null);
      setAdjustFeedback(`Created SKU "${form.name.trim()}" with 0 opening stock. Add stock anytime via Purchase Bill.`);
      setShowModal(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save item');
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

      {/* Section Toggle + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-200/80 rounded-lg">
          <button
            type="button"
            onClick={() => setViewSection('inventory')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors ${
              viewSection === 'inventory' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            Inventory Stock ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setViewSection('vouchers')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors ${
              viewSection === 'vouchers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Purchase Bills &amp; Adjustment Invoices ({trackedStockDocuments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              Adjust Stock (Invoice)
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
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          <span>{adjustFeedback}</span>
          <div className="flex items-center gap-2 shrink-0">
            {lastIssuedPrint && (
              <button
                type="button"
                onClick={() => setPrintTarget(lastIssuedPrint.target)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100 whitespace-nowrap"
              >
                <Printer className="w-3 h-3" />
                {lastIssuedPrint.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAdjustFeedback(null);
                setLastIssuedPrint(null);
              }}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {viewSection === 'inventory' ? (
        <>
          {/* Inventory Filter Toolbar */}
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
          </div>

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
              {existingCatalogStats.allCategories.map((c) => (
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
        </>
      ) : (
        /* Tracked Purchase Bills & Stock Adjustment Invoices Tab */
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={voucherSearch}
                  onChange={(e) => setVoucherSearch(e.target.value)}
                  placeholder="Search invoice #, item, supplier..."
                  className="pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white w-60"
                />
              </div>
              <div className="flex items-center p-1 bg-slate-200/80 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'All Tracked Docs' },
                    { id: 'purchase', label: 'Purchase Bills' },
                    { id: 'adjustment', label: 'Adjustment Invoices' },
                  ] as const
                ).map((tOpt) => (
                  <button
                    key={tOpt.id}
                    type="button"
                    onClick={() => setVoucherTypeFilter(tOpt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                      voucherTypeFilter === tOpt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tOpt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={voucherDateFrom}
                onChange={(e) => setVoucherDateFrom(e.target.value)}
                className="px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={voucherDateTo}
                onChange={(e) => setVoucherDateTo(e.target.value)}
                className="px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
              />
              {(voucherSearch || voucherTypeFilter !== 'all' || voucherDateFrom || voucherDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setVoucherSearch('');
                    setVoucherTypeFilter('all');
                    setVoucherDateFrom('');
                    setVoucherDateTo('');
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-teal-700 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Date</th>
                  <th className="text-left font-semibold px-3 py-3">Invoice / Voucher #</th>
                  <th className="text-left font-semibold px-3 py-3">Document Type</th>
                  <th className="text-left font-semibold px-3 py-3">Item / Supplier &amp; Qty Audit</th>
                  <th className="text-right font-semibold px-3 py-3">Value / Cost Impact</th>
                  <th className="text-right font-semibold px-4 py-3">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trackedStockDocuments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                      No purchase bills or stock adjustment invoices found for the selected filter.
                    </td>
                  </tr>
                ) : (
                  trackedStockDocuments.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {doc.docKind === 'purchase'
                          ? formatEventDate(doc.invoice.billDate, doc.invoice.createdAt)
                          : formatEventDate(doc.entry.eventDate, doc.entry.createdAt)}
                      </td>
                      <td className="px-3 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {doc.docNo}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            doc.docKind === 'purchase'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          }`}
                        >
                          {doc.badgeText}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">{doc.title}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-1">{doc.subtitle}</div>
                        <div className="text-[10px] font-mono uppercase text-slate-400 mt-0.5">{doc.statusText}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(doc.amount, store.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (doc.docKind === 'purchase') {
                              const cust = customers.find((c) => c.id === doc.invoice.customerId) ?? null;
                              setPrintTarget({ kind: 'invoice', invoice: doc.invoice, customer: cust });
                            } else {
                              setPrintTarget({ kind: 'voucher', entry: doc.entry });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
                        >
                          <Printer className="w-3 h-3 text-teal-700" />
                          Print
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editing ? 'Update Inventory SKU Details' : `${t.addProduct} (Stock-wise)`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editing
                    ? 'Catalog metadata can be edited here. Stock quantity changes require a Purchase Bill or Stock Adjustment Invoice.'
                    : 'Adding opening stock (> 0) automatically issues a tracked Purchase Bill for audit control.'}
                </p>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            {saveError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {saveError}
              </div>
            )}

            {!editing && products.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Quick-Fill from Existing Inventory (or jump straight to Restock)
                  </span>
                  {cloneSourceId && (
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = products.find((item) => item.id === cloneSourceId);
                        if (!chosen) return;
                        setShowModal(false);
                        openAdjustModal(chosen);
                        setAdjustType('add');
                        if (canCreateBills) {
                          setAdjustTrackMode('purchase_bill');
                          setAdjustVoucherNo(suggestPurchaseBillNo());
                        }
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                    >
                      Restock This Existing SKU Instead
                    </button>
                  )}
                </div>
                <SearchableSelect
                  value={cloneSourceId}
                  onChange={(pickedId) => {
                    setCloneSourceId(pickedId);
                    const src = products.find((item) => item.id === pickedId);
                    if (!src) return;
                    setForm((prev) => ({
                      ...prev,
                      name: prev.name.trim() ? prev.name : `${src.name} (Variant)`,
                      category: src.category,
                      unit: src.unit,
                      brandOrSalt: src.brandOrSalt,
                      variantSpec: src.variantSpec,
                      purchasePrice: src.purchasePrice,
                      sellingPrice: src.sellingPrice,
                      mrp: src.mrp,
                      gstRate: src.gstRate,
                      hsnCode: src.hsnCode,
                      minStockLevel: src.minStockLevel,
                    }));
                  }}
                  options={productOptions}
                  placeholder="Pick an existing item to copy Category, HSN, GST%, Prices & Unit..."
                  searchPlaceholder="Filter existing SKUs by name, SKU, HSN, brand..."
                  filterGroups={[
                    { id: 'all', label: 'All SKUs' },
                    { id: 'in', label: 'In Stock' },
                    { id: 'low', label: 'Low Stock' },
                    { id: 'out', label: 'Out of Stock' },
                  ]}
                  clearableToValue=""
                />
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Item Name *</label>
                <ExistingSuggestInput
                  required
                  maxLength={140}
                  value={form.name}
                  onChange={(val) => setForm({ ...form, name: val })}
                  suggestions={products.map((p) => ({
                    value: p.name,
                    hint: `${p.sku} · ${p.stockQty} ${p.unit}`,
                  }))}
                  placeholder="Type item name or inspect existing items..."
                  inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                {!editing && form.name.trim().length >= 2 && (() => {
                  const q = form.name.trim().toLowerCase();
                  const matches = products
                    .filter(
                      (p) =>
                        p.name.toLowerCase().includes(q) ||
                        p.sku.toLowerCase() === q
                    )
                    .slice(0, 3);
                  if (matches.length === 0) return null;
                  return (
                    <div className="mt-1.5 p-2 bg-amber-50/80 border border-amber-200 rounded-lg space-y-1">
                      <div className="text-[11px] font-semibold text-amber-900">
                        Already exists in inventory — avoid duplicates or add stock directly:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {matches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setShowModal(false);
                              openAdjustModal(m);
                              setAdjustType('add');
                              if (canCreateBills) {
                                setAdjustTrackMode('purchase_bill');
                                setAdjustVoucherNo(suggestPurchaseBillNo());
                              }
                            }}
                            className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-amber-100 border border-amber-300 rounded text-amber-950"
                          >
                            + Add Stock to &ldquo;{m.name}&rdquo; ({m.stockQty} {m.unit})
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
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
                <ExistingSuggestInput
                  maxLength={80}
                  value={form.category}
                  onChange={(val) => setForm({ ...form, category: val })}
                  suggestions={existingCatalogStats.categorySuggestions}
                  placeholder="Select existing or type category"
                  inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                <ExistingSuggestInput
                  maxLength={32}
                  value={form.unit}
                  onChange={(val) => setForm({ ...form, unit: val })}
                  suggestions={existingCatalogStats.unitSuggestions}
                  placeholder="Select existing or type unit"
                  inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{vertical.brandOrSaltLabel}</label>
                <ExistingSuggestInput
                  maxLength={120}
                  value={form.brandOrSalt}
                  onChange={(val) => setForm({ ...form, brandOrSalt: val })}
                  suggestions={existingCatalogStats.brandSuggestions}
                  placeholder="Pick existing or type new..."
                  inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{vertical.variantSpecLabel}</label>
                <ExistingSuggestInput
                  maxLength={120}
                  value={form.variantSpec}
                  onChange={(val) => setForm({ ...form, variantSpec: val })}
                  suggestions={existingCatalogStats.variantSuggestions}
                  placeholder="Pick existing or type spec..."
                  inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Price (per {form.unit})</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.purchasePrice}
                  onChange={(e) => setForm({ ...form, purchasePrice: Math.max(0, Number(e.target.value)) })}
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
                  onChange={(e) => setForm({ ...form, sellingPrice: Math.max(0, Number(e.target.value)) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 font-semibold text-slate-700 mb-1">
                  {editing ? (
                    <>
                      <Lock className="w-3 h-3 text-slate-500" /> Current Stock (Locked on Edit)
                    </>
                  ) : (
                    'Opening / Inward Stock *'
                  )}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  disabled={Boolean(editing)}
                  readOnly={Boolean(editing)}
                  value={editing ? editing.stockQty : form.stockQty}
                  onChange={(e) => setForm({ ...form, stockQty: Math.max(0, Number(e.target.value)) })}
                  className={`w-full px-3 py-2 font-mono border rounded-lg ${
                    editing
                      ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                      : 'border-slate-200 bg-white'
                  }`}
                />
                {editing && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    Use <strong>Adjust Stock (Invoice)</strong> or <strong>Add Bill-Wise</strong> to change quantity.
                  </p>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Low-Stock Alert Threshold</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.minStockLevel}
                  onChange={(e) => setForm({ ...form, minStockLevel: Math.max(0, Number(e.target.value)) })}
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
                <ExistingSuggestInput
                  maxLength={16}
                  value={form.hsnCode}
                  onChange={(val) => {
                    const matchedGst = existingCatalogStats.hsnGstLookup.get(val.trim().toLowerCase());
                    setForm((prev) => ({
                      ...prev,
                      hsnCode: val,
                      gstRate: matchedGst !== undefined ? matchedGst : prev.gstRate,
                    }));
                  }}
                  suggestions={existingCatalogStats.hsnSuggestions}
                  placeholder="Pick existing HSN or type..."
                  inputClassName="px-3 py-2 font-mono border border-slate-200 rounded-lg bg-white"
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
                <label className="block font-semibold text-slate-700 mb-1">
                  {!editing && form.stockQty > 0 ? 'Purchase Bill Date *' : 'Stock / Entry Date'}
                </label>
                <input
                  type="date"
                  required={!editing && form.stockQty > 0}
                  value={form.eventDate}
                  onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Required Purchase Bill Panel whenever New SKU has Stock Qty > 0 */}
            {!editing && form.stockQty > 0 && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                      <ReceiptText className="w-4 h-4 text-emerald-700" />
                      Purchase Bill Details (Required for Opening Stock)
                    </div>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      Adding {form.stockQty} {form.unit} creates a verified Purchase Bill in stock &amp; GST reports.
                    </p>
                  </div>
                  {newProductBillPreview && (
                    <div className="text-right font-mono">
                      <div className="text-[10px] uppercase text-emerald-700">Purchase Bill Total</div>
                      <div className="text-sm font-bold text-emerald-950 tabular-nums">
                        {formatCurrency(newProductBillPreview.lineTotal, store.currency)}
                      </div>
                    </div>
                  )}
                </div>

                {!canCreateBills ? (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-[11px]">
                    Your role lacks permission to create Purchase Bills. Set Opening Stock to 0 to save SKU details only.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Purchase Bill No. *</label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          required
                          maxLength={48}
                          value={newPurchaseBillNo}
                          onChange={(e) => setNewPurchaseBillNo(e.target.value)}
                          placeholder="PUR-2026-0101"
                          className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setNewPurchaseBillNo(suggestPurchaseBillNo())}
                          className="px-2.5 py-2 text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 shrink-0"
                        >
                          Auto
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Seller / Supplier</label>
                      <SearchableSelect
                        value={newPurchaseSupplierId}
                        onChange={(nextId) => {
                          setNewPurchaseSupplierId(nextId);
                          if (nextId === 'walkin' && newPurchasePaymentMode === 'credit') {
                            setNewPurchasePaymentMode('upi');
                          }
                        }}
                        options={supplierOptions}
                        placeholder="Select supplier..."
                        searchPlaceholder="Filter existing sellers / suppliers..."
                        filterGroups={[
                          { id: 'all', label: 'All Parties' },
                          { id: 'supplier', label: 'Suppliers' },
                          { id: 'customer', label: 'Customers' },
                        ]}
                        defaultFilterGroup="supplier"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">GST Supply Type</label>
                      <select
                        value={newPurchaseSupplyType}
                        onChange={(e) => setNewPurchaseSupplyType(e.target.value as 'intra_state' | 'inter_state')}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="intra_state">Intra-State (CGST + SGST)</option>
                        <option value="inter_state">Inter-State (IGST)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Settlement Mode</label>
                      <select
                        value={newPurchasePaymentMode}
                        onChange={(e) => setNewPurchasePaymentMode(e.target.value as 'cash' | 'upi' | 'card' | 'credit')}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="upi">UPI / Bank Transfer (Paid)</option>
                        <option value="cash">Cash (Paid)</option>
                        <option value="card">Card (Paid)</option>
                        <option value="credit">Credit / On Account (Payable)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Purchase Bill Remarks</label>
                      <input
                        type="text"
                        maxLength={240}
                        value={newPurchaseNotes}
                        onChange={(e) => setNewPurchaseNotes(e.target.value)}
                        placeholder="Optional supplier challan, transport, or opening stock note..."
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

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
                disabled={saving || (!editing && form.stockQty > 0 && !canCreateBills)}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
              >
                {saving
                  ? 'Saving...'
                  : !editing && form.stockQty > 0
                  ? 'Save Item & Issue Purchase Bill'
                  : 'Save Item'}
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
                <h3 className="text-base font-bold text-slate-900">Stock Quantity Adjustment (Tracked Invoice)</h3>
                <p className="text-xs text-slate-500">
                  Every stock change requires an Adjustment Invoice or Purchase Bill so all inventory movements stay audited.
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
                <SearchableSelect
                  value={adjustProductId}
                  onChange={(nextId) => {
                    const nextP = products.find((item) => item.id === nextId);
                    setAdjustProductId(nextId);
                    if (nextP) {
                      setAdjustUnitRate(nextP.purchasePrice);
                      setRecordWastageLedger(nextP.purchasePrice > 0 && adjustType === 'subtract');
                    }
                  }}
                  options={productOptions}
                  placeholder="Select existing product..."
                  searchPlaceholder="Search product name, SKU, barcode, brand..."
                  filterGroups={[
                    { id: 'all', label: 'All SKUs' },
                    { id: 'in', label: 'In Stock' },
                    { id: 'low', label: 'Low Stock' },
                    { id: 'out', label: 'Out of Stock' },
                  ]}
                />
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
                        if (op.id !== 'add') {
                          setAdjustTrackMode('adjustment_invoice');
                          setAdjustVoucherNo(suggestAdjustmentInvoiceNo());
                        }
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

              {adjustType === 'add' && canCreateBills && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Document / Tracking Type *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustTrackMode('adjustment_invoice');
                        setAdjustVoucherNo(suggestAdjustmentInvoiceNo());
                      }}
                      className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                        adjustTrackMode === 'adjustment_invoice'
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Stock Adjustment Invoice</div>
                      <div className="text-[10px] opacity-80">Audit surplus / bonus / opening fix</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustTrackMode('purchase_bill');
                        setAdjustVoucherNo(suggestPurchaseBillNo());
                      }}
                      className={`px-3 py-2 rounded-lg border font-medium text-left transition-colors ${
                        adjustTrackMode === 'purchase_bill'
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Purchase Bill (Supplier Inward)</div>
                      <div className="text-[10px] opacity-80">Full GST bill &amp; supplier ledger</div>
                    </button>
                  </div>
                </div>
              )}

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
                {adjustType === 'add' && adjustTrackMode === 'purchase_bill' ? (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Purchase Rate (per {adjustProduct.unit})</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adjustUnitRate}
                      onChange={(e) => setAdjustUnitRate(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 font-mono tabular-nums border border-slate-200 rounded-lg"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
                    <ExistingSuggestInput
                      required
                      maxLength={100}
                      value={adjustReason}
                      onChange={setAdjustReason}
                      suggestions={existingCatalogStats.reasonSuggestions}
                      placeholder="Select standard or past reason..."
                      inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                )}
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

              {adjustType === 'add' && adjustTrackMode === 'purchase_bill' && (
                <div className="grid sm:grid-cols-2 gap-3 p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg">
                  <div className="sm:col-span-2 flex items-center justify-between">
                    <span className="font-semibold text-emerald-900">Supplier &amp; GST Settlement</span>
                    {adjustPurchasePreview && (
                      <span className="font-mono font-bold text-emerald-900 tabular-nums">
                        Total: {formatCurrency(adjustPurchasePreview.lineTotal, store.currency)}
                      </span>
                    )}
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Seller / Supplier</label>
                    <SearchableSelect
                      value={adjustSupplierId}
                      onChange={(nextId) => {
                        setAdjustSupplierId(nextId);
                        if (nextId === 'walkin' && adjustPaymentMode === 'credit') {
                          setAdjustPaymentMode('upi');
                        }
                      }}
                      options={supplierOptions}
                      placeholder="Select supplier..."
                      searchPlaceholder="Filter existing sellers / suppliers..."
                      filterGroups={[
                        { id: 'all', label: 'All Parties' },
                        { id: 'supplier', label: 'Suppliers' },
                        { id: 'customer', label: 'Customers' },
                      ]}
                      defaultFilterGroup="supplier"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">GST Supply Type</label>
                    <select
                      value={adjustSupplyType}
                      onChange={(e) => setAdjustSupplyType(e.target.value as 'intra_state' | 'inter_state')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="intra_state">Intra-State (CGST + SGST)</option>
                      <option value="inter_state">Inter-State (IGST)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Settlement Mode</label>
                    <select
                      value={adjustPaymentMode}
                      onChange={(e) => setAdjustPaymentMode(e.target.value as 'cash' | 'upi' | 'card' | 'credit')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="upi">UPI / Bank Transfer (Paid)</option>
                      <option value="cash">Cash (Paid)</option>
                      <option value="card">Card (Paid)</option>
                      <option value="credit">Credit / On Account (Payable)</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remarks / Reference Note</label>
                <input
                  type="text"
                  maxLength={160}
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="Optional batch, shelf check, supplier challan, or damage details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {adjustType === 'add' && adjustTrackMode === 'purchase_bill'
                      ? 'Purchase Bill Date *'
                      : 'Adjustment Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={adjustEventDate}
                    onChange={(e) => setAdjustEventDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {adjustType === 'add' && adjustTrackMode === 'purchase_bill'
                      ? 'Purchase Bill No. *'
                      : 'Adjustment Invoice / Voucher # *'}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      maxLength={48}
                      value={adjustVoucherNo}
                      onChange={(e) => setAdjustVoucherNo(e.target.value)}
                      placeholder={adjustTrackMode === 'purchase_bill' ? 'PUR-2026-0101' : 'ADJ-2026-0101'}
                      className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAdjustVoucherNo(
                          adjustType === 'add' && adjustTrackMode === 'purchase_bill'
                            ? suggestPurchaseBillNo()
                            : suggestAdjustmentInvoiceNo()
                        )
                      }
                      className="px-2.5 py-2 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 shrink-0"
                    >
                      Auto
                    </button>
                  </div>
                </div>
              </div>

              {!(adjustType === 'add' && adjustTrackMode === 'purchase_bill') &&
                adjustProduct.purchasePrice > 0 &&
                adjustPreview.delta !== 0 && (
                  <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordWastageLedger}
                      onChange={(e) => setRecordWastageLedger(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-teal-700"
                    />
                    <div>
                      <div className="font-semibold text-slate-800">
                        Include financial cost value on Adjustment Invoice (
                        <span className="font-mono">
                          {formatCurrency(Math.abs(adjustPreview.delta) * adjustProduct.purchasePrice, store.currency)}
                        </span>
                        )
                      </div>
                      <div className="text-[11px] text-slate-500">
                        An immutable Stock Adjustment Invoice is always issued; checking this also records {adjustPreview.delta < 0 ? 'Wastage / Spoilage cost' : 'stock cost value'}.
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
                disabled={saving || adjustPreview.delta === 0}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
              >
                {saving
                  ? 'Issuing...'
                  : adjustType === 'add' && adjustTrackMode === 'purchase_bill'
                  ? 'Save Purchase Bill & Add Stock'
                  : 'Issue Stock Adjustment Invoice'}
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
          onSaved={({ invoiceNo, billDate, newSkuCount, updatedSkuCount }) => {
            setLastIssuedPrint(null);
            setAdjustFeedback(
              `Purchase Bill ${invoiceNo} (${billDate}) saved: ${updatedSkuCount} existing item(s) updated and ${newSkuCount} new item(s) added to stock.`
            );
          }}
        />
      )}

      {/* Printable Purchase Bill / Stock Adjustment Invoice Modal */}
      {printTarget && (
        <ReceiptPrintModal
          store={store}
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </div>
  );
};
