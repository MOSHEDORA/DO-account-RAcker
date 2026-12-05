import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { Customer, Invoice, LedgerEntry, StoreProfile } from '../types';
import { formatCurrency, formatEventDate, formatFirestoreDate } from '../utils/gstAndExport';

export interface PartyTimelineRow {
  id: string;
  source: 'invoice' | 'ledger';
  dateVal: unknown;
  timestampMs: number;
  docNo: string;
  categoryLabel: string;
  recordKind: 'sales' | 'purchase' | 'credit_note' | 'cash_in' | 'cash_out' | 'other';
  debitAmount: number;
  creditAmount: number;
  runningBalance: number;
  paymentMode: string;
  statusLabel: string;
  isPendingDue: boolean;
  detailsText: string;
  invoice?: Invoice;
  ledgerEntry?: LedgerEntry;
}

export type PrintTarget =
  | { kind: 'invoice'; invoice: Invoice; customer?: Customer | null }
  | { kind: 'voucher'; entry: LedgerEntry; customer?: Customer | null }
  | {
      kind: 'statement';
      customer: Customer;
      dateFrom: string;
      dateTo: string;
      recordFilterLabel: string;
      summary: {
        totalSales: number;
        totalPurchases: number;
        totalCreditNotes: number;
        cashIn: number;
        cashOut: number;
        pendingDue: number;
        filteredCount: number;
      };
      rows: PartyTimelineRow[];
    };

interface ReceiptPrintModalProps {
  store: StoreProfile;
  target: PrintTarget;
  onClose: () => void;
}

export const ReceiptPrintModal: React.FC<ReceiptPrintModalProps> = ({ store, target, onClose }) => {
  const [paperFormat, setPaperFormat] = useState<'a4' | 'thermal'>(
    target.kind === 'statement' ? 'a4' : 'a4'
  );

  useEffect(() => {
    document.body.classList.add('printing-modal');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('printing-modal');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const formatBalanceText = (val: number) => {
    if (Math.abs(val) < 0.005) return `${formatCurrency(0, store.currency)} (Settled)`;
    return `${formatCurrency(Math.abs(val), store.currency)} ${val > 0 ? 'Dr (Receivable)' : 'Cr (Payable)'}`;
  };

  const isStockAdjustmentVoucher =
    target.kind === 'voucher' &&
    (target.entry.accountHead.toLowerCase().includes('stock adjustment') ||
      target.entry.accountHead.toLowerCase().includes('inventory adjustment') ||
      target.entry.entryType === 'wastage');

  return (
    <div className="print-modal-container fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-6 overflow-y-auto">
      <div
        className={`print-modal-card bg-white border border-slate-200 rounded-xl w-full shadow-2xl max-h-[92vh] overflow-y-auto ${
          target.kind === 'statement'
            ? 'max-w-5xl'
            : paperFormat === 'thermal'
            ? 'max-w-sm'
            : 'max-w-3xl'
        }`}
      >
        {/* Non-printable Toolbar */}
        <div className="no-print sticky top-0 z-10 bg-slate-50 border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-800">
              {target.kind === 'invoice'
                ? `Invoice Receipt · ${target.invoice.invoiceNo}`
                : target.kind === 'voucher'
                ? `${isStockAdjustmentVoucher ? 'Stock Adjustment Invoice' : 'Cash / Payment Receipt'} · ${target.entry.voucherNo}`
                : `Account Statement · ${target.customer.name}`}
            </span>
            {target.kind !== 'statement' && (
              <div className="flex items-center p-0.5 bg-slate-200/80 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setPaperFormat('a4')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    paperFormat === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  A4 Tax Receipt
                </button>
                <button
                  type="button"
                  onClick={() => setPaperFormat('thermal')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    paperFormat === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  80mm Thermal
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg bg-white"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Body */}
        <div className={paperFormat === 'thermal' && target.kind !== 'statement' ? 'p-4 font-mono text-xs text-slate-900' : 'p-6 sm:p-8 text-slate-900 text-xs'}>
          {/* 1. INVOICE / BILL RECEIPT */}
          {target.kind === 'invoice' && (
            <div className="space-y-4">
              {paperFormat === 'thermal' ? (
                <div className="space-y-2.5">
                  <div className="text-center border-b border-dashed border-slate-400 pb-2">
                    <div className="font-bold text-sm uppercase">{store.name}</div>
                    {store.address && <div className="text-[11px]">{store.address}</div>}
                    <div className="text-[11px]">
                      {store.phone ? `Ph: ${store.phone}` : ''} {store.gstin ? `· GSTIN: ${store.gstin}` : ''}
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>
                      {target.invoice.voucherType === 'purchase'
                        ? 'PURCHASE BILL'
                        : target.invoice.voucherType === 'credit_note'
                        ? 'CREDIT NOTE'
                        : 'SALES RECEIPT'}
                    </span>
                    <span className="font-bold">{target.invoice.invoiceNo}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Date: {formatEventDate(target.invoice.billDate, target.invoice.createdAt)}</span>
                    <span className="uppercase">{target.invoice.paymentMode}</span>
                  </div>
                  <div className="text-[11px] border-b border-dashed border-slate-400 pb-2">
                    <div>Party: {target.invoice.customerName}</div>
                    {target.customer?.phone && <div>Phone: {target.customer.phone}</div>}
                    {target.invoice.customerGstin && <div>GSTIN: {target.invoice.customerGstin}</div>}
                    <div>Status: {target.invoice.paymentStatus.toUpperCase()}</div>
                  </div>
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="border-b border-dashed border-slate-400">
                        <th className="text-left py-1">Item</th>
                        <th className="text-right py-1">Qty</th>
                        <th className="text-right py-1">Rate</th>
                        <th className="text-right py-1">Amt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {target.invoice.items.map((item, idx) => (
                        <tr key={`${item.productId}_${idx}`}>
                          <td className="py-1 pr-1">{item.name}</td>
                          <td className="text-right tabular-nums py-1">{item.qty}</td>
                          <td className="text-right tabular-nums py-1">{item.unitPrice.toFixed(2)}</td>
                          <td className="text-right tabular-nums py-1">{item.lineTotal.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="border-t border-dashed border-slate-400 pt-2 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span>Taxable Subtotal</span>
                      <span className="tabular-nums">{formatCurrency(target.invoice.subtotal, store.currency)}</span>
                    </div>
                    {target.invoice.supplyType === 'intra_state' ? (
                      <>
                        <div className="flex justify-between">
                          <span>CGST</span>
                          <span className="tabular-nums">{formatCurrency(target.invoice.cgstTotal, store.currency)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SGST</span>
                          <span className="tabular-nums">{formatCurrency(target.invoice.sgstTotal, store.currency)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span>IGST</span>
                        <span className="tabular-nums">{formatCurrency(target.invoice.igstTotal, store.currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-sm border-t border-slate-400 pt-1">
                      <span>GRAND TOTAL</span>
                      <span className="tabular-nums">{formatCurrency(target.invoice.grandTotal, store.currency)}</span>
                    </div>
                  </div>
                  {target.customer && (
                    <div className="border-t border-dashed border-slate-400 pt-2 flex justify-between text-[11px]">
                      <span>Party Pending Due:</span>
                      <span className="font-bold tabular-nums">{formatBalanceText(target.customer.outstandingBalance)}</span>
                    </div>
                  )}
                  <div className="text-center text-[10px] text-slate-600 pt-2 border-t border-dashed border-slate-400">
                    Thank you for your business!
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* A4 Invoice Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
                    <div>
                      <h2 className="text-xl font-bold font-display text-slate-900">{store.name}</h2>
                      {store.address && <div className="text-slate-600 mt-0.5">{store.address}</div>}
                      <div className="text-slate-600 font-mono mt-0.5">
                        {store.phone ? `Phone: ${store.phone}` : ''}{store.phone && store.gstin ? ' · ' : ''}
                        {store.gstin ? `GSTIN: ${store.gstin}` : 'Unregistered'} · State: {store.stateCode}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold uppercase tracking-wide text-teal-800">
                        {target.invoice.voucherType === 'purchase'
                          ? 'Purchase Receipt / Bill'
                          : target.invoice.voucherType === 'credit_note'
                          ? 'Credit Note / Return'
                          : 'GST Tax Invoice / Receipt'}
                      </div>
                      <div className="font-mono font-bold text-base mt-1">{target.invoice.invoiceNo}</div>
                      <div className="text-slate-500 font-mono">{formatEventDate(target.invoice.billDate, target.invoice.createdAt)}</div>
                    </div>
                  </div>

                  {/* Party & Payment Meta */}
                  <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        {target.invoice.voucherType === 'purchase' ? 'Seller / Supplier Details' : 'Buyer / Customer Details'}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{target.invoice.customerName}</div>
                      {target.customer?.phone && <div className="font-mono text-slate-600">Phone: {target.customer.phone}</div>}
                      {target.customer?.address && <div className="text-slate-600">{target.customer.address}</div>}
                      <div className="font-mono text-slate-600">
                        GSTIN: {target.invoice.customerGstin || target.customer?.gstin || 'Unregistered / Consumer'}
                      </div>
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">Settlement &amp; Supply Info</div>
                      <div>
                        Payment Mode: <strong className="font-mono uppercase">{target.invoice.paymentMode}</strong>
                      </div>
                      <div>
                        Status:{' '}
                        <strong className={target.invoice.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'}>
                          {target.invoice.paymentStatus.toUpperCase()}
                        </strong>
                      </div>
                      <div>
                        Supply Type: <span>{target.invoice.supplyType === 'inter_state' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}</span>
                      </div>
                      {target.customer && (
                        <div>
                          Current Party Balance:{' '}
                          <strong className="font-mono tabular-nums">{formatBalanceText(target.customer.outstandingBalance)}</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  {(target.invoice.prescriptionRef || target.invoice.alterationNotes) && (
                    <div className="border border-slate-200 rounded-lg px-4 py-2.5 text-slate-700 bg-white">
                      {target.invoice.prescriptionRef && (
                        <div>
                          <strong>Prescription / Ref:</strong> {target.invoice.prescriptionRef}
                        </div>
                      )}
                      {target.invoice.alterationNotes && (
                        <div>
                          <strong>Notes / Remarks:</strong> {target.invoice.alterationNotes}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Items Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                        <tr>
                          <th className="text-left px-3 py-2 font-semibold">#</th>
                          <th className="text-left px-3 py-2 font-semibold">Item / SKU / Batch</th>
                          <th className="text-left px-3 py-2 font-semibold">HSN</th>
                          <th className="text-right px-3 py-2 font-semibold">Qty</th>
                          <th className="text-right px-3 py-2 font-semibold">Rate</th>
                          <th className="text-right px-3 py-2 font-semibold">Disc%</th>
                          <th className="text-right px-3 py-2 font-semibold">GST%</th>
                          <th className="text-right px-3 py-2 font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {target.invoice.items.map((item, idx) => (
                          <tr key={`${item.productId}_${idx}`}>
                            <td className="px-3 py-2 font-mono text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-900">{item.name}</div>
                              {(item.sku || item.batchNo) && (
                                <div className="text-[11px] font-mono text-slate-500">
                                  {item.sku}{item.batchNo ? ` · Batch ${item.batchNo}` : ''}{item.expiryDate ? ` · Exp ${item.expiryDate}` : ''}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">{item.hsnCode || '—'}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {item.qty} {item.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{formatCurrency(item.unitPrice, store.currency)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{item.discountPct}%</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{item.gstRate}%</td>
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                              {formatCurrency(item.lineTotal, store.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Totals & Signatory */}
                  <div className="flex flex-wrap items-end justify-between gap-6 pt-2">
                    <div className="text-[11px] text-slate-500 space-y-1">
                      <div>This is a computer-generated GST invoice / receipt via DO-account-RAcker.</div>
                      <div className="pt-8 text-slate-700 font-semibold">Customer / Receiver Signature</div>
                    </div>
                    <div className="w-full sm:w-72 border border-slate-200 rounded-lg p-4 space-y-1.5 bg-slate-50">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Taxable Subtotal</span>
                        <span className="font-mono tabular-nums">{formatCurrency(target.invoice.subtotal, store.currency)}</span>
                      </div>
                      {target.invoice.discountTotal > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>Discount</span>
                          <span className="font-mono tabular-nums">-{formatCurrency(target.invoice.discountTotal, store.currency)}</span>
                        </div>
                      )}
                      {target.invoice.supplyType === 'intra_state' ? (
                        <>
                          <div className="flex justify-between">
                            <span className="text-slate-600">CGST</span>
                            <span className="font-mono tabular-nums">{formatCurrency(target.invoice.cgstTotal, store.currency)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">SGST</span>
                            <span className="font-mono tabular-nums">{formatCurrency(target.invoice.sgstTotal, store.currency)}</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between">
                          <span className="text-slate-600">IGST</span>
                          <span className="font-mono tabular-nums">{formatCurrency(target.invoice.igstTotal, store.currency)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-2 mt-2">
                        <span>Grand Total</span>
                        <span className="font-mono tabular-nums">{formatCurrency(target.invoice.grandTotal, store.currency)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. CASH / BANK RECEIPT, PAYMENT VOUCHER, OR STOCK ADJUSTMENT INVOICE */}
          {target.kind === 'voucher' && (
            <div className="space-y-4">
              {paperFormat === 'thermal' ? (
                <div className="space-y-2.5">
                  <div className="text-center border-b border-dashed border-slate-400 pb-2">
                    <div className="font-bold text-sm uppercase">{store.name}</div>
                    {store.phone && <div className="text-[11px]">Ph: {store.phone}</div>}
                    <div className="text-[11px] font-bold mt-1">
                      {isStockAdjustmentVoucher
                        ? 'STOCK ADJUSTMENT INVOICE'
                        : target.entry.entryType === 'receipt'
                        ? 'CASH / BANK RECEIPT (MONEY IN)'
                        : target.entry.entryType === 'payment' || target.entry.entryType === 'expense'
                        ? 'PAYMENT VOUCHER (MONEY OUT)'
                        : `${target.entry.entryType.toUpperCase()} VOUCHER`}
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>{isStockAdjustmentVoucher ? 'Adj. Invoice #:' : 'Voucher #:'}</span>
                    <span className="font-bold">{target.entry.voucherNo}</span>
                  </div>
                  <div className="flex justify-between text-[11px]">
                    <span>Date:</span>
                    <span>{formatEventDate(target.entry.eventDate, target.entry.createdAt)}</span>
                  </div>
                  <div className="border-t border-dashed border-slate-400 pt-2 space-y-1 text-[11px]">
                    <div>
                      {isStockAdjustmentVoucher ? 'Item / SKU: ' : 'Party: '}
                      {target.entry.partyName}
                    </div>
                    {target.customer?.phone && <div>Phone: {target.customer.phone}</div>}
                    <div>Account: {target.entry.accountHead}</div>
                    {!isStockAdjustmentVoucher && <div>Mode: {target.entry.paymentMode.toUpperCase()}</div>}
                    {target.entry.narration && (
                      <div>{isStockAdjustmentVoucher ? 'Details: ' : 'Note: '}{target.entry.narration}</div>
                    )}
                  </div>
                  <div className="border-y border-dashed border-slate-400 py-2 flex justify-between font-bold text-sm">
                    <span>
                      {isStockAdjustmentVoucher
                        ? 'COST IMPACT'
                        : target.entry.entryType === 'receipt'
                        ? 'RECEIVED AMOUNT'
                        : 'PAID AMOUNT'}
                    </span>
                    <span className="tabular-nums">{formatCurrency(target.entry.amount, store.currency)}</span>
                  </div>
                  {!isStockAdjustmentVoucher && target.customer && (
                    <div className="flex justify-between text-[11px]">
                      <span>Current Pending Due:</span>
                      <span className="font-bold tabular-nums">{formatBalanceText(target.customer.outstandingBalance)}</span>
                    </div>
                  )}
                  <div className="pt-4 flex justify-between text-[10px]">
                    <span>{isStockAdjustmentVoucher ? 'Checked By' : 'Receiver Sign'}</span>
                    <span>Authorised Sign</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-5 border border-slate-300 rounded-lg p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
                    <div>
                      <h2 className="text-xl font-bold font-display text-slate-900">{store.name}</h2>
                      {store.address && <div className="text-slate-600 mt-0.5">{store.address}</div>}
                      <div className="text-slate-600 font-mono mt-0.5">
                        {store.phone ? `Phone: ${store.phone}` : ''}{store.phone && store.gstin ? ' · ' : ''}
                        {store.gstin ? `GSTIN: ${store.gstin}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold uppercase tracking-wide text-teal-800">
                        {isStockAdjustmentVoucher
                          ? 'Stock Adjustment Invoice / Voucher'
                          : target.entry.entryType === 'receipt'
                          ? 'Cash / Bank Receipt (Money Received)'
                          : target.entry.entryType === 'payment' || target.entry.entryType === 'expense'
                          ? 'Payment Voucher (Money Paid Out)'
                          : `${target.entry.entryType} Voucher`}
                      </div>
                      <div className="font-mono font-bold text-base mt-1">{target.entry.voucherNo}</div>
                      <div className="text-slate-500 font-mono">{formatEventDate(target.entry.eventDate, target.entry.createdAt)}</div>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        {isStockAdjustmentVoucher
                          ? 'Item / SKU Adjusted'
                          : target.entry.entryType === 'receipt'
                          ? 'Received From'
                          : 'Paid To / Party'}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{target.entry.partyName}</div>
                      {target.customer?.phone && <div className="font-mono text-slate-600">Phone: {target.customer.phone}</div>}
                      {target.customer?.gstin && <div className="font-mono text-slate-600">GSTIN: {target.customer.gstin}</div>}
                      {target.customer?.address && <div className="text-slate-600">{target.customer.address}</div>}
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        {isStockAdjustmentVoucher ? 'Adjustment Reference' : 'Voucher Details'}
                      </div>
                      <div>
                        Account Head: <strong>{target.entry.accountHead}</strong>
                      </div>
                      <div>
                        {isStockAdjustmentVoucher ? 'Classification' : 'Payment Mode'}:{' '}
                        <strong className="font-mono uppercase">
                          {isStockAdjustmentVoucher
                            ? target.entry.entryType === 'wastage'
                              ? 'Wastage / Write-off'
                              : 'Inventory Audit'
                            : target.entry.paymentMode}
                        </strong>
                      </div>
                      {!isStockAdjustmentVoucher && target.customer && (
                        <div>
                          Current Pending Due:{' '}
                          <strong className="font-mono tabular-nums">{formatBalanceText(target.customer.outstandingBalance)}</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="max-w-lg">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        {isStockAdjustmentVoucher ? 'Adjustment Qty & Reason' : 'Narration / Purpose'}
                      </div>
                      <div className="text-sm text-slate-800 mt-1">
                        {target.entry.narration ||
                          (target.entry.entryType === 'receipt'
                            ? `Cash/Bank received from ${target.entry.partyName}`
                            : `Cash/Bank paid to ${target.entry.partyName}`)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        {isStockAdjustmentVoucher
                          ? 'Cost Impact'
                          : target.entry.entryType === 'receipt'
                          ? 'Amount Received'
                          : 'Amount Paid'}
                      </div>
                      <div
                        className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                          target.entry.entryType === 'receipt' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(target.entry.amount, store.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between pt-8 text-slate-700 font-semibold border-t border-slate-200">
                    <div>{isStockAdjustmentVoucher ? 'Stock Auditor / Checked By' : 'Party / Receiver Signature'}</div>
                    <div>For {store.name} (Authorised Signatory)</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. FULL CUSTOMER / PARTY STATEMENT & FILTERED HISTORY */}
          {target.kind === 'statement' && (
            <div className="space-y-5">
              {/* Store & Statement Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold font-display text-slate-900">{store.name}</h2>
                  {store.address && <div className="text-slate-600 mt-0.5">{store.address}</div>}
                  <div className="text-slate-600 font-mono mt-0.5">
                    {store.phone ? `Phone: ${store.phone}` : ''}{store.phone && store.gstin ? ' · ' : ''}
                    {store.gstin ? `GSTIN: ${store.gstin}` : 'Unregistered'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold uppercase tracking-wide text-teal-800">
                    Party Ledger &amp; Transaction Statement
                  </div>
                  <div className="text-slate-600 font-mono mt-1">
                    Period: {target.dateFrom || 'Beginning'} to {target.dateTo || 'Today'}
                  </div>
                  <div className="text-slate-600">Records: {target.recordFilterLabel}</div>
                </div>
              </div>

              {/* Full Customer Details */}
              <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Customer / Party Details</div>
                  <div className="text-base font-bold text-slate-900">{target.customer.name}</div>
                  <div className="text-slate-600 capitalize">
                    Type:{' '}
                    {target.customer.ledgerType === 'supplier'
                      ? 'Seller / Supplier'
                      : target.customer.ledgerType === 'customer'
                      ? 'Buyer / Customer'
                      : 'Buyer & Seller'}
                  </div>
                  <div className="font-mono text-slate-600">
                    Phone: {target.customer.phone || '—'} · Email: {target.customer.email || '—'}
                  </div>
                  <div className="font-mono text-slate-600">GSTIN: {target.customer.gstin || 'Unregistered'}</div>
                </div>
                <div className="space-y-1 sm:text-right">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Address &amp; Credit Terms</div>
                  <div className="text-slate-700">{target.customer.address || 'No address on file'}</div>
                  <div className="font-mono text-slate-600">
                    Credit Limit: {formatCurrency(target.customer.creditLimit, store.currency)}
                  </div>
                  {target.customer.notes && <div className="text-slate-500">Notes: {target.customer.notes}</div>}
                </div>
              </div>

              {/* Financial Breakdown Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Total Sales Billed</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                    {formatCurrency(target.summary.totalSales, store.currency)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Total Purchases</div>
                  <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                    {formatCurrency(target.summary.totalPurchases, store.currency)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Cash Came In (Receipts)</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                    {formatCurrency(target.summary.cashIn, store.currency)}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="text-[11px] text-slate-500">Cash Went Out (Payments)</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-red-700 mt-0.5">
                    {formatCurrency(target.summary.cashOut, store.currency)}
                  </div>
                </div>
                <div className="border border-slate-300 bg-slate-50 rounded-lg p-3 col-span-2 sm:col-span-1">
                  <div className="text-[11px] font-semibold text-slate-700">Current Pending Due</div>
                  <div
                    className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                      target.summary.pendingDue > 0
                        ? 'text-amber-700'
                        : target.summary.pendingDue < 0
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {formatBalanceText(target.summary.pendingDue)}
                  </div>
                </div>
              </div>

              {/* Chronological Statement Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Date</th>
                      <th className="text-left px-3 py-2 font-semibold">Receipt / Ref #</th>
                      <th className="text-left px-3 py-2 font-semibold">Type</th>
                      <th className="text-left px-3 py-2 font-semibold">Products / Narration &amp; Mode</th>
                      <th className="text-right px-3 py-2 font-semibold">Debit (+Dr)</th>
                      <th className="text-right px-3 py-2 font-semibold">Credit (-Cr)</th>
                      <th className="text-right px-3 py-2 font-semibold">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {target.rows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          No transactions matched the selected date range or record filter.
                        </td>
                      </tr>
                    ) : (
                      target.rows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {row.invoice
                              ? formatEventDate(row.invoice.billDate, row.invoice.createdAt)
                              : row.ledgerEntry
                              ? formatEventDate(row.ledgerEntry.eventDate, row.ledgerEntry.createdAt)
                              : formatFirestoreDate(row.dateVal)}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {row.docNo}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                            {row.categoryLabel}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            <div>{row.detailsText}</div>
                            <div className="text-[10px] font-mono uppercase text-slate-400">
                              {row.paymentMode} · {row.statusLabel}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {row.debitAmount > 0 ? formatCurrency(row.debitAmount, store.currency) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {row.creditAmount > 0 ? formatCurrency(row.creditAmount, store.currency) : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {formatCurrency(Math.abs(row.runningBalance), store.currency)}{' '}
                            <span className="text-[10px] text-slate-500">
                              {row.runningBalance > 0.005 ? 'Dr' : row.runningBalance < -0.005 ? 'Cr' : ''}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap justify-between gap-4 pt-6 border-t border-slate-200 text-[11px] text-slate-600">
                <div>Generated by DO-account-RAcker on {new Date().toLocaleString()} · Records listed: {target.rows.length}</div>
                <div className="font-semibold">For {store.name} (Authorised Signatory)</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
