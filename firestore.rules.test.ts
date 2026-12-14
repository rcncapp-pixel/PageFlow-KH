// Security Rule Test Specification (Dirty Dozen Adversarial Suite)
// Matches security_spec.md invariants for PageFlow KH RBAC Firestore rules.
export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read/write',
    collection: 'dailyMetrics',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { auth: null },
  },
  {
    id: 2,
    name: 'Unverified email spoofing bootstrap admin',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      auth: { uid: 'u1', email: 'rcncapp@gmail.com', email_verified: false },
      role: 'admin',
    },
  },
  {
    id: 3,
    name: 'Self-assigned admin role on signup',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      auth: { uid: 'u2', email: 'staff@example.com', email_verified: true },
      role: 'admin',
    },
  },
  {
    id: 4,
    name: 'Role privilege escalation on profile update',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'manager', staffId: 'stf_sokha' },
  },
  {
    id: 5,
    name: 'PII directory scraping by staff',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { callerRole: 'staff' },
  },
  {
    id: 6,
    name: 'Shadow ghost field injection',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { isVerified: true },
  },
  {
    id: 7,
    name: 'Path ID poisoning (>128 chars)',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'a'.repeat(160) },
  },
  {
    id: 8,
    name: 'Orphaned daily metric without valid pageId',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { pageId: 'nonexistent_page' },
  },
  {
    id: 9,
    name: 'Identity spoofing createdByUid',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { authUid: 'u2', createdByUid: 'u_other' },
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 11,
    name: 'Immutable createdByUid mutation on update',
    collection: 'dailyMetrics',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { createdByUid: 'u_other' },
  },
  {
    id: 12,
    name: 'Negative metric or oversized note poisoning',
    collection: 'dailyMetrics',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { customerRepliedCount: -1, note: 'x'.repeat(600) },
  },
];
