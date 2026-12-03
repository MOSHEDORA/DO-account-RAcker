import type { MemberPermissions, StoreMember, UserRole } from '../types';

export const PERMISSION_DEFINITIONS: Array<{
  key: keyof MemberPermissions;
  label: string;
  description: string;
}> = [
  {
    key: 'createBills',
    label: 'Create Sales & Purchase Bills',
    description: 'Generate POS invoices, purchase bills, and credit notes',
  },
  {
    key: 'editBills',
    label: 'Edit Sales & Purchase Bills',
    description: 'Modify existing sales/purchase bills, items, prices, and payment status',
  },
  {
    key: 'deleteBills',
    label: 'Delete Sales & Purchase Bills',
    description: 'Delete sales/purchase bills with automatic stock and party balance reversal',
  },
  {
    key: 'adjustStock',
    label: 'Stock Adjustment',
    description: 'Perform physical audit count adjustments, wastage write-offs, and stock corrections',
  },
  {
    key: 'manageProducts',
    label: 'Manage Inventory SKUs',
    description: 'Add, edit, or delete products, pricing, and GST/HSN settings',
  },
  {
    key: 'manageParties',
    label: 'Manage Customers & Sellers',
    description: 'Create, edit, or delete customer and supplier master ledgers',
  },
  {
    key: 'manageAccounts',
    label: 'Accounts & Cashbook Vouchers',
    description: 'Record cash in/out vouchers and mark unpaid credit invoices as settled',
  },
  {
    key: 'viewAuditLogs',
    label: 'View Audit Logs',
    description: 'Inspect immutable staff activity and historical edit/delete audit logs',
  },
  {
    key: 'manageIntegrations',
    label: 'Manage API & Webhooks',
    description: 'Test webhooks and configure third-party Tally/WhatsApp/GST bridges',
  },
];

export function getDefaultPermissions(role: UserRole): MemberPermissions {
  switch (role) {
    case 'owner':
      return {
        createBills: true,
        editBills: true,
        deleteBills: true,
        adjustStock: true,
        manageProducts: true,
        manageParties: true,
        manageAccounts: true,
        viewAuditLogs: true,
        manageIntegrations: true,
      };
    case 'manager':
      return {
        createBills: true,
        editBills: true,
        deleteBills: false,
        adjustStock: true,
        manageProducts: true,
        manageParties: true,
        manageAccounts: true,
        viewAuditLogs: true,
        manageIntegrations: true,
      };
    case 'accountant':
      return {
        createBills: false,
        editBills: true,
        deleteBills: false,
        adjustStock: false,
        manageProducts: false,
        manageParties: true,
        manageAccounts: true,
        viewAuditLogs: true,
        manageIntegrations: false,
      };
    case 'cashier':
    default:
      return {
        createBills: true,
        editBills: false,
        deleteBills: false,
        adjustStock: false,
        manageProducts: false,
        manageParties: true,
        manageAccounts: false,
        viewAuditLogs: false,
        manageIntegrations: false,
      };
  }
}

export function resolveMemberPermissions(
  member: StoreMember | null | undefined,
  fallbackRole: UserRole
): MemberPermissions {
  const effectiveRole = member?.role ?? fallbackRole;
  if (effectiveRole === 'owner') {
    return getDefaultPermissions('owner');
  }
  const defaults = getDefaultPermissions(effectiveRole);
  if (!member?.permissions) {
    return defaults;
  }
  return {
    createBills: Boolean(member.permissions.createBills),
    editBills: Boolean(member.permissions.editBills),
    deleteBills: Boolean(member.permissions.deleteBills),
    adjustStock: Boolean(member.permissions.adjustStock),
    manageProducts: Boolean(member.permissions.manageProducts),
    manageParties: Boolean(member.permissions.manageParties),
    manageAccounts: Boolean(member.permissions.manageAccounts),
    viewAuditLogs: Boolean(member.permissions.viewAuditLogs),
    manageIntegrations: Boolean(member.permissions.manageIntegrations),
  };
}
