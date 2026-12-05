import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  PackagePlus,
  Printer,
  QrCode,
  ReceiptText,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import { VERTICAL_THEMES } from '../config/verticalThemes';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { useTranslations } from '../i18n/translations';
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
import { createInvoiceAtomic, createProductDraftId } from '../services/firestoreService';
import { formatCurrency, formatEventDate, getTodayInputDate } from '../utils/gstAndExport';
import { BillDeleteConfirmModal, BillEditModal } from './BillEditModal';
import { BillWisePurchaseModal } from './BillWisePurchaseModal';
import {
  PurchaseAutoImportModal,
  type ParsedAutoImportExisting,
  type ParsedAutoImportNew,
} from './PurchaseAutoImportModal';
import { ReceiptPrintModal, type PrintTarget } from './ReceiptPrintModal';
import {
  ExistingSuggestInput,
  SearchableSelect,
  type SearchableOption,
} from './SearchableSelect';

interface PosBillingViewProps {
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

interface CartRow {
  productId: string;
  sku: string;
  name: string;
  category: string;
  hsnCode: string;
  unit: string;
  qty: number;
  unitPrice: number;
  discountPct: number;
  gstRate: number;
  batchNo: string;
  expiryDate: string;
}

export const PosBillingView: React.FC<PosBillingViewProps> = ({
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
  const canBill = permissions.createBills;
  const canEditBills = permissions.editBills;
  const canDeleteBills = permissions.deleteBills;
  const canManageProducts = permissions.manageProducts;

  const getAutoBillNo = (type: 'sales' | 'purchase' | 'credit_note', count: number) => {
    const prefix = type === 'purchase' ? 'PUR' : type === 'credit_note' ? 'CRN' : 'INV';
    return `${prefix}-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`;
  };

  const [voucherType, setVoucherType] = useState<'sales' | 'purchase' | 'credit_note'>('sales');
  const [billNo, setBillNo] = useState<string>(() => getAutoBillNo('sales', invoices.length));
  const [isManualBillNo, setIsManualBillNo] = useState(false);
  const [billDate, setBillDate] = useState<string>(getTodayInputDate());
  const [supplyType, setSupplyType] = useState<'intra_state' | 'inter_state'>('intra_state');
  const [customerId, setCustomerId] = useState<string>('walkin');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card' | 'credit'>('upi');
  const [searchQuery, setSearchQuery] = useState('');
  const [posCategoryFilter, setPosCategoryFilter] = useState<string>('all');
  const [posBrandFilter, setPosBrandFilter] = useState<string>('all');
  const [posStockFilter, setPosStockFilter] = useState<'all' | 'in_stock' | 'low_stock'>('all');
  const [posSort, setPosSort] = useState<'name_asc' | 'price_asc' | 'price_desc' | 'qty_asc' | 'qty_desc'>('name_asc');
  const [quickAddProductId, setQuickAddProductId] = useState<string>('');
  const [cart, setCart] = useState<CartRow[]>([]);
  const [pendingNewProducts, setPendingNewProducts] = useState<
    Array<Omit<Product, 'storeId' | 'updatedBy' | 'createdAt' | 'updatedAt'>>
  >([]);
  const [showNewItemModal, setShowNewItemModal] = useState(false);
  const [showBillWiseModal, setShowBillWiseModal] = useState(false);
  const [showAutoImportModal, setShowAutoImportModal] = useState(false);
  const [autoCreateOnScan, setAutoCreateOnScan] = useState(true);
  const [newItemDraft, setNewItemDraft] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: vertical.categories[0],
    unit: vertical.units[0],
    qty: 1,
    purchasePrice: 0,
    sellingPrice: 0,
    mrp: 0,
    gstRate: store.businessType === 'vegetable_market' ? 0 : 12,
    hsnCode: '',
    minStockLevel: 10,
    batchNo: '',
    expiryDate: '',
    brandOrSalt: '',
    variantSpec: '',
  });
  const [prescriptionRef, setPrescriptionRef] = useState('');
  const [alterationNotes, setAlterationNotes] = useState('');
  const [scannerStatus, setScannerStatus] = useState<string>('USB / Bluetooth Scanner Ready');
  const [printerFeedback, setPrinterFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSavedInvoice, setLastSavedInvoice] = useState<Omit<Invoice, 'id' | 'storeId' | 'createdBy'> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Recent bills edit / delete / print state
  const [recentTypeFilter, setRecentTypeFilter] = useState<'all' | 'sales' | 'purchase' | 'credit_note'>('all');
  const [recentSearch, setRecentSearch] = useState('');
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);
  const [billActionNotice, setBillActionNotice] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isManualBillNo) {
      setBillNo(getAutoBillNo(voucherType, invoices.length));
    }
  }, [voucherType, invoices.length, isManualBillNo]);

  // Global keyboard-wedge barcode listener (triggers when user scans a barcode ending in Enter)
  useEffect(() => {
    let buffer = '';
    let lastTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isInput && target !== searchInputRef.current) return;

      const now = Date.now();
      if (now - lastTime > 120) {
        buffer = '';
      }
      lastTime = now;

      if (e.key === 'Enter' && buffer.length >= 4) {
        const matched = products.find(
          (p) => p.barcode.toLowerCase() === buffer.toLowerCase() || p.sku.toLowerCase() === buffer.toLowerCase()
        );
        if (matched) {
          e.preventDefault();
          addProductToCart(matched);
          setScannerStatus(`Scanned: ${matched.name} (${matched.barcode || matched.sku})`);
          setSearchQuery('');
        } else if (voucherType === 'purchase' && autoCreateOnScan && canManageProducts) {
          e.preventDefault();
          autoCreateAndAddPurchaseItem(buffer);
          setSearchQuery('');
        }
        buffer = '';
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const addProductToCart = (p: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((row) => row.productId === p.id);
      const price = voucherType === 'purchase' ? p.purchasePrice : p.sellingPrice;
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: Number((r.qty + 1).toFixed(3)) } : r));
      }
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          hsnCode: p.hsnCode,
          unit: p.unit,
          qty: 1,
          unitPrice: price,
          discountPct: 0,
          gstRate: p.gstRate,
          batchNo: p.batchNo,
          expiryDate: p.expiryDate,
        },
      ];
    });
  };

  const autoCreateAndAddPurchaseItem = (rawToken: string) => {
    if (!canManageProducts) return;
    const token = rawToken.trim();
    if (!token) return;
    const lower = token.toLowerCase();

    const existingDraft = pendingNewProducts.find(
      (np) =>
        np.barcode.toLowerCase() === lower ||
        np.sku.toLowerCase() === lower ||
        np.name.toLowerCase() === lower
    );

    if (existingDraft) {
      setCart((prev) => {
        const idx = prev.findIndex((row) => row.productId === existingDraft.id);
        if (idx >= 0) {
          return prev.map((r, i) => (i === idx ? { ...r, qty: Number((r.qty + 1).toFixed(3)) } : r));
        }
        return [
          ...prev,
          {
            productId: existingDraft.id,
            sku: existingDraft.sku,
            name: existingDraft.name,
            category: existingDraft.category,
            hsnCode: existingDraft.hsnCode,
            unit: existingDraft.unit,
            qty: 1,
            unitPrice: existingDraft.purchasePrice,
            discountPct: 0,
            gstRate: existingDraft.gstRate,
            batchNo: existingDraft.batchNo,
            expiryDate: existingDraft.expiryDate,
          },
        ];
      });
      setScannerStatus(`Auto-incremented new SKU: ${existingDraft.name}`);
      return;
    }

    const pid = createProductDraftId();
    const looksLikeBarcode = /^\d{6,14}$/.test(token);
    const autoSku = looksLikeBarcode
      ? `SKU-${token.slice(-6)}`
      : `${store.businessType.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const displayName = looksLikeBarcode ? `Scanned Item ${token.slice(-6)}` : token;
    const defaultGst = store.businessType === 'vegetable_market' ? 0 : 12;

    const newProd: Omit<Product, 'storeId' | 'updatedBy' | 'createdAt' | 'updatedAt'> = {
      id: pid,
      sku: autoSku,
      barcode: looksLikeBarcode ? token : '',
      name: displayName,
      category: vertical.categories[0],
      unit: vertical.units[0],
      purchasePrice: 0,
      sellingPrice: 0,
      mrp: 0,
      gstRate: defaultGst,
      hsnCode: '',
      stockQty: 1,
      minStockLevel: 10,
      batchNo: '',
      expiryDate: '',
      brandOrSalt: '',
      variantSpec: '',
      eventDate: billDate || getTodayInputDate(),
    };

    setPendingNewProducts((prev) => [...prev, newProd]);
    setCart((prev) => [
      ...prev,
      {
        productId: pid,
        sku: newProd.sku,
        name: newProd.name,
        category: newProd.category,
        hsnCode: newProd.hsnCode,
        unit: newProd.unit,
        qty: 1,
        unitPrice: 0,
        discountPct: 0,
        gstRate: defaultGst,
        batchNo: '',
        expiryDate: '',
      },
    ]);
    setScannerStatus(`Auto-added "${displayName}" as a new stock item in this bill.`);
  };

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQty <= p.minStockLevel),
    [products]
  );

  const handleAutoFillLowStock = () => {
    if (lowStockProducts.length === 0) return;
    let addedCount = 0;
    setCart((prev) => {
      const next = [...prev];
      const existingIds = new Set(prev.map((row) => row.productId));
      for (const p of lowStockProducts) {
        if (existingIds.has(p.id)) continue;
        const targetStock = p.minStockLevel > 0 ? p.minStockLevel * 2 : 10;
        const suggestedQty = Math.max(
          1,
          Number((targetStock - Math.max(0, p.stockQty)).toFixed(3))
        );
        next.push({
          productId: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          hsnCode: p.hsnCode,
          unit: p.unit,
          qty: suggestedQty,
          unitPrice: p.purchasePrice,
          discountPct: 0,
          gstRate: p.gstRate,
          batchNo: p.batchNo,
          expiryDate: p.expiryDate,
        });
        addedCount += 1;
      }
      return next;
    });
    setScannerStatus(
      addedCount > 0
        ? `Auto-added ${addedCount} low-stock item(s) with suggested restock quantities.`
        : 'All low-stock items are already included in this purchase bill.'
    );
  };

  const handleApplyAutoImport = ({
    existingItems,
    newItems,
  }: {
    existingItems: ParsedAutoImportExisting[];
    newItems: ParsedAutoImportNew[];
  }) => {
    const effectiveDate = billDate || getTodayInputDate();
    if (newItems.length > 0) {
      setPendingNewProducts((prev) => [
        ...prev,
        ...newItems.map((item) => ({
          id: item.id,
          sku: item.sku,
          barcode: item.barcode,
          name: item.name,
          category: item.category,
          unit: item.unit,
          purchasePrice: item.purchasePrice,
          sellingPrice: item.sellingPrice,
          mrp: item.mrp,
          gstRate: item.gstRate,
          hsnCode: item.hsnCode,
          stockQty: item.qty,
          minStockLevel: item.minStockLevel,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          brandOrSalt: item.brandOrSalt,
          variantSpec: item.variantSpec,
          eventDate: effectiveDate,
        })),
      ]);
    }

    setCart((prev) => {
      const next = [...prev];
      for (const ex of existingItems) {
        const idx = next.findIndex((row) => row.productId === ex.product.id);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            qty: Number((next[idx].qty + ex.qty).toFixed(3)),
            unitPrice: ex.unitPrice > 0 ? ex.unitPrice : next[idx].unitPrice,
            gstRate: ex.gstRate,
          };
        } else {
          next.push({
            productId: ex.product.id,
            sku: ex.product.sku,
            name: ex.product.name,
            category: ex.product.category,
            hsnCode: ex.product.hsnCode,
            unit: ex.product.unit,
            qty: ex.qty,
            unitPrice: ex.unitPrice,
            discountPct: 0,
            gstRate: ex.gstRate,
            batchNo: ex.product.batchNo,
            expiryDate: ex.product.expiryDate,
          });
        }
      }
      for (const item of newItems) {
        next.push({
          productId: item.id,
          sku: item.sku,
          name: item.name,
          category: item.category,
          hsnCode: item.hsnCode,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.purchasePrice,
          discountPct: 0,
          gstRate: item.gstRate,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
        });
      }
      return next;
    });

    setScannerStatus(
      `Auto-imported ${existingItems.length} existing + ${newItems.length} new item(s) to purchase bill.`
    );
  };

  const handleBarcodeSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    const q = raw.toLowerCase();
    if (!q) return;
    const exact = products.find(
      (p) =>
        p.barcode.toLowerCase() === q ||
        p.sku.toLowerCase() === q ||
        p.name.toLowerCase() === q
    );
    if (exact) {
      addProductToCart(exact);
      setScannerStatus(`Added ${exact.name}`);
      setSearchQuery('');
    } else if (voucherType === 'purchase' && autoCreateOnScan && canManageProducts) {
      autoCreateAndAddPurchaseItem(raw);
      setSearchQuery('');
    }
  };

  const existingCatalogMeta = useMemo(() => {
    const categories = new Set<string>(vertical.categories);
    const units = new Set<string>(vertical.units);
    const brands = new Set<string>();
    const hsnMap = new Map<string, { gstRate: number; sampleName: string }>();

    for (const p of products) {
      if (p.category?.trim()) categories.add(p.category.trim());
      if (p.unit?.trim()) units.add(p.unit.trim());
      if (p.brandOrSalt?.trim()) brands.add(p.brandOrSalt.trim());
      if (p.hsnCode?.trim() && !hsnMap.has(p.hsnCode.trim())) {
        hsnMap.set(p.hsnCode.trim(), { gstRate: p.gstRate, sampleName: p.name });
      }
    }
    const hsnGstLookup = new Map<string, number>();
    hsnMap.forEach((v, k) => hsnGstLookup.set(k.toLowerCase(), v.gstRate));
    return {
      allCategories: Array.from(categories),
      allUnits: Array.from(units),
      allBrands: Array.from(brands).sort((a, b) => a.localeCompare(b)),
      hsnSuggestions: Array.from(hsnMap.entries()).map(([value, info]) => ({
        value,
        hint: `${info.gstRate}% GST · ${info.sampleName.slice(0, 20)}`,
      })),
      hsnGstLookup,
    };
  }, [products, vertical.categories, vertical.units]);

  const productPickerOptions: SearchableOption[] = useMemo(() => {
    return [...products]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: [
          p.sku,
          p.category,
          p.brandOrSalt,
          `${p.stockQty} ${p.unit} avail.`,
        ]
          .filter(Boolean)
          .join(' · '),
        meta: formatCurrency(
          voucherType === 'purchase' ? p.purchasePrice : p.sellingPrice,
          store.currency
        ),
        metaTone: p.stockQty <= 0 ? 'rose' : p.stockQty <= p.minStockLevel ? 'amber' : 'emerald',
        filterGroup: p.stockQty <= 0 ? 'out' : p.stockQty <= p.minStockLevel ? 'low' : 'in',
        keywords: `${p.barcode} ${p.hsnCode} ${p.variantSpec}`,
      }));
  }, [products, voucherType, store.currency]);

  const partyPickerOptions: SearchableOption[] = useMemo(() => {
    const sorted = [...customers].sort((a, b) => a.name.localeCompare(b.name));
    const walkinOpt: SearchableOption = {
      value: 'walkin',
      label: voucherType === 'purchase' ? 'Cash / Walk-in Supplier' : 'Walk-in Cash Customer',
      sublabel: 'Direct cash or unlinked settlement',
      filterGroup: 'always',
    };
    return [
      walkinOpt,
      ...sorted.map((c): SearchableOption => ({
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
        metaTone: c.outstandingBalance > 0 ? 'amber' : c.outstandingBalance < 0 ? 'rose' : 'emerald',
        filterGroup: c.ledgerType === 'both' ? 'always' : c.ledgerType,
        keywords: `${c.email} ${c.address}`,
      })),
    ];
  }, [customers, voucherType, store.currency]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (posCategoryFilter !== 'all' && p.category !== posCategoryFilter) return false;
      if (posBrandFilter !== 'all' && p.brandOrSalt !== posBrandFilter) return false;
      if (posStockFilter === 'in_stock' && p.stockQty <= 0) return false;
      if (posStockFilter === 'low_stock' && p.stockQty > p.minStockLevel) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brandOrSalt.toLowerCase().includes(q)
      );
    });

    const sorted = [...list].sort((a, b) => {
      const pa = voucherType === 'purchase' ? a.purchasePrice : a.sellingPrice;
      const pb = voucherType === 'purchase' ? b.purchasePrice : b.sellingPrice;
      switch (posSort) {
        case 'price_asc':
          return pa - pb;
        case 'price_desc':
          return pb - pa;
        case 'qty_asc':
          return a.stockQty - b.stockQty;
        case 'qty_desc':
          return b.stockQty - a.stockQty;
        default:
          return a.name.localeCompare(b.name);
      }
    });

    return sorted.slice(0, 30);
  }, [products, searchQuery, posCategoryFilter, posBrandFilter, posStockFilter, posSort, voucherType]);

  const computedLines: InvoiceLineItem[] = useMemo(() => {
    return cart.map((row) => {
      const gross = row.qty * row.unitPrice;
      const discountAmt = gross * (row.discountPct / 100);
      const netAmount = Math.max(0, gross - discountAmt);
      let taxableAmount = netAmount;
      let totalTax = 0;

      if (store.defaultTaxInclusive && row.gstRate > 0) {
        taxableAmount = netAmount / (1 + row.gstRate / 100);
        totalTax = netAmount - taxableAmount;
      } else {
        totalTax = netAmount * (row.gstRate / 100);
      }

      const cgstAmount = supplyType === 'intra_state' ? totalTax / 2 : 0;
      const sgstAmount = supplyType === 'intra_state' ? totalTax / 2 : 0;
      const igstAmount = supplyType === 'inter_state' ? totalTax : 0;

      return {
        ...row,
        taxableAmount: Number(taxableAmount.toFixed(2)),
        cgstAmount: Number(cgstAmount.toFixed(2)),
        sgstAmount: Number(sgstAmount.toFixed(2)),
        igstAmount: Number(igstAmount.toFixed(2)),
        lineTotal: Number((taxableAmount + totalTax).toFixed(2)),
      };
    });
  }, [cart, store.defaultTaxInclusive, supplyType]);

  const totals = useMemo(() => {
    const subtotal = computedLines.reduce((s, l) => s + l.taxableAmount, 0);
    const cgstTotal = computedLines.reduce((s, l) => s + l.cgstAmount, 0);
    const sgstTotal = computedLines.reduce((s, l) => s + l.sgstAmount, 0);
    const igstTotal = computedLines.reduce((s, l) => s + l.igstAmount, 0);
    const discountTotal = cart.reduce((s, r) => s + r.qty * r.unitPrice * (r.discountPct / 100), 0);
    const grandTotal = computedLines.reduce((s, l) => s + l.lineTotal, 0);
    return {
      subtotal: Number(subtotal.toFixed(2)),
      cgstTotal: Number(cgstTotal.toFixed(2)),
      sgstTotal: Number(sgstTotal.toFixed(2)),
      igstTotal: Number(igstTotal.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
    };
  }, [computedLines, cart]);

  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;

  const recentBills = useMemo(() => {
    const q = recentSearch.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (recentTypeFilter !== 'all' && inv.voucherType !== recentTypeFilter) return false;
        if (q) {
          const hit =
            inv.invoiceNo.toLowerCase().includes(q) ||
            inv.customerName.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .slice(0, 15);
  }, [invoices, recentTypeFilter, recentSearch]);

  const openQuickNewItemModal = () => {
    const code = `${store.businessType.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    setNewItemDraft({
      name: '',
      sku: code,
      barcode: `890${Math.floor(100000000 + Math.random() * 899999999)}`,
      category: vertical.categories[0],
      unit: vertical.units[0],
      qty: 1,
      purchasePrice: 0,
      sellingPrice: 0,
      mrp: 0,
      gstRate: store.businessType === 'vegetable_market' ? 0 : 12,
      hsnCode: '',
      minStockLevel: 10,
      batchNo: '',
      expiryDate: '',
      brandOrSalt: '',
      variantSpec: '',
    });
    setShowNewItemModal(true);
  };

  const handleAddQuickNewItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemDraft.name.trim()) return;
    const pid = createProductDraftId();
    const qtyVal = Math.max(0.01, Number(newItemDraft.qty) || 1);
    const rateVal = Math.max(0, Number(newItemDraft.purchasePrice) || 0);
    const newProd: Omit<Product, 'storeId' | 'updatedBy' | 'createdAt' | 'updatedAt'> = {
      id: pid,
      sku: newItemDraft.sku.trim() || pid.slice(-6).toUpperCase(),
      barcode: newItemDraft.barcode.trim(),
      name: newItemDraft.name.trim(),
      category: newItemDraft.category,
      unit: newItemDraft.unit,
      purchasePrice: rateVal,
      sellingPrice: Math.max(rateVal, Number(newItemDraft.sellingPrice) || rateVal),
      mrp: Number(newItemDraft.mrp) || Math.max(rateVal, Number(newItemDraft.sellingPrice) || rateVal),
      gstRate: newItemDraft.gstRate,
      hsnCode: newItemDraft.hsnCode.trim(),
      stockQty: qtyVal,
      minStockLevel: Math.max(0, Number(newItemDraft.minStockLevel) || 0),
      batchNo: newItemDraft.batchNo.trim(),
      expiryDate: newItemDraft.expiryDate.trim(),
      brandOrSalt: newItemDraft.brandOrSalt.trim(),
      variantSpec: newItemDraft.variantSpec.trim(),
      eventDate: billDate || getTodayInputDate(),
    };
    setPendingNewProducts((prev) => [...prev, newProd]);
    setCart((prev) => [
      ...prev,
      {
        productId: pid,
        sku: newProd.sku,
        name: newProd.name,
        category: newProd.category,
        hsnCode: newProd.hsnCode,
        unit: newProd.unit,
        qty: qtyVal,
        unitPrice: rateVal,
        discountPct: 0,
        gstRate: newProd.gstRate,
        batchNo: newProd.batchNo,
        expiryDate: newProd.expiryDate,
      },
    ]);
    setShowNewItemModal(false);
  };

  const handleCheckout = async () => {
    if (!canBill) {
      setErrorMsg('Your store permissions do not include creating new sales or purchase bills.');
      return;
    }
    if (computedLines.length === 0) {
      setErrorMsg('Add at least one item to generate a GST invoice.');
      return;
    }
    const cleanBillNo = billNo.trim();
    if (!cleanBillNo) {
      setErrorMsg(voucherType === 'purchase' ? 'Purchase Bill number is required.' : 'Bill / Invoice number is required.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const effectiveBillDate = billDate || getTodayInputDate();

    const invoicePayload = {
      invoiceNo: cleanBillNo,
      voucherType,
      customerId: selectedCustomer?.id ?? 'walkin',
      customerName: selectedCustomer?.name ?? 'Walk-in Cash Customer',
      customerGstin: selectedCustomer?.gstin ?? '',
      supplyType,
      paymentMode,
      paymentStatus: (paymentMode === 'credit' ? 'unpaid' : 'paid') as 'paid' | 'unpaid',
      subtotal: totals.subtotal,
      cgstTotal: totals.cgstTotal,
      sgstTotal: totals.sgstTotal,
      igstTotal: totals.igstTotal,
      discountTotal: totals.discountTotal,
      grandTotal: totals.grandTotal,
      items: computedLines,
      prescriptionRef,
      alterationNotes,
      billDate: effectiveBillDate,
    };

    const newProductsForBatch =
      voucherType === 'purchase'
        ? pendingNewProducts
            .map((np) => {
              const cartLine = computedLines.find((l) => l.productId === np.id);
              if (!cartLine) return null;
              const effectiveSell = np.sellingPrice > 0 ? np.sellingPrice : cartLine.unitPrice;
              return {
                ...np,
                name: cartLine.name.trim() || np.name,
                gstRate: cartLine.gstRate,
                stockQty: cartLine.qty,
                purchasePrice: cartLine.unitPrice,
                sellingPrice: effectiveSell,
                mrp: np.mrp > 0 ? np.mrp : effectiveSell,
                eventDate: effectiveBillDate,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null)
        : [];

    try {
      await createInvoiceAtomic({
        storeId: store.storeId,
        invoice: invoicePayload,
        catalogProducts: products,
        newProducts: newProductsForBatch,
        selectedCustomer,
        actorRole: role,
        integrations,
      });
      setLastSavedInvoice(invoicePayload);
      setCart([]);
      setPendingNewProducts([]);
      setIsManualBillNo(false);
      setPrescriptionRef('');
      setAlterationNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save invoice');
    } finally {
      setSaving(false);
    }
  };

  // Web Serial ESC/POS USB Thermal Printer integration
  const handleUsbEscPosPrint = async (inv: Omit<Invoice, 'id' | 'storeId' | 'createdBy'>) => {
    const navWithSerial = navigator as Navigator & {
      serial?: { requestPort: () => Promise<{ open: (opts: { baudRate: number }) => Promise<void>; writable: WritableStream<Uint8Array>; close: () => Promise<void> }> };
    };
    if (!navWithSerial.serial) {
      setPrinterFeedback('Web Serial is unavailable in this browser. Opening standard 80mm thermal print dialog.');
      window.print();
      return;
    }

    try {
      const port = await navWithSerial.serial.requestPort();
      await port.open({ baudRate: 9600 });
      const writer = port.writable.getWriter();
      const encoder = new TextEncoder();
      const lines = [
        `\x1B@`,
        `${store.name}\n`,
        `${store.address}\n`,
        store.gstin ? `GSTIN: ${store.gstin}\n` : '',
        `--------------------------------\n`,
        `Bill: ${inv.invoiceNo}  (${inv.paymentMode.toUpperCase()})\n`,
        `Party: ${inv.customerName}\n`,
        `--------------------------------\n`,
        ...inv.items.map((it) => `${it.name.slice(0, 18)} x${it.qty}${it.unit}  ${it.lineTotal.toFixed(2)}\n`),
        `--------------------------------\n`,
        `Subtotal: ${inv.subtotal.toFixed(2)}\n`,
        `GST: ${(inv.cgstTotal + inv.sgstTotal + inv.igstTotal).toFixed(2)}\n`,
        `TOTAL: ${inv.grandTotal.toFixed(2)}\n\n\n\x1DV\x00`,
      ].join('');
      await writer.write(encoder.encode(lines));
      writer.releaseLock();
      await port.close();
      setPrinterFeedback('Receipt sent directly to USB ESC/POS printer.');
    } catch {
      setPrinterFeedback('No USB thermal printer paired. Opening browser thermal print preview.');
      window.print();
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
          {(
            [
              { id: 'sales', label: 'Sales Invoice (POS)', activeCls: 'bg-emerald-600 text-white shadow-xs' },
              { id: 'purchase', label: 'Purchase Inward', activeCls: 'bg-indigo-600 text-white shadow-xs' },
              { id: 'credit_note', label: 'Credit Note / Return', activeCls: 'bg-rose-600 text-white shadow-xs' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setVoucherType(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                voucherType === tab.id ? tab.activeCls : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
            <ScanBarcode className="w-4 h-4" />
          </span>
          <span>{scannerStatus}</span>
        </div>
      </div>

      {!canBill && (
        <div className="no-print p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
          Your user account has read-only billing access. Ask the store Owner in Admin &amp; Security to enable &ldquo;Create Sales &amp; Purchase Bills&rdquo; if you need to generate new bills.
        </div>
      )}

      {errorMsg && (
        <div className="no-print p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {lastSavedInvoice && (
        <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>Voucher {lastSavedInvoice.invoiceNo} saved &amp; stock synced</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                {t.printThermal}
              </button>
              <button
                type="button"
                onClick={() => void handleUsbEscPosPrint(lastSavedInvoice)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <Usb className="w-3.5 h-3.5" />
                ESC/POS USB
              </button>
              <button
                type="button"
                onClick={() => setLastSavedInvoice(null)}
                className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>

          {printerFeedback && <div className="no-print text-xs text-slate-500">{printerFeedback}</div>}

          {/* Printable 80mm / A4 GST Receipt Block */}
          <div className="max-w-sm mx-auto border border-dashed border-slate-300 p-4 font-mono text-xs text-slate-900 bg-slate-50/50">
            <div className="text-center font-bold text-sm">{store.name}</div>
            {store.address && <div className="text-center text-[11px] text-slate-600">{store.address}</div>}
            {store.gstin && <div className="text-center text-[11px]">GSTIN: {store.gstin}</div>}
            <div className="border-t border-dashed border-slate-300 my-2" />
            <div className="flex justify-between">
              <span>No: {lastSavedInvoice.invoiceNo}</span>
              <span>{lastSavedInvoice.paymentMode.toUpperCase()}</span>
            </div>
            <div>Date: {formatEventDate(lastSavedInvoice.billDate, undefined)}</div>
            <div>Party: {lastSavedInvoice.customerName}</div>
            {lastSavedInvoice.prescriptionRef && <div>Ref: {lastSavedInvoice.prescriptionRef}</div>}
            {lastSavedInvoice.alterationNotes && <div>Note: {lastSavedInvoice.alterationNotes}</div>}
            <div className="border-t border-dashed border-slate-300 my-2" />
            <div className="space-y-1">
              {lastSavedInvoice.items.map((it, idx) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span className="truncate">{it.name} ({it.qty}{it.unit})</span>
                  <span className="tabular-nums">{it.lineTotal.toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed border-slate-300 my-2" />
            <div className="flex justify-between">
              <span>Taxable</span>
              <span className="tabular-nums">{formatCurrency(lastSavedInvoice.subtotal, store.currency)}</span>
            </div>
            {lastSavedInvoice.supplyType === 'intra_state' ? (
              <>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span className="tabular-nums">{formatCurrency(lastSavedInvoice.cgstTotal, store.currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span className="tabular-nums">{formatCurrency(lastSavedInvoice.sgstTotal, store.currency)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <span>IGST</span>
                <span className="tabular-nums">{formatCurrency(lastSavedInvoice.igstTotal, store.currency)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm mt-1 pt-1 border-t border-slate-300">
              <span>GRAND TOTAL</span>
              <span className="tabular-nums">{formatCurrency(lastSavedInvoice.grandTotal, store.currency)}</span>
            </div>
          </div>
        </div>
      )}

      <div className="no-print grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Barcode Search & Quick Vertical Catalog */}
        <div className={`lg:col-span-5 bg-white border border-slate-200 ${theme.topAccentBorder} rounded-xl p-5 space-y-4 shadow-2xs`}>
          <form onSubmit={handleBarcodeSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.barcodePrompt}
              className={`w-full pl-9 pr-20 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 ${theme.ringFocus}`}
            />
            <button
              type="button"
              onClick={() => {
                if (products[0]) {
                  addProductToCart(products[0]);
                  setScannerStatus(`Simulated Scan: ${products[0].barcode || products[0].sku}`);
                }
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded"
              title="Simulate Barcode Scan"
            >
              <QrCode className="w-3 h-3" />
              Scan
            </button>
          </form>

          {voucherType === 'purchase' && canManageProducts && (
            <label className="flex items-center justify-between gap-2 px-3 py-2 bg-indigo-50/70 border border-indigo-200 rounded-lg text-[11px] text-indigo-900 cursor-pointer">
              <span className="font-medium">
                Auto-create &amp; add unknown items on Scan / Enter
              </span>
              <input
                type="checkbox"
                checked={autoCreateOnScan}
                onChange={(e) => setAutoCreateOnScan(e.target.checked)}
                className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          )}

          {voucherType === 'purchase' &&
            canManageProducts &&
            searchQuery.trim().length > 0 &&
            !products.some((p) => {
              const q = searchQuery.trim().toLowerCase();
              return (
                p.barcode.toLowerCase() === q ||
                p.sku.toLowerCase() === q ||
                p.name.toLowerCase() === q
              );
            }) && (
              <button
                type="button"
                onClick={() => {
                  autoCreateAndAddPurchaseItem(searchQuery.trim());
                  setSearchQuery('');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>+ Auto-Add &ldquo;{searchQuery.trim()}&rdquo; to Bill &amp; Stock</span>
              </button>
            )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <select
              aria-label="Category filter"
              value={posCategoryFilter}
              onChange={(e) => setPosCategoryFilter(e.target.value)}
              className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white truncate"
            >
              <option value="all">All Categories</option>
              {existingCatalogMeta.allCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label={`${vertical.brandOrSaltLabel} filter`}
              value={posBrandFilter}
              onChange={(e) => setPosBrandFilter(e.target.value)}
              className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white truncate"
            >
              <option value="all">All {vertical.brandOrSaltLabel}s</option>
              {existingCatalogMeta.allBrands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select
              aria-label="Stock filter"
              value={posStockFilter}
              onChange={(e) => setPosStockFilter(e.target.value as 'all' | 'in_stock' | 'low_stock')}
              className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Stock</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
            </select>
            <select
              aria-label="Sort products"
              value={posSort}
              onChange={(e) => setPosSort(e.target.value as typeof posSort)}
              className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="name_asc">Name (A–Z)</option>
              <option value="price_asc">Price (Low–High)</option>
              <option value="price_desc">Price (High–Low)</option>
              <option value="qty_desc">Stock (High–Low)</option>
              <option value="qty_asc">Stock (Low–High)</option>
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
            {filteredProducts.length === 0 ? (
              <div className="col-span-2 py-10 text-center text-xs text-slate-500">
                No matching inventory items. {voucherType === 'purchase' && canManageProducts ? 'Press Enter or use Auto-Add above to create it automatically.' : 'Add SKUs in Stock & Inventory.'}
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isOut = p.stockQty <= 0;
                const isLow = p.stockQty > 0 && p.stockQty <= p.minStockLevel;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProductToCart(p)}
                    className={`text-left p-3 border rounded-lg transition-all flex flex-col justify-between gap-2 ${
                      isOut
                        ? 'border-rose-200 bg-rose-50/40 hover:border-rose-400'
                        : isLow
                        ? 'border-amber-200 bg-amber-50/40 hover:border-amber-400'
                        : 'border-slate-200 bg-white hover:border-teal-500 hover:bg-teal-50/30'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900 line-clamp-1">{p.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                        {p.sku} · GST {p.gstRate}%
                      </div>
                      {p.brandOrSalt && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">{p.brandOrSalt}</div>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
                      <span className={`font-mono font-bold tabular-nums ${theme.accentText}`}>
                        {formatCurrency(voucherType === 'purchase' ? p.purchasePrice : p.sellingPrice, store.currency)}
                      </span>
                      <span className={`font-mono text-[11px] tabular-nums ${isOut ? 'text-rose-700 font-semibold' : isLow ? 'text-amber-700 font-semibold' : 'text-slate-600'}`}>
                        {p.stockQty} {p.unit}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Bill / Cart & GST Settlement */}
        <div className="lg:col-span-7 bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-5 space-y-5 shadow-2xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600">
                  {voucherType === 'purchase'
                    ? 'Purchase Bill No. *'
                    : voucherType === 'credit_note'
                    ? 'Credit Note No. *'
                    : 'Sales Bill / Invoice No. *'}
                </label>
                {isManualBillNo && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualBillNo(false);
                      setBillNo(getAutoBillNo(voucherType, invoices.length));
                    }}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Auto
                  </button>
                )}
              </div>
              <input
                type="text"
                required
                maxLength={48}
                value={billNo}
                onChange={(e) => {
                  setIsManualBillNo(true);
                  setBillNo(e.target.value);
                }}
                placeholder={voucherType === 'purchase' ? 'Enter supplier purchase bill #' : 'INV-2026-0101'}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {voucherType === 'purchase'
                  ? 'Purchase Bill Date *'
                  : voucherType === 'credit_note'
                  ? 'Credit Note Date *'
                  : 'Sales Bill Date *'}
              </label>
              <input
                type="date"
                required
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {voucherType === 'purchase' && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/70 border border-indigo-200 rounded-lg px-3.5 py-2.5 text-xs">
              <span className="text-indigo-900 font-medium">
                Purchase Inward updates stock &amp; supplier ledger together.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={lowStockProducts.length === 0}
                  onClick={handleAutoFillLowStock}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 rounded-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Add Low Stock ({lowStockProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowAutoImportModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Bulk Auto-Import (CSV / Paste)
                </button>
                {canManageProducts && (
                  <button
                    type="button"
                    onClick={openQuickNewItemModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    + New Stock Item
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBillWiseModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 bg-white hover:bg-indigo-100 border border-indigo-200 rounded-lg"
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  Bill-Wise Multi-Item Sheet
                </button>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {voucherType === 'purchase' ? 'Seller / Supplier' : 'Party / Customer'}
              </label>
              <SearchableSelect
                value={customerId}
                onChange={(nextId) => {
                  setCustomerId(nextId);
                  if (nextId === 'walkin' && paymentMode === 'credit') {
                    setPaymentMode('upi');
                  }
                }}
                options={partyPickerOptions}
                placeholder="Select customer / supplier..."
                searchPlaceholder="Search party by name, phone, GSTIN..."
                filterGroups={[
                  { id: 'all', label: 'All Parties' },
                  { id: 'customer', label: 'Customers' },
                  { id: 'supplier', label: 'Suppliers' },
                ]}
                defaultFilterGroup={voucherType === 'purchase' ? 'supplier' : 'customer'}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">GST Supply Type</label>
              <select
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as 'intra_state' | 'inter_state')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="intra_state">Intra-State (CGST + SGST)</option>
                <option value="inter_state">Inter-State (IGST)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Settlement Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'card' | 'credit')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="upi">UPI / QR</option>
                <option value="cash">Cash</option>
                <option value="card">Card / POS Terminal</option>
                <option value="credit" disabled={customerId === 'walkin'}>
                  Party Credit (Udhar)
                </option>
              </select>
            </div>
          </div>

          {/* Vertical-Specific Invoice Inputs */}
          {(vertical.showPrescription || vertical.showAlteration || store.businessType === 'hardware_store' || store.businessType === 'vegetable_market') && (
            <div className="grid sm:grid-cols-2 gap-3">
              {vertical.showPrescription ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {vertical.extraInvoiceFieldLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={prescriptionRef}
                    onChange={(e) => setPrescriptionRef(e.target.value)}
                    placeholder="Dr. Sharma · Rx #4021 (Schedule H Audit)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {vertical.extraInvoiceFieldLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={alterationNotes}
                    onChange={(e) => setAlterationNotes(e.target.value)}
                    placeholder="Optional reference, delivery crate, site, or tailoring instructions..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              )}
            </div>
          )}

          {/* Quick-Add Existing Catalog Item */}
          {products.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700 whitespace-nowrap">
                Quick-Add Existing Item:
              </span>
              <SearchableSelect
                value={quickAddProductId}
                onChange={(pickedId) => {
                  const prod = products.find((p) => p.id === pickedId);
                  if (prod) {
                    addProductToCart(prod);
                    setScannerStatus(`Added ${prod.name} (${prod.sku})`);
                  }
                  setQuickAddProductId('');
                }}
                options={productPickerOptions}
                placeholder="Search existing product by name, SKU, barcode, or brand to add..."
                searchPlaceholder="Type item name, SKU, barcode, HSN..."
                filterGroups={[
                  { id: 'all', label: 'All SKUs' },
                  { id: 'in', label: 'In Stock' },
                  { id: 'low', label: 'Low Stock' },
                  { id: 'out', label: 'Out of Stock' },
                ]}
                className="flex-1 min-w-[220px]"
              />
            </div>
          )}

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-3 py-2.5">Item</th>
                  <th className="text-right font-semibold px-2 py-2.5">Qty</th>
                  <th className="text-right font-semibold px-2 py-2.5">Rate</th>
                  <th className="text-right font-semibold px-2 py-2.5">Disc%</th>
                  <th className="text-right font-semibold px-2 py-2.5">GST</th>
                  <th className="text-right font-semibold px-3 py-2.5">Total</th>
                  <th className="px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computedLines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      Scan a barcode or select items on the left to build this invoice.
                    </td>
                  </tr>
                ) : (
                  computedLines.map((line, idx) => {
                    const draftNewProd =
                      voucherType === 'purchase'
                        ? pendingNewProducts.find((np) => np.id === line.productId)
                        : undefined;
                    return (
                    <tr key={line.productId} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        {draftNewProd ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded border text-[10px] font-semibold bg-teal-50 text-teal-800 border-teal-200 shrink-0">
                                New SKU
                              </span>
                              <input
                                type="text"
                                value={cart[idx].name}
                                maxLength={140}
                                onChange={(e) => {
                                  const nextName = e.target.value;
                                  setCart((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, name: nextName } : r))
                                  );
                                }}
                                placeholder="Item name"
                                className="w-full min-w-[120px] px-1.5 py-0.5 text-xs font-medium text-slate-900 border border-teal-200 rounded bg-white"
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
                              <span>{line.sku}</span>
                              <label className="inline-flex items-center gap-1">
                                <span>Sell:</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={draftNewProd.sellingPrice}
                                  onChange={(e) => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setPendingNewProducts((prev) =>
                                      prev.map((np) =>
                                        np.id === draftNewProd.id
                                          ? { ...np, sellingPrice: val, mrp: np.mrp > 0 ? np.mrp : val }
                                          : np
                                      )
                                    );
                                  }}
                                  className="w-16 px-1 py-0.5 text-right font-mono tabular-nums border border-slate-200 rounded bg-white text-slate-800"
                                />
                              </label>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="font-medium text-slate-900">{line.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              HSN {line.hsnCode || 'N/A'} {line.batchNo ? `· ${line.batchNo}` : ''}
                            </div>
                          </>
                        )}
                        {store.businessType === 'vegetable_market' && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {vertical.quickQtyPresets.map((wt) => (
                              <button
                                key={wt}
                                type="button"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, qty: wt } : r))
                                  )
                                }
                                className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 hover:bg-teal-100 rounded text-slate-700"
                              >
                                {wt}kg
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={cart[idx].qty}
                          onChange={(e) => {
                            const val = Math.max(0.01, Number(e.target.value) || 0.01);
                            setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: val } : r)));
                          }}
                          className="w-16 text-right font-mono tabular-nums px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={cart[idx].unitPrice}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: val } : r)));
                          }}
                          className="w-20 text-right font-mono tabular-nums px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={cart[idx].discountPct}
                          onChange={(e) => {
                            const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, discountPct: val } : r)));
                          }}
                          className="w-14 text-right font-mono tabular-nums px-1.5 py-1 border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                        {line.gstRate}%
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(line.lineTotal, store.currency)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const removedId = line.productId;
                            setCart((prev) => prev.filter((_, i) => i !== idx));
                            setPendingNewProducts((prev) => prev.filter((np) => np.id !== removedId));
                          }}
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Tax & Total Summary */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-300">
              <div>
                Taxable Subtotal:{' '}
                <span className="font-mono font-semibold text-white tabular-nums">
                  {formatCurrency(totals.subtotal, store.currency)}
                </span>
              </div>
              {supplyType === 'intra_state' ? (
                <div>
                  CGST:{' '}
                  <span className="font-mono text-sky-300 tabular-nums">
                    {formatCurrency(totals.cgstTotal, store.currency)}
                  </span>{' '}
                  · SGST:{' '}
                  <span className="font-mono text-sky-300 tabular-nums">
                    {formatCurrency(totals.sgstTotal, store.currency)}
                  </span>
                </div>
              ) : (
                <div>
                  IGST:{' '}
                  <span className="font-mono text-sky-300 tabular-nums">
                    {formatCurrency(totals.igstTotal, store.currency)}
                  </span>
                </div>
              )}
              <div className="text-[11px] text-slate-400">
                Mode: {store.defaultTaxInclusive ? 'Tax Inclusive (MRP)' : 'Tax Exclusive'}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4">
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wide text-slate-400">Grand Total</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-emerald-300">
                  {formatCurrency(totals.grandTotal, store.currency)}
                </div>
              </div>
              <button
                type="button"
                disabled={saving || !canBill || computedLines.length === 0}
                onClick={() => void handleCheckout()}
                className={`inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
              >
                <ReceiptText className="w-4 h-4" />
                <span>{saving ? 'Saving...' : t.checkoutBill}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Sales & Purchase Bills Panel (Edit / Delete / Print) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Recent Sales &amp; Purchase Bills
            </h3>
            <p className="text-xs text-slate-500">
              Inspect, print, edit, or delete recent bills with automatic stock and party balance reconciliation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={recentSearch}
              onChange={(e) => setRecentSearch(e.target.value)}
              placeholder="Search bill # or party..."
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white w-48"
            />
            <select
              aria-label="Filter recent bill type"
              value={recentTypeFilter}
              onChange={(e) => setRecentTypeFilter(e.target.value as typeof recentTypeFilter)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Bill Types</option>
              <option value="sales">Sales Invoices</option>
              <option value="purchase">Purchase Bills</option>
              <option value="credit_note">Credit Notes</option>
            </select>
          </div>
        </div>

        {billActionNotice && (
          <div className="mx-5 mt-3 flex items-center justify-between gap-2 px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            <span>{billActionNotice}</span>
            <button type="button" onClick={() => setBillActionNotice(null)} className="text-emerald-700 hover:text-emerald-900">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-4 py-2.5">Bill # &amp; Date</th>
                <th className="text-left font-semibold px-3 py-2.5">Type</th>
                <th className="text-left font-semibold px-3 py-2.5">Party</th>
                <th className="text-left font-semibold px-3 py-2.5">Items</th>
                <th className="text-right font-semibold px-3 py-2.5">Grand Total</th>
                <th className="text-right font-semibold px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentBills.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No recent bills match your filter.
                  </td>
                </tr>
              ) : (
                recentBills.map((inv) => {
                  const linkedCust = customers.find((c) => c.id === inv.customerId) ?? null;
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{inv.invoiceNo}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatEventDate(inv.billDate, inv.createdAt)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 uppercase font-mono text-[11px] whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            inv.voucherType === 'purchase'
                              ? 'text-indigo-700'
                              : inv.voucherType === 'credit_note'
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {inv.voucherType === 'purchase'
                            ? 'Purchase'
                            : inv.voucherType === 'credit_note'
                            ? 'Credit Note'
                            : 'Sales'}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {inv.paymentMode} ·{' '}
                          <span className={inv.paymentStatus === 'paid' ? 'text-emerald-600' : 'text-amber-600'}>
                            {inv.paymentStatus}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{inv.customerName}</td>
                      <td className="px-3 py-2.5 text-slate-600 max-w-xs truncate">
                        {inv.items.map((it) => `${it.name} (${it.qty})`).join(', ')}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(inv.grandTotal, store.currency)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canEditBills && (
                            <button
                              type="button"
                              onClick={() => setEditingInvoice(inv)}
                              className="p-1.5 text-sky-600 hover:text-sky-800 rounded hover:bg-sky-50"
                              title="Edit Bill"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteBills && (
                            <button
                              type="button"
                              onClick={() => setDeletingInvoice(inv)}
                              className="p-1.5 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50"
                              title="Delete Bill"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPrintTarget({
                                kind: 'invoice',
                                invoice: inv,
                                customer: linkedCust,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                          >
                            <Printer className="w-3 h-3" />
                            Print
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingInvoice && (
        <BillEditModal
          store={store}
          role={role}
          invoice={editingInvoice}
          products={products}
          customers={customers}
          ledgerEntries={ledgerEntries}
          onClose={() => setEditingInvoice(null)}
          onSaved={(num) =>
            setBillActionNotice(`Updated bill ${num} and reconciled inventory & ledger balances.`)
          }
        />
      )}

      {deletingInvoice && (
        <BillDeleteConfirmModal
          store={store}
          role={role}
          invoice={deletingInvoice}
          invoices={invoices}
          products={products}
          customers={customers}
          ledgerEntries={ledgerEntries}
          onClose={() => setDeletingInvoice(null)}
          onDeleted={(num) =>
            setBillActionNotice(`Deleted bill ${num} and reversed inventory & ledger balances.`)
          }
        />
      )}

      {printTarget && (
        <ReceiptPrintModal
          store={store}
          target={printTarget}
          onClose={() => setPrintTarget(null)}
        />
      )}

      {showNewItemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <form
            onSubmit={handleAddQuickNewItem}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-5 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Add New Stock Item to Purchase Bill</h3>
                <p className="text-[11px] text-slate-500">
                  Creates this SKU in Stock &amp; Inventory when you complete checkout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewItemModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {products.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                <span className="block font-semibold text-slate-700">
                  Optional: Copy Details from Existing SKU
                </span>
                <SearchableSelect
                  value=""
                  onChange={(srcId) => {
                    const src = products.find((p) => p.id === srcId);
                    if (!src) return;
                    setNewItemDraft((prev) => ({
                      ...prev,
                      name: prev.name.trim() ? prev.name : `${src.name} (Variant)`,
                      category: src.category,
                      unit: src.unit,
                      purchasePrice: src.purchasePrice,
                      sellingPrice: src.sellingPrice,
                      mrp: src.mrp,
                      gstRate: src.gstRate,
                      hsnCode: src.hsnCode,
                      minStockLevel: src.minStockLevel,
                      brandOrSalt: src.brandOrSalt,
                      variantSpec: src.variantSpec,
                    }));
                  }}
                  options={productPickerOptions}
                  placeholder="Pick an existing SKU to copy Category, Unit, HSN, GST% & Prices..."
                  searchPlaceholder="Search existing SKUs..."
                />
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={newItemDraft.name}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, name: e.target.value })}
                  placeholder="Enter new item name"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SKU Code *</label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={newItemDraft.sku}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, sku: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={newItemDraft.category}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {existingCatalogMeta.allCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Qty *</label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={newItemDraft.qty}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, qty: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={newItemDraft.unit}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, unit: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {existingCatalogMeta.allUnits.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Rate *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={newItemDraft.purchasePrice}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, purchasePrice: Number(e.target.value) })}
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
                  value={newItemDraft.sellingPrice}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, sellingPrice: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">GST Rate (%)</label>
                <select
                  value={newItemDraft.gstRate}
                  onChange={(e) => setNewItemDraft({ ...newItemDraft, gstRate: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg bg-white"
                >
                  {[0, 5, 12, 18, 28].map((r) => (
                    <option key={r} value={r}>{r}% GST</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">HSN / SAC</label>
                <ExistingSuggestInput
                  maxLength={16}
                  value={newItemDraft.hsnCode}
                  onChange={(val) => {
                    const matchedGst = existingCatalogMeta.hsnGstLookup.get(val.trim().toLowerCase());
                    setNewItemDraft((prev) => ({
                      ...prev,
                      hsnCode: val,
                      gstRate: matchedGst !== undefined ? matchedGst : prev.gstRate,
                    }));
                  }}
                  suggestions={existingCatalogMeta.hsnSuggestions}
                  placeholder="Pick existing HSN or type..."
                  inputClassName="px-3 py-2 font-mono border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowNewItemModal(false)}
                className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 text-xs font-semibold rounded-lg ${theme.primaryBtn}`}
              >
                Add Item to Bill
              </button>
            </div>
          </form>
        </div>
      )}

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
          onSaved={({ invoiceNo, billDate: savedDate, newSkuCount, updatedSkuCount }) =>
            setBillActionNotice(
              `Purchase Bill ${invoiceNo} (${savedDate}) saved: ${updatedSkuCount} existing item(s) updated and ${newSkuCount} new item(s) added to stock.`
            )
          }
        />
      )}

      {showAutoImportModal && (
        <PurchaseAutoImportModal
          store={store}
          products={products}
          canManageProducts={canManageProducts}
          onClose={() => setShowAutoImportModal(false)}
          onApply={handleApplyAutoImport}
        />
      )}
    </div>
  );
};
