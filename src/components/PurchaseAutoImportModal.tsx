import React, { useMemo, useRef, useState } from 'react';
import { FileUp, PackagePlus, Sparkles, Upload, X } from 'lucide-react';
import { VERTICAL_CONFIGS } from '../config/verticals';
import { createProductDraftId } from '../services/firestoreService';
import type { Product, StoreProfile } from '../types';
import { formatCurrency } from '../utils/gstAndExport';

export interface ParsedAutoImportExisting {
  product: Product;
  qty: number;
  unitPrice: number;
  gstRate: number;
}

export interface ParsedAutoImportNew {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  unit: string;
  qty: number;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstRate: number;
  hsnCode: string;
  minStockLevel: number;
  batchNo: string;
  expiryDate: string;
  brandOrSalt: string;
  variantSpec: string;
}

interface ParsedPreviewRow {
  lineNumber: number;
  kind: 'existing' | 'new';
  matchedProduct?: Product;
  name: string;
  sku: string;
  barcode: string;
  unit: string;
  qty: number;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  hsnCode: string;
}

interface PurchaseAutoImportModalProps {
  store: StoreProfile;
  products: Product[];
  canManageProducts: boolean;
  onClose: () => void;
  onApply: (result: {
    existingItems: ParsedAutoImportExisting[];
    newItems: ParsedAutoImportNew[];
  }) => void;
}

function splitCsvLine(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  if (line.includes('|')) {
    return line.split('|').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result.map((c) => c.replace(/^"|"$/g, '').trim());
}

export const PurchaseAutoImportModal: React.FC<PurchaseAutoImportModalProps> = ({
  store,
  products,
  canManageProducts,
  onClose,
  onApply,
}) => {
  const vertical = VERTICAL_CONFIGS[store.businessType];
  const defaultGst = store.businessType === 'vegetable_market' ? 0 : 12;
  const [rawText, setRawText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedRows = useMemo<ParsedPreviewRow[]>(() => {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const out: ParsedPreviewRow[] = [];
    const skuPrefix = store.businessType.slice(0, 3).toUpperCase();

    lines.forEach((line, idx) => {
      const cols = splitCsvLine(line);
      const first = (cols[0] ?? '').trim();
      if (!first) return;

      // Skip common CSV header row
      const firstLower = first.toLowerCase();
      const secondNum = cols[1] !== undefined ? Number(cols[1]) : NaN;
      if (
        idx === 0 &&
        (firstLower === 'name' ||
          firstLower === 'item' ||
          firstLower === 'item name' ||
          firstLower === 'product' ||
          firstLower === 'sku') &&
        Number.isNaN(secondNum)
      ) {
        return;
      }

      const qtyParsed = Number(cols[1]);
      const qty = Number.isFinite(qtyParsed) && qtyParsed > 0 ? Number(qtyParsed.toFixed(3)) : 1;

      const rateParsed = cols[2] !== undefined && cols[2] !== '' ? Number(cols[2]) : NaN;
      const sellParsed = cols[3] !== undefined && cols[3] !== '' ? Number(cols[3]) : NaN;
      const gstParsed = cols[4] !== undefined && cols[4] !== '' ? Number(cols[4]) : NaN;
      const codeCol = (cols[5] ?? '').trim();
      const hsnCol = (cols[6] ?? '').trim();
      const unitCol = (cols[7] ?? '').trim();

      const firstLowerNorm = first.toLowerCase();
      const codeLowerNorm = codeCol.toLowerCase();

      const matched = products.find((p) => {
        if (codeLowerNorm && (p.sku.toLowerCase() === codeLowerNorm || p.barcode.toLowerCase() === codeLowerNorm)) {
          return true;
        }
        return (
          p.sku.toLowerCase() === firstLowerNorm ||
          p.barcode.toLowerCase() === firstLowerNorm ||
          p.name.toLowerCase() === firstLowerNorm
        );
      });

      if (matched) {
        out.push({
          lineNumber: idx + 1,
          kind: 'existing',
          matchedProduct: matched,
          name: matched.name,
          sku: matched.sku,
          barcode: matched.barcode,
          unit: matched.unit,
          qty,
          purchasePrice:
            Number.isFinite(rateParsed) && rateParsed >= 0 ? rateParsed : matched.purchasePrice,
          sellingPrice:
            Number.isFinite(sellParsed) && sellParsed >= 0 ? sellParsed : matched.sellingPrice,
          gstRate:
            Number.isFinite(gstParsed) && gstParsed >= 0 && gstParsed <= 28
              ? gstParsed
              : matched.gstRate,
          hsnCode: hsnCol || matched.hsnCode,
        });
      } else {
        const looksLikeBarcode = /^\d{6,14}$/.test(first);
        const purchasePrice = Number.isFinite(rateParsed) && rateParsed >= 0 ? rateParsed : 0;
        const sellingPrice =
          Number.isFinite(sellParsed) && sellParsed >= 0
            ? sellParsed
            : purchasePrice;
        const gstRate =
          Number.isFinite(gstParsed) && gstParsed >= 0 && gstParsed <= 28
            ? gstParsed
            : defaultGst;

        out.push({
          lineNumber: idx + 1,
          kind: 'new',
          name: looksLikeBarcode ? `Item ${first.slice(-6)}` : first,
          sku:
            codeCol ||
            (looksLikeBarcode
              ? `SKU-${first.slice(-6)}`
              : `${skuPrefix}-${String(1000 + idx + Math.floor(Math.random() * 900)).slice(0, 4)}`),
          barcode: looksLikeBarcode ? first : /^\d{6,14}$/.test(codeCol) ? codeCol : '',
          unit: unitCol || vertical.units[0],
          qty,
          purchasePrice,
          sellingPrice,
          gstRate,
          hsnCode: hsnCol,
        });
      }
    });

    return out;
  }, [rawText, products, store.businessType, defaultGst, vertical.units]);

  const existingCount = parsedRows.filter((r) => r.kind === 'existing').length;
  const newCount = parsedRows.filter((r) => r.kind === 'new').length;
  const blockedNewCount = canManageProducts ? 0 : newCount;
  const importableCount = existingCount + (canManageProducts ? newCount : 0);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    if (file.size > 1024 * 1024) {
      setFileError('File exceeds 1 MB limit.');
      return;
    }
    try {
      const text = await file.text();
      setRawText(text);
    } catch {
      setFileError('Unable to read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (importableCount === 0) return;

    const existingItems: ParsedAutoImportExisting[] = [];
    const newItems: ParsedAutoImportNew[] = [];

    for (const row of parsedRows) {
      if (row.kind === 'existing' && row.matchedProduct) {
        existingItems.push({
          product: row.matchedProduct,
          qty: row.qty,
          unitPrice: row.purchasePrice,
          gstRate: row.gstRate,
        });
      } else if (row.kind === 'new' && canManageProducts) {
        const pid = createProductDraftId();
        newItems.push({
          id: pid,
          name: row.name,
          sku: row.sku,
          barcode: row.barcode,
          category: vertical.categories[0],
          unit: row.unit,
          qty: row.qty,
          purchasePrice: row.purchasePrice,
          sellingPrice: row.sellingPrice,
          mrp: row.sellingPrice,
          gstRate: row.gstRate,
          hsnCode: row.hsnCode,
          minStockLevel: 10,
          batchNo: '',
          expiryDate: '',
          brandOrSalt: '',
          variantSpec: '',
        });
      }
    }

    onApply({ existingItems, newItems });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl overflow-hidden shadow-xl my-4 flex flex-col max-h-[90vh]">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Auto-Add Purchase Bill Items (CSV / Bulk Paste)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload a supplier CSV or paste item rows—existing SKUs are matched automatically for restock and missing items are auto-prepared as new stock SKUs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60"
            aria-label="Close auto import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto text-xs">
          {fileError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {fileError}
            </div>
          )}

          {blockedNewCount > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800">
              {blockedNewCount} unmatched item(s) require &ldquo;Create &amp; Edit Products&rdquo; permission to auto-create new SKUs and will be skipped.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-slate-600">
              Columns:{' '}
              <span className="font-mono text-slate-800">
                Item Name or SKU, Qty, Purchase Rate, Selling Price, GST%, SKU/Barcode, HSN, Unit
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload CSV / TXT
              </button>
            </div>
          </div>

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={'Paste one item per line (comma, tab, or pipe separated):\nName, Qty, Purchase Rate, Selling Price, GST%, SKU, HSN, Unit'}
            className="w-full px-3 py-2.5 font-mono text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />

          {/* Parsed Live Preview */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">
                Parsed Preview ({parsedRows.length} line{parsedRows.length === 1 ? '' : 's'})
              </span>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="text-indigo-700 font-semibold">{existingCount} Existing Match</span>
                <span className="text-teal-700 font-semibold">{newCount} New Auto-Create</span>
              </div>
            </div>

            {parsedRows.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-500 flex flex-col items-center gap-1.5">
                <FileUp className="w-5 h-5 text-slate-400" />
                <span>Upload a supplier CSV file or paste item lines above to preview automatic matching.</span>
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Action</th>
                      <th className="text-left px-3 py-2 font-semibold">Item &amp; SKU</th>
                      <th className="text-right px-3 py-2 font-semibold">Qty</th>
                      <th className="text-right px-3 py-2 font-semibold">Buy Rate</th>
                      <th className="text-right px-3 py-2 font-semibold">Sell Price</th>
                      <th className="text-right px-3 py-2 font-semibold">GST%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((row) => (
                      <tr key={row.lineNumber} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                              row.kind === 'existing'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : canManageProducts
                                ? 'bg-teal-50 text-teal-800 border-teal-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {row.kind === 'existing'
                              ? 'Restock Existing'
                              : canManageProducts
                              ? 'Auto-Create SKU'
                              : 'Skipped'}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{row.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {row.sku}
                            {row.hsnCode ? ` · HSN ${row.hsnCode}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {row.qty} {row.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatCurrency(row.purchasePrice, store.currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {formatCurrency(row.sellingPrice, store.currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {row.gstRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Ready to add <strong className="font-mono text-slate-900">{importableCount}</strong> item(s) to this purchase bill.
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importableCount === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
            >
              {newCount > 0 ? <PackagePlus className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
              Auto-Add {importableCount} Item{importableCount === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
