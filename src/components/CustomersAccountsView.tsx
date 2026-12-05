import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  Download,
  Edit3,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { VERTICAL_THEMES, pickAvatarTile } from '../config/verticalThemes';
import { useTranslations } from '../i18n/translations';
import {
  addLedgerEntry,
  markInvoicePaid,
  removeCustomer,
  saveCustomer,
} from '../services/firestoreService';
import type {
  Customer,
  Invoice,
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
  formatFirestoreDate,
  getEffectiveDateObj,
  getTodayInputDate,
  matchesDateRange,
  toDateObj,
} from '../utils/gstAndExport';
import { getCustomerDependencies } from '../utils/referentialIntegrity';
import { BillDeleteConfirmModal, BillEditModal } from './BillEditModal';
import { ForeignKeyGuardModal } from './ForeignKeyGuardModal';
import {
  ReceiptPrintModal,
  type PartyTimelineRow,
  type PrintTarget,
} from './ReceiptPrintModal';
import {
  ExistingSuggestInput,
  SearchableSelect,
  type SearchableOption,
} from './SearchableSelect';

interface CustomersAccountsViewProps {
  mode: 'customers' | 'accounts';
  store: StoreProfile;
  role: UserRole;
  permissions: MemberPermissions;
  lang: LanguageCode;
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
}

type PartySortField = 'name' | 'outstandingBalance' | 'creditLimit' | 'updatedAt';
type InvoiceSortField = 'createdAt' | 'invoiceNo' | 'customerName' | 'grandTotal' | 'totalQty';
type DaybookSortField = 'createdAt' | 'voucherNo' | 'partyName' | 'amount';
type HistoryRecordFilter =
  | 'all'
  | 'sales'
  | 'purchase'
  | 'credit_note'
  | 'cash_in'
  | 'cash_out'
  | 'pending_dues';
type HistorySortOrder = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

const HISTORY_RECORD_LABELS: Record<HistoryRecordFilter, string> = {
  all: 'All Records (Sales, Purchases, Cash In & Out)',
  sales: 'Sales Receipts / Invoices',
  purchase: 'Purchase Bills',
  credit_note: 'Credit Notes / Returns',
  cash_in: 'Cash / Bank Came From Party (Receipts)',
  cash_out: 'Cash / Bank Went To Party (Payments)',
  pending_dues: 'Pending / Unpaid Dues Only',
};

export const CustomersAccountsView: React.FC<CustomersAccountsViewProps> = ({
  mode,
  store,
  role,
  permissions,
  lang,
  products,
  customers,
  invoices,
  ledgerEntries,
}) => {
  const t = useTranslations(lang);
  const theme = VERTICAL_THEMES[store.businessType];
  const canManageParties = permissions.manageParties;
  const canManageAccounts = permissions.manageAccounts;
  const canEditBills = permissions.editBills;
  const canDeleteBills = permissions.deleteBills;

  // Selected Customer Detail & History View
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyRecordType, setHistoryRecordType] = useState<HistoryRecordFilter>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState<HistorySortOrder>('date_desc');

  // Print Modal State (works across Customer History, Customer Receipts, and Accounts)
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);

  // Customer / Seller Master Filters & Sort
  const [partyNameQuery, setPartyNameQuery] = useState('');
  const [partyNumQuery, setPartyNumQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'customer' | 'supplier' | 'both'>('all');
  const [balanceFilter, setBalanceFilter] = useState<
    'all' | 'receivable' | 'payable' | 'settled' | 'over_limit'
  >('all');
  const [partyDateFrom, setPartyDateFrom] = useState('');
  const [partyDateTo, setPartyDateTo] = useState('');
  const [partySortField, setPartySortField] = useState<PartySortField>('name');
  const [partySortDir, setPartySortDir] = useState<'asc' | 'desc'>('asc');

  // Accounts Sub-view & Filters
  const [accountsTab, setAccountsTab] = useState<'invoices' | 'daybook'>('invoices');
  const [showAccFilters, setShowAccFilters] = useState(true);

  // Shared Accounts Filters (Invoices + Daybook)
  const [accPartyFilter, setAccPartyFilter] = useState('');
  const [accNumberFilter, setAccNumberFilter] = useState('');
  const [accProductFilter, setAccProductFilter] = useState('');
  const [accDateFrom, setAccDateFrom] = useState('');
  const [accDateTo, setAccDateTo] = useState('');
  const [accMinAmount, setAccMinAmount] = useState('');
  const [accMaxAmount, setAccMaxAmount] = useState('');

  // Invoice-specific filters & sort
  const [invTypeFilter, setInvTypeFilter] = useState<'all' | 'sales' | 'purchase' | 'credit_note'>('all');
  const [invStatusFilter, setInvStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [invModeFilter, setInvModeFilter] = useState<'all' | 'cash' | 'upi' | 'card' | 'credit'>('all');
  const [invSortField, setInvSortField] = useState<InvoiceSortField>('createdAt');
  const [invSortDir, setInvSortDir] = useState<'asc' | 'desc'>('desc');

  // Daybook-specific filters & sort
  const [dayEntryTypeFilter, setDayEntryTypeFilter] = useState<
    'all' | 'receipt' | 'payment' | 'expense' | 'wastage' | 'journal'
  >('all');
  const [dayModeFilter, setDayModeFilter] = useState<'all' | 'cash' | 'upi' | 'bank' | 'credit'>('all');
  const [daySortField, setDaySortField] = useState<DaybookSortField>('createdAt');
  const [daySortDir, setDaySortDir] = useState<'asc' | 'desc'>('desc');

  // Modals
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [editingParty, setEditingParty] = useState<Customer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [deleteCustomerError, setDeleteCustomerError] = useState<string | null>(null);
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);
  const [billFeedback, setBillFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletingCustomerReport = useMemo(() => {
    if (!deletingCustomer) return null;
    return getCustomerDependencies(
      deletingCustomer,
      { invoices, ledgerEntries },
      store.currency
    );
  }, [deletingCustomer, invoices, ledgerEntries, store.currency]);

  const [partyForm, setPartyForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    ledgerType: 'customer' as 'customer' | 'supplier' | 'both',
    creditLimit: 25000,
    outstandingBalance: 0,
    address: '',
    notes: '',
    eventDate: getTodayInputDate(),
  });

  const [voucherForm, setVoucherForm] = useState({
    voucherNo: `VCH-${Math.floor(1000 + Math.random() * 9000)}`,
    entryType: 'receipt' as 'receipt' | 'payment' | 'expense' | 'journal' | 'wastage',
    accountHead: 'Cash & Bank',
    partyId: '',
    amount: 0,
    paymentMode: 'upi' as 'cash' | 'upi' | 'bank' | 'credit',
    narration: '',
    eventDate: getTodayInputDate(),
  });

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const existingAccountMeta = useMemo(() => {
    const standardHeads = [
      'Cash / Bank Received',
      'Vendor / Party Payment',
      'Shop Rent & Utilities',
      'Staff Salary / Wages',
      'Transport & Freight',
      'Office / Misc Expense',
      'Opening Balance Adjustment',
    ];
    const headCounts = new Map<string, number>();
    for (const h of standardHeads) headCounts.set(h, 0);
    for (const le of ledgerEntries) {
      const h = le.accountHead?.trim();
      if (h) headCounts.set(h, (headCounts.get(h) ?? 0) + 1);
    }

    const addressCounts = new Map<string, number>();
    const notesCounts = new Map<string, number>();
    for (const c of customers) {
      if (c.address?.trim()) {
        addressCounts.set(c.address.trim(), (addressCounts.get(c.address.trim()) ?? 0) + 1);
      }
      if (c.notes?.trim()) {
        notesCounts.set(c.notes.trim(), (notesCounts.get(c.notes.trim()) ?? 0) + 1);
      }
    }

    return {
      accountHeadSuggestions: Array.from(headCounts.entries()).map(([value, count]) => ({
        value,
        hint: count > 0 ? `${count} entries` : 'Standard',
      })),
      addressSuggestions: Array.from(addressCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, hint: `${count} party${count === 1 ? '' : 's'}` })),
      notesSuggestions: Array.from(notesCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, hint: `${count} used` })),
      partyFilterSuggestions: [...customers]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({
          value: c.name,
          hint: [
            c.ledgerType === 'supplier' ? 'Seller' : c.ledgerType === 'both' ? 'Both' : 'Buyer',
            c.phone,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
      productFilterSuggestions: [...products]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({
          value: p.name,
          hint: `${p.sku} · ${p.stockQty} ${p.unit}`,
        })),
    };
  }, [customers, products, ledgerEntries]);

  const directPartyOptions: SearchableOption[] = useMemo(() => {
    return [...customers]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c): SearchableOption => ({
        value: c.id,
        label: c.name,
        sublabel: [
          c.ledgerType === 'supplier' ? 'Seller' : c.ledgerType === 'both' ? 'Both' : 'Buyer',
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
      }));
  }, [customers, store.currency]);

  const voucherPartyOptions: SearchableOption[] = useMemo(() => {
    return [
      {
        value: '',
        label: 'General Account',
        sublabel: 'Cashbook / shop overhead without specific party',
        filterGroup: 'always',
      },
      ...directPartyOptions,
    ];
  }, [directPartyOptions]);

  // Quick helper to match customer across invoices & ledger entries
  const findCustomerForInvoice = (inv: Invoice): Customer | null => {
    const byId = customers.find((c) => c.id === inv.customerId);
    if (byId) return byId;
    const nameLower = inv.customerName.trim().toLowerCase();
    return customers.find((c) => c.name.trim().toLowerCase() === nameLower) ?? null;
  };

  const findCustomerForLedger = (le: LedgerEntry): Customer | null => {
    const byId = customers.find((c) => c.id === le.partyId);
    if (byId) return byId;
    const nameLower = le.partyName.trim().toLowerCase();
    return customers.find((c) => c.name.trim().toLowerCase() === nameLower) ?? null;
  };

  // --- Per-customer transaction counts for quick preview in Customer List ---
  const partyActivityMap = useMemo(() => {
    const map = new Map<string, { invoiceCount: number; voucherCount: number; unpaidCount: number }>();
    for (const c of customers) {
      map.set(c.id, { invoiceCount: 0, voucherCount: 0, unpaidCount: 0 });
    }
    for (const inv of invoices) {
      const cust = findCustomerForInvoice(inv);
      if (cust) {
        const cur = map.get(cust.id);
        if (cur) {
          cur.invoiceCount += 1;
          if (inv.paymentStatus !== 'paid') cur.unpaidCount += 1;
        }
      }
    }
    for (const le of ledgerEntries) {
      const cust = findCustomerForLedger(le);
      if (cust) {
        const cur = map.get(cust.id);
        if (cur) cur.voucherCount += 1;
      }
    }
    return map;
  }, [customers, invoices, ledgerEntries]);

  // --- Full Unified Timeline & Totals for Selected Customer ---
  const customerHistoryData = useMemo(() => {
    if (!selectedCustomer) return null;

    const cid = selectedCustomer.id;
    const cnameLower = selectedCustomer.name.trim().toLowerCase();

    const partyInvoices = invoices.filter(
      (inv) => inv.customerId === cid || inv.customerName.trim().toLowerCase() === cnameLower
    );
    const partyVouchers = ledgerEntries.filter(
      (le) => le.partyId === cid || le.partyName.trim().toLowerCase() === cnameLower
    );

    let totalSales = 0;
    let salesCount = 0;
    let totalPurchases = 0;
    let purchaseCount = 0;
    let totalCreditNotes = 0;
    let unpaidBillTotal = 0;
    let unpaidBillCount = 0;
    let cashIn = 0;
    let cashInCount = 0;
    let cashOut = 0;
    let cashOutCount = 0;

    type RawRow = Omit<PartyTimelineRow, 'runningBalance'> & { balanceDelta: number };
    const rawRows: RawRow[] = [];

    for (const inv of partyInvoices) {
      const effDate = getEffectiveDateObj(inv.billDate, inv.createdAt);
      const ts = effDate?.getTime() ?? 0;
      const rowDateVal = effDate ?? inv.billDate ?? inv.createdAt;
      const itemsText =
        inv.items.length > 0
          ? inv.items.map((it) => `${it.name} × ${it.qty}${it.unit ? ` ${it.unit}` : ''}`).join(', ')
          : 'No items listed';

      if (inv.voucherType === 'sales') {
        totalSales += inv.grandTotal;
        salesCount += 1;
        if (inv.paymentStatus !== 'paid') {
          unpaidBillTotal += inv.grandTotal;
          unpaidBillCount += 1;
        }
        rawRows.push({
          id: `inv_${inv.id}`,
          source: 'invoice',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: inv.invoiceNo,
          categoryLabel: 'Sales Receipt',
          recordKind: 'sales',
          debitAmount: inv.grandTotal,
          creditAmount: 0,
          balanceDelta: inv.grandTotal,
          paymentMode: inv.paymentMode,
          statusLabel: inv.paymentStatus === 'paid' ? 'Paid' : 'Pending Due',
          isPendingDue: inv.paymentStatus !== 'paid',
          detailsText: itemsText + (inv.prescriptionRef ? ` · Rx: ${inv.prescriptionRef}` : '') + (inv.alterationNotes ? ` · ${inv.alterationNotes}` : ''),
          invoice: inv,
        });
      } else if (inv.voucherType === 'purchase') {
        totalPurchases += inv.grandTotal;
        purchaseCount += 1;
        if (inv.paymentStatus !== 'paid') {
          unpaidBillCount += 1;
        }
        rawRows.push({
          id: `inv_${inv.id}`,
          source: 'invoice',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: inv.invoiceNo,
          categoryLabel: 'Purchase Bill',
          recordKind: 'purchase',
          debitAmount: 0,
          creditAmount: inv.grandTotal,
          balanceDelta: -inv.grandTotal,
          paymentMode: inv.paymentMode,
          statusLabel: inv.paymentStatus === 'paid' ? 'Paid' : 'Pending Payable',
          isPendingDue: inv.paymentStatus !== 'paid',
          detailsText: itemsText,
          invoice: inv,
        });
      } else {
        totalCreditNotes += inv.grandTotal;
        rawRows.push({
          id: `inv_${inv.id}`,
          source: 'invoice',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: inv.invoiceNo,
          categoryLabel: 'Credit Note / Return',
          recordKind: 'credit_note',
          debitAmount: 0,
          creditAmount: inv.grandTotal,
          balanceDelta: -inv.grandTotal,
          paymentMode: inv.paymentMode,
          statusLabel: inv.paymentStatus,
          isPendingDue: false,
          detailsText: itemsText,
          invoice: inv,
        });
      }
    }

    for (const le of partyVouchers) {
      const effDate = getEffectiveDateObj(le.eventDate, le.createdAt);
      const ts = effDate?.getTime() ?? 0;
      const rowDateVal = effDate ?? le.eventDate ?? le.createdAt;
      if (le.entryType === 'receipt') {
        cashIn += le.amount;
        cashInCount += 1;
        rawRows.push({
          id: `led_${le.id}`,
          source: 'ledger',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: le.voucherNo,
          categoryLabel: 'Cash Came In (Receipt)',
          recordKind: 'cash_in',
          debitAmount: 0,
          creditAmount: le.amount,
          balanceDelta: -le.amount,
          paymentMode: le.paymentMode,
          statusLabel: 'Received',
          isPendingDue: false,
          detailsText: `${le.accountHead}${le.narration ? ` · ${le.narration}` : ''}`,
          ledgerEntry: le,
        });
      } else if (le.entryType === 'payment' || le.entryType === 'expense') {
        cashOut += le.amount;
        cashOutCount += 1;
        rawRows.push({
          id: `led_${le.id}`,
          source: 'ledger',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: le.voucherNo,
          categoryLabel: le.entryType === 'payment' ? 'Cash Went Out (Payment)' : 'Expense Paid',
          recordKind: 'cash_out',
          debitAmount: le.amount,
          creditAmount: 0,
          balanceDelta: le.amount,
          paymentMode: le.paymentMode,
          statusLabel: 'Paid Out',
          isPendingDue: false,
          detailsText: `${le.accountHead}${le.narration ? ` · ${le.narration}` : ''}`,
          ledgerEntry: le,
        });
      } else {
        rawRows.push({
          id: `led_${le.id}`,
          source: 'ledger',
          dateVal: rowDateVal,
          timestampMs: ts,
          docNo: le.voucherNo,
          categoryLabel: le.entryType === 'wastage' ? 'Wastage Adjustment' : 'Journal Entry',
          recordKind: 'other',
          debitAmount: 0,
          creditAmount: 0,
          balanceDelta: 0,
          paymentMode: le.paymentMode,
          statusLabel: 'Recorded',
          isPendingDue: false,
          detailsText: `${le.accountHead}${le.narration ? ` · ${le.narration}` : ''}`,
          ledgerEntry: le,
        });
      }
    }

    // Sort strictly chronologically (oldest first) to compute accurate running balance ending at current outstandingBalance
    const chronological = [...rawRows].sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
      return a.source === 'invoice' && b.source === 'ledger' ? -1 : a.source === 'ledger' && b.source === 'invoice' ? 1 : 0;
    });

    const netTrackedDelta = chronological.reduce((sum, r) => sum + r.balanceDelta, 0);
    const openingBalance = Number((selectedCustomer.outstandingBalance - netTrackedDelta).toFixed(2));

    let running = openingBalance;
    const withRunning: PartyTimelineRow[] = chronological.map((r) => {
      running = Number((running + r.balanceDelta).toFixed(2));
      return {
        id: r.id,
        source: r.source,
        dateVal: r.dateVal,
        timestampMs: r.timestampMs,
        docNo: r.docNo,
        categoryLabel: r.categoryLabel,
        recordKind: r.recordKind,
        debitAmount: r.debitAmount,
        creditAmount: r.creditAmount,
        runningBalance: running,
        paymentMode: r.paymentMode,
        statusLabel: r.statusLabel,
        isPendingDue: r.isPendingDue,
        detailsText: r.detailsText,
        invoice: r.invoice,
        ledgerEntry: r.ledgerEntry,
      };
    });

    // Apply Date, Record Type, and Search filters
    const q = historySearch.trim().toLowerCase();
    const filtered = withRunning.filter((row) => {
      if (!matchesDateRange(row.dateVal, historyDateFrom, historyDateTo)) return false;

      if (historyRecordType === 'sales' && row.recordKind !== 'sales') return false;
      if (historyRecordType === 'purchase' && row.recordKind !== 'purchase') return false;
      if (historyRecordType === 'credit_note' && row.recordKind !== 'credit_note') return false;
      if (historyRecordType === 'cash_in' && row.recordKind !== 'cash_in') return false;
      if (historyRecordType === 'cash_out' && row.recordKind !== 'cash_out') return false;
      if (historyRecordType === 'pending_dues' && !row.isPendingDue) return false;

      if (q) {
        const hay = `${row.docNo} ${row.categoryLabel} ${row.detailsText} ${row.paymentMode} ${row.statusLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortedFiltered = [...filtered].sort((a, b) => {
      const amtA = Math.max(a.debitAmount, a.creditAmount);
      const amtB = Math.max(b.debitAmount, b.creditAmount);
      switch (historySort) {
        case 'date_asc':
          return a.timestampMs - b.timestampMs;
        case 'amount_desc':
          return amtB - amtA;
        case 'amount_asc':
          return amtA - amtB;
        case 'date_desc':
        default:
          return b.timestampMs - a.timestampMs;
      }
    });

    // Period totals across filtered rows
    let periodDebit = 0;
    let periodCredit = 0;
    for (const r of sortedFiltered) {
      periodDebit += r.debitAmount;
      periodCredit += r.creditAmount;
    }

    return {
      openingBalance,
      allRowsCount: withRunning.length,
      rows: sortedFiltered,
      periodDebit,
      periodCredit,
      summary: {
        totalSales,
        salesCount,
        totalPurchases,
        purchaseCount,
        totalCreditNotes,
        unpaidBillTotal,
        unpaidBillCount,
        cashIn,
        cashInCount,
        cashOut,
        cashOutCount,
        pendingDue: selectedCustomer.outstandingBalance,
      },
    };
  }, [
    selectedCustomer,
    invoices,
    ledgerEntries,
    historyDateFrom,
    historyDateTo,
    historyRecordType,
    historySearch,
    historySort,
  ]);

  // --- Filtered & Sorted Customers ---
  const filteredCustomers = useMemo(() => {
    const nq = partyNameQuery.trim().toLowerCase();
    const numQ = partyNumQuery.trim().toLowerCase();

    const list = customers.filter((c) => {
      if (typeFilter !== 'all' && c.ledgerType !== typeFilter) return false;
      if (balanceFilter === 'receivable' && c.outstandingBalance <= 0) return false;
      if (balanceFilter === 'payable' && c.outstandingBalance >= 0) return false;
      if (balanceFilter === 'settled' && c.outstandingBalance !== 0) return false;
      if (
        balanceFilter === 'over_limit' &&
        (c.creditLimit <= 0 || c.outstandingBalance <= c.creditLimit)
      )
        return false;

      if (!matchesDateRange(c.updatedAt || c.createdAt, partyDateFrom, partyDateTo)) return false;

      if (numQ) {
        const matchNum =
          c.phone.toLowerCase().includes(numQ) || c.gstin.toLowerCase().includes(numQ);
        if (!matchNum) return false;
      }

      if (nq) {
        const matchName =
          c.name.toLowerCase().includes(nq) ||
          c.email.toLowerCase().includes(nq) ||
          c.address.toLowerCase().includes(nq) ||
          c.notes.toLowerCase().includes(nq);
        if (!matchName) return false;
      }

      return true;
    });

    const mult = partySortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (partySortField) {
        case 'name':
          return a.name.localeCompare(b.name) * mult;
        case 'outstandingBalance':
          return (a.outstandingBalance - b.outstandingBalance) * mult;
        case 'creditLimit':
          return (a.creditLimit - b.creditLimit) * mult;
        case 'updatedAt': {
          const ta = toDateObj(a.updatedAt || a.createdAt)?.getTime() ?? 0;
          const tb = toDateObj(b.updatedAt || b.createdAt)?.getTime() ?? 0;
          return (ta - tb) * mult;
        }
        default:
          return 0;
      }
    });
  }, [
    customers,
    partyNameQuery,
    partyNumQuery,
    typeFilter,
    balanceFilter,
    partyDateFrom,
    partyDateTo,
    partySortField,
    partySortDir,
  ]);

  // --- Filtered & Sorted Invoices (Accounts Mode) ---
  const filteredInvoices = useMemo(() => {
    const pq = accPartyFilter.trim().toLowerCase();
    const nq = accNumberFilter.trim().toLowerCase();
    const prodQ = accProductFilter.trim().toLowerCase();
    const minAmt = accMinAmount !== '' ? Number(accMinAmount) : null;
    const maxAmt = accMaxAmount !== '' ? Number(accMaxAmount) : null;

    const list = invoices.filter((inv) => {
      if (invTypeFilter !== 'all' && inv.voucherType !== invTypeFilter) return false;
      if (invStatusFilter === 'paid' && inv.paymentStatus !== 'paid') return false;
      if (invStatusFilter === 'unpaid' && inv.paymentStatus === 'paid') return false;
      if (invModeFilter !== 'all' && inv.paymentMode !== invModeFilter) return false;

      if (!matchesDateRange(getEffectiveDateObj(inv.billDate, inv.createdAt), accDateFrom, accDateTo)) return false;

      if (minAmt !== null && Number.isFinite(minAmt) && inv.grandTotal < minAmt) return false;
      if (maxAmt !== null && Number.isFinite(maxAmt) && inv.grandTotal > maxAmt) return false;

      if (pq) {
        const matchParty =
          inv.customerName.toLowerCase().includes(pq) ||
          inv.customerGstin.toLowerCase().includes(pq);
        if (!matchParty) return false;
      }

      if (nq) {
        const matchNumber =
          inv.invoiceNo.toLowerCase().includes(nq) ||
          inv.customerGstin.toLowerCase().includes(nq) ||
          inv.prescriptionRef.toLowerCase().includes(nq);
        if (!matchNumber) return false;
      }

      if (prodQ) {
        const hasProduct = inv.items.some(
          (it) =>
            it.name.toLowerCase().includes(prodQ) ||
            it.sku.toLowerCase().includes(prodQ) ||
            it.category.toLowerCase().includes(prodQ) ||
            it.hsnCode.toLowerCase().includes(prodQ)
        );
        if (!hasProduct) return false;
      }

      return true;
    });

    const mult = invSortDir === 'asc' ? 1 : -1;
    const getQtySum = (inv: Invoice) => inv.items.reduce((s, it) => s + it.qty, 0);

    return [...list].sort((a, b) => {
      switch (invSortField) {
        case 'createdAt': {
          const ta = getEffectiveDateObj(a.billDate, a.createdAt)?.getTime() ?? 0;
          const tb = getEffectiveDateObj(b.billDate, b.createdAt)?.getTime() ?? 0;
          return (ta - tb) * mult;
        }
        case 'invoiceNo':
          return a.invoiceNo.localeCompare(b.invoiceNo, undefined, { numeric: true }) * mult;
        case 'customerName':
          return a.customerName.localeCompare(b.customerName) * mult;
        case 'grandTotal':
          return (a.grandTotal - b.grandTotal) * mult;
        case 'totalQty':
          return (getQtySum(a) - getQtySum(b)) * mult;
        default:
          return 0;
      }
    });
  }, [
    invoices,
    accPartyFilter,
    accNumberFilter,
    accProductFilter,
    accDateFrom,
    accDateTo,
    accMinAmount,
    accMaxAmount,
    invTypeFilter,
    invStatusFilter,
    invModeFilter,
    invSortField,
    invSortDir,
  ]);

  // --- Filtered & Sorted Daybook Entries (Accounts Mode) ---
  const filteredDaybook = useMemo(() => {
    const pq = accPartyFilter.trim().toLowerCase();
    const nq = accNumberFilter.trim().toLowerCase();
    const minAmt = accMinAmount !== '' ? Number(accMinAmount) : null;
    const maxAmt = accMaxAmount !== '' ? Number(accMaxAmount) : null;

    const list = ledgerEntries.filter((le) => {
      if (dayEntryTypeFilter !== 'all' && le.entryType !== dayEntryTypeFilter) return false;
      if (dayModeFilter !== 'all' && le.paymentMode !== dayModeFilter) return false;
      if (!matchesDateRange(getEffectiveDateObj(le.eventDate, le.createdAt), accDateFrom, accDateTo)) return false;
      if (minAmt !== null && Number.isFinite(minAmt) && le.amount < minAmt) return false;
      if (maxAmt !== null && Number.isFinite(maxAmt) && le.amount > maxAmt) return false;
      if (
        pq &&
        !le.partyName.toLowerCase().includes(pq) &&
        !le.accountHead.toLowerCase().includes(pq)
      )
        return false;
      if (
        nq &&
        !le.voucherNo.toLowerCase().includes(nq) &&
        !le.narration.toLowerCase().includes(nq)
      )
        return false;
      return true;
    });

    const mult = daySortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (daySortField) {
        case 'createdAt': {
          const ta = getEffectiveDateObj(a.eventDate, a.createdAt)?.getTime() ?? 0;
          const tb = getEffectiveDateObj(b.eventDate, b.createdAt)?.getTime() ?? 0;
          return (ta - tb) * mult;
        }
        case 'voucherNo':
          return a.voucherNo.localeCompare(b.voucherNo, undefined, { numeric: true }) * mult;
        case 'partyName':
          return a.partyName.localeCompare(b.partyName) * mult;
        case 'amount':
          return (a.amount - b.amount) * mult;
        default:
          return 0;
      }
    });
  }, [
    ledgerEntries,
    accPartyFilter,
    accNumberFilter,
    accDateFrom,
    accDateTo,
    accMinAmount,
    accMaxAmount,
    dayEntryTypeFilter,
    dayModeFilter,
    daySortField,
    daySortDir,
  ]);

  const cashSummary = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    let wastage = 0;
    for (const le of filteredDaybook) {
      if (le.entryType === 'receipt') inflow += le.amount;
      else if (le.entryType === 'payment' || le.entryType === 'expense') outflow += le.amount;
      else if (le.entryType === 'wastage') wastage += le.amount;
    }
    return { inflow, outflow, wastage, net: inflow - outflow };
  }, [filteredDaybook]);

  const openNewParty = () => {
    setEditingParty(null);
    setPartyForm({
      name: '',
      phone: '',
      email: '',
      gstin: '',
      ledgerType: 'customer',
      creditLimit: 25000,
      outstandingBalance: 0,
      address: '',
      notes: '',
      eventDate: getTodayInputDate(),
    });
    setShowPartyModal(true);
  };

  const openEditParty = (c: Customer) => {
    setEditingParty(c);
    setPartyForm({
      name: c.name,
      phone: c.phone,
      email: c.email,
      gstin: c.gstin,
      ledgerType: c.ledgerType,
      creditLimit: c.creditLimit,
      outstandingBalance: c.outstandingBalance,
      address: c.address,
      notes: c.notes,
      eventDate: getTodayInputDate(),
    });
    setShowPartyModal(true);
  };

  const openVoucherForParty = (c: Customer | null, defaultType: 'receipt' | 'payment' = 'receipt') => {
    setVoucherForm({
      voucherNo: `VCH-${Math.floor(1000 + Math.random() * 9000)}`,
      entryType: defaultType,
      accountHead: defaultType === 'receipt' ? 'Cash / Bank Received' : 'Vendor / Party Payment',
      partyId: c?.id ?? customers[0]?.id ?? '',
      amount: 0,
      paymentMode: 'upi',
      narration: '',
      eventDate: getTodayInputDate(),
    });
    setShowVoucherModal(true);
  };

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { eventDate, ...customerPayload } = partyForm;
      await saveCustomer(store.storeId, customerPayload, role, editingParty?.id, eventDate);
      setShowPartyModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const party = customers.find((c) => c.id === voucherForm.partyId) ?? null;
    try {
      await addLedgerEntry(
        store.storeId,
        {
          voucherNo: voucherForm.voucherNo.trim() || `VCH-${Date.now().toString().slice(-4)}`,
          entryType: voucherForm.entryType,
          accountHead: voucherForm.accountHead,
          partyId: party?.id ?? 'general',
          partyName: party?.name ?? 'General Account',
          amount: voucherForm.amount,
          paymentMode: voucherForm.paymentMode,
          narration: voucherForm.narration,
          eventDate: voucherForm.eventDate || getTodayInputDate(),
        },
        role,
        party
      );
      setShowVoucherModal(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportCustomerCsv = () => {
    if (!selectedCustomer || !customerHistoryData) return;
    const escape = (v: string | number) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = [
      'Customer_Name',
      'Date',
      'Receipt_or_Voucher_No',
      'Record_Type',
      'Details',
      'Payment_Mode',
      'Status',
      'Debit_Dr',
      'Credit_Cr',
      'Running_Balance',
    ];
    const rows = customerHistoryData.rows.map((r) => [
      selectedCustomer.name,
      formatFirestoreDate(r.dateVal),
      r.docNo,
      r.categoryLabel,
      r.detailsText,
      r.paymentMode.toUpperCase(),
      r.statusLabel,
      r.debitAmount.toFixed(2),
      r.creditAmount.toFixed(2),
      `${Math.abs(r.runningBalance).toFixed(2)} ${r.runningBalance >= 0 ? 'Dr' : 'Cr'}`,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    downloadTextFile(
      `${selectedCustomer.name.replace(/\s+/g, '_')}_Ledger_History.csv`,
      csv
    );
  };

  const togglePartySort = (field: PartySortField) => {
    if (partySortField === field) setPartySortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setPartySortField(field);
      setPartySortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  const toggleInvSort = (field: InvoiceSortField) => {
    if (invSortField === field) setInvSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setInvSortField(field);
      setInvSortDir(field === 'customerName' || field === 'invoiceNo' ? 'asc' : 'desc');
    }
  };

  const toggleDaySort = (field: DaybookSortField) => {
    if (daySortField === field) setDaySortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setDaySortField(field);
      setDaySortDir(field === 'partyName' || field === 'voucherNo' ? 'asc' : 'desc');
    }
  };

  const resetPartyFilters = () => {
    setPartyNameQuery('');
    setPartyNumQuery('');
    setTypeFilter('all');
    setBalanceFilter('all');
    setPartyDateFrom('');
    setPartyDateTo('');
    setPartySortField('name');
    setPartySortDir('asc');
  };

  const resetHistoryFilters = () => {
    setHistoryDateFrom('');
    setHistoryDateTo('');
    setHistoryRecordType('all');
    setHistorySearch('');
    setHistorySort('date_desc');
  };

  const resetAccountsFilters = () => {
    setAccPartyFilter('');
    setAccNumberFilter('');
    setAccProductFilter('');
    setAccDateFrom('');
    setAccDateTo('');
    setAccMinAmount('');
    setAccMaxAmount('');
    setInvTypeFilter('all');
    setInvStatusFilter('all');
    setInvModeFilter('all');
    setDayEntryTypeFilter('all');
    setDayModeFilter('all');
  };

  const SortArrow = ({ active, dir }: { active: boolean; dir: 'asc' | 'desc' }) => {
    if (!active) return <ArrowUpDown className="w-3 h-3 text-slate-400 inline ml-1" />;
    return dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-teal-700 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-teal-700 inline ml-1" />
    );
  };

  const voucherModalEl = showVoucherModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={(e) => void handleSaveVoucher(e)}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">{t.addVoucher}</h3>
          <button
            type="button"
            onClick={() => setShowVoucherModal(false)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Voucher / Ref No. *</label>
              <input
                type="text"
                required
                maxLength={48}
                value={voucherForm.voucherNo}
                onChange={(e) => setVoucherForm({ ...voucherForm, voucherNo: e.target.value })}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Voucher Date *</label>
              <input
                type="date"
                required
                value={voucherForm.eventDate}
                onChange={(e) => setVoucherForm({ ...voucherForm, eventDate: e.target.value })}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Voucher Type</label>
              <select
                value={voucherForm.entryType}
                onChange={(e) =>
                  setVoucherForm({
                    ...voucherForm,
                    entryType: e.target.value as LedgerEntry['entryType'],
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="receipt">Cash Came In (Receipt)</option>
                <option value="payment">Cash Went Out (Payment)</option>
                <option value="expense">Operating Expense</option>
                <option value="wastage">Spoilage / Wastage</option>
                <option value="journal">Journal Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
              <select
                value={voucherForm.paymentMode}
                onChange={(e) =>
                  setVoucherForm({
                    ...voucherForm,
                    paymentMode: e.target.value as LedgerEntry['paymentMode'],
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank">Bank Transfer</option>
                <option value="credit">Credit</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Head *</label>
            <ExistingSuggestInput
              required
              maxLength={80}
              value={voucherForm.accountHead}
              onChange={(val) => setVoucherForm({ ...voucherForm, accountHead: val })}
              suggestions={existingAccountMeta.accountHeadSuggestions}
              placeholder="Select existing head or type new..."
              inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Customer / Seller Party
            </label>
            <SearchableSelect
              value={voucherForm.partyId}
              onChange={(nextId) => setVoucherForm({ ...voucherForm, partyId: nextId })}
              options={voucherPartyOptions}
              placeholder="Select party or General Account..."
              searchPlaceholder="Filter existing customer / seller by name, phone..."
              filterGroups={[
                { id: 'all', label: 'All Parties' },
                { id: 'customer', label: 'Customers' },
                { id: 'supplier', label: 'Suppliers' },
              ]}
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Amount *</label>
            <input
              type="number"
              min="0.01"
              step="any"
              required
              value={voucherForm.amount}
              onChange={(e) => setVoucherForm({ ...voucherForm, amount: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Narration / Remarks</label>
            <input
              type="text"
              maxLength={240}
              value={voucherForm.narration}
              onChange={(e) => setVoucherForm({ ...voucherForm, narration: e.target.value })}
              placeholder="e.g. Partial due payment received via UPI"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowVoucherModal(false)}
            className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            {saving ? 'Recording...' : 'Save Voucher'}
          </button>
        </div>
      </form>
    </div>
  );

  const partyModalEl = showPartyModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={(e) => void handleSaveParty(e)}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">
            {editingParty ? 'Edit Party Ledger' : t.addCustomer}
          </h3>
          <button
            type="button"
            onClick={() => setShowPartyModal(false)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {!editingParty && customers.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
            <span className="block font-semibold text-slate-700">
              Optional: Autofill Terms &amp; City from Existing Party
            </span>
            <SearchableSelect
              value=""
              onChange={(srcId) => {
                const src = customers.find((c) => c.id === srcId);
                if (!src) return;
                setPartyForm((prev) => ({
                  ...prev,
                  ledgerType: src.ledgerType,
                  creditLimit: src.creditLimit,
                  address: prev.address.trim() ? prev.address : src.address,
                  notes: prev.notes.trim() ? prev.notes : src.notes,
                }));
              }}
              options={directPartyOptions}
              placeholder="Pick an existing customer/supplier to copy type, credit limit & area..."
              searchPlaceholder="Search existing parties..."
            />
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">
              Party / Business Name *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={partyForm.name}
              onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            {!editingParty &&
              (partyForm.name.trim().length >= 2 ||
                partyForm.phone.trim().length >= 4 ||
                partyForm.gstin.trim().length >= 4) &&
              (() => {
                const nq = partyForm.name.trim().toLowerCase();
                const pq = partyForm.phone.trim().toLowerCase();
                const gq = partyForm.gstin.trim().toLowerCase();
                const matches = customers
                  .filter((c) => {
                    if (nq.length >= 2 && c.name.toLowerCase().includes(nq)) return true;
                    if (pq.length >= 4 && c.phone.toLowerCase().includes(pq)) return true;
                    if (gq.length >= 4 && c.gstin.toLowerCase().includes(gq)) return true;
                    return false;
                  })
                  .slice(0, 3);
                if (matches.length === 0) return null;
                return (
                  <div className="mt-1.5 p-2 bg-amber-50/80 border border-amber-200 rounded-lg space-y-1">
                    <div className="text-[11px] font-semibold text-amber-900">
                      Matching existing party found — click to edit instead of creating duplicate:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {matches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => openEditParty(m)}
                          className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-amber-100 border border-amber-300 rounded text-amber-950"
                        >
                          Edit &ldquo;{m.name}&rdquo;{m.phone ? ` · ${m.phone}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Ledger Type</label>
            <select
              value={partyForm.ledgerType}
              onChange={(e) =>
                setPartyForm({
                  ...partyForm,
                  ledgerType: e.target.value as 'customer' | 'supplier' | 'both',
                })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="customer">Buyer / Customer (Debtor)</option>
              <option value="supplier">Seller / Supplier (Creditor)</option>
              <option value="both">Both</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">GSTIN</label>
            <input
              type="text"
              maxLength={15}
              value={partyForm.gstin}
              onChange={(e) =>
                setPartyForm({ ...partyForm, gstin: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              maxLength={24}
              value={partyForm.phone}
              onChange={(e) => setPartyForm({ ...partyForm, phone: e.target.value })}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              maxLength={160}
              value={partyForm.email}
              onChange={(e) => setPartyForm({ ...partyForm, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Credit Limit</label>
            <input
              type="number"
              min="0"
              value={partyForm.creditLimit}
              onChange={(e) =>
                setPartyForm({ ...partyForm, creditLimit: Number(e.target.value) })
              }
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Opening Balance (+Dr / -Cr)
            </label>
            <input
              type="number"
              step="any"
              value={partyForm.outstandingBalance}
              onChange={(e) =>
                setPartyForm({ ...partyForm, outstandingBalance: Number(e.target.value) })
              }
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Address / City</label>
            <ExistingSuggestInput
              maxLength={240}
              value={partyForm.address}
              onChange={(val) => setPartyForm({ ...partyForm, address: val })}
              suggestions={existingAccountMeta.addressSuggestions}
              placeholder="Pick existing city/area or type address..."
              inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <ExistingSuggestInput
              maxLength={300}
              value={partyForm.notes}
              onChange={(val) => setPartyForm({ ...partyForm, notes: val })}
              suggestions={existingAccountMeta.notesSuggestions}
              placeholder="Pick existing tag/note or type..."
              inputClassName="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Entry / Event Date</label>
            <input
              type="date"
              value={partyForm.eventDate}
              onChange={(e) => setPartyForm({ ...partyForm, eventDate: e.target.value })}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowPartyModal(false)}
            className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            {saving ? 'Saving...' : 'Save Ledger'}
          </button>
        </div>
      </form>
    </div>
  );

  const billModalsEl = (
    <>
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
            setBillFeedback(`Updated bill ${num} and synced stock & ledger balances.`)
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
            setBillFeedback(`Deleted bill ${num} and reversed stock & ledger balances.`)
          }
        />
      )}
      {deletingCustomer && deletingCustomerReport && (
        <ForeignKeyGuardModal
          title="Delete Party Ledger & Linked Records Check"
          subtitle={`${deletingCustomer.name} · ${deletingCustomer.ledgerType.toUpperCase()}${deletingCustomer.phone ? ` · ${deletingCustomer.phone}` : ''}`}
          report={deletingCustomerReport}
          confirmLabel="Delete Party Ledger"
          busy={saving}
          errorMsg={deleteCustomerError}
          onConfirm={async () => {
            if (deletingCustomerReport.blocked) return;
            setSaving(true);
            setDeleteCustomerError(null);
            try {
              await removeCustomer(store.storeId, deletingCustomer, role);
              if (selectedCustomerId === deletingCustomer.id) setSelectedCustomerId('');
              setDeletingCustomer(null);
            } catch (err) {
              setDeleteCustomerError(err instanceof Error ? err.message : 'Unable to delete party');
            } finally {
              setSaving(false);
            }
          }}
          onClose={() => {
            setDeleteCustomerError(null);
            setDeletingCustomer(null);
          }}
        />
      )}
    </>
  );

  // =========================================================================
  // MODE 1: CUSTOMERS (List OR Selected Customer Complete Details & History)
  // =========================================================================
  if (mode === 'customers') {
    // --- SUB-VIEW: SELECTED CUSTOMER FULL DETAILS, RECEIPTS, CASH IN/OUT & PRINTABLE HISTORY ---
    if (selectedCustomer && customerHistoryData) {
      const { summary, rows, openingBalance, allRowsCount, periodDebit, periodCredit } =
        customerHistoryData;
      const hasHistoryFilters =
        historyDateFrom !== '' ||
        historyDateTo !== '' ||
        historyRecordType !== 'all' ||
        historySearch !== '';

      const overLimit =
        selectedCustomer.creditLimit > 0 &&
        selectedCustomer.outstandingBalance > selectedCustomer.creditLimit;

      return (
        <div className="space-y-5">
          {/* Top Navigation & Quick Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedCustomerId('')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Customer List
              </button>

              <div className="flex items-center gap-2 min-w-[260px]">
                <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                  Party:
                </label>
                <SearchableSelect
                  ariaLabel="Select Customer"
                  value={selectedCustomer.id}
                  onChange={(nextId) => setSelectedCustomerId(nextId)}
                  options={directPartyOptions}
                  placeholder="Switch party..."
                  searchPlaceholder="Filter existing customer / seller..."
                  filterGroups={[
                    { id: 'all', label: 'All' },
                    { id: 'customer', label: 'Buyers' },
                    { id: 'supplier', label: 'Sellers' },
                  ]}
                  className="min-w-[230px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageAccounts && (
                <button
                  type="button"
                  onClick={() =>
                    openVoucherForParty(
                      selectedCustomer,
                      selectedCustomer.ledgerType === 'supplier' ? 'payment' : 'receipt'
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${theme.primaryBtn}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Cash In / Out
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setPrintTarget({
                    kind: 'statement',
                    customer: selectedCustomer,
                    dateFrom: historyDateFrom,
                    dateTo: historyDateTo,
                    recordFilterLabel: HISTORY_RECORD_LABELS[historyRecordType],
                    summary: {
                      totalSales: summary.totalSales,
                      totalPurchases: summary.totalPurchases,
                      totalCreditNotes: summary.totalCreditNotes,
                      cashIn: summary.cashIn,
                      cashOut: summary.cashOut,
                      pendingDue: summary.pendingDue,
                      filteredCount: rows.length,
                    },
                    rows,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50/80 border border-indigo-200 hover:bg-indigo-100 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-700" />
                Print Full History / Statement
              </button>

              <button
                type="button"
                onClick={handleExportCustomerCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-sky-600" />
                CSV
              </button>

              {canManageParties && (
                <button
                  type="button"
                  onClick={() => openEditParty(selectedCustomer)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                  Edit Details
                </button>
              )}
            </div>
          </div>

          {billFeedback && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              <span>{billFeedback}</span>
              <button type="button" onClick={() => setBillFeedback(null)} className="text-emerald-700 hover:text-emerald-900">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Full Customer / Party Details Card */}
          <div className={`border rounded-xl p-5 shadow-2xs ${theme.heroGradient}`}>
            <div className="grid md:grid-cols-3 gap-4 text-xs">
              <div className="flex items-start gap-3">
                <span className={`w-11 h-11 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0 ${pickAvatarTile(selectedCustomer.name)}`}>
                  {selectedCustomer.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="space-y-1 min-w-0">
                  <div className={`text-[11px] font-semibold uppercase tracking-wide ${theme.accentText}`}>
                    Party Details
                  </div>
                  <h2 className="text-lg font-bold font-display text-slate-900 truncate">
                    {selectedCustomer.name}
                  </h2>
                  <div className="text-slate-600">
                    {selectedCustomer.ledgerType === 'supplier'
                      ? 'Seller / Supplier (Creditor)'
                      : selectedCustomer.ledgerType === 'customer'
                      ? 'Buyer / Customer (Debtor)'
                      : 'Buyer & Seller'}
                    {selectedCustomer.notes ? ` · ${selectedCustomer.notes}` : ''}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-slate-600">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                  Contact &amp; Tax Info
                </div>
                <div>
                  Phone:{' '}
                  <strong className="font-mono text-slate-900">
                    {selectedCustomer.phone || '—'}
                  </strong>
                </div>
                <div>
                  Email: <strong className="text-slate-900">{selectedCustomer.email || '—'}</strong>
                </div>
                <div>
                  GSTIN:{' '}
                  <strong className="font-mono text-indigo-800">
                    {selectedCustomer.gstin || 'Unregistered'}
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5 text-slate-600">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                  Address &amp; Credit Terms
                </div>
                <div>{selectedCustomer.address || 'No address saved'}</div>
                <div>
                  Credit Limit:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(selectedCustomer.creditLimit, store.currency)}
                  </strong>
                </div>
                {overLimit && (
                  <div className="text-rose-700 font-semibold">
                    Credit limit exceeded by{' '}
                    <span className="font-mono tabular-nums">
                      {formatCurrency(
                        selectedCustomer.outstandingBalance - selectedCustomer.creditLimit,
                        store.currency
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5 KPI Summary Cards: Pending Due, Sales, Purchases, Cash In, Cash Out */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className={`bg-white border border-slate-200 border-t-2 ${summary.pendingDue > 0 ? 'border-t-amber-500' : summary.pendingDue < 0 ? 'border-t-rose-500' : 'border-t-emerald-500'} rounded-xl p-4 col-span-2 lg:col-span-1 shadow-2xs`}>
              <div className="text-xs text-slate-500 font-medium">Current Pending Due</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  summary.pendingDue > 0
                    ? 'text-amber-700'
                    : summary.pendingDue < 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {formatCurrency(Math.abs(summary.pendingDue), store.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {summary.pendingDue > 0
                  ? `Receivable from Party (Dr) · ${summary.unpaidBillCount} unpaid`
                  : summary.pendingDue < 0
                  ? 'Payable to Party (Cr)'
                  : 'All settled'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-4 shadow-2xs">
              <div className="text-xs text-slate-500">Sales Receipts Billed</div>
              <div className="text-lg font-bold font-mono tabular-nums text-indigo-800 mt-1">
                {formatCurrency(summary.totalSales, store.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                {summary.salesCount} invoice(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-t-2 border-t-sky-500 rounded-xl p-4 shadow-2xs">
              <div className="text-xs text-slate-500">Purchase Bills</div>
              <div className="text-lg font-bold font-mono tabular-nums text-sky-800 mt-1">
                {formatCurrency(summary.totalPurchases, store.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                {summary.purchaseCount} bill(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl p-4 shadow-2xs">
              <div className="text-xs text-slate-500">Cash Came From Party</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatCurrency(summary.cashIn, store.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                {summary.cashInCount} receipt(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-t-2 border-t-rose-500 rounded-xl p-4 shadow-2xs">
              <div className="text-xs text-slate-500">Cash Went To Party</div>
              <div className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-1">
                {formatCurrency(summary.cashOut, store.currency)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                {summary.cashOutCount} payment(s)
              </div>
            </div>
          </div>

          {/* Date, Record Type & Search Filters for Customer History */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={historyDateFrom}
                onChange={(e) => setHistoryDateFrom(e.target.value)}
                className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={historyDateTo}
                onChange={(e) => setHistoryDateTo(e.target.value)}
                className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                What Records to Show
              </label>
              <select
                value={historyRecordType}
                onChange={(e) => setHistoryRecordType(e.target.value as HistoryRecordFilter)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Records (Sales, Purchases, Cash In &amp; Out)</option>
                <option value="sales">Sales Receipts / Invoices Only</option>
                <option value="purchase">Purchase Bills Only</option>
                <option value="credit_note">Credit Notes / Returns Only</option>
                <option value="cash_in">Cash / Bank Came From Party (Receipts)</option>
                <option value="cash_out">Cash / Bank Went To Party (Payments)</option>
                <option value="pending_dues">Pending / Unpaid Dues Only</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Search Receipt / Item
              </label>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="INV#, item, note..."
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Sort History</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={historySort}
                  onChange={(e) => setHistorySort(e.target.value as HistorySortOrder)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="date_desc">Date (Newest First)</option>
                  <option value="date_asc">Date (Oldest First)</option>
                  <option value="amount_desc">Amount (High–Low)</option>
                  <option value="amount_asc">Amount (Low–High)</option>
                </select>
                {hasHistoryFilters && (
                  <button
                    type="button"
                    onClick={resetHistoryFilters}
                    className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 shrink-0"
                    title="Reset History Filters"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
            <div>
              Showing <strong className="font-mono text-slate-800">{rows.length}</strong> of{' '}
              <strong className="font-mono text-slate-800">{allRowsCount}</strong> total transactions
              {Math.abs(openingBalance) >= 0.01 && (
                <span>
                  {' '}
                  · Opening Balance:{' '}
                  <strong className="font-mono text-slate-800">
                    {formatCurrency(Math.abs(openingBalance), store.currency)}{' '}
                    {openingBalance >= 0 ? 'Dr' : 'Cr'}
                  </strong>
                </span>
              )}
            </div>
            <div className="font-mono">
              Filtered Debit: <strong>{formatCurrency(periodDebit, store.currency)}</strong> · Filtered
              Credit: <strong className="text-emerald-700">{formatCurrency(periodCredit, store.currency)}</strong>
            </div>
          </div>

          {/* Complete Chronological History & Receipts Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Date &amp; Time</th>
                  <th className="text-left font-semibold px-3 py-3">Receipt / Voucher #</th>
                  <th className="text-left font-semibold px-3 py-3">Record Type</th>
                  <th className="text-left font-semibold px-3 py-3">
                    Products / Cash Details &amp; Mode
                  </th>
                  <th className="text-right font-semibold px-3 py-3">Debit (+Dr)</th>
                  <th className="text-right font-semibold px-3 py-3">Credit (-Cr)</th>
                  <th className="text-right font-semibold px-3 py-3">Balance</th>
                  <th className="text-right font-semibold px-4 py-3">Print / Settle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                      No purchases, sales receipts, or cash entries match the selected customer, date,
                      and record filter.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {row.invoice
                          ? formatEventDate(row.invoice.billDate, row.invoice.createdAt)
                          : row.ledgerEntry
                          ? formatEventDate(row.ledgerEntry.eventDate, row.ledgerEntry.createdAt)
                          : formatFirestoreDate(row.dateVal)}
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {row.docNo}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{row.categoryLabel}</div>
                        <div
                          className={`text-[11px] ${
                            row.isPendingDue
                              ? 'text-amber-700 font-semibold'
                              : row.recordKind === 'cash_in'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {row.statusLabel}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 max-w-sm">
                        <div className="line-clamp-2">{row.detailsText}</div>
                        <div className="text-[11px] font-mono uppercase text-slate-400 mt-0.5">
                          Mode: {row.paymentMode}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {row.debitAmount > 0
                          ? formatCurrency(row.debitAmount, store.currency)
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {row.creditAmount > 0
                          ? formatCurrency(row.creditAmount, store.currency)
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.runningBalance > 0.005
                              ? 'text-amber-700'
                              : row.runningBalance < -0.005
                              ? 'text-red-700'
                              : 'text-slate-600'
                          }
                        >
                          {formatCurrency(Math.abs(row.runningBalance), store.currency)}
                        </span>{' '}
                        <span className="text-[10px] text-slate-500">
                          {row.runningBalance > 0.005
                            ? 'Dr'
                            : row.runningBalance < -0.005
                            ? 'Cr'
                            : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {row.invoice && row.invoice.paymentStatus !== 'paid' && canManageAccounts && (
                            <button
                              type="button"
                              onClick={() =>
                                void markInvoicePaid(
                                  store.storeId,
                                  row.invoice!,
                                  role,
                                  selectedCustomer,
                                  getTodayInputDate()
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                            >
                              <Check className="w-3 h-3" />
                              Mark Paid
                            </button>
                          )}
                          {row.invoice && canEditBills && (
                            <button
                              type="button"
                              onClick={() => setEditingInvoice(row.invoice!)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-slate-100"
                              title="Edit Bill"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {row.invoice && canDeleteBills && (
                            <button
                              type="button"
                              onClick={() => setDeletingInvoice(row.invoice!)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-slate-100"
                              title="Delete Bill"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (row.invoice) {
                                setPrintTarget({
                                  kind: 'invoice',
                                  invoice: row.invoice,
                                  customer: selectedCustomer,
                                });
                              } else if (row.ledgerEntry) {
                                setPrintTarget({
                                  kind: 'voucher',
                                  entry: row.ledgerEntry,
                                  customer: selectedCustomer,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md"
                          >
                            <Printer className="w-3 h-3 text-teal-700" />
                            Print Receipt
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {partyModalEl}
          {voucherModalEl}
          {billModalsEl}
          {printTarget && (
            <ReceiptPrintModal
              store={store}
              target={printTarget}
              onClose={() => setPrintTarget(null)}
            />
          )}
        </div>
      );
    }

    // --- SUB-VIEW: CUSTOMER / PARTY MASTER LIST ---
    const hasPartyFilters =
      partyNameQuery !== '' ||
      partyNumQuery !== '' ||
      typeFilter !== 'all' ||
      balanceFilter !== 'all' ||
      partyDateFrom !== '' ||
      partyDateTo !== '';

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={partyNameQuery}
                onChange={(e) => setPartyNameQuery(e.target.value)}
                placeholder="Filter by Seller / Buyer name, city..."
                className="pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-white w-56 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <input
              type="text"
              value={partyNumQuery}
              onChange={(e) => setPartyNumQuery(e.target.value)}
              placeholder="Filter Phone / GSTIN #"
              className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white w-44 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />

            <div className="flex items-center p-1 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'customer', label: 'Buyers' },
                  { id: 'supplier', label: 'Sellers' },
                  { id: 'both', label: 'Both' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {customers.length > 0 && (
              <SearchableSelect
                ariaLabel="Open Customer History"
                value=""
                onChange={(pickedId) => {
                  if (pickedId) setSelectedCustomerId(pickedId);
                }}
                options={directPartyOptions}
                placeholder="Jump to Existing Customer / Seller History..."
                searchPlaceholder="Filter existing parties by name, phone, GSTIN..."
                filterGroups={[
                  { id: 'all', label: 'All' },
                  { id: 'customer', label: 'Buyers' },
                  { id: 'supplier', label: 'Sellers' },
                ]}
                className="min-w-[260px]"
              />
            )}

            {canManageParties && (
              <button
                type="button"
                onClick={openNewParty}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
              >
                <Plus className="w-3.5 h-3.5" />
                {t.addCustomer}
              </button>
            )}
          </div>
        </div>

        {/* Balance, Date, and Sort Controls */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Balance Filter</label>
            <select
              value={balanceFilter}
              onChange={(e) => setBalanceFilter(e.target.value as typeof balanceFilter)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Balances</option>
              <option value="receivable">Receivable (Dr &gt; 0)</option>
              <option value="payable">Payable (Cr &lt; 0)</option>
              <option value="settled">Settled (Zero)</option>
              <option value="over_limit">Over Credit Limit</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Updated From Date</label>
            <input
              type="date"
              value={partyDateFrom}
              onChange={(e) => setPartyDateFrom(e.target.value)}
              className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Updated To Date</label>
            <input
              type="date"
              value={partyDateTo}
              onChange={(e) => setPartyDateTo(e.target.value)}
              className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Sort Ledgers By</label>
            <div className="flex items-center gap-2">
              <select
                value={`${partySortField}:${partySortDir}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split(':') as [PartySortField, 'asc' | 'desc'];
                  setPartySortField(f);
                  setPartySortDir(d);
                }}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="name:asc">Seller / Buyer Name (A–Z)</option>
                <option value="name:desc">Seller / Buyer Name (Z–A)</option>
                <option value="outstandingBalance:desc">Balance (Highest Receivable First)</option>
                <option value="outstandingBalance:asc">Balance (Highest Payable First)</option>
                <option value="creditLimit:desc">Credit Limit (High–Low)</option>
                <option value="creditLimit:asc">Credit Limit (Low–High)</option>
                <option value="updatedAt:desc">Recently Updated</option>
              </select>
              {hasPartyFilters && (
                <button
                  type="button"
                  onClick={resetPartyFilters}
                  className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
                  title="Reset Filters"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 px-1">
          Showing <strong className="font-mono text-slate-800">{filteredCustomers.length}</strong> of{' '}
          <strong className="font-mono text-slate-800">{customers.length}</strong> ledgers · Click any
          customer to open full details, receipts, cash in/out, pending dues, and print options
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-4 py-3">
                  <button
                    type="button"
                    onClick={() => togglePartySort('name')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Seller / Buyer Name{' '}
                    <SortArrow active={partySortField === 'name'} dir={partySortDir} />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">Contact &amp; Address</th>
                <th className="text-left font-semibold px-3 py-3">GSTIN</th>
                <th className="text-right font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => togglePartySort('creditLimit')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Credit Limit{' '}
                    <SortArrow active={partySortField === 'creditLimit'} dir={partySortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => togglePartySort('outstandingBalance')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Pending Due (Dr/Cr){' '}
                    <SortArrow
                      active={partySortField === 'outstandingBalance'}
                      dir={partySortDir}
                    />
                  </button>
                </th>
                <th className="text-right font-semibold px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    No customer or supplier ledgers match your filters.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const stats = partyActivityMap.get(c.id);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomerId(c.id)}
                          className="text-left group flex items-center gap-3"
                        >
                          <span className={`w-8 h-8 rounded-lg border flex items-center justify-center text-[11px] font-bold shrink-0 ${pickAvatarTile(c.name)}`}>
                            {c.name.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <div className={`font-semibold group-hover:underline ${theme.accentText}`}>
                              {c.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              <span className={c.ledgerType === 'supplier' ? 'text-indigo-700 font-medium' : c.ledgerType === 'customer' ? 'text-teal-700 font-medium' : 'text-amber-700 font-medium'}>
                                {c.ledgerType === 'supplier'
                                  ? 'Seller / Supplier'
                                  : c.ledgerType === 'customer'
                                  ? 'Buyer / Customer'
                                  : 'Buyer & Seller'}
                              </span>
                              {stats
                                ? ` · ${stats.invoiceCount} bills · ${stats.voucherCount} cash entries`
                                : ''}
                              {c.notes ? ` · ${c.notes}` : ''}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        <div className="font-mono">{c.phone || '—'}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                          {c.address || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-indigo-700">
                        {c.gstin || <span className="text-slate-400">Unregistered</span>}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(c.creditLimit, store.currency)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            c.outstandingBalance > 0
                              ? 'font-semibold text-amber-700'
                              : c.outstandingBalance < 0
                              ? 'font-semibold text-rose-700'
                              : 'font-medium text-emerald-700'
                          }
                        >
                          {formatCurrency(Math.abs(c.outstandingBalance), store.currency)}
                        </span>{' '}
                        <span className="text-[10px] text-slate-500">
                          {c.outstandingBalance > 0 ? 'Dr' : c.outstandingBalance < 0 ? 'Cr' : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(c.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                          >
                            <FileText className="w-3 h-3" />
                            History &amp; Receipts
                          </button>
                          {canManageParties && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditParty(c)}
                                className="p-1.5 text-sky-600 hover:text-sky-800 rounded hover:bg-sky-50"
                                title="Edit Party"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteCustomerError(null);
                                  setDeletingCustomer(c);
                                }}
                                className="p-1.5 text-rose-500 hover:text-rose-700 rounded hover:bg-rose-50"
                                title="Inspect Linked Records & Delete Party"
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

        {partyModalEl}
        {voucherModalEl}
        {billModalsEl}
        {printTarget && (
          <ReceiptPrintModal
            store={store}
            target={printTarget}
            onClose={() => setPrintTarget(null)}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // MODE 2: ACCOUNTS (Invoices Register + Daybook Vouchers, all printable)
  // =========================================================================
  const hasAccFilters =
    accPartyFilter !== '' ||
    accNumberFilter !== '' ||
    accProductFilter !== '' ||
    accDateFrom !== '' ||
    accDateTo !== '' ||
    accMinAmount !== '' ||
    accMaxAmount !== '' ||
    invTypeFilter !== 'all' ||
    invStatusFilter !== 'all' ||
    invModeFilter !== 'all' ||
    dayEntryTypeFilter !== 'all' ||
    dayModeFilter !== 'all';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl p-4 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Filtered Cash &amp; Bank Receipts</div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatCurrency(cashSummary.inflow, store.currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-rose-500 rounded-xl p-4 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Filtered Payments &amp; Expenses</div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-700 mt-1">
            {formatCurrency(cashSummary.outflow, store.currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl p-4 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Net Cashbook Position</div>
          <div className={`text-lg font-bold font-mono tabular-nums mt-1 ${cashSummary.net >= 0 ? 'text-indigo-800' : 'text-rose-700'}`}>
            {formatCurrency(cashSummary.net, store.currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-xl p-4 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Wastage / Write-Offs</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
            {formatCurrency(cashSummary.wastage, store.currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-200/80 rounded-lg">
          <button
            type="button"
            onClick={() => setAccountsTab('invoices')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              accountsTab === 'invoices'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Invoices &amp; Bills ({filteredInvoices.length})
          </button>
          <button
            type="button"
            onClick={() => setAccountsTab('daybook')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              accountsTab === 'daybook'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daybook Vouchers ({filteredDaybook.length})
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAccFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg whitespace-nowrap ${
              showAccFilters || hasAccFilters
                ? theme.softSurface + ' ' + theme.accentText
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filters &amp; Sort
          </button>

          {canManageAccounts && (
            <button
              type="button"
              onClick={() => openVoucherForParty(null, 'receipt')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addVoucher}
            </button>
          )}
        </div>
      </div>

      {billFeedback && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          <span>{billFeedback}</span>
          <button type="button" onClick={() => setBillFeedback(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Comprehensive Filter Bar for Invoices & Daybook */}
      {showAccFilters && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Seller / Buyer Name
              </label>
              <ExistingSuggestInput
                value={accPartyFilter}
                onChange={setAccPartyFilter}
                suggestions={existingAccountMeta.partyFilterSuggestions}
                placeholder="Customer, supplier, GSTIN..."
                inputClassName="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Invoice / Voucher Number
              </label>
              <input
                type="text"
                value={accNumberFilter}
                onChange={(e) => setAccNumberFilter(e.target.value)}
                placeholder="INV-2026..., VCH-..."
                className="w-full px-2.5 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>

            {accountsTab === 'invoices' && (
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Product / SKU in Bill
                </label>
                <ExistingSuggestInput
                  value={accProductFilter}
                  onChange={setAccProductFilter}
                  suggestions={existingAccountMeta.productFilterSuggestions}
                  placeholder="Product name, SKU, HSN..."
                  inputClassName="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Date Range (From / To)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={accDateFrom}
                  onChange={(e) => setAccDateFrom(e.target.value)}
                  className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="date"
                  value={accDateTo}
                  onChange={(e) => setAccDateTo(e.target.value)}
                  className="w-1/2 px-1.5 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Amount / Price Range
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  placeholder="Min"
                  value={accMinAmount}
                  onChange={(e) => setAccMinAmount(e.target.value)}
                  className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Max"
                  value={accMaxAmount}
                  onChange={(e) => setAccMaxAmount(e.target.value)}
                  className="w-1/2 px-2 py-2 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            {accountsTab === 'invoices' ? (
              <>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Voucher Type</label>
                  <select
                    value={invTypeFilter}
                    onChange={(e) => setInvTypeFilter(e.target.value as typeof invTypeFilter)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Types</option>
                    <option value="sales">Sales (Buyer)</option>
                    <option value="purchase">Purchase (Seller)</option>
                    <option value="credit_note">Credit Note / Return</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Status</label>
                  <select
                    value={invStatusFilter}
                    onChange={(e) => setInvStatusFilter(e.target.value as typeof invStatusFilter)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Statuses</option>
                    <option value="paid">Paid</option>
                    <option value="unpaid">Unpaid / Pending Credit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={invModeFilter}
                    onChange={(e) => setInvModeFilter(e.target.value as typeof invModeFilter)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Modes</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Sort Invoices By
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={`${invSortField}:${invSortDir}`}
                      onChange={(e) => {
                        const [f, d] = e.target.value.split(':') as [
                          InvoiceSortField,
                          'asc' | 'desc',
                        ];
                        setInvSortField(f);
                        setInvSortDir(d);
                      }}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="createdAt:desc">Date (Newest First)</option>
                      <option value="createdAt:asc">Date (Oldest First)</option>
                      <option value="grandTotal:desc">Total Price (High–Low)</option>
                      <option value="grandTotal:asc">Total Price (Low–High)</option>
                      <option value="totalQty:desc">Total Quantity (High–Low)</option>
                      <option value="totalQty:asc">Total Quantity (Low–High)</option>
                      <option value="customerName:asc">Seller / Buyer Name (A–Z)</option>
                      <option value="invoiceNo:asc">Invoice Number (Asc)</option>
                      <option value="invoiceNo:desc">Invoice Number (Desc)</option>
                    </select>
                    {hasAccFilters && (
                      <button
                        type="button"
                        onClick={resetAccountsFilters}
                        className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 shrink-0"
                        title="Reset Filters"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Entry Type</label>
                  <select
                    value={dayEntryTypeFilter}
                    onChange={(e) =>
                      setDayEntryTypeFilter(e.target.value as typeof dayEntryTypeFilter)
                    }
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Voucher Types</option>
                    <option value="receipt">Receipt (Cash In)</option>
                    <option value="payment">Payment (Cash Out)</option>
                    <option value="expense">Expense</option>
                    <option value="wastage">Wastage / Spoilage</option>
                    <option value="journal">Journal</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Mode</label>
                  <select
                    value={dayModeFilter}
                    onChange={(e) => setDayModeFilter(e.target.value as typeof dayModeFilter)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="all">All Modes</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">
                    Sort Vouchers By
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={`${daySortField}:${daySortDir}`}
                      onChange={(e) => {
                        const [f, d] = e.target.value.split(':') as [
                          DaybookSortField,
                          'asc' | 'desc',
                        ];
                        setDaySortField(f);
                        setDaySortDir(d);
                      }}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="createdAt:desc">Date (Newest First)</option>
                      <option value="createdAt:asc">Date (Oldest First)</option>
                      <option value="amount:desc">Amount (High–Low)</option>
                      <option value="amount:asc">Amount (Low–High)</option>
                      <option value="partyName:asc">Party Name (A–Z)</option>
                      <option value="voucherNo:asc">Voucher Number (Asc)</option>
                    </select>
                    {hasAccFilters && (
                      <button
                        type="button"
                        onClick={resetAccountsFilters}
                        className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 shrink-0"
                        title="Reset Filters"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {accountsTab === 'invoices' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleInvSort('invoiceNo')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Invoice # / Date{' '}
                    <SortArrow
                      active={invSortField === 'invoiceNo' || invSortField === 'createdAt'}
                      dir={invSortDir}
                    />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleInvSort('customerName')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Seller / Buyer{' '}
                    <SortArrow active={invSortField === 'customerName'} dir={invSortDir} />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">Products</th>
                <th className="text-right font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleInvSort('totalQty')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Total Qty{' '}
                    <SortArrow active={invSortField === 'totalQty'} dir={invSortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleInvSort('grandTotal')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Grand Total{' '}
                    <SortArrow active={invSortField === 'grandTotal'} dir={invSortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-4 py-3">Status &amp; Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    No invoices match your active filters.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const totalQty = inv.items.reduce((s, it) => s + it.qty, 0);
                  const linkedCust = findCustomerForInvoice(inv);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNo}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {formatEventDate(inv.billDate, inv.createdAt)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">{inv.customerName}</div>
                        <div className="text-[11px] uppercase font-mono">
                          <span className={inv.voucherType === 'purchase' ? 'text-indigo-700 font-semibold' : inv.voucherType === 'credit_note' ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                            {inv.voucherType}
                          </span>{' '}
                          <span className="text-slate-400">· {inv.paymentMode}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 max-w-xs">
                        <div className="truncate">
                          {inv.items.map((it) => `${it.name} (${it.qty})`).join(', ')}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {totalQty}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatCurrency(inv.grandTotal, store.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inv.paymentStatus === 'paid' ? (
                            <span className="text-emerald-700 font-semibold mr-1">Paid</span>
                          ) : canManageAccounts ? (
                            <button
                              type="button"
                              onClick={() =>
                                void markInvoicePaid(
                                  store.storeId,
                                  inv,
                                  role,
                                  linkedCust,
                                  getTodayInputDate()
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                            >
                              <Check className="w-3 h-3" />
                              Mark Paid
                            </button>
                          ) : (
                            <span className="text-amber-700 font-semibold mr-1">Pending</span>
                          )}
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 rounded-md"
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left font-semibold px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleDaySort('voucherNo')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Voucher # / Date{' '}
                    <SortArrow
                      active={daySortField === 'voucherNo' || daySortField === 'createdAt'}
                      dir={daySortDir}
                    />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">Type</th>
                <th className="text-left font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleDaySort('partyName')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Account Head &amp; Party{' '}
                    <SortArrow active={daySortField === 'partyName'} dir={daySortDir} />
                  </button>
                </th>
                <th className="text-left font-semibold px-3 py-3">Mode</th>
                <th className="text-left font-semibold px-3 py-3">Narration</th>
                <th className="text-right font-semibold px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleDaySort('amount')}
                    className="hover:text-slate-900 whitespace-nowrap"
                  >
                    Amount <SortArrow active={daySortField === 'amount'} dir={daySortDir} />
                  </button>
                </th>
                <th className="text-right font-semibold px-4 py-3">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDaybook.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    No daybook vouchers match the active filters.
                  </td>
                </tr>
              ) : (
                filteredDaybook.map((le) => {
                  const linkedCust = findCustomerForLedger(le);
                  return (
                    <tr key={le.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">
                        <div>{le.voucherNo}</div>
                        <div className="text-[10px] text-slate-400 font-sans">
                          {formatEventDate(le.eventDate, le.createdAt)}
                        </div>
                      </td>
                      <td className="px-3 py-3 capitalize font-medium text-slate-700">
                        {le.entryType === 'receipt'
                          ? 'Cash In (Receipt)'
                          : le.entryType === 'payment'
                          ? 'Cash Out (Payment)'
                          : le.entryType}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">{le.accountHead}</div>
                        <div className="text-[11px] text-slate-500">{le.partyName}</div>
                      </td>
                      <td className="px-3 py-3 uppercase font-mono text-slate-600">
                        {le.paymentMode}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{le.narration || '—'}</td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold tabular-nums ${
                          le.entryType === 'receipt' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {le.entryType === 'receipt' ? '+' : '-'}
                        {formatCurrency(le.amount, store.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintTarget({
                              kind: 'voucher',
                              entry: le,
                              customer: linkedCust,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md"
                        >
                          <Printer className="w-3 h-3 text-teal-700" />
                          Print
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {voucherModalEl}
      {billModalsEl}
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
