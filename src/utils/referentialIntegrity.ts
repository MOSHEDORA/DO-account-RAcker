import type {
  AuditLog,
  Customer,
  IntegrationConfig,
  Invoice,
  LedgerEntry,
  Product,
  StoreMember,
} from '../types';
import { formatCurrency, formatEventDate } from './gstAndExport';

export interface ForeignKeyDependencyItem {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  amountLabel?: string;
}

export interface ForeignKeyDependencyGroup {
  key: string;
  label: string;
  blocking: boolean;
  description?: string;
  items: ForeignKeyDependencyItem[];
}

export interface DependencyReport {
  entityTypeLabel: string;
  entityName: string;
  entityIdentifier?: string;
  blocked: boolean;
  blockReason?: string;
  totalLinkedCount: number;
  blockingCount: number;
  groups: ForeignKeyDependencyGroup[];
}

function buildSummaryReport(
  entityTypeLabel: string,
  entityName: string,
  entityIdentifier: string | undefined,
  groups: ForeignKeyDependencyGroup[],
  blockReasonWhenBlocked: string
): DependencyReport {
  const nonEmptyGroups = groups.filter((g) => g.items.length > 0);
  const totalLinkedCount = nonEmptyGroups.reduce((sum, g) => sum + g.items.length, 0);
  const blockingCount = nonEmptyGroups
    .filter((g) => g.blocking)
    .reduce((sum, g) => sum + g.items.length, 0);
  const blocked = blockingCount > 0;

  return {
    entityTypeLabel,
    entityName,
    entityIdentifier,
    blocked,
    blockReason: blocked ? blockReasonWhenBlocked : undefined,
    totalLinkedCount,
    blockingCount,
    groups: nonEmptyGroups,
  };
}

export function getMemberDependencies(
  member: StoreMember,
  data: {
    invoices: Invoice[];
    ledgerEntries: LedgerEntry[];
    products: Product[];
    customers: Customer[];
    integrations: IntegrationConfig[];
    auditLogs: AuditLog[];
  },
  currency: string
): DependencyReport {
  const uid = member.uid;

  const taggedInvoices = data.invoices.filter((inv) => inv.createdBy === uid);
  const taggedVouchers = data.ledgerEntries.filter((le) => le.createdBy === uid);
  const taggedProducts = data.products.filter((p) => p.updatedBy === uid);
  const taggedCustomers = data.customers.filter((c) => c.createdBy === uid);
  const taggedIntegrations = data.integrations.filter((cfg) => cfg.createdBy === uid);
  const taggedAuditLogs = data.auditLogs.filter((log) => log.actorUid === uid);

  const groups: ForeignKeyDependencyGroup[] = [
    {
      key: 'member_invoices',
      label: 'Bills & Invoices Created',
      blocking: true,
      description: 'Tax invoices, purchase bills, and credit notes authored by this employee.',
      items: taggedInvoices.map((inv) => ({
        id: inv.id,
        code: inv.invoiceNo,
        title: inv.customerName || 'Walk-in Party',
        subtitle: `${inv.voucherType.replace('_', ' ').toUpperCase()} · ${inv.paymentStatus} · ${formatEventDate(inv.billDate, inv.createdAt)}`,
        amountLabel: formatCurrency(inv.grandTotal, currency),
      })),
    },
    {
      key: 'member_vouchers',
      label: 'Daybook & Ledger Vouchers',
      blocking: true,
      description: 'Cash receipts, supplier payments, expenses, and journal entries posted by this user.',
      items: taggedVouchers.map((le) => ({
        id: le.id,
        code: le.voucherNo,
        title: le.partyName || le.accountHead,
        subtitle: `${le.entryType.toUpperCase()} · ${le.paymentMode.toUpperCase()} · ${formatEventDate(le.eventDate, le.createdAt)}`,
        amountLabel: formatCurrency(le.amount, currency),
      })),
    },
    {
      key: 'member_products',
      label: 'Inventory SKUs Managed',
      blocking: true,
      description: 'Catalog items created or last stock-updated by this employee.',
      items: taggedProducts.map((p) => ({
        id: p.id,
        code: p.sku || p.id.slice(-6),
        title: p.name,
        subtitle: `${p.category || 'General'} · Stock: ${p.stockQty} ${p.unit}`,
        amountLabel: formatCurrency(p.sellingPrice, currency),
      })),
    },
    {
      key: 'member_customers',
      label: 'Customer & Supplier Ledgers Created',
      blocking: true,
      description: 'Party master records created by this user.',
      items: taggedCustomers.map((c) => ({
        id: c.id,
        code: c.ledgerType.toUpperCase(),
        title: c.name,
        subtitle: `${c.phone || 'No phone'}${c.gstin ? ` · GSTIN ${c.gstin}` : ''}`,
        amountLabel:
          Math.abs(c.outstandingBalance) > 0.005
            ? `${formatCurrency(Math.abs(c.outstandingBalance), currency)} ${c.outstandingBalance > 0 ? 'Dr' : 'Cr'}`
            : undefined,
      })),
    },
    {
      key: 'member_integrations',
      label: 'API & Webhook Connectors',
      blocking: true,
      description: 'External connectors registered by this user.',
      items: taggedIntegrations.map((cfg) => ({
        id: cfg.id,
        code: cfg.provider.toUpperCase(),
        title: cfg.name,
        subtitle: `${cfg.eventTrigger} · ${cfg.enabled ? 'Enabled' : 'Paused'}`,
      })),
    },
    {
      key: 'member_audit_logs',
      label: 'Immutable Security Audit Logs',
      blocking: true,
      description: 'Compliance and action history attributed to this user UID.',
      items: taggedAuditLogs.map((log) => ({
        id: log.id,
        code: log.action,
        title: log.summary,
        subtitle: `${log.entityType} · ${formatEventDate(log.eventDate, log.createdAt)}`,
      })),
    },
  ];

  const totalBlocking = groups.reduce((acc, g) => acc + g.items.length, 0);

  return buildSummaryReport(
    'Employee',
    member.displayName || member.email || member.uid,
    member.email ? `${member.role.toUpperCase()} · ${member.email}` : `${member.role.toUpperCase()} · ${member.uid}`,
    groups,
    `${totalBlocking} record(s) are tagged to ${member.displayName || member.uid}. Direct deletion is blocked by foreign-key integrity rules — revoke access instead so billing, stock, and audit history stays intact.`
  );
}

export function getCustomerDependencies(
  customer: Customer,
  data: {
    invoices: Invoice[];
    ledgerEntries: LedgerEntry[];
  },
  currency: string
): DependencyReport {
  const normName = customer.name.trim().toLowerCase();

  const linkedInvoices = data.invoices.filter(
    (inv) =>
      inv.customerId === customer.id ||
      (!inv.customerId && normName.length > 0 && inv.customerName.trim().toLowerCase() === normName)
  );

  const linkedVouchers = data.ledgerEntries.filter(
    (le) =>
      le.partyId === customer.id ||
      (!le.partyId && normName.length > 0 && le.partyName.trim().toLowerCase() === normName)
  );

  const hasPendingDue = Math.abs(customer.outstandingBalance) > 0.005;

  const groups: ForeignKeyDependencyGroup[] = [
    {
      key: 'customer_balance',
      label: 'Open Ledger Balance',
      blocking: true,
      description: 'Outstanding receivable or payable balance must be settled to 0.00 before deleting the party.',
      items: hasPendingDue
        ? [
            {
              id: `${customer.id}_bal`,
              code: customer.outstandingBalance > 0 ? 'RECEIVABLE (Dr)' : 'PAYABLE (Cr)',
              title: customer.name,
              subtitle: `Active ${customer.ledgerType} ledger balance`,
              amountLabel: formatCurrency(Math.abs(customer.outstandingBalance), currency),
            },
          ]
        : [],
    },
    {
      key: 'customer_invoices',
      label: 'Linked Invoices & Bills',
      blocking: true,
      description: 'Sales bills, purchase bills, and credit notes referencing this party.',
      items: linkedInvoices.map((inv) => ({
        id: inv.id,
        code: inv.invoiceNo,
        title: `${inv.voucherType.replace('_', ' ').toUpperCase()} · ${inv.items.length} item(s)`,
        subtitle: `${inv.paymentMode.toUpperCase()} · ${inv.paymentStatus} · ${formatEventDate(inv.billDate, inv.createdAt)}`,
        amountLabel: formatCurrency(inv.grandTotal, currency),
      })),
    },
    {
      key: 'customer_vouchers',
      label: 'Linked Daybook Vouchers',
      blocking: true,
      description: 'Receipts, payments, and journal vouchers tagged to this party.',
      items: linkedVouchers.map((le) => ({
        id: le.id,
        code: le.voucherNo,
        title: le.accountHead,
        subtitle: `${le.entryType.toUpperCase()} · ${le.paymentMode.toUpperCase()} · ${formatEventDate(le.eventDate, le.createdAt)}${le.narration ? ` · ${le.narration}` : ''}`,
        amountLabel: formatCurrency(le.amount, currency),
      })),
    },
  ];

  return buildSummaryReport(
    'Party Ledger',
    customer.name,
    `${customer.ledgerType.toUpperCase()}${customer.phone ? ` · ${customer.phone}` : ''}`,
    groups,
    `Cannot delete party "${customer.name}" while bills, daybook vouchers, or an open balance are tagged to it. Settle the balance and delete linked transactions first.`
  );
}

export function getProductDependencies(
  product: Product,
  data: {
    invoices: Invoice[];
  },
  currency: string
): DependencyReport {
  const linkedInvoices = data.invoices.filter((inv) =>
    inv.items.some(
      (it) =>
        it.productId === product.id ||
        (!it.productId && Boolean(product.sku) && it.sku === product.sku)
    )
  );

  const hasActiveStock = Math.abs(product.stockQty) > 0.0001;

  const groups: ForeignKeyDependencyGroup[] = [
    {
      key: 'product_stock',
      label: 'Active Inventory Valuation',
      blocking: true,
      description: 'Stock quantity on hand must be adjusted to 0 before deleting an inventory SKU.',
      items: hasActiveStock
        ? [
            {
              id: `${product.id}_stock`,
              code: product.sku || 'SKU',
              title: `${product.stockQty} ${product.unit} currently in stock`,
              subtitle: `Category: ${product.category || 'General'} · Min level: ${product.minStockLevel} ${product.unit}`,
              amountLabel: formatCurrency(product.stockQty * product.purchasePrice, currency),
            },
          ]
        : [],
    },
    {
      key: 'product_invoices',
      label: 'Bills Referencing This Product',
      blocking: true,
      description: 'Sales, purchase, and credit note line items referencing this SKU.',
      items: linkedInvoices.map((inv) => {
        const matchedQty = inv.items
          .filter(
            (it) =>
              it.productId === product.id ||
              (!it.productId && Boolean(product.sku) && it.sku === product.sku)
          )
          .reduce((sum, it) => sum + it.qty, 0);
        const matchedTotal = inv.items
          .filter(
            (it) =>
              it.productId === product.id ||
              (!it.productId && Boolean(product.sku) && it.sku === product.sku)
          )
          .reduce((sum, it) => sum + it.lineTotal, 0);
        return {
          id: inv.id,
          code: inv.invoiceNo,
          title: inv.customerName || 'Walk-in Party',
          subtitle: `${inv.voucherType.replace('_', ' ').toUpperCase()} · Qty: ${matchedQty} ${product.unit} · ${formatEventDate(inv.billDate, inv.createdAt)}`,
          amountLabel: formatCurrency(matchedTotal, currency),
        };
      }),
    },
  ];

  return buildSummaryReport(
    'Inventory Item',
    product.name,
    product.sku ? `SKU: ${product.sku}` : undefined,
    groups,
    `Cannot delete "${product.name}" while it has active stock on hand or is referenced in saved bills. Adjust stock to 0 and remove linked bills first.`
  );
}

export function getInvoiceDependencies(
  invoice: Invoice,
  data: {
    invoices: Invoice[];
    customers: Customer[];
    products: Product[];
    ledgerEntries: LedgerEntry[];
  },
  currency: string
): DependencyReport {
  const invNoLower = invoice.invoiceNo.trim().toLowerCase();
  const normCustomer = invoice.customerName.trim().toLowerCase();

  // Dependent bills / credit notes referencing this invoice number
  const referencingBills = data.invoices.filter((other) => {
    if (other.id === invoice.id || invNoLower.length < 2) return false;
    const refText = `${other.prescriptionRef || ''} ${other.alterationNotes || ''}`.toLowerCase();
    return refText.includes(invNoLower);
  });

  // Auto-created settlement vouchers sharing the exact voucherNo & party
  const autoSettlementVouchers = data.ledgerEntries.filter(
    (le) =>
      le.voucherNo === invoice.invoiceNo &&
      (le.partyId === invoice.customerId ||
        le.partyName.trim().toLowerCase() === normCustomer)
  );
  const autoIds = new Set(autoSettlementVouchers.map((le) => le.id));

  // Separate manual vouchers mentioning this invoice number in narration
  const manualLinkedVouchers = data.ledgerEntries.filter(
    (le) =>
      !autoIds.has(le.id) &&
      invNoLower.length >= 2 &&
      (le.voucherNo.toLowerCase() === invNoLower ||
        le.narration.toLowerCase().includes(invNoLower))
  );

  const linkedCustomer =
    data.customers.find((c) => c.id === invoice.customerId) ?? null;

  const signLabel =
    invoice.voucherType === 'purchase' || invoice.voucherType === 'credit_note'
      ? 'deducted from stock'
      : 'added back to stock';

  const groups: ForeignKeyDependencyGroup[] = [
    {
      key: 'inv_referencing_bills',
      label: 'Dependent Credit Notes & Follow-Up Bills',
      blocking: true,
      description: 'Other bills or credit notes explicitly referencing this invoice number.',
      items: referencingBills.map((other) => ({
        id: other.id,
        code: other.invoiceNo,
        title: other.customerName || 'Party',
        subtitle: `${other.voucherType.replace('_', ' ').toUpperCase()} · ${formatEventDate(other.billDate, other.createdAt)}`,
        amountLabel: formatCurrency(other.grandTotal, currency),
      })),
    },
    {
      key: 'inv_manual_vouchers',
      label: 'Manual Payment / Receipt Vouchers',
      blocking: true,
      description: 'Separate daybook vouchers referencing this bill number that will not auto-reverse.',
      items: manualLinkedVouchers.map((le) => ({
        id: le.id,
        code: le.voucherNo,
        title: le.partyName || le.accountHead,
        subtitle: `${le.entryType.toUpperCase()} · ${le.narration || formatEventDate(le.eventDate, le.createdAt)}`,
        amountLabel: formatCurrency(le.amount, currency),
      })),
    },
    {
      key: 'inv_customer',
      label: 'Linked Party Ledger (Atomic Reversal)',
      blocking: false,
      description:
        invoice.paymentStatus !== 'paid'
          ? 'Unpaid balance impact on this party will be automatically reversed upon deletion.'
          : 'Linked party record (bill was marked paid).',
      items: linkedCustomer
        ? [
            {
              id: linkedCustomer.id,
              code: linkedCustomer.ledgerType.toUpperCase(),
              title: linkedCustomer.name,
              subtitle:
                invoice.paymentStatus !== 'paid'
                  ? `Current balance: ${formatCurrency(Math.abs(linkedCustomer.outstandingBalance), currency)} ${linkedCustomer.outstandingBalance >= 0 ? 'Dr' : 'Cr'} · Reverses ${formatCurrency(invoice.grandTotal, currency)}`
                  : `Current balance: ${formatCurrency(Math.abs(linkedCustomer.outstandingBalance), currency)} ${linkedCustomer.outstandingBalance >= 0 ? 'Dr' : 'Cr'}`,
              amountLabel:
                invoice.paymentStatus !== 'paid'
                  ? formatCurrency(invoice.grandTotal, currency)
                  : undefined,
            },
          ]
        : [],
    },
    {
      key: 'inv_products',
      label: 'Linked Inventory Items (Atomic Stock Reversal)',
      blocking: false,
      description: `Line item quantities will be automatically ${signLabel} upon confirmation.`,
      items: invoice.items.map((it, idx) => {
        const matchedProd = data.products.find((p) => p.id === it.productId);
        return {
          id: `${it.productId || idx}_${idx}`,
          code: it.sku || 'ITEM',
          title: it.name,
          subtitle: `Bill Qty: ${it.qty} ${it.unit} (${signLabel})${matchedProd ? ` · Current stock: ${matchedProd.stockQty} ${matchedProd.unit}` : ''}`,
          amountLabel: formatCurrency(it.lineTotal, currency),
        };
      }),
    },
    {
      key: 'inv_auto_settlements',
      label: 'Auto-Linked Settlement Vouchers (Cascade Reversal)',
      blocking: false,
      description: 'Auto-created settlement entries tied to this bill number will be reversed together.',
      items: autoSettlementVouchers.map((le) => ({
        id: le.id,
        code: le.voucherNo,
        title: le.accountHead,
        subtitle: `${le.entryType.toUpperCase()} · ${le.paymentMode.toUpperCase()} · ${le.narration || formatEventDate(le.eventDate, le.createdAt)}`,
        amountLabel: formatCurrency(le.amount, currency),
      })),
    },
  ];

  return buildSummaryReport(
    invoice.voucherType.replace('_', ' ').toUpperCase(),
    invoice.invoiceNo,
    `${invoice.customerName} · ${formatCurrency(invoice.grandTotal, currency)}`,
    groups,
    `Cannot delete ${invoice.invoiceNo} because dependent credit notes or manual payment vouchers reference it. Remove those linked records first.`
  );
}
