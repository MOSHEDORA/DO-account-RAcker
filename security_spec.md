# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **PII Isolation**: User profiles (`/users/{userId}`) and membership indexes (`/users/{userId}/memberships/{storeId}`) are strictly readable and writable only by the owning verified user (`request.auth.uid == userId`) or bootstrapped admin.
2. **Master Gate RBAC**: Every sub-resource under `/stores/{storeId}/...` requires an active membership document at `/stores/{storeId}/members/{request.auth.uid}` with `status == 'active'` and an authorized role (`owner`, `manager`, `cashier`, `accountant`).
3. **Immutable Ownership & Timestamps**: `ownerId`, `createdBy`, `actorUid`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
4. **Role Escalation Prevention**: Only a store `owner` can create or modify `/stores/{storeId}/members/{memberUid}` after initial store creation. During store creation, a user can only bootstrap their own UID as `owner` if they are the `ownerId` of `/stores/{storeId}`.
5. **Immutable Audit Trail**: Entries in `/stores/{storeId}/auditLogs/{logId}` are append-only (`allow update, delete: if false;`) and `actorUid` must equal `request.auth.uid`.
6. **Cashier Restrictions**: A `cashier` can read products/customers/invoices, create `sales` invoices, and decrement product `stockQty`, but cannot delete products, change store settings, or modify RBAC members/integrations.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/stores/s1/products/p1` with `auth == null`.
2. **Unverified Email Admin Spoof**: Token with `email: 'pauljoshidoddi0@gmail.com'` and `email_verified: false`.
3. **Shadow Field Injection**: Creating a product with an extra `isVerified: true` field not in `hasOnly([...])`.
4. **Self-Role Escalation**: A `cashier` updating `/stores/s1/members/cashierUid` to `role: 'owner'`.
5. **Cross-Tenant List Scraping**: Querying `/stores` without `ownerId == request.auth.uid`.
6. **Resource Poisoning (Oversized ID)**: Creating `/stores/s1/products/<200-char-id>` or invalid characters `$%^`.
7. **Timestamp Forgery**: Creating an invoice with a backdated `createdAt` instead of `request.serverTimestamp()`.
8. **Actor Spoofing in Audit Log**: Creating an audit log entry with `actorUid: 'victim_uid'` instead of `request.auth.uid`.
9. **Audit Log Tampering**: Updating or deleting an existing `/stores/s1/auditLogs/log1` document.
10. **PII Leak**: Reading `/users/otherUserId` as a signed-in non-owner user.
11. **Unbounded Array Bomb**: Creating an invoice with 100+ items in `items` (exceeds `size() <= 50`).
12. **Terminal Invoice Tampering**: Updating `grandTotal` or `items` on an already-`paid` invoice by a `cashier`.
