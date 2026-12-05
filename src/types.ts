export type BusinessType =
  | 'vegetable_market'
  | 'medical_shop'
  | 'hardware_store'
  | 'clothing_boutique';

export type UserRole = 'owner' | 'manager' | 'cashier' | 'accountant';

export type LanguageCode = 'en' | 'hi' | 'es' | 'ta' | 'ar';

export type WidgetId =
  | 'kpi_revenue'
  | 'low_stock_alerts'
  | 'expiry_watch'
  | 'category_sales'
  | 'gst_liability'
  | 'recent_invoices'
  | 'top_receivables';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  preferredLang: LanguageCode;
  activeStoreId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserMembership {
  storeId: string;
  storeCode?: string;
  storeName: string;
  businessType: BusinessType;
  role: UserRole;
  createdAt?: unknown;
}

export interface StoreProfile {
  storeId: string;
  storeCode?: string;
  ownerId: string;
  name: string;
  businessType: BusinessType;
  gstin: string;
  stateCode: string;
  currency: string;
  address: string;
  phone: string;
  defaultTaxInclusive: boolean;
  widgetConfig: WidgetId[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreCodeLookup {
  storeCode: string;
  storeId: string;
  storeName: string;
  businessType: BusinessType;
  ownerId: string;
  createdAt?: unknown;
}

export interface MemberPermissions {
  createBills: boolean;
  editBills: boolean;
  deleteBills: boolean;
  adjustStock: boolean;
  manageProducts: boolean;
  manageParties: boolean;
  manageAccounts: boolean;
  viewAuditLogs: boolean;
  manageIntegrations: boolean;
}

export interface StoreMember {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'revoked';
  addedBy: string;
  permissions?: MemberPermissions;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AccessRequestStatus = 'pending' | 'approved' | 'rejected';
export type AccessRequestKind = 'join_login' | 'member_add';
export type AssignableRole = Exclude<UserRole, 'owner'>;

export interface StoreAccessRequest {
  id: string;
  storeId: string;
  storeCode?: string;
  storeName: string;
  requesterUid: string;
  requesterEmail: string;
  requesterDisplayName: string;
  requestedRole: AssignableRole;
  requestedPermissions?: MemberPermissions;
  approvedRole?: AssignableRole;
  approvedPermissions?: MemberPermissions;
  requestKind: AccessRequestKind;
  status: AccessRequestStatus;
  message: string;
  requestedByUid: string;
  requestedByName: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserJoinRequest {
  storeId: string;
  storeCode: string;
  storeName: string;
  businessType: BusinessType;
  requestedRole: AssignableRole;
  approvedRole?: AssignableRole;
  status: AccessRequestStatus;
  message: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailApproval {
  storeId: string;
  email: string;
  displayName: string;
  role: AssignableRole;
  permissions: MemberPermissions;
  approvedBy: string;
  createdAt?: unknown;
}

export interface Product {
  id: string;
  storeId: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  gstRate: number;
  hsnCode: string;
  stockQty: number;
  minStockLevel: number;
  batchNo: string;
  expiryDate: string;
  brandOrSalt: string;
  variantSpec: string;
  eventDate?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  storeId: string;
  name: string;
  phone: string;
  email: string;
  gstin: string;
  ledgerType: 'customer' | 'supplier' | 'both';
  creditLimit: number;
  outstandingBalance: number;
  address: string;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceLineItem {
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
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  batchNo: string;
  expiryDate: string;
}

export interface Invoice {
  id: string;
  storeId: string;
  invoiceNo: string;
  voucherType: 'sales' | 'purchase' | 'credit_note';
  customerId: string;
  customerName: string;
  customerGstin: string;
  supplyType: 'intra_state' | 'inter_state';
  paymentMode: 'cash' | 'upi' | 'card' | 'credit';
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  discountTotal: number;
  grandTotal: number;
  items: InvoiceLineItem[];
  prescriptionRef: string;
  alterationNotes: string;
  billDate?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  storeId: string;
  voucherNo: string;
  entryType: 'receipt' | 'payment' | 'expense' | 'journal' | 'wastage';
  accountHead: string;
  partyId: string;
  partyName: string;
  amount: number;
  paymentMode: 'cash' | 'upi' | 'bank' | 'credit';
  narration: string;
  eventDate?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  storeId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  eventDate?: string;
  createdAt?: unknown;
}

export interface IntegrationConfig {
  id: string;
  storeId: string;
  name: string;
  provider: 'webhook' | 'tally_bridge' | 'whatsapp_alert' | 'gst_portal' | 'erp_sync';
  endpointUrl: string;
  eventTrigger: 'invoice_created' | 'low_stock' | 'gstr_exported' | 'all';
  enabled: boolean;
  lastTriggeredAt: string;
  lastStatus: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
