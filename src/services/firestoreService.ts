import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { getDefaultPermissions } from '../config/permissions';
import { VERTICAL_CONFIGS } from '../config/verticals';
import type {
  AssignableRole,
  BusinessType,
  Customer,
  EmailApproval,
  IntegrationConfig,
  Invoice,
  LanguageCode,
  LedgerEntry,
  MemberPermissions,
  Product,
  StoreAccessRequest,
  StoreCodeLookup,
  StoreMember,
  StoreProfile,
  UserRole,
  WidgetId,
} from '../types';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(value: string | undefined | null, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function clampNum(value: number | undefined | null, min = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, n);
}

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const BUSINESS_CODE_PREFIX: Record<BusinessType, string> = {
  vegetable_market: 'VEG',
  medical_shop: 'MED',
  hardware_store: 'HRD',
  clothing_boutique: 'CLT',
};

export function normalizeStoreCode(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '');
  if (/^[A-Z]{3}[2-9A-Z]{4}$/.test(cleaned)) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
  }
  return cleaned;
}

function deriveCodePrefix(businessType: BusinessType, storeName?: string): string {
  const letters = String(storeName ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (letters.length >= 3) {
    return letters.slice(0, 3);
  }
  return BUSINESS_CODE_PREFIX[businessType] || 'STR';
}

function randomCodeSuffix(len = 4): string {
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

async function allocateUniqueStoreCode(businessType: BusinessType, storeName?: string): Promise<string> {
  const prefix = deriveCodePrefix(businessType, storeName);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = `${prefix}-${randomCodeSuffix(attempt < 4 ? 4 : 5)}`;
    try {
      const snap = await getDoc(doc(db, 'storeCodes', candidate));
      if (!snap.exists()) return candidate;
    } catch {
      return candidate;
    }
  }
  return `${prefix}-${randomCodeSuffix(6)}`;
}

function sanitizePermissions(perms: MemberPermissions): MemberPermissions {
  return {
    createBills: Boolean(perms.createBills),
    editBills: Boolean(perms.editBills),
    deleteBills: Boolean(perms.deleteBills),
    adjustStock: Boolean(perms.adjustStock),
    manageProducts: Boolean(perms.manageProducts),
    manageParties: Boolean(perms.manageParties),
    manageAccounts: Boolean(perms.manageAccounts),
    viewAuditLogs: Boolean(perms.viewAuditLogs),
    manageIntegrations: Boolean(perms.manageIntegrations),
  };
}

export async function resolveStoreByCodeOrId(input: string): Promise<{
  storeId: string;
  storeCode: string;
  storeName: string;
  businessType: BusinessType | null;
  matchedBy: 'code' | 'id';
}> {
  const raw = clampStr(input, 128);
  if (!raw) {
    throw new Error('Please enter an Easy Store Code or Store ID.');
  }
  const normalizedCode = normalizeStoreCode(raw);

  if (normalizedCode.length >= 4 && normalizedCode.length <= 24 && /^[A-Z0-9_-]+$/.test(normalizedCode)) {
    try {
      const codeSnap = await getDoc(doc(db, 'storeCodes', normalizedCode));
      if (codeSnap.exists()) {
        const data = codeSnap.data() as StoreCodeLookup;
        return {
          storeId: data.storeId,
          storeCode: data.storeCode,
          storeName: data.storeName,
          businessType: data.businessType,
          matchedBy: 'code',
        };
      }
    } catch {
      // Fallback to Store ID matching below
    }
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(raw)) {
    throw new Error('Store Code or Store ID may only contain letters, numbers, hyphens, or underscores.');
  }

  return {
    storeId: raw,
    storeCode: '',
    storeName: '',
    businessType: null,
    matchedBy: 'id',
  };
}

export async function ensureUserProfile(preferredLang: LanguageCode = 'en'): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Store User', 100),
        email: clampStr(user.email || 'user@example.com', 160),
        preferredLang,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserPreferences(data: {
  preferredLang?: LanguageCode;
  activeStoreId?: string;
  displayName?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.preferredLang) payload.preferredLang = data.preferredLang;
    if (data.activeStoreId) payload.activeStoreId = clampStr(data.activeStoreId, 128);
    if (data.displayName) payload.displayName = clampStr(data.displayName, 100);
    await updateDoc(doc(db, 'users', user.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createStoreProfile(params: {
  name: string;
  businessType: BusinessType;
  gstin: string;
  stateCode: string;
  currency: string;
  address: string;
  phone: string;
  defaultTaxInclusive: boolean;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const storeId = makeSafeId('store');
  const vertical = VERTICAL_CONFIGS[params.businessType];
  const cleanName = clampStr(params.name, 100) || 'My Retail Store';
  const storeCode = await allocateUniqueStoreCode(params.businessType, cleanName);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stores', storeId), {
      storeId,
      storeCode,
      ownerId: user.uid,
      name: cleanName,
      businessType: params.businessType,
      gstin: clampStr(params.gstin.toUpperCase(), 15),
      stateCode: clampStr(params.stateCode || '27-MH', 20),
      currency: clampStr(params.currency || 'INR', 8),
      address: clampStr(params.address, 240),
      phone: clampStr(params.phone, 24),
      defaultTaxInclusive: Boolean(params.defaultTaxInclusive),
      widgetConfig: vertical.defaultWidgets,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'storeCodes', storeCode), {
      storeCode,
      storeId,
      storeName: cleanName,
      businessType: params.businessType,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'stores', storeId, 'members', user.uid), {
      uid: user.uid,
      email: clampStr(user.email || '', 160),
      displayName: clampStr(user.displayName || 'Store Owner', 100),
      role: 'owner',
      status: 'active',
      addedBy: user.uid,
      permissions: getDefaultPermissions('owner'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', user.uid, 'memberships', storeId), {
      storeId,
      storeCode,
      storeName: cleanName,
      businessType: params.businessType,
      role: 'owner',
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await updateUserPreferences({ activeStoreId: storeId });

    // Audit log after membership exists for subcollection Master Gate
    const logId = makeSafeId('log');
    await setDoc(doc(db, 'stores', storeId, 'auditLogs', logId), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || 'Store Owner', 100),
      actorRole: 'owner',
      action: 'STORE_CREATED',
      entityType: 'store',
      entityId: storeId,
      summary: clampStr(`Created ${vertical.shortLabel} store "${cleanName}" (Code: ${storeCode})`, 300),
      createdAt: serverTimestamp(),
    });

    return storeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}

export async function ensureStoreCode(store: StoreProfile): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const canEdit =
    store.ownerId === user.uid ||
    (user.emailVerified && user.email?.toLowerCase() === 'pauljoshidoddi0@gmail.com');
  if (!canEdit) return store.storeCode ?? null;

  try {
    const code = store.storeCode || (await allocateUniqueStoreCode(store.businessType, store.name));
    const codeRef = doc(db, 'storeCodes', code);
    const codeSnap = await getDoc(codeRef);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!store.storeCode) {
      batch.update(doc(db, 'stores', store.storeId), {
        storeCode: code,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!codeSnap.exists()) {
      batch.set(codeRef, {
        storeCode: code,
        storeId: store.storeId,
        storeName: clampStr(store.name, 100) || 'My Retail Store',
        businessType: store.businessType,
        ownerId: store.ownerId,
        createdAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
    return code;
  } catch {
    return store.storeCode ?? null;
  }
}

export async function regenerateStoreCode(store: StoreProfile, actorRole: UserRole): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const newCode = await allocateUniqueStoreCode(store.businessType, store.name);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'storeCodes', newCode), {
      storeCode: newCode,
      storeId: store.storeId,
      storeName: clampStr(store.name, 100) || 'My Retail Store',
      businessType: store.businessType,
      ownerId: store.ownerId,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'stores', store.storeId), {
      storeCode: newCode,
      updatedAt: serverTimestamp(),
    });
    if (store.storeCode && store.storeCode !== newCode) {
      batch.delete(doc(db, 'storeCodes', store.storeCode));
    }
    batch.set(doc(db, 'stores', store.storeId, 'auditLogs', makeSafeId('log')), {
      storeId: store.storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Owner', 100),
      actorRole,
      action: 'STORE_CODE_UPDATED',
      entityType: 'store',
      entityId: store.storeId,
      summary: clampStr(`Updated Easy Store Code to ${newCode}`, 300),
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    try {
      await updateDoc(doc(db, 'users', user.uid, 'memberships', store.storeId), {
        storeCode: newCode,
      });
    } catch {
      // Non-fatal membership index code sync
    }
    return newCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${store.storeId}`);
  }
}

async function activateVerifiedMemberSession(
  storeId: string,
  memberRole: UserRole
): Promise<StoreProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const storeSnap = await getDoc(doc(db, 'stores', storeId));
  if (!storeSnap.exists()) {
    throw new Error('Store not found.');
  }
  const storeData = storeSnap.data() as StoreProfile;
  const membershipRef = doc(db, 'users', user.uid, 'memberships', storeId);
  const membershipSnap = await getDoc(membershipRef);

  if (membershipSnap.exists()) {
    await updateDoc(membershipRef, {
      ...(storeData.storeCode ? { storeCode: storeData.storeCode } : {}),
      storeName: clampStr(storeData.name, 100),
      businessType: storeData.businessType,
      role: memberRole,
    });
  } else {
    await setDoc(membershipRef, {
      storeId,
      ...(storeData.storeCode ? { storeCode: storeData.storeCode } : {}),
      storeName: clampStr(storeData.name, 100),
      businessType: storeData.businessType,
      role: memberRole,
      createdAt: serverTimestamp(),
    });
  }
  await updateUserPreferences({ activeStoreId: storeId });
  return storeData;
}

async function tryClaimEmailApproval(storeId: string): Promise<StoreMember | null> {
  const user = auth.currentUser;
  if (!user || !user.email) return null;
  const cleanEmail = user.email.trim().toLowerCase();
  const approvalRef = doc(db, 'stores', storeId, 'emailApprovals', cleanEmail);
  try {
    const approvalSnap = await getDoc(approvalRef);
    if (!approvalSnap.exists()) return null;
    const approval = approvalSnap.data() as EmailApproval;
    const memberRef = doc(db, 'stores', storeId, 'members', user.uid);
    const displayName = clampStr(user.displayName || approval.displayName || cleanEmail, 100);
    const perms = sanitizePermissions(approval.permissions);

    await setDoc(memberRef, {
      uid: user.uid,
      email: cleanEmail,
      displayName,
      role: approval.role,
      status: 'active',
      addedBy: approval.approvedBy,
      permissions: perms,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await deleteDoc(approvalRef);
    } catch {
      // Non-fatal cleanup
    }

    return {
      uid: user.uid,
      email: cleanEmail,
      displayName,
      role: approval.role,
      status: 'active',
      addedBy: approval.approvedBy,
      permissions: perms,
    };
  } catch {
    return null;
  }
}

export async function joinExistingStore(storeCodeOrIdInput: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const resolved = await resolveStoreByCodeOrId(storeCodeOrIdInput);
  const storeId = resolved.storeId;

  try {
    const memberSnap = await getDoc(doc(db, 'stores', storeId, 'members', user.uid));
    let memberData: StoreMember | null = memberSnap.exists() ? (memberSnap.data() as StoreMember) : null;

    if (!memberData) {
      memberData = await tryClaimEmailApproval(storeId);
    }

    if (!memberData) {
      throw new Error('Access has not been approved yet. Submit an Access Request below so Admin can approve your account.');
    }
    if (memberData.status !== 'active') {
      throw new Error('Your access to this store is currently revoked.');
    }

    await activateVerifiedMemberSession(storeId, memberData.role);
    return storeId;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `stores/${storeId}/members/${user.uid}`);
  }
}

export async function requestStoreAccess(params: {
  codeOrId: string;
  requestedRole: AssignableRole;
  message: string;
}): Promise<{
  outcome: 'joined' | 'requested';
  storeId: string;
  storeCode: string;
  storeName: string;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const resolved = await resolveStoreByCodeOrId(params.codeOrId);
  const storeId = resolved.storeId;

  try {
    const memberSnap = await getDoc(doc(db, 'stores', storeId, 'members', user.uid));
    if (memberSnap.exists()) {
      const existingMember = memberSnap.data() as StoreMember;
      if (existingMember.status === 'active') {
        const storeData = await activateVerifiedMemberSession(storeId, existingMember.role);
        return {
          outcome: 'joined',
          storeId,
          storeCode: storeData.storeCode || resolved.storeCode,
          storeName: storeData.name,
        };
      }
      throw new Error('Your access to this store is currently revoked. Ask the Store Admin to restore it.');
    }

    const claimed = await tryClaimEmailApproval(storeId);
    if (claimed) {
      const storeData = await activateVerifiedMemberSession(storeId, claimed.role);
      return {
        outcome: 'joined',
        storeId,
        storeCode: storeData.storeCode || resolved.storeCode,
        storeName: storeData.name,
      };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.includes('currently revoked')
    ) {
      throw err;
    }
    // Continue to access request flow if member read returned permission-denied for non-member
  }

  const reqRef = doc(db, 'stores', storeId, 'accessRequests', user.uid);
  const userReqRef = doc(db, 'users', user.uid, 'joinRequests', storeId);
  const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'Team Member', 100);
  const cleanEmail = clampStr(user.email || '', 160).toLowerCase();
  const displayStoreName = clampStr(resolved.storeName || storeId, 100);
  const cleanMsg = clampStr(params.message, 240);

  let existingReq = false;
  let existingUserReq = false;
  try {
    const [rSnap, uSnap] = await Promise.all([getDoc(reqRef), getDoc(userReqRef)]);
    existingReq = rSnap.exists();
    existingUserReq = uSnap.exists();
  } catch {
    // Treat as new request
  }

  try {
    const batch = writeBatch(db);
    if (existingReq) {
      batch.update(reqRef, {
        storeCode: resolved.storeCode,
        storeName: displayStoreName,
        requesterEmail: cleanEmail,
        requesterDisplayName: displayName,
        requestedRole: params.requestedRole,
        message: cleanMsg,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reqRef, {
        storeId,
        storeCode: resolved.storeCode,
        storeName: displayStoreName,
        requesterUid: user.uid,
        requesterEmail: cleanEmail,
        requesterDisplayName: displayName,
        requestedRole: params.requestedRole,
        requestedPermissions: sanitizePermissions(getDefaultPermissions(params.requestedRole)),
        requestKind: 'join_login',
        status: 'pending',
        message: cleanMsg,
        requestedByUid: user.uid,
        requestedByName: displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (existingUserReq) {
      batch.update(userReqRef, {
        storeCode: resolved.storeCode,
        storeName: displayStoreName,
        businessType: resolved.businessType || 'medical_shop',
        requestedRole: params.requestedRole,
        message: cleanMsg,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userReqRef, {
        storeId,
        storeCode: resolved.storeCode,
        storeName: displayStoreName,
        businessType: resolved.businessType || 'medical_shop',
        requestedRole: params.requestedRole,
        status: 'pending',
        message: cleanMsg,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      outcome: 'requested',
      storeId,
      storeCode: resolved.storeCode,
      storeName: displayStoreName,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Missing or insufficient permissions')) {
      throw new Error('Store Code or Store ID was not found. Double-check the Easy Store Code with your store Admin.');
    }
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/accessRequests/${user.uid}`);
  }
}

export async function requestAddNewPerson(
  store: StoreProfile,
  person: {
    uid?: string;
    displayName: string;
    email: string;
    role: AssignableRole;
    permissions: MemberPermissions;
    message?: string;
  },
  actorRole: UserRole
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const cleanUid = clampStr(person.uid, 128);
  if (cleanUid && !/^[a-zA-Z0-9_-]+$/.test(cleanUid)) {
    throw new Error('Optional UID may only contain letters, numbers, underscores, or hyphens.');
  }
  const cleanEmail = clampStr(person.email, 160).toLowerCase();
  const cleanName = clampStr(person.displayName, 100);
  if (!cleanName) throw new Error('Staff Display Name is required.');
  if (!cleanEmail && !cleanUid) throw new Error('Please provide Staff Email or User UID.');

  const requestId = makeSafeId('req');
  const sanitizedPerms = sanitizePermissions(person.permissions);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stores', store.storeId, 'accessRequests', requestId), {
      storeId: store.storeId,
      storeCode: store.storeCode || '',
      storeName: clampStr(store.name, 100),
      requesterUid: cleanUid,
      requesterEmail: cleanEmail,
      requesterDisplayName: cleanName,
      requestedRole: person.role,
      requestedPermissions: sanitizedPerms,
      requestKind: 'member_add',
      status: 'pending',
      message: clampStr(person.message || `Request to add ${cleanName} as ${person.role}`, 240),
      requestedByUid: user.uid,
      requestedByName: clampStr(user.displayName || user.email || 'Team Manager', 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'stores', store.storeId, 'auditLogs', makeSafeId('log')), {
      storeId: store.storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Team Manager', 100),
      actorRole,
      action: 'ACCESS_REQUEST_CREATED',
      entityType: 'accessRequest',
      entityId: requestId,
      summary: clampStr(
        `Submitted Admin approval request to add ${cleanName} (${cleanEmail || cleanUid}) as ${person.role}`,
        300
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${store.storeId}/accessRequests/${requestId}`);
  }
}

export async function reviewStoreAccessRequest(
  store: StoreProfile,
  req: StoreAccessRequest,
  decision: 'approved' | 'rejected',
  actorRole: UserRole,
  approvedRole?: AssignableRole,
  approvedPermissions?: MemberPermissions
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const finalRole: AssignableRole = approvedRole ?? req.requestedRole;
  const finalPerms = sanitizePermissions(
    approvedPermissions ?? req.requestedPermissions ?? getDefaultPermissions(finalRole)
  );
  const reviewerName = clampStr(user.displayName || user.email || 'Admin', 100);

  let memberExists = false;
  let userJoinReqExists = false;

  if (req.requesterUid) {
    try {
      const mSnap = await getDoc(doc(db, 'stores', store.storeId, 'members', req.requesterUid));
      memberExists = mSnap.exists();
    } catch {
      memberExists = false;
    }
    if (req.requestKind === 'join_login') {
      try {
        const jSnap = await getDoc(doc(db, 'users', req.requesterUid, 'joinRequests', store.storeId));
        userJoinReqExists = jSnap.exists();
      } catch {
        userJoinReqExists = false;
      }
    }
  }

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'stores', store.storeId, 'accessRequests', req.id), {
      status: decision,
      ...(decision === 'approved'
        ? { approvedRole: finalRole, approvedPermissions: finalPerms }
        : {}),
      reviewedByUid: user.uid,
      reviewedByName: reviewerName,
      updatedAt: serverTimestamp(),
    });

    if (decision === 'approved') {
      if (req.requesterUid) {
        const memberRef = doc(db, 'stores', store.storeId, 'members', req.requesterUid);
        if (memberExists) {
          batch.update(memberRef, {
            displayName: clampStr(req.requesterDisplayName, 100),
            role: finalRole,
            status: 'active',
            permissions: finalPerms,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(memberRef, {
            uid: req.requesterUid,
            email: clampStr(req.requesterEmail, 160).toLowerCase(),
            displayName: clampStr(req.requesterDisplayName, 100),
            role: finalRole,
            status: 'active',
            addedBy: user.uid,
            permissions: finalPerms,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (req.requesterEmail) {
        const cleanEmail = req.requesterEmail.trim().toLowerCase();
        batch.set(doc(db, 'stores', store.storeId, 'emailApprovals', cleanEmail), {
          storeId: store.storeId,
          email: cleanEmail,
          displayName: clampStr(req.requesterDisplayName, 100),
          role: finalRole,
          permissions: finalPerms,
          approvedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (userJoinReqExists && req.requesterUid) {
        batch.update(doc(db, 'users', req.requesterUid, 'joinRequests', store.storeId), {
          status: 'approved',
          approvedRole: finalRole,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (userJoinReqExists && req.requesterUid) {
      batch.update(doc(db, 'users', req.requesterUid, 'joinRequests', store.storeId), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', store.storeId, 'auditLogs', makeSafeId('log')), {
      storeId: store.storeId,
      actorUid: user.uid,
      actorName: reviewerName,
      actorRole,
      action: decision === 'approved' ? 'ACCESS_REQUEST_APPROVED' : 'ACCESS_REQUEST_REJECTED',
      entityType: 'accessRequest',
      entityId: req.id,
      summary: clampStr(
        `${decision === 'approved' ? 'Approved' : 'Rejected'} ${req.requestKind === 'join_login' ? 'login' : 'add-person'} request for ${req.requesterDisplayName} (${req.requesterEmail || req.requesterUid}) as ${finalRole}`,
        300
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${store.storeId}/accessRequests/${req.id}`);
  }
}

export async function dismissUserJoinRequest(storeId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'joinRequests', storeId));
  } catch {
    // Non-fatal
  }
}

export async function syncOwnedStoreMembership(store: StoreProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user || store.ownerId !== user.uid) return;
  try {
    const memberRef = doc(db, 'stores', store.storeId, 'members', user.uid);
    const membershipRef = doc(db, 'users', user.uid, 'memberships', store.storeId);
    const [memberSnap, membershipSnap] = await Promise.all([getDoc(memberRef), getDoc(membershipRef)]);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!memberSnap.exists()) {
      batch.set(memberRef, {
        uid: user.uid,
        email: clampStr(user.email || '', 160),
        displayName: clampStr(user.displayName || 'Store Owner', 100),
        role: 'owner',
        status: 'active',
        addedBy: user.uid,
        permissions: getDefaultPermissions('owner'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!membershipSnap.exists()) {
      batch.set(membershipRef, {
        storeId: store.storeId,
        ...(store.storeCode ? { storeCode: store.storeCode } : {}),
        storeName: clampStr(store.name, 100) || 'My Retail Store',
        businessType: store.businessType,
        role: 'owner',
        createdAt: serverTimestamp(),
      });
      hasWrites = true;
    } else {
      const mData = membershipSnap.data();
      const nameChanged = mData?.storeName !== store.name;
      const codeChanged = Boolean(store.storeCode && mData?.storeCode !== store.storeCode);
      if (nameChanged || codeChanged) {
        batch.update(membershipRef, {
          storeName: clampStr(store.name, 100) || 'My Retail Store',
          ...(store.storeCode ? { storeCode: store.storeCode } : {}),
        });
        hasWrites = true;
      }
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch {
    // Non-fatal background membership reconciliation
  }
}

export async function updateStoreSettings(
  storeId: string,
  updates: Partial<Pick<StoreProfile, 'name' | 'gstin' | 'stateCode' | 'currency' | 'address' | 'phone' | 'defaultTaxInclusive' | 'widgetConfig'>>,
  actorRole: UserRole,
  currentStoreCode?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) payload.name = clampStr(updates.name, 100);
    if (updates.gstin !== undefined) payload.gstin = clampStr(updates.gstin.toUpperCase(), 15);
    if (updates.stateCode !== undefined) payload.stateCode = clampStr(updates.stateCode, 20);
    if (updates.currency !== undefined) payload.currency = clampStr(updates.currency, 8);
    if (updates.address !== undefined) payload.address = clampStr(updates.address, 240);
    if (updates.phone !== undefined) payload.phone = clampStr(updates.phone, 24);
    if (updates.defaultTaxInclusive !== undefined) payload.defaultTaxInclusive = Boolean(updates.defaultTaxInclusive);
    if (updates.widgetConfig !== undefined) payload.widgetConfig = updates.widgetConfig.slice(0, 12);

    batch.update(doc(db, 'stores', storeId), payload);

    if (updates.name !== undefined && currentStoreCode) {
      batch.update(doc(db, 'storeCodes', currentStoreCode), {
        storeName: clampStr(updates.name, 100) || 'My Retail Store',
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'STORE_SETTINGS_UPDATED',
      entityType: 'store',
      entityId: storeId,
      summary: clampStr(`Updated store profile or dashboard widgets`, 300),
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    if (updates.name !== undefined) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'memberships', storeId), {
          storeName: clampStr(updates.name, 100) || 'My Retail Store',
        });
      } catch {
        // Non-fatal if membership index is already synced or missing
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}`);
  }
}

export async function saveProduct(
  storeId: string,
  product: Omit<Product, 'id' | 'storeId' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  actorRole: UserRole,
  existingId?: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const productId = existingId || makeSafeId('prod');
  const path = `stores/${storeId}/products/${productId}`;
  const cleanEventDate = clampStr(product.eventDate, 24);

  try {
    const batch = writeBatch(db);
    const baseData: Record<string, unknown> = {
      storeId,
      sku: clampStr(product.sku || productId.slice(-6).toUpperCase(), 48),
      barcode: clampStr(product.barcode, 64),
      name: clampStr(product.name, 140),
      category: clampStr(product.category || 'General', 64),
      unit: clampStr(product.unit || 'pcs', 20),
      purchasePrice: clampNum(product.purchasePrice),
      sellingPrice: clampNum(product.sellingPrice),
      mrp: clampNum(product.mrp),
      gstRate: Math.min(28, clampNum(product.gstRate)),
      hsnCode: clampStr(product.hsnCode, 16),
      stockQty: clampNum(product.stockQty),
      minStockLevel: clampNum(product.minStockLevel),
      batchNo: clampStr(product.batchNo, 48),
      expiryDate: clampStr(product.expiryDate, 24),
      brandOrSalt: clampStr(product.brandOrSalt, 120),
      variantSpec: clampStr(product.variantSpec, 120),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    };
    if (cleanEventDate) {
      baseData.eventDate = cleanEventDate;
    }

    if (existingId) {
      batch.update(doc(db, 'stores', storeId, 'products', productId), baseData);
    } else {
      batch.set(doc(db, 'stores', storeId, 'products', productId), {
        ...baseData,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: existingId ? 'PRODUCT_UPDATED' : 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: productId,
      summary: clampStr(
        `${existingId ? 'Updated' : 'Added'} SKU "${String(baseData.name)}" (Qty: ${String(baseData.stockQty)} ${String(baseData.unit)})${cleanEventDate ? ` · Date ${cleanEventDate}` : ''}`,
        300
      ),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return productId;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function adjustProductStockAtomic(params: {
  storeId: string;
  product: Product;
  adjustmentType: 'add' | 'subtract' | 'set';
  qtyInput: number;
  reason: string;
  notes: string;
  recordWastageLedger: boolean;
  actorRole: UserRole;
  eventDate?: string;
  voucherNo?: string;
}): Promise<{ nextQty: number; voucherNo: string; entryId: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const { storeId, product, adjustmentType, qtyInput, reason, notes, recordWastageLedger, actorRole, eventDate, voucherNo } = params;
  const cleanQty = clampNum(qtyInput);
  let nextQty = product.stockQty;
  if (adjustmentType === 'add') {
    nextQty = Math.max(0, Number((product.stockQty + cleanQty).toFixed(3)));
  } else if (adjustmentType === 'subtract') {
    nextQty = Math.max(0, Number((product.stockQty - cleanQty).toFixed(3)));
  } else {
    nextQty = Math.max(0, Number(cleanQty.toFixed(3)));
  }

  const delta = Number((nextQty - product.stockQty).toFixed(3));
  if (delta === 0) {
    throw new Error('Net stock change is 0. Update the quantity before issuing a Stock Adjustment Invoice.');
  }

  const cleanReason = clampStr(reason || 'Stock Audit Adjustment', 80);
  const cleanNotes = clampStr(notes, 160);
  const cleanEventDate = clampStr(eventDate, 24);
  const cleanVoucherNo = clampStr(voucherNo, 48) || `ADJ-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
  const entryId = makeSafeId('led');
  const isReduction = delta < 0;
  const trackedCostAmount =
    recordWastageLedger && product.purchasePrice > 0
      ? Number((Math.abs(delta) * product.purchasePrice).toFixed(2))
      : 0;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', storeId, 'products', product.id), {
      stockQty: nextQty,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'stores', storeId, 'ledgerEntries', entryId), {
      storeId,
      voucherNo: cleanVoucherNo,
      entryType: isReduction && recordWastageLedger ? 'wastage' : 'journal',
      accountHead: 'Stock Adjustment Invoice',
      partyId: product.id,
      partyName: clampStr(`${product.name} (${product.sku})`, 120),
      amount: trackedCostAmount,
      paymentMode: 'credit',
      narration: clampStr(
        `${product.stockQty} -> ${nextQty} ${product.unit} (${delta >= 0 ? '+' : ''}${delta}) · ${cleanReason}${cleanNotes ? ` · ${cleanNotes}` : ''}`,
        240
      ),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'STOCK_ADJUSTED',
      entityType: 'product',
      entityId: product.id,
      summary: clampStr(
        `[${cleanVoucherNo}] Adjusted "${product.name}" (${product.sku}): ${product.stockQty} -> ${nextQty} ${product.unit} (${delta >= 0 ? '+' : ''}${delta}) · ${cleanReason}${cleanNotes ? ` · ${cleanNotes}` : ''}${cleanEventDate ? ` · Date ${cleanEventDate}` : ''}`,
        300
      ),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { nextQty, voucherNo: cleanVoucherNo, entryId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}/products/${product.id}`);
  }
}

export async function removeProduct(storeId: string, product: Product, actorRole: UserRole): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'products', product.id));
    await setDoc(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'PRODUCT_DELETED',
      entityType: 'product',
      entityId: product.id,
      summary: clampStr(`Deleted product "${product.name}" (${product.sku})`, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/products/${product.id}`);
  }
}

export async function saveCustomer(
  storeId: string,
  customer: Omit<Customer, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorRole: UserRole,
  existingId?: string,
  eventDate?: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const customerId = existingId || makeSafeId('cust');
  const cleanEventDate = clampStr(eventDate, 24);

  try {
    const batch = writeBatch(db);
    const data = {
      storeId,
      name: clampStr(customer.name, 120),
      phone: clampStr(customer.phone, 24),
      email: clampStr(customer.email, 160),
      gstin: clampStr(customer.gstin.toUpperCase(), 15),
      ledgerType: customer.ledgerType,
      creditLimit: clampNum(customer.creditLimit),
      outstandingBalance: Number(customer.outstandingBalance) || 0,
      address: clampStr(customer.address, 240),
      notes: clampStr(customer.notes, 300),
      updatedAt: serverTimestamp(),
    };

    if (existingId) {
      batch.update(doc(db, 'stores', storeId, 'customers', customerId), data);
    } else {
      batch.set(doc(db, 'stores', storeId, 'customers', customerId), {
        ...data,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: existingId ? 'CUSTOMER_UPDATED' : 'CUSTOMER_CREATED',
      entityType: 'customer',
      entityId: customerId,
      summary: clampStr(
        `${existingId ? 'Updated' : 'Created'} ${data.ledgerType} ledger "${data.name}"${cleanEventDate ? ` · Date ${cleanEventDate}` : ''}`,
        300
      ),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return customerId;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `stores/${storeId}/customers/${customerId}`);
  }
}

export async function removeCustomer(storeId: string, customer: Customer, actorRole: UserRole): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'customers', customer.id));
    await setDoc(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'CUSTOMER_DELETED',
      entityType: 'customer',
      entityId: customer.id,
      summary: clampStr(`Removed party ledger "${customer.name}"`, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/customers/${customer.id}`);
  }
}

export function createProductDraftId(): string {
  return makeSafeId('prod');
}

export async function createInvoiceAtomic(params: {
  storeId: string;
  invoice: Omit<Invoice, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  catalogProducts: Product[];
  newProducts?: Array<Omit<Product, 'storeId' | 'updatedBy' | 'createdAt' | 'updatedAt'>>;
  selectedCustomer: Customer | null;
  actorRole: UserRole;
  integrations: IntegrationConfig[];
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const { storeId, invoice, catalogProducts, newProducts = [], selectedCustomer, actorRole, integrations } = params;
  const invoiceId = makeSafeId('inv');
  const cleanBillDate = clampStr(invoice.billDate, 24);

  try {
    const batch = writeBatch(db);
    const itemsSliced = invoice.items.slice(0, 50);

    batch.set(doc(db, 'stores', storeId, 'invoices', invoiceId), {
      storeId,
      invoiceNo: clampStr(invoice.invoiceNo, 48),
      voucherType: invoice.voucherType,
      customerId: clampStr(invoice.customerId, 128),
      customerName: clampStr(invoice.customerName, 120),
      customerGstin: clampStr(invoice.customerGstin.toUpperCase(), 15),
      supplyType: invoice.supplyType,
      paymentMode: invoice.paymentMode,
      paymentStatus: invoice.paymentStatus,
      subtotal: clampNum(invoice.subtotal),
      cgstTotal: clampNum(invoice.cgstTotal),
      sgstTotal: clampNum(invoice.sgstTotal),
      igstTotal: clampNum(invoice.igstTotal),
      discountTotal: clampNum(invoice.discountTotal),
      grandTotal: clampNum(invoice.grandTotal),
      items: itemsSliced,
      prescriptionRef: clampStr(invoice.prescriptionRef, 120),
      alterationNotes: clampStr(invoice.alterationNotes, 240),
      ...(cleanBillDate ? { billDate: cleanBillDate } : {}),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const newProductIds = new Set<string>();
    for (const np of newProducts.slice(0, 50)) {
      const pid = np.id && /^[a-zA-Z0-9_-]+$/.test(np.id) ? np.id : makeSafeId('prod');
      newProductIds.add(pid);
      batch.set(doc(db, 'stores', storeId, 'products', pid), {
        storeId,
        sku: clampStr(np.sku || pid.slice(-6).toUpperCase(), 48),
        barcode: clampStr(np.barcode, 64),
        name: clampStr(np.name, 140),
        category: clampStr(np.category || 'General', 64),
        unit: clampStr(np.unit || 'pcs', 20),
        purchasePrice: clampNum(np.purchasePrice),
        sellingPrice: clampNum(np.sellingPrice),
        mrp: clampNum(np.mrp),
        gstRate: Math.min(28, clampNum(np.gstRate)),
        hsnCode: clampStr(np.hsnCode, 16),
        stockQty: clampNum(np.stockQty),
        minStockLevel: clampNum(np.minStockLevel),
        batchNo: clampStr(np.batchNo, 48),
        expiryDate: clampStr(np.expiryDate, 24),
        brandOrSalt: clampStr(np.brandOrSalt, 120),
        variantSpec: clampStr(np.variantSpec, 120),
        ...(cleanBillDate ? { eventDate: cleanBillDate } : {}),
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const lowStockAlerts: Array<{ sku: string; name: string; stockQty: number }> = [];
    const existingQtyDelta = new Map<string, number>();
    for (const item of itemsSliced) {
      if (newProductIds.has(item.productId)) continue;
      const delta = invoice.voucherType === 'purchase' || invoice.voucherType === 'credit_note' ? item.qty : -item.qty;
      existingQtyDelta.set(item.productId, (existingQtyDelta.get(item.productId) ?? 0) + delta);
    }
    for (const [pid, delta] of existingQtyDelta.entries()) {
      const prod = catalogProducts.find((p) => p.id === pid);
      if (prod && Math.abs(delta) > 0.0001) {
        const nextQty = Math.max(0, Number((prod.stockQty + delta).toFixed(3)));
        batch.update(doc(db, 'stores', storeId, 'products', prod.id), {
          stockQty: nextQty,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
        if (nextQty <= prod.minStockLevel) {
          lowStockAlerts.push({ sku: prod.sku, name: prod.name, stockQty: nextQty });
        }
      }
    }

    if (selectedCustomer && invoice.paymentStatus !== 'paid') {
      const balanceDelta = invoice.voucherType === 'purchase' ? -invoice.grandTotal : invoice.grandTotal;
      batch.update(doc(db, 'stores', storeId, 'customers', selectedCustomer.id), {
        outstandingBalance: Number((selectedCustomer.outstandingBalance + balanceDelta).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
    }

    if (invoice.paymentStatus === 'paid') {
      const entryId = makeSafeId('led');
      batch.set(doc(db, 'stores', storeId, 'ledgerEntries', entryId), {
        storeId,
        voucherNo: clampStr(invoice.invoiceNo, 48),
        entryType: invoice.voucherType === 'purchase' ? 'payment' : 'receipt',
        accountHead: invoice.voucherType === 'purchase' ? 'Purchase Account' : 'Sales Account',
        partyId: clampStr(invoice.customerId, 128),
        partyName: clampStr(invoice.customerName, 120),
        amount: clampNum(invoice.grandTotal),
        paymentMode: invoice.paymentMode === 'card' ? 'bank' : invoice.paymentMode,
        narration: clampStr(`${invoice.voucherType.toUpperCase()} settlement ${invoice.invoiceNo}`, 240),
        ...(cleanBillDate ? { eventDate: cleanBillDate } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'INVOICE_CREATED',
      entityType: 'invoice',
      entityId: invoiceId,
      summary: clampStr(
        `${invoice.voucherType.toUpperCase()} ${invoice.invoiceNo} for ${invoice.customerName} (${invoice.grandTotal.toFixed(2)})${newProductIds.size > 0 ? ` · Added ${newProductIds.size} new SKU(s)` : ''}${cleanBillDate ? ` · Date ${cleanBillDate}` : ''}`,
        300
      ),
      ...(cleanBillDate ? { eventDate: cleanBillDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Fire matching third-party webhooks asynchronously (non-blocking)
    if (navigator.onLine && integrations.length > 0) {
      const activeHooks = integrations.filter(
        (i) =>
          i.enabled &&
          i.endpointUrl &&
          (i.eventTrigger === 'all' ||
            i.eventTrigger === 'invoice_created' ||
            (i.eventTrigger === 'low_stock' && lowStockAlerts.length > 0))
      );
      if (activeHooks.length > 0) {
        const token = await user.getIdToken();
        for (const hook of activeHooks) {
          void fetch('/api/integrations/dispatch', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              endpointUrl: hook.endpointUrl,
              eventType: lowStockAlerts.length > 0 && hook.eventTrigger === 'low_stock' ? 'low_stock' : 'invoice_created',
              storeId,
              payload: {
                invoiceNo: invoice.invoiceNo,
                grandTotal: invoice.grandTotal,
                lowStockAlerts,
              },
            }),
          }).catch(() => undefined);
        }
      }
    }

    return invoiceId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/invoices/${invoiceId}`);
  }
}

export async function updateInvoiceAtomic(params: {
  storeId: string;
  oldInvoice: Invoice;
  updatedInvoice: Omit<Invoice, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  catalogProducts: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  actorRole: UserRole;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const { storeId, oldInvoice, updatedInvoice, catalogProducts, customers, ledgerEntries, actorRole } = params;
  const itemsSliced = updatedInvoice.items.slice(0, 50);
  if (itemsSliced.length === 0) {
    throw new Error('Invoice must contain at least one line item');
  }

  const cleanBillDate = clampStr(updatedInvoice.billDate, 24);

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'stores', storeId, 'invoices', oldInvoice.id), {
      invoiceNo: clampStr(updatedInvoice.invoiceNo, 48),
      voucherType: updatedInvoice.voucherType,
      customerId: clampStr(updatedInvoice.customerId, 128),
      customerName: clampStr(updatedInvoice.customerName, 120),
      customerGstin: clampStr(updatedInvoice.customerGstin.toUpperCase(), 15),
      supplyType: updatedInvoice.supplyType,
      paymentMode: updatedInvoice.paymentMode,
      paymentStatus: updatedInvoice.paymentStatus,
      subtotal: clampNum(updatedInvoice.subtotal),
      cgstTotal: clampNum(updatedInvoice.cgstTotal),
      sgstTotal: clampNum(updatedInvoice.sgstTotal),
      igstTotal: clampNum(updatedInvoice.igstTotal),
      discountTotal: clampNum(updatedInvoice.discountTotal),
      grandTotal: clampNum(updatedInvoice.grandTotal),
      items: itemsSliced,
      prescriptionRef: clampStr(updatedInvoice.prescriptionRef, 120),
      alterationNotes: clampStr(updatedInvoice.alterationNotes, 240),
      ...(cleanBillDate ? { billDate: cleanBillDate } : {}),
      updatedAt: serverTimestamp(),
    });

    // Net stock adjustments (new effect - old effect)
    const oldStockMap = new Map<string, number>();
    const newStockMap = new Map<string, number>();
    const oldSign = oldInvoice.voucherType === 'purchase' || oldInvoice.voucherType === 'credit_note' ? 1 : -1;
    const newSign = updatedInvoice.voucherType === 'purchase' || updatedInvoice.voucherType === 'credit_note' ? 1 : -1;

    for (const it of oldInvoice.items) {
      oldStockMap.set(it.productId, (oldStockMap.get(it.productId) ?? 0) + it.qty * oldSign);
    }
    for (const it of itemsSliced) {
      newStockMap.set(it.productId, (newStockMap.get(it.productId) ?? 0) + it.qty * newSign);
    }

    const touchedProductIds = new Set<string>([...oldStockMap.keys(), ...newStockMap.keys()]);
    for (const pid of touchedProductIds) {
      const prod = catalogProducts.find((p) => p.id === pid);
      if (!prod) continue;
      const netDelta = (newStockMap.get(pid) ?? 0) - (oldStockMap.get(pid) ?? 0);
      if (Math.abs(netDelta) > 0.0001) {
        const nextQty = Math.max(0, Number((prod.stockQty + netDelta).toFixed(3)));
        batch.update(doc(db, 'stores', storeId, 'products', prod.id), {
          stockQty: nextQty,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Net customer/supplier outstanding balance adjustments
    const oldCust = customers.find((c) => c.id === oldInvoice.customerId) ?? null;
    const newCust = customers.find((c) => c.id === updatedInvoice.customerId) ?? null;
    const oldUnpaidDelta =
      oldInvoice.paymentStatus !== 'paid' && oldCust
        ? oldInvoice.voucherType === 'purchase'
          ? -oldInvoice.grandTotal
          : oldInvoice.grandTotal
        : 0;
    const newUnpaidDelta =
      updatedInvoice.paymentStatus !== 'paid' && newCust
        ? updatedInvoice.voucherType === 'purchase'
          ? -updatedInvoice.grandTotal
          : updatedInvoice.grandTotal
        : 0;

    if (oldCust && newCust && oldCust.id === newCust.id) {
      const diff = Number((newUnpaidDelta - oldUnpaidDelta).toFixed(2));
      if (Math.abs(diff) > 0.001) {
        batch.update(doc(db, 'stores', storeId, 'customers', oldCust.id), {
          outstandingBalance: Number((oldCust.outstandingBalance + diff).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      if (oldCust && Math.abs(oldUnpaidDelta) > 0.001) {
        batch.update(doc(db, 'stores', storeId, 'customers', oldCust.id), {
          outstandingBalance: Number((oldCust.outstandingBalance - oldUnpaidDelta).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }
      if (newCust && Math.abs(newUnpaidDelta) > 0.001) {
        batch.update(doc(db, 'stores', storeId, 'customers', newCust.id), {
          outstandingBalance: Number((newCust.outstandingBalance + newUnpaidDelta).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Keep linked auto-settlement ledger entries synchronized
    const linkedSettlements = ledgerEntries.filter(
      (le) =>
        le.voucherNo === oldInvoice.invoiceNo &&
        (le.partyId === oldInvoice.customerId ||
          le.partyName.trim().toLowerCase() === oldInvoice.customerName.trim().toLowerCase())
    );
    for (const le of linkedSettlements) {
      batch.delete(doc(db, 'stores', storeId, 'ledgerEntries', le.id));
    }
    if (updatedInvoice.paymentStatus === 'paid') {
      batch.set(doc(db, 'stores', storeId, 'ledgerEntries', makeSafeId('led')), {
        storeId,
        voucherNo: clampStr(updatedInvoice.invoiceNo, 48),
        entryType: updatedInvoice.voucherType === 'purchase' ? 'payment' : 'receipt',
        accountHead: updatedInvoice.voucherType === 'purchase' ? 'Purchase Account' : 'Sales Account',
        partyId: clampStr(updatedInvoice.customerId, 128),
        partyName: clampStr(updatedInvoice.customerName, 120),
        amount: clampNum(updatedInvoice.grandTotal),
        paymentMode: updatedInvoice.paymentMode === 'card' ? 'bank' : updatedInvoice.paymentMode,
        narration: clampStr(`${updatedInvoice.voucherType.toUpperCase()} settlement ${updatedInvoice.invoiceNo}`, 240),
        ...(cleanBillDate ? { eventDate: cleanBillDate } : {}),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'INVOICE_UPDATED',
      entityType: 'invoice',
      entityId: oldInvoice.id,
      summary: clampStr(
        `Edited ${updatedInvoice.voucherType.toUpperCase()} ${updatedInvoice.invoiceNo} for ${updatedInvoice.customerName} (${oldInvoice.grandTotal.toFixed(2)} -> ${updatedInvoice.grandTotal.toFixed(2)})${cleanBillDate ? ` · Date ${cleanBillDate}` : ''}`,
        300
      ),
      ...(cleanBillDate ? { eventDate: cleanBillDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}/invoices/${oldInvoice.id}`);
  }
}

export async function deleteInvoiceAtomic(params: {
  storeId: string;
  invoice: Invoice;
  catalogProducts: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  actorRole: UserRole;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const { storeId, invoice, catalogProducts, customers, ledgerEntries, actorRole } = params;

  try {
    const batch = writeBatch(db);

    // Reverse stock impact of the deleted invoice
    const createSign = invoice.voucherType === 'purchase' || invoice.voucherType === 'credit_note' ? 1 : -1;
    const stockReversalMap = new Map<string, number>();
    for (const it of invoice.items) {
      stockReversalMap.set(it.productId, (stockReversalMap.get(it.productId) ?? 0) - it.qty * createSign);
    }
    for (const [pid, delta] of stockReversalMap.entries()) {
      const prod = catalogProducts.find((p) => p.id === pid);
      if (prod && Math.abs(delta) > 0.0001) {
        const nextQty = Math.max(0, Number((prod.stockQty + delta).toFixed(3)));
        batch.update(doc(db, 'stores', storeId, 'products', prod.id), {
          stockQty: nextQty,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Reverse unpaid customer/supplier outstanding balance
    const cust = customers.find((c) => c.id === invoice.customerId) ?? null;
    if (cust && invoice.paymentStatus !== 'paid') {
      const oldDelta = invoice.voucherType === 'purchase' ? -invoice.grandTotal : invoice.grandTotal;
      batch.update(doc(db, 'stores', storeId, 'customers', cust.id), {
        outstandingBalance: Number((cust.outstandingBalance - oldDelta).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
    }

    // Remove auto-created settlement ledger entries for this invoice
    const linkedSettlements = ledgerEntries.filter(
      (le) =>
        le.voucherNo === invoice.invoiceNo &&
        (le.partyId === invoice.customerId ||
          le.partyName.trim().toLowerCase() === invoice.customerName.trim().toLowerCase())
    );
    for (const le of linkedSettlements) {
      batch.delete(doc(db, 'stores', storeId, 'ledgerEntries', le.id));
    }

    batch.delete(doc(db, 'stores', storeId, 'invoices', invoice.id));

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'INVOICE_DELETED',
      entityType: 'invoice',
      entityId: invoice.id,
      summary: clampStr(
        `Deleted ${invoice.voucherType.toUpperCase()} ${invoice.invoiceNo} for ${invoice.customerName} (${invoice.grandTotal.toFixed(2)}) & reversed stock/balance`,
        300
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/invoices/${invoice.id}`);
  }
}

export async function markInvoicePaid(
  storeId: string,
  invoice: Invoice,
  actorRole: UserRole,
  customerToAdjust?: Customer | null,
  eventDate?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const cleanEventDate = clampStr(eventDate, 24);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', storeId, 'invoices', invoice.id), {
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
    if (customerToAdjust && invoice.paymentStatus !== 'paid') {
      const settleDelta = invoice.voucherType === 'purchase' ? invoice.grandTotal : -invoice.grandTotal;
      batch.update(doc(db, 'stores', storeId, 'customers', customerToAdjust.id), {
        outstandingBalance: Number((customerToAdjust.outstandingBalance + settleDelta).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'stores', storeId, 'ledgerEntries', makeSafeId('led')), {
      storeId,
      voucherNo: clampStr(invoice.invoiceNo, 48),
      entryType: invoice.voucherType === 'purchase' ? 'payment' : 'receipt',
      accountHead: invoice.voucherType === 'purchase' ? 'Accounts Payable' : 'Accounts Receivable',
      partyId: clampStr(invoice.customerId, 128),
      partyName: clampStr(invoice.customerName, 120),
      amount: clampNum(invoice.grandTotal),
      paymentMode: 'upi',
      narration: clampStr(`Marked invoice ${invoice.invoiceNo} settled`, 240),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'INVOICE_SETTLED',
      entityType: 'invoice',
      entityId: invoice.id,
      summary: clampStr(`Marked ${invoice.invoiceNo} as paid`, 300),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}/invoices/${invoice.id}`);
  }
}

export async function addLedgerEntry(
  storeId: string,
  entry: Omit<LedgerEntry, 'id' | 'storeId' | 'createdBy' | 'createdAt'>,
  actorRole: UserRole,
  customerToAdjust?: Customer | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const entryId = makeSafeId('led');
  const cleanEventDate = clampStr(entry.eventDate, 24);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stores', storeId, 'ledgerEntries', entryId), {
      storeId,
      voucherNo: clampStr(entry.voucherNo, 48),
      entryType: entry.entryType,
      accountHead: clampStr(entry.accountHead, 80),
      partyId: clampStr(entry.partyId, 128),
      partyName: clampStr(entry.partyName, 120),
      amount: clampNum(entry.amount),
      paymentMode: entry.paymentMode,
      narration: clampStr(entry.narration, 240),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });

    if (customerToAdjust) {
      const delta = entry.entryType === 'receipt' ? -entry.amount : entry.entryType === 'payment' ? entry.amount : 0;
      if (delta !== 0) {
        batch.update(doc(db, 'stores', storeId, 'customers', customerToAdjust.id), {
          outstandingBalance: Number((customerToAdjust.outstandingBalance + delta).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'User', 100),
      actorRole,
      action: 'LEDGER_VOUCHER_ADDED',
      entityType: 'ledgerEntry',
      entityId: entryId,
      summary: clampStr(
        `${entry.entryType.toUpperCase()} ${entry.voucherNo}: ${entry.accountHead} (${entry.amount.toFixed(2)})${cleanEventDate ? ` · Date ${cleanEventDate}` : ''}`,
        300
      ),
      ...(cleanEventDate ? { eventDate: cleanEventDate } : {}),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${storeId}/ledgerEntries/${entryId}`);
  }
}

export async function saveStoreMember(
  storeId: string,
  member: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    status: 'active' | 'revoked';
    permissions?: MemberPermissions;
  },
  actorRole: UserRole,
  isUpdate: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = clampStr(member.uid, 128);
  if (!/^[a-zA-Z0-9_-]+$/.test(uid)) {
    throw new Error('Member UID must contain only letters, numbers, underscores, or hyphens');
  }

  const effectivePerms = member.role === 'owner'
    ? getDefaultPermissions('owner')
    : member.permissions ?? getDefaultPermissions(member.role);

  const sanitizedPerms: MemberPermissions = {
    createBills: Boolean(effectivePerms.createBills),
    editBills: Boolean(effectivePerms.editBills),
    deleteBills: Boolean(effectivePerms.deleteBills),
    adjustStock: Boolean(effectivePerms.adjustStock),
    manageProducts: Boolean(effectivePerms.manageProducts),
    manageParties: Boolean(effectivePerms.manageParties),
    manageAccounts: Boolean(effectivePerms.manageAccounts),
    viewAuditLogs: Boolean(effectivePerms.viewAuditLogs),
    manageIntegrations: Boolean(effectivePerms.manageIntegrations),
  };

  try {
    const batch = writeBatch(db);
    if (isUpdate) {
      batch.update(doc(db, 'stores', storeId, 'members', uid), {
        displayName: clampStr(member.displayName, 100),
        role: member.role,
        status: member.status,
        permissions: sanitizedPerms,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'stores', storeId, 'members', uid), {
        uid,
        email: clampStr(member.email, 160),
        displayName: clampStr(member.displayName, 100),
        role: member.role,
        status: member.status,
        addedBy: user.uid,
        permissions: sanitizedPerms,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const enabledList = (Object.keys(sanitizedPerms) as Array<keyof MemberPermissions>)
      .filter((k) => sanitizedPerms[k])
      .join(', ');

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Owner', 100),
      actorRole,
      action: isUpdate ? 'RBAC_MEMBER_UPDATED' : 'RBAC_MEMBER_ADDED',
      entityType: 'member',
      entityId: uid,
      summary: clampStr(
        `${isUpdate ? 'Updated' : 'Granted'} ${member.role} (${member.status}) access for ${member.displayName} [${enabledList || 'none'}]`,
        300
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/members/${uid}`);
  }
}

export async function removeStoreMember(
  storeId: string,
  member: StoreMember,
  actorRole: UserRole
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  if (member.role === 'owner') {
    throw new Error('Store owner account cannot be deleted.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'stores', storeId, 'members', member.uid));
    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Owner', 100),
      actorRole,
      action: 'RBAC_MEMBER_DELETED',
      entityType: 'member',
      entityId: member.uid,
      summary: clampStr(
        `Removed team member "${member.displayName || member.email || member.uid}" (${member.role})`,
        300
      ),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/members/${member.uid}`);
  }
}

export async function saveIntegration(
  storeId: string,
  integration: Omit<IntegrationConfig, 'id' | 'storeId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorRole: UserRole,
  existingId?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const integrationId = existingId || makeSafeId('int');

  try {
    const batch = writeBatch(db);
    const data = {
      storeId,
      name: clampStr(integration.name, 80),
      provider: integration.provider,
      endpointUrl: clampStr(integration.endpointUrl, 240),
      eventTrigger: integration.eventTrigger,
      enabled: Boolean(integration.enabled),
      lastTriggeredAt: clampStr(integration.lastTriggeredAt, 40),
      lastStatus: clampStr(integration.lastStatus, 80),
      updatedAt: serverTimestamp(),
    };

    if (existingId) {
      batch.update(doc(db, 'stores', storeId, 'integrations', integrationId), data);
    } else {
      batch.set(doc(db, 'stores', storeId, 'integrations', integrationId), {
        ...data,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Owner', 100),
      actorRole,
      action: existingId ? 'INTEGRATION_UPDATED' : 'INTEGRATION_CREATED',
      entityType: 'integration',
      entityId: integrationId,
      summary: clampStr(`${existingId ? 'Updated' : 'Configured'} ${data.provider} connector "${data.name}"`, 300),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `stores/${storeId}/integrations/${integrationId}`);
  }
}

export async function testDispatchIntegration(
  storeId: string,
  integration: IntegrationConfig,
  actorRole: UserRole
): Promise<{ delivered: boolean; statusCode?: number; error?: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const token = await user.getIdToken();

  const resp = await fetch('/api/integrations/dispatch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      endpointUrl: integration.endpointUrl,
      eventType: integration.eventTrigger === 'all' ? 'test_ping' : integration.eventTrigger,
      storeId,
      payload: { test: true, storeId, connector: integration.name },
    }),
  });

  const result = (await resp.json()) as { delivered?: boolean; statusCode?: number; error?: string };
  const statusLabel = result.delivered
    ? `HTTP ${result.statusCode ?? 200} OK`
    : `Failed: ${result.error || result.statusCode || 'Error'}`;

  try {
    await updateDoc(doc(db, 'stores', storeId, 'integrations', integration.id), {
      lastTriggeredAt: new Date().toISOString().slice(0, 19),
      lastStatus: clampStr(statusLabel, 80),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
      storeId,
      actorUid: user.uid,
      actorName: clampStr(user.displayName || user.email || 'Manager', 100),
      actorRole,
      action: 'INTEGRATION_TESTED',
      entityType: 'integration',
      entityId: integration.id,
      summary: clampStr(`Dispatched test event to "${integration.name}" -> ${statusLabel}`, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal metadata update failure
  }

  return {
    delivered: Boolean(result.delivered),
    statusCode: result.statusCode,
    error: result.error,
  };
}

export async function restoreFromBackupJson(
  storeId: string,
  parsed: { products?: Partial<Product>[]; customers?: Partial<Customer>[] },
  actorRole: UserRole
): Promise<{ restoredProducts: number; restoredCustomers: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const batch = writeBatch(db);
  let restoredProducts = 0;
  let restoredCustomers = 0;

  if (Array.isArray(parsed.products)) {
    for (const p of parsed.products.slice(0, 100)) {
      if (!p.name) continue;
      const pid = p.id && /^[a-zA-Z0-9_-]+$/.test(p.id) ? p.id : makeSafeId('prod');
      batch.set(doc(db, 'stores', storeId, 'products', pid), {
        storeId,
        sku: clampStr(p.sku || pid.slice(-6), 48),
        barcode: clampStr(p.barcode, 64),
        name: clampStr(p.name, 140),
        category: clampStr(p.category || 'General', 64),
        unit: clampStr(p.unit || 'pcs', 20),
        purchasePrice: clampNum(p.purchasePrice),
        sellingPrice: clampNum(p.sellingPrice),
        mrp: clampNum(p.mrp),
        gstRate: Math.min(28, clampNum(p.gstRate)),
        hsnCode: clampStr(p.hsnCode, 16),
        stockQty: clampNum(p.stockQty),
        minStockLevel: clampNum(p.minStockLevel),
        batchNo: clampStr(p.batchNo, 48),
        expiryDate: clampStr(p.expiryDate, 24),
        brandOrSalt: clampStr(p.brandOrSalt, 120),
        variantSpec: clampStr(p.variantSpec, 120),
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      restoredProducts += 1;
    }
  }

  if (Array.isArray(parsed.customers)) {
    for (const c of parsed.customers.slice(0, 100)) {
      if (!c.name) continue;
      const cid = c.id && /^[a-zA-Z0-9_-]+$/.test(c.id) ? c.id : makeSafeId('cust');
      batch.set(doc(db, 'stores', storeId, 'customers', cid), {
        storeId,
        name: clampStr(c.name, 120),
        phone: clampStr(c.phone, 24),
        email: clampStr(c.email, 160),
        gstin: clampStr(c.gstin, 15),
        ledgerType: c.ledgerType === 'supplier' || c.ledgerType === 'both' ? c.ledgerType : 'customer',
        creditLimit: clampNum(c.creditLimit),
        outstandingBalance: Number(c.outstandingBalance) || 0,
        address: clampStr(c.address, 240),
        notes: clampStr(c.notes, 300),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      restoredCustomers += 1;
    }
  }

  batch.set(doc(db, 'stores', storeId, 'auditLogs', makeSafeId('log')), {
    storeId,
    actorUid: user.uid,
    actorName: clampStr(user.displayName || user.email || 'Owner', 100),
    actorRole,
    action: 'BACKUP_RESTORED',
    entityType: 'store',
    entityId: storeId,
    summary: clampStr(`Restored ${restoredProducts} products and ${restoredCustomers} customer ledgers from JSON backup`, 300),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { restoredProducts, restoredCustomers };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}
