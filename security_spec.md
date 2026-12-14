# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants & Role Matrix (RBAC)
- **Admin** (`role == 'admin'` or verified bootstrap email `rcncapp@gmail.com`): Full read/write across `users`, `staffMembers`, `salesPages`, `dailyMetrics`, and `appSettings`.
- **Manager** (`role == 'manager'`): Can read all `users`, `staffMembers`, `salesPages`, `dailyMetrics`, `appSettings`; can create/update `staffMembers`, `salesPages`, and `dailyMetrics`; cannot escalate user roles or delete staff/pages/settings.
- **Staff** (`role == 'staff'`):
  - Can read/create their own `users/{uid}` profile with `role == 'staff'` only; can update only `displayName` & `updatedAt`.
  - Can list/get `staffMembers` and `salesPages` only where `assignedUid == request.auth.uid`.
  - Can create `dailyMetrics` only with `createdByUid == request.auth.uid`, existing `staffId` and `pageId`, and `createdAt == request.time && updatedAt == request.time`.
  - Can read/update `dailyMetrics` only where `createdByUid == request.auth.uid` (and cannot delete metrics).
  - Cannot read or write `appSettings`.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Any read or write with `request.auth == null`.
2. **Unverified email write**: Verified-email gate rejects `email_verified == false` even if email matches bootstrap admin.
3. **Self-assigned admin role on signup**: Non-bootstrap user creates `/users/{uid}` with `role: "admin"` or `role: "manager"`.
4. **Role privilege escalation on profile update**: Staff user updates own `/users/{uid}` changing `role` to `"admin"` or changing `staffId`.
5. **PII directory scraping**: Staff user calls `list` on `/users` or `get` on another user's `/users/{otherUid}`.
6. **Shadow/Ghost field injection**: Payload adds undeclared key `isVerified: true` on `/dailyMetrics/{id}` create or update.
7. **ID poisoning (oversized path ID)**: Document ID > 128 chars or containing invalid symbols (`../`, spaces) on `get`/`create`/`update`/`delete`.
8. **Orphaned daily metric**: Creating `/dailyMetrics/{id}` referencing non-existent `staffId` or `pageId`.
9. **Identity spoofing**: Staff user creates `/dailyMetrics/{id}` with `createdByUid: "other_uid"`.
10. **Client-forged timestamp**: Creating or updating a document with a literal past/future `createdAt` or `updatedAt` instead of `request.time`.
11. **Immutable field mutation**: Updating `createdByUid`, `createdAt`, `id`, `staffId`, or `pageId` on an existing `dailyMetrics` record as staff.
12. **Negative or oversized metric / note poisoning**: Negative `customerRepliedCount: -5` or `note` string > 500 characters or `scale: 99`.
