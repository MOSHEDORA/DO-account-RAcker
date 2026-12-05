import React, { useMemo, useState } from 'react';
import { PackagePlus, Plus, ReceiptText, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { createInvoiceAtomic, createProductDraftId } from '../services/firestoreService';
import type {
  Customer,
  IntegrationConfig,
  Invoice,
  InvoiceLineItem,
  MemberPermissions,
  Product,
  StoreProfile,
  UserRole,
} from '../types';
import { formatCurrency, getTodayInputDate } from '../utils/gstAndExport';
import {
  PurchaseAutoImportModal,
  type ParsedAutoImportExisting,
  type ParsedAutoImportNew,
} from './PurchaseAutoImportModal';
import {
  ExistingSuggestInput,
  SearchableSelect,
  type SearchableOption,
} from './SearchableSelect';

interface BillWisePurchaseModalProps {
  store: StoreProfile;
  role: UserRole;
  permissions: MemberPermissions;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  integrations: IntegrationConfig[];
  onClose: () => void;
  onSaved?: (info: {
    invoiceNo: string;
    billDate: string;
    newSkuCount: number;
    updatedSkuCount: number;
  }) => void;
}

interface BillPurchaseRow {
  rowKey: string;
  kind: 'existing' | 'new';
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  unit: string;
  qty: number;
  unitPrice: number;
  sellingPrice: number;
  mrp: number;
  discountPct: number;
  gstRate: number;
  hsnCode: string;
  minStockLevel: number;
  batchNo: string;
  expiryDate: string;
  brandOrSalt: string;
  variantSpec: string;
}

export const BillWisePurchaseModal: React.FC<BillWisePurchaseModalProps> = ({
  store,
  role,
  permissions,
  products,
  customers,
  invoices,
  integrations,
  onClose,
  onSaved,
}) => {
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const canCreateBills = permissions.createBills;
  const canManageProducts = permissions.manageProducts;

  const suggestPurchaseNo = () =>
    `PUR-${new Date().getFullYear()}-${String(invoices.length + 101).padStart(4, '0')}`;

  const [invoiceNo, setInvoiceNo] = useState(suggestPurchaseNo);
  const [billDate, setBillDate] = useState(getTodayInputDate);
  const [customerId, setCustomerId] = useState<string>('walkin');
  const [supplyType, setSupplyType] = useState<'intra_state' | 'inter_state'>('intra_state');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card' | 'credit'>('upi');
  const [alterationNotes, setAlterationNotes] = useState('');

  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [rows, setRows] = useState<BillPurchaseRow[]>([]);
  const [showAutoImportModal, setShowAutoImportModal] = useState(false);
  const [autoActionNotice, setAutoActionNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedSuppliers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const aPri = a.ledgerType === 'supplier' ? 0 : a.ledgerType === 'both' ? 1 : 2;
      const bPri = b.ledgerType === 'supplier' ? 0 : b.ledgerType === 'both' ? 1 : 2;
      if (aPri !== bPri) return aPri - bPri;
      return a.name.localeCompare(b.name);
    });
  }, [customers]);

  const supplierOptions: SearchableOption[] = useMemo(() => {
    const walkinOpt: SearchableOption = {
      value: 'walkin',
      label: 'Cash / Walk-in Supplier',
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

  const productOptions: SearchableOption[] = useMemo(() => {
    return [...products]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: [
          p.sku,
          p.category,
          `Stock: ${p.stockQty} ${p.unit}`,
          p.hsnCode ? `HSN ${p.hsnCode}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        meta: `Buy ${formatCurrency(p.purchasePrice, store.currency)}`,
        metaTone: p.stockQty <= p.minStockLevel ? 'amber' : 'indigo',
        filterGroup: p.stockQty <= p.minStockLevel ? 'low_stock' : 'in_stock',
        keywords: `${p.barcode} ${p.brandOrSalt} ${p.variantSpec}`,
      }));
  }, [products, store.currency]);

  const existingSuggestions = useMemo(() => {
    const categories = new Set<string>(vertical.categories);
    const units = new Set<string>(vertical.units);
    const hsnMap = new Map<string, { gstRate: number; sampleName: string }>();
    for (const p of products) {
      if (p.category?.trim()) categories.add(p.category.trim());
      if (p.unit?.trim()) units.add(p.unit.trim());
      if (p.hsnCode?.trim() && !hsnMap.has(p.hsnCode.trim())) {
        hsnMap.set(p.hsnCode.trim(), { gstRate: p.gstRate, sampleName: p.name });
      }
    }
    const hsnGstLookup = new Map<string, number>();
    hsnMap.forEach((v, k) => hsnGstLookup.set(k.toLowerCase(), v.gstRate));
    return {
      allCategories: Array.from(categories),
      allUnits: Array.from(units),
      hsnSuggestions: Array.from(hsnMap.entries()).map(([value, info]) => ({
        value,
        hint: `${info.gstRate}% GST · ${info.sampleName.slice(0, 20)}`,
      })),
      hsnGstLookup,
    };
  }, [products, vertical.categories, vertical.units]);

  const addExistingItemById = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;

    setRows((prev) => {
      const idx = prev.findIndex((r) => r.kind === 'existing' && r.productId === prod.id);
      if (idx >= 0) {
        return prev.map((r, i) =>
          i === idx ? { ...r, qty: Number((r.qty + 1).toFixed(3)) } : r
        );
      }
      return [
        ...prev,
        {
          rowKey: `ex_${prod.id}_${Date.now()}`,
          kind: 'existing',
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          barcode: prod.barcode,
          category: prod.category,
          unit: prod.unit,
          qty: 1,
          unitPrice: prod.purchasePrice,
          sellingPrice: prod.sellingPrice,
          mrp: prod.mrp,
          discountPct: 0,
          gstRate: prod.gstRate,
          hsnCode: prod.hsnCode,
          minStockLevel: prod.minStockLevel,
          batchNo: prod.batchNo,
          expiryDate: prod.expiryDate,
          brandOrSalt: prod.brandOrSalt,
          variantSpec: prod.variantSpec,
        },
      ];
    });
  };

  const addNewItemRow = () => {
    if (!canManageProducts) return;
    const newId = createProductDraftId();
    const autoSku = `${store.businessType.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    setRows((prev) => [
      ...prev,
      {
        rowKey: newId,
        kind: 'new',
        productId: newId,
        name: '',
        sku: autoSku,
        barcode: '',
        category: vertical.categories[0],
        unit: vertical.units[0],
        qty: 1,
        unitPrice: 0,
        sellingPrice: 0,
        mrp: 0,
        discountPct: 0,
        gstRate: store.businessType === 'vegetable_market' ? 0 : 12,
        hsnCode: '',
        minStockLevel: 10,
        batchNo: '',
        expiryDate: '',
        brandOrSalt: '',
        variantSpec: '',
      },
    ]);
  };

  const updateRow = (rowKey: string, patch: Partial<BillPurchaseRow>) => {
    setRows((prev) => prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)));
  };

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQty <= p.minStockLevel),
    [products]
  );

  const handleAutoFillLowStock = () => {
    if (lowStockProducts.length === 0) return;
    let addedCount = 0;
    setRows((prev) => {
      const existingIds = new Set(
        prev.filter((r) => r.kind === 'existing').map((r) => r.productId)
      );
      const appended: BillPurchaseRow[] = [];
      for (const p of lowStockProducts) {
        if (existingIds.has(p.id)) continue;
        const targetStock = p.minStockLevel > 0 ? p.minStockLevel * 2 : 10;
        const suggestedQty = Math.max(
          1,
          Number((targetStock - Math.max(0, p.stockQty)).toFixed(3))
        );
        appended.push({
          rowKey: `low_${p.id}_${Date.now()}_${addedCount}`,
          kind: 'existing',
          productId: p.id,
          name: p.name,
          sku: p.sku,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          qty: suggestedQty,
          unitPrice: p.purchasePrice,
          sellingPrice: p.sellingPrice,
          mrp: p.mrp,
          discountPct: 0,
          gstRate: p.gstRate,
          hsnCode: p.hsnCode,
          minStockLevel: p.minStockLevel,
          batchNo: p.batchNo,
          expiryDate: p.expiryDate,
          brandOrSalt: p.brandOrSalt,
          variantSpec: p.variantSpec,
        });
        addedCount += 1;
      }
      return appended.length > 0 ? [...prev, ...appended] : prev;
    });
    setAutoActionNotice(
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
    setRows((prev) => {
      const next = [...prev];
      const stamp = Date.now();

      for (let idx = 0; idx < existingItems.length; idx += 1) {
        const ex = existingItems[idx];
        const existingIdx = next.findIndex(
          (r) => r.kind === 'existing' && r.productId === ex.product.id
        );
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            qty: Number((next[existingIdx].qty + ex.qty).toFixed(3)),
            unitPrice: ex.unitPrice > 0 ? ex.unitPrice : next[existingIdx].unitPrice,
            gstRate: ex.gstRate,
          };
        } else {
          next.push({
            rowKey: `imp_ex_${ex.product.id}_${stamp}_${idx}`,
            kind: 'existing',
            productId: ex.product.id,
            name: ex.product.name,
            sku: ex.product.sku,
            barcode: ex.product.barcode,
            category: ex.product.category,
            unit: ex.product.unit,
            qty: ex.qty,
            unitPrice: ex.unitPrice,
            sellingPrice: ex.product.sellingPrice,
            mrp: ex.product.mrp,
            discountPct: 0,
            gstRate: ex.gstRate,
            hsnCode: ex.product.hsnCode,
            minStockLevel: ex.product.minStockLevel,
            batchNo: ex.product.batchNo,
            expiryDate: ex.product.expiryDate,
            brandOrSalt: ex.product.brandOrSalt,
            variantSpec: ex.product.variantSpec,
          });
        }
      }

      for (const item of newItems) {
        next.push({
          rowKey: item.id,
          kind: 'new',
          productId: item.id,
          name: item.name,
          sku: item.sku,
          barcode: item.barcode,
          category: item.category,
          unit: item.unit,
          qty: item.qty,
          unitPrice: item.purchasePrice,
          sellingPrice: item.sellingPrice,
          mrp: item.mrp,
          discountPct: 0,
          gstRate: item.gstRate,
          hsnCode: item.hsnCode,
          minStockLevel: item.minStockLevel,
          batchNo: item.batchNo,
          expiryDate: item.expiryDate,
          brandOrSalt: item.brandOrSalt,
          variantSpec: item.variantSpec,
        });
      }

      return next;
    });

    setAutoActionNotice(
      `Auto-imported ${existingItems.length} existing + ${newItems.length} new item(s) into bill rows.`
    );
  };

  const computedLines: InvoiceLineItem[] = useMemo(() => {
    return rows.map((row) => {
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
        productId: row.productId,
        sku: row.sku,
        name: row.name.trim() || 'Unnamed Item',
        category: row.category,
        hsnCode: row.hsnCode,
        unit: row.unit,
        qty: row.qty,
        unitPrice: row.unitPrice,
        discountPct: row.discountPct,
        gstRate: row.gstRate,
        taxableAmount: Number(taxableAmount.toFixed(2)),
        cgstAmount: Number(cgstAmount.toFixed(2)),
        sgstAmount: Number(sgstAmount.toFixed(2)),
        igstAmount: Number(igstAmount.toFixed(2)),
        lineTotal: Number((taxableAmount + totalTax).toFixed(2)),
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
      };
    });
  }, [rows, store.defaultTaxInclusive, supplyType]);

  const totals = useMemo(() => {
    const subtotal = computedLines.reduce((s, l) => s + l.taxableAmount, 0);
    const cgstTotal = computedLines.reduce((s, l) => s + l.cgstAmount, 0);
    const sgstTotal = computedLines.reduce((s, l) => s + l.sgstAmount, 0);
    const igstTotal = computedLines.reduce((s, l) => s + l.igstAmount, 0);
    const discountTotal = rows.reduce(
      (s, r) => s + r.qty * r.unitPrice * (r.discountPct / 100),
      0
    );
    const grandTotal = computedLines.reduce((s, l) => s + l.lineTotal, 0);
    const newSkuCount = rows.filter((r) => r.kind === 'new').length;
    const existingSkuCount = rows.filter((r) => r.kind === 'existing').length;
    return {
      subtotal: Number(subtotal.toFixed(2)),
      cgstTotal: Number(cgstTotal.toFixed(2)),
      sgstTotal: Number(sgstTotal.toFixed(2)),
      igstTotal: Number(igstTotal.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
      newSkuCount,
      existingSkuCount,
    };
  }, [computedLines, rows]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateBills) {
      setErrorMsg('Your permissions do not include creating purchase bills.');
      return;
    }
    if (!invoiceNo.trim()) {
      setErrorMsg('Purchase Bill Number is required.');
      return;
    }
    if (!billDate) {
      setErrorMsg('Purchase Bill Date is required.');
      return;
    }
    if (rows.length === 0) {
      setErrorMsg('Add at least one existing or new item to this purchase bill.');
      return;
    }

    for (const r of rows) {
      if (r.kind === 'new' && !r.name.trim()) {
        setErrorMsg('Please enter an Item Name for every brand-new stock item row.');
        return;
      }
      if (r.qty <= 0) {
        setErrorMsg(`Quantity must be greater than 0 for "${r.name || 'item'}".`);
        return;
      }
    }

    const selectedCustomer =
      customerId === 'walkin' ? null : customers.find((c) => c.id === customerId) ?? null;

    const newProductsPayload = rows
      .filter((r) => r.kind === 'new')
      .map((r) => ({
        id: r.productId,
        sku: r.sku.trim() || r.productId.slice(-6).toUpperCase(),
        barcode: r.barcode.trim(),
        name: r.name.trim(),
        category: r.category,
        unit: r.unit,
        purchasePrice: r.unitPrice,
        sellingPrice: r.sellingPrice > 0 ? r.sellingPrice : r.unitPrice,
        mrp: r.mrp > 0 ? r.mrp : r.sellingPrice > 0 ? r.sellingPrice : r.unitPrice,
        gstRate: r.gstRate,
        hsnCode: r.hsnCode.trim(),
        stockQty: r.qty,
        minStockLevel: r.minStockLevel,
        batchNo: r.batchNo.trim(),
        expiryDate: r.expiryDate,
        brandOrSalt: r.brandOrSalt.trim(),
        variantSpec: r.variantSpec.trim(),
        eventDate: billDate,
      }));

    setSaving(true);
    setErrorMsg(null);
    try {
      await createInvoiceAtomic({
        storeId: store.storeId,
        invoice: {
          invoiceNo: invoiceNo.trim(),
          voucherType: 'purchase',
          customerId: selectedCustomer?.id ?? 'walkin',
          customerName: selectedCustomer?.name ?? 'Cash / Walk-in Supplier',
          customerGstin: selectedCustomer?.gstin ?? '',
          supplyType,
          paymentMode,
          paymentStatus: paymentMode === 'credit' ? 'unpaid' : 'paid',
          subtotal: totals.subtotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          discountTotal: totals.discountTotal,
          grandTotal: totals.grandTotal,
          items: computedLines,
          prescriptionRef: '',
          alterationNotes: alterationNotes.trim(),
          billDate,
        },
        catalogProducts: products,
        newProducts: newProductsPayload,
        selectedCustomer,
        actorRole: role,
        integrations,
      });

      onSaved?.({
        invoiceNo: invoiceNo.trim(),
        billDate,
        newSkuCount: newProductsPayload.length,
        updatedSkuCount: rows.length - newProductsPayload.length,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save purchase bill');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-6 overflow-y-auto">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl overflow-hidden shadow-xl my-4 flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Add Purchase Bill-Wise (Stock Inward)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter a supplier purchase bill with multiple existing or brand-new items—all items are automatically added or incremented in inventory stock.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {/* Purchase Bill Header Fields */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-slate-700">Purchase Bill No. *</label>
                <button
                  type="button"
                  onClick={() => setInvoiceNo(suggestPurchaseNo())}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Auto
                </button>
              </div>
              <input
                type="text"
                required
                maxLength={48}
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="Supplier Bill # or PUR-..."
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Bill Date *</label>
              <input
                type="date"
                required
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Seller / Supplier</label>
              <SearchableSelect
                value={customerId}
                onChange={(nextId) => {
                  setCustomerId(nextId);
                  if (nextId === 'walkin' && paymentMode === 'credit') {
                    setPaymentMode('upi');
                  }
                }}
                options={supplierOptions}
                placeholder="Select supplier..."
                searchPlaceholder="Filter suppliers by name, phone, GSTIN..."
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
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as 'intra_state' | 'inter_state')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="intra_state">Intra-State (CGST + SGST)</option>
                <option value="inter_state">Inter-State (IGST)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Settlement Mode</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'card' | 'credit')}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="upi">UPI / QR</option>
                <option value="cash">Cash</option>
                <option value="card">Bank / Card</option>
                <option value="credit" disabled={customerId === 'walkin'}>
                  Supplier Credit (Payable)
                </option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-5">
              <label className="block font-semibold text-slate-700 mb-1">
                Bill Remarks / Transport / Reference Note
              </label>
              <input
                type="text"
                maxLength={240}
                value={alterationNotes}
                onChange={(e) => setAlterationNotes(e.target.value)}
                placeholder="Optional supplier challan, transport LR number, or batch notes..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Add Existing OR New Stock Items Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <SearchableSelect
                  value={selectedExistingId}
                  onChange={(pickedId) => {
                    setSelectedExistingId(pickedId);
                    if (pickedId) addExistingItemById(pickedId);
                  }}
                  options={productOptions}
                  placeholder="Pick existing SKU to add to bill..."
                  searchPlaceholder="Search existing items by name, SKU, HSN, brand..."
                  filterGroups={[
                    { id: 'all', label: 'All SKUs' },
                    { id: 'low_stock', label: 'Low / Out of Stock' },
                    { id: 'in_stock', label: 'In Stock' },
                  ]}
                  className="flex-1 min-w-[240px]"
                  clearableToValue=""
                />
                {selectedExistingId && (
                  <button
                    type="button"
                    onClick={() => addExistingItemById(selectedExistingId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add +1 More
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={lowStockProducts.length === 0}
                  onClick={handleAutoFillLowStock}
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Add Low Stock ({lowStockProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowAutoImportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Bulk Auto-Import (CSV / Paste)
                </button>
                {canManageProducts && (
                  <button
                    type="button"
                    onClick={addNewItemRow}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    Add New Stock Item Row
                  </button>
                )}
              </div>
            </div>

            {autoActionNotice && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800">
                <span>{autoActionNotice}</span>
                <button
                  type="button"
                  onClick={() => setAutoActionNotice(null)}
                  className="text-emerald-700 hover:text-emerald-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Bill Line Items */}
          <div className="space-y-3">
            {rows.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center text-xs text-slate-500 space-y-2">
                <div>No items added to this purchase bill yet.</div>
                <div>
                  Pick an existing stock item above to restock it, or click{' '}
                  <strong>Add New Stock Item Row</strong> to create new catalog items directly from this bill.
                </div>
              </div>
            ) : (
              rows.map((row, idx) => {
                const lineSummary = computedLines[idx];
                return (
                  <div
                    key={row.rowKey}
                    className={`border rounded-xl p-4 space-y-3 text-xs ${
                      row.kind === 'new'
                        ? 'border-teal-200 bg-teal-50/25'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-500">#{idx + 1}</span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            row.kind === 'new'
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          }`}
                        >
                          {row.kind === 'new' ? 'New Stock Item' : 'Existing Stock Restock'}
                        </span>
                        {row.kind === 'existing' && (
                          <span className="font-semibold text-slate-900">
                            {row.name} <span className="font-mono text-slate-500">({row.sku})</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          Line Total: {formatCurrency(lineSummary?.lineTotal ?? 0, store.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey))}
                          className="p-1 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50"
                          title="Remove item row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {row.kind === 'new' ? (
                      <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                        {products.length > 0 && (
                          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-2 pb-1">
                            <span className="text-[11px] font-semibold text-teal-900 whitespace-nowrap">
                              Autofill from existing SKU:
                            </span>
                            <SearchableSelect
                              value=""
                              onChange={(srcId) => {
                                const src = products.find((p) => p.id === srcId);
                                if (!src) return;
                                updateRow(row.rowKey, {
                                  name: row.name.trim() ? row.name : `${src.name} (Variant)`,
                                  category: src.category,
                                  unit: src.unit,
                                  unitPrice: src.purchasePrice,
                                  sellingPrice: src.sellingPrice,
                                  mrp: src.mrp,
                                  gstRate: src.gstRate,
                                  hsnCode: src.hsnCode,
                                  minStockLevel: src.minStockLevel,
                                  brandOrSalt: src.brandOrSalt,
                                  variantSpec: src.variantSpec,
                                });
                              }}
                              options={productOptions}
                              placeholder="Optional: copy Category, HSN, GST%, Prices from existing item..."
                              searchPlaceholder="Search existing SKU to copy..."
                              className="flex-1 min-w-[240px] max-w-md"
                            />
                          </div>
                        )}
                        <div className="lg:col-span-2">
                          <label className="block font-medium text-slate-600 mb-1">Item Name *</label>
                          <input
                            type="text"
                            required
                            maxLength={140}
                            value={row.name}
                            onChange={(e) => updateRow(row.rowKey, { name: e.target.value })}
                            placeholder="Product / Medicine / Fabric Name"
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">SKU *</label>
                          <input
                            type="text"
                            required
                            maxLength={48}
                            value={row.sku}
                            onChange={(e) => updateRow(row.rowKey, { sku: e.target.value })}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Category</label>
                          <select
                            value={row.category}
                            onChange={(e) => updateRow(row.rowKey, { category: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            {existingSuggestions.allCategories.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Unit</label>
                          <select
                            value={row.unit}
                            onChange={(e) => updateRow(row.rowKey, { unit: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                          >
                            {existingSuggestions.allUnits.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">HSN Code</label>
                          <ExistingSuggestInput
                            maxLength={16}
                            value={row.hsnCode}
                            onChange={(val) => {
                              const matchedGst = existingSuggestions.hsnGstLookup.get(val.trim().toLowerCase());
                              updateRow(row.rowKey, {
                                hsnCode: val,
                                ...(matchedGst !== undefined ? { gstRate: matchedGst } : {}),
                              });
                            }}
                            suggestions={existingSuggestions.hsnSuggestions}
                            placeholder="HSN / SAC..."
                            inputClassName="px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>

                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Qty Added ({row.unit}) *</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            value={row.qty}
                            onChange={(e) =>
                              updateRow(row.rowKey, { qty: Math.max(0.01, Number(e.target.value) || 0.01) })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Purchase Rate *</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            required
                            value={row.unitPrice}
                            onChange={(e) =>
                              updateRow(row.rowKey, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Selling Price *</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.sellingPrice}
                            onChange={(e) =>
                              updateRow(row.rowKey, { sellingPrice: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">GST %</label>
                          <select
                            value={row.gstRate}
                            onChange={(e) => updateRow(row.rowKey, { gstRate: Number(e.target.value) })}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>{r}%</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Disc %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={row.discountPct}
                            onChange={(e) =>
                              updateRow(row.rowKey, {
                                discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Barcode</label>
                          <input
                            type="text"
                            maxLength={64}
                            value={row.barcode}
                            onChange={(e) => updateRow(row.rowKey, { barcode: e.target.value })}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          />
                        </div>
                        {(vertical.showBatch || vertical.showExpiry) && (
                          <>
                            {vertical.showBatch && (
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Batch No.</label>
                                <input
                                  type="text"
                                  maxLength={48}
                                  value={row.batchNo}
                                  onChange={(e) => updateRow(row.rowKey, { batchNo: e.target.value })}
                                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                                />
                              </div>
                            )}
                            {vertical.showExpiry && (
                              <div>
                                <label className="block font-medium text-slate-600 mb-1">Expiry Date</label>
                                <input
                                  type="date"
                                  value={row.expiryDate}
                                  onChange={(e) => updateRow(row.rowKey, { expiryDate: e.target.value })}
                                  className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Qty to Add ({row.unit})</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={row.qty}
                            onChange={(e) =>
                              updateRow(row.rowKey, { qty: Math.max(0.01, Number(e.target.value) || 0.01) })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Purchase Rate</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.unitPrice}
                            onChange={(e) =>
                              updateRow(row.rowKey, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Disc %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={row.discountPct}
                            onChange={(e) =>
                              updateRow(row.rowKey, {
                                discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">GST %</label>
                          <select
                            value={row.gstRate}
                            onChange={(e) => updateRow(row.rowKey, { gstRate: Number(e.target.value) })}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg bg-white"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>{r}%</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Batch No.</label>
                          <input
                            type="text"
                            maxLength={48}
                            value={row.batchNo}
                            onChange={(e) => updateRow(row.rowKey, { batchNo: e.target.value })}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer Totals & Submit */}
        <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800">
          <div className="space-y-0.5 text-xs text-slate-300">
            <div>
              Items:{' '}
              <span className="font-mono font-semibold text-white">
                {totals.existingSkuCount} restock + {totals.newSkuCount} new SKU(s)
              </span>
            </div>
            <div>
              Taxable:{' '}
              <span className="font-mono tabular-nums text-white">
                {formatCurrency(totals.subtotal, store.currency)}
              </span>{' '}
              · GST:{' '}
              <span className="font-mono tabular-nums text-sky-300">
                {formatCurrency(totals.cgstTotal + totals.sgstTotal + totals.igstTotal, store.currency)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right mr-2">
              <div className="text-[11px] uppercase tracking-wide text-slate-400">Purchase Bill Total</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-300">
                {formatCurrency(totals.grandTotal, store.currency)}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-200 border border-slate-700 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !canCreateBills || rows.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <ReceiptText className="w-4 h-4" />
              <span>{saving ? 'Saving Bill & Stock...' : 'Save Purchase Bill & Add to Stock'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>

    {showAutoImportModal && (
      <PurchaseAutoImportModal
        store={store}
        products={products}
        canManageProducts={canManageProducts}
        onClose={() => setShowAutoImportModal(false)}
        onApply={handleApplyAutoImport}
      />
    )}
    </>
  );
};
