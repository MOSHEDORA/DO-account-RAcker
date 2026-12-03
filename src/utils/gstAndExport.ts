import type { Customer, Invoice, LedgerEntry, Product, StoreProfile } from '../types';

export interface HsnSummaryRow {
  hsnCode: string;
  description: string;
  uqc: string;
  totalQty: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  gstRate: number;
}

export interface GstReportSummary {
  outwardB2BCount: number;
  outwardB2BTaxable: number;
  outwardB2BTax: number;
  outwardB2CCount: number;
  outwardB2CTaxable: number;
  outwardB2CTax: number;
  inwardPurchaseTaxable: number;
  inwardInputTaxCredit: number;
  totalCgstOutput: number;
  totalSgstOutput: number;
  totalIgstOutput: number;
  netPayableTax: number;
  hsnRows: HsnSummaryRow[];
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'AED' ? 'AED ' : '₹';
  return `${symbol}${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function toDateObj(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    const d = (val as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function matchesDateRange(val: unknown, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  const d = toDateObj(val);
  if (!d) return false;
  const ts = d.getTime();
  if (fromDate) {
    const fromTs = new Date(`${fromDate}T00:00:00`).getTime();
    if (!Number.isNaN(fromTs) && ts < fromTs) return false;
  }
  if (toDate) {
    const toTs = new Date(`${toDate}T23:59:59.999`).getTime();
    if (!Number.isNaN(toTs) && ts > toTs) return false;
  }
  return true;
}

export function formatFirestoreDate(val: unknown): string {
  if (!val) return 'Just now';
  const d = toDateObj(val);
  if (d) return d.toLocaleString();
  if (typeof val === 'string') return val;
  return 'Synced';
}

export function computeGstReport(invoices: Invoice[]): GstReportSummary {
  let outwardB2BCount = 0;
  let outwardB2BTaxable = 0;
  let outwardB2BTax = 0;
  let outwardB2CCount = 0;
  let outwardB2CTaxable = 0;
  let outwardB2CTax = 0;
  let inwardPurchaseTaxable = 0;
  let inwardInputTaxCredit = 0;
  let totalCgstOutput = 0;
  let totalSgstOutput = 0;
  let totalIgstOutput = 0;

  const hsnMap = new Map<string, HsnSummaryRow>();

  for (const inv of invoices) {
    const tax = inv.cgstTotal + inv.sgstTotal + inv.igstTotal;
    if (inv.voucherType === 'sales') {
      if (inv.customerGstin && inv.customerGstin.trim().length >= 10) {
        outwardB2BCount += 1;
        outwardB2BTaxable += inv.subtotal;
        outwardB2BTax += tax;
      } else {
        outwardB2CCount += 1;
        outwardB2CTaxable += inv.subtotal;
        outwardB2CTax += tax;
      }
      totalCgstOutput += inv.cgstTotal;
      totalSgstOutput += inv.sgstTotal;
      totalIgstOutput += inv.igstTotal;

      for (const item of inv.items) {
        const key = `${item.hsnCode || 'UNSPECIFIED'}::${item.gstRate}`;
        const existing = hsnMap.get(key) ?? {
          hsnCode: item.hsnCode || 'N/A',
          description: item.category || item.name,
          uqc: item.unit.toUpperCase(),
          totalQty: 0,
          taxableValue: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          gstRate: item.gstRate,
        };
        existing.totalQty += item.qty;
        existing.taxableValue += item.taxableAmount;
        existing.cgstAmount += item.cgstAmount;
        existing.sgstAmount += item.sgstAmount;
        existing.igstAmount += item.igstAmount;
        existing.totalTax += item.cgstAmount + item.sgstAmount + item.igstAmount;
        hsnMap.set(key, existing);
      }
    } else if (inv.voucherType === 'purchase') {
      inwardPurchaseTaxable += inv.subtotal;
      inwardInputTaxCredit += tax;
    } else if (inv.voucherType === 'credit_note') {
      totalCgstOutput -= inv.cgstTotal;
      totalSgstOutput -= inv.sgstTotal;
      totalIgstOutput -= inv.igstTotal;
    }
  }

  const totalOutput = totalCgstOutput + totalSgstOutput + totalIgstOutput;
  const netPayableTax = Math.max(0, totalOutput - inwardInputTaxCredit);

  return {
    outwardB2BCount,
    outwardB2BTaxable,
    outwardB2BTax,
    outwardB2CCount,
    outwardB2CTaxable,
    outwardB2CTax,
    inwardPurchaseTaxable,
    inwardInputTaxCredit,
    totalCgstOutput,
    totalSgstOutput,
    totalIgstOutput,
    netPayableTax,
    hsnRows: Array.from(hsnMap.values()).sort((a, b) => b.taxableValue - a.taxableValue),
  };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportGstr1Csv(store: StoreProfile, invoices: Invoice[]) {
  const headers = [
    'Supplier_GSTIN',
    'Invoice_Number',
    'Voucher_Type',
    'Customer_Name',
    'Receiver_GSTIN',
    'Supply_Type',
    'Taxable_Value',
    'CGST_Amount',
    'SGST_Amount',
    'IGST_Amount',
    'Invoice_Value',
    'Payment_Status',
  ];
  const rows = invoices
    .filter((i) => i.voucherType === 'sales' || i.voucherType === 'credit_note')
    .map((inv) => [
      store.gstin || 'UNREGISTERED',
      inv.invoiceNo,
      inv.voucherType.toUpperCase(),
      inv.customerName,
      inv.customerGstin || 'URP',
      inv.supplyType === 'inter_state' ? 'Inter-State' : 'Intra-State',
      inv.subtotal.toFixed(2),
      inv.cgstTotal.toFixed(2),
      inv.sgstTotal.toFixed(2),
      inv.igstTotal.toFixed(2),
      inv.grandTotal.toFixed(2),
      inv.paymentStatus.toUpperCase(),
    ]);

  const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  downloadTextFile(`${store.name.replace(/\s+/g, '_')}_GSTR1.csv`, csv);
}

export function exportTallyXml(store: StoreProfile, invoices: Invoice[], ledgerEntries: LedgerEntry[]) {
  const escapeXml = (s: string) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const voucherXml = invoices
    .map(
      (inv) => `
    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="${inv.voucherType === 'purchase' ? 'Purchase' : 'Sales'}" ACTION="Create">
        <VOUCHERNUMBER>${escapeXml(inv.invoiceNo)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${escapeXml(inv.customerName)}</PARTYLEDGERNAME>
        <EFFECTIVEDATE>${new Date().toISOString().slice(0, 10).replace(/-/g, '')}</EFFECTIVEDATE>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXml(inv.customerName)}</LEDGERNAME>
          <AMOUNT>${inv.grandTotal.toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`
    )
    .join('');

  const daybookXml = ledgerEntries
    .map(
      (le) => `
    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="${escapeXml(le.entryType.toUpperCase())}" ACTION="Create">
        <VOUCHERNUMBER>${escapeXml(le.voucherNo)}</VOUCHERNUMBER>
        <NARRATION>${escapeXml(le.narration)}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${escapeXml(le.accountHead)}</LEDGERNAME>
          <AMOUNT>${le.amount.toFixed(2)}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`
    )
    .join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${escapeXml(store.name)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>${voucherXml}${daybookXml}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;

  downloadTextFile(`${store.name.replace(/\s+/g, '_')}_TallyExport.xml`, xml, 'application/xml;charset=utf-8;');
}

export function exportFullBackupJson(data: {
  store: StoreProfile;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
}) {
  const payload = {
    app: 'DO-account-RAcker',
    exportedAt: new Date().toISOString(),
    schemaVersion: '1.0',
    ...data,
  };
  downloadTextFile(
    `${data.store.name.replace(/\s+/g, '_')}_CloudBackup_${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}
