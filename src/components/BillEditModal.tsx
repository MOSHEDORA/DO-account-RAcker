import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { deleteInvoiceAtomic, updateInvoiceAtomic } from '../services/firestoreService';
import type {
  Customer,
  Invoice,
  InvoiceLineItem,
  LedgerEntry,
  Product,
  StoreProfile,
  UserRole,
} from '../types';
import { formatCurrency } from '../utils/gstAndExport';

interface EditableLine {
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

interface BillEditModalProps {
  store: StoreProfile;
  role: UserRole;
  invoice: Invoice;
  products: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  onClose: () => void;
  onSaved?: (invoiceNo: string) => void;
}

export const BillEditModal: React.FC<BillEditModalProps> = ({
  store,
  role,
  invoice,
  products,
  customers,
  ledgerEntries,
  onClose,
  onSaved,
}) => {
  const [invoiceNo, setInvoiceNo] = useState(invoice.invoiceNo);
  const [voucherType, setVoucherType] = useState<Invoice['voucherType']>(invoice.voucherType);
  const [customerId, setCustomerId] = useState<string>(invoice.customerId || 'walkin');
  const [supplyType, setSupplyType] = useState<Invoice['supplyType']>(invoice.supplyType);
  const [paymentMode, setPaymentMode] = useState<Invoice['paymentMode']>(invoice.paymentMode);
  const [paymentStatus, setPaymentStatus] = useState<Invoice['paymentStatus']>(invoice.paymentStatus);
  const [prescriptionRef, setPrescriptionRef] = useState(invoice.prescriptionRef || '');
  const [alterationNotes, setAlterationNotes] = useState(invoice.alterationNotes || '');

  const [lines, setLines] = useState<EditableLine[]>(() =>
    invoice.items.map((it) => ({
      productId: it.productId,
      sku: it.sku,
      name: it.name,
      category: it.category,
      hsnCode: it.hsnCode,
      unit: it.unit,
      qty: it.qty,
      unitPrice: it.unitPrice,
      discountPct: it.discountPct,
      gstRate: it.gstRate,
      batchNo: it.batchNo,
      expiryDate: it.expiryDate,
    }))
  );

  const [addProductId, setAddProductId] = useState<string>(products[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const computedLines: InvoiceLineItem[] = useMemo(() => {
    return lines.map((row) => {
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
  }, [lines, store.defaultTaxInclusive, supplyType]);

  const totals = useMemo(() => {
    const subtotal = computedLines.reduce((s, l) => s + l.taxableAmount, 0);
    const cgstTotal = computedLines.reduce((s, l) => s + l.cgstAmount, 0);
    const sgstTotal = computedLines.reduce((s, l) => s + l.sgstAmount, 0);
    const igstTotal = computedLines.reduce((s, l) => s + l.igstAmount, 0);
    const discountTotal = lines.reduce(
      (s, r) => s + r.qty * r.unitPrice * (r.discountPct / 100),
      0
    );
    const grandTotal = computedLines.reduce((s, l) => s + l.lineTotal, 0);
    return {
      subtotal: Number(subtotal.toFixed(2)),
      cgstTotal: Number(cgstTotal.toFixed(2)),
      sgstTotal: Number(sgstTotal.toFixed(2)),
      igstTotal: Number(igstTotal.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
    };
  }, [computedLines, lines]);

  const handleAddLine = () => {
    const prod = products.find((p) => p.id === addProductId);
    if (!prod) return;
    const price = voucherType === 'purchase' ? prod.purchasePrice : prod.sellingPrice;
    setLines((prev) => {
      const idx = prev.findIndex((r) => r.productId === prod.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: Number((r.qty + 1).toFixed(3)) } : r));
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          category: prod.category,
          hsnCode: prod.hsnCode,
          unit: prod.unit,
          qty: 1,
          unitPrice: price,
          discountPct: 0,
          gstRate: prod.gstRate,
          batchNo: prod.batchNo,
          expiryDate: prod.expiryDate,
        },
      ];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceNo.trim()) {
      setErrorMsg('Invoice / Bill number is required.');
      return;
    }
    if (computedLines.length === 0) {
      setErrorMsg('Bill must contain at least one line item.');
      return;
    }

    const party =
      customerId === 'walkin' ? null : customers.find((c) => c.id === customerId) ?? null;

    setSaving(true);
    setErrorMsg(null);
    try {
      await updateInvoiceAtomic({
        storeId: store.storeId,
        oldInvoice: invoice,
        updatedInvoice: {
          invoiceNo: invoiceNo.trim(),
          voucherType,
          customerId: party?.id ?? 'walkin',
          customerName:
            party?.name ??
            (customerId === invoice.customerId && invoice.customerName
              ? invoice.customerName
              : 'Walk-in Cash Customer'),
          customerGstin: party?.gstin ?? '',
          supplyType,
          paymentMode,
          paymentStatus,
          subtotal: totals.subtotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          discountTotal: totals.discountTotal,
          grandTotal: totals.grandTotal,
          items: computedLines,
          prescriptionRef,
          alterationNotes,
        },
        catalogProducts: products,
        customers,
        ledgerEntries,
        actorRole: role,
      });
      onSaved?.(invoiceNo.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update bill');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6 overflow-y-auto">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl p-5 sm:p-6 space-y-4 my-6 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Edit {invoice.voucherType === 'purchase' ? 'Purchase Bill' : invoice.voucherType === 'credit_note' ? 'Credit Note' : 'Sales Bill'} ·{' '}
              <span className="font-mono text-teal-800">{invoice.invoiceNo}</span>
            </h3>
            <p className="text-xs text-slate-500">
              Changes automatically reconcile inventory stock, party pending due, and settlement entries.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Close edit bill modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bill / Voucher Type</label>
            <select
              value={voucherType}
              onChange={(e) => setVoucherType(e.target.value as Invoice['voucherType'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="sales">Sales Invoice</option>
              <option value="purchase">Purchase Bill</option>
              <option value="credit_note">Credit Note / Return</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bill / Invoice No. *</label>
            <input
              type="text"
              required
              maxLength={48}
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Customer / Seller</label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="walkin">Walk-in Cash Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.ledgerType})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">GST Supply Type</label>
            <select
              value={supplyType}
              onChange={(e) => setSupplyType(e.target.value as Invoice['supplyType'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="intra_state">Intra-State (CGST + SGST)</option>
              <option value="inter_state">Inter-State (IGST)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
            <select
              value={paymentMode}
              onChange={(e) => {
                const mode = e.target.value as Invoice['paymentMode'];
                setPaymentMode(mode);
                if (mode === 'credit') setPaymentStatus('unpaid');
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="upi">UPI / QR</option>
              <option value="cash">Cash</option>
              <option value="card">Card / Bank</option>
              <option value="credit" disabled={customerId === 'walkin'}>
                Party Credit (Udhar)
              </option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Settlement Status</label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as Invoice['paymentStatus'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid / Pending Due</option>
              <option value="partial">Partial</option>
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reference / Rx No.</label>
            <input
              type="text"
              maxLength={120}
              value={prescriptionRef}
              onChange={(e) => setPrescriptionRef(e.target.value)}
              placeholder="Optional reference..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bill Notes / Remarks</label>
            <input
              type="text"
              maxLength={240}
              value={alterationNotes}
              onChange={(e) => setAlterationNotes(e.target.value)}
              placeholder="Optional delivery or alteration notes..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {/* Add Product Line Control */}
        {products.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
            <span className="font-semibold text-slate-700">Add Item to Bill:</span>
            <select
              value={addProductId}
              onChange={(e) => setAddProductId(e.target.value)}
              className="flex-1 min-w-[200px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) · Stock: {p.stockQty} {p.unit} ·{' '}
                  {formatCurrency(voucherType === 'purchase' ? p.purchasePrice : p.sellingPrice, store.currency)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddLine}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Line
            </button>
          </div>
        )}

        {/* Line Items Editor Table */}
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-3 py-2.5">Item</th>
                <th className="text-right font-semibold px-2 py-2.5">Qty</th>
                <th className="text-right font-semibold px-2 py-2.5">Rate</th>
                <th className="text-right font-semibold px-2 py-2.5">Disc%</th>
                <th className="text-right font-semibold px-2 py-2.5">GST%</th>
                <th className="text-right font-semibold px-3 py-2.5">Line Total</th>
                <th className="px-2 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {computedLines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No items remaining. Add a product above before saving.
                  </td>
                </tr>
              ) : (
                computedLines.map((line, idx) => (
                  <tr key={`${line.productId}_${idx}`} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{line.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {line.sku} {line.unit ? `· ${line.unit}` : ''}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        value={lines[idx].qty}
                        onChange={(e) => {
                          const val = Math.max(0.01, Number(e.target.value) || 0.01);
                          setLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, qty: val } : r))
                          );
                        }}
                        className="w-20 text-right font-mono tabular-nums px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={lines[idx].unitPrice}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, unitPrice: val } : r))
                          );
                        }}
                        className="w-24 text-right font-mono tabular-nums px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        value={lines[idx].discountPct}
                        onChange={(e) => {
                          const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                          setLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, discountPct: val } : r))
                          );
                        }}
                        className="w-16 text-right font-mono tabular-nums px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <select
                        value={lines[idx].gstRate}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setLines((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, gstRate: val } : r))
                          );
                        }}
                        className="font-mono px-1.5 py-1 border border-slate-200 rounded bg-white"
                      >
                        {[0, 5, 12, 18, 28].map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatCurrency(line.lineTotal, store.currency)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600"
                        title="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Totals & Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="text-xs text-slate-600 space-y-0.5">
            <div>
              Taxable:{' '}
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {formatCurrency(totals.subtotal, store.currency)}
              </span>{' '}
              · Tax:{' '}
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {formatCurrency(totals.cgstTotal + totals.sgstTotal + totals.igstTotal, store.currency)}
              </span>
            </div>
            <div>
              Previous Total:{' '}
              <span className="font-mono line-through text-slate-400">
                {formatCurrency(invoice.grandTotal, store.currency)}
              </span>{' '}
              → Updated:{' '}
              <strong className="font-mono text-sm text-teal-800 tabular-nums">
                {formatCurrency(totals.grandTotal, store.currency)}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || computedLines.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Updating Bill...' : 'Save Bill Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

interface BillDeleteConfirmModalProps {
  store: StoreProfile;
  role: UserRole;
  invoice: Invoice;
  products: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  onClose: () => void;
  onDeleted?: (invoiceNo: string) => void;
}

export const BillDeleteConfirmModal: React.FC<BillDeleteConfirmModalProps> = ({
  store,
  role,
  invoice,
  products,
  customers,
  ledgerEntries,
  onClose,
  onDeleted,
}) => {
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConfirm = async () => {
    setDeleting(true);
    setErrorMsg(null);
    try {
      await deleteInvoiceAtomic({
        storeId: store.storeId,
        invoice,
        catalogProducts: products,
        customers,
        ledgerEntries,
        actorRole: role,
      });
      onDeleted?.(invoice.invoiceNo);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete bill');
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">Delete Bill &amp; Reverse Impact?</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
          <p>
            You are about to permanently delete{' '}
            <strong className="uppercase">{invoice.voucherType.replace('_', ' ')}</strong>{' '}
            <strong className="font-mono text-slate-900">{invoice.invoiceNo}</strong> for{' '}
            <strong>{invoice.customerName}</strong> (
            <strong className="font-mono tabular-nums text-slate-900">
              {formatCurrency(invoice.grandTotal, store.currency)}
            </strong>
            ).
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-[11px]">
            <div>
              • Stock for {invoice.items.length} line item(s) will be automatically{' '}
              {invoice.voucherType === 'sales' ? 'added back to' : 'deducted from'} inventory.
            </div>
            <div>
              • Any unpaid pending due or auto-settlement ledger voucher for this bill will be reversed.
            </div>
            <div>• Deletion will be recorded in the Security Audit Log.</div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleConfirm()}
            className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
          >
            {deleting ? 'Deleting...' : 'Delete Bill'}
          </button>
        </div>
      </div>
    </div>
  );
};
