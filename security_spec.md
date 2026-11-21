# QRIFY PRO Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Multi-Tenant Isolation**: Every `users/{userId}` and `subscriptions/{userId}` document is readable and writable strictly by `userId == request.auth.uid` or a verified Admin.
2. **No Self-Assigned Roles or Plans**: Users cannot create or update `role: "admin"`, `plan: "pro"`, or `plan: "business"` from the client SDK.
3. **Permanent QR Identity**: `qr_codes/{publicId}` preserves immutable `publicId`, `userId`, and `createdAt` across every content update and version restore.
4. **Public Access Only for Active QR Codes**: Unauthenticated viewers can `get` a single `qr_codes/{publicId}` document ONLY when `status == "active"`. Listing `qr_codes` is forbidden to unauthenticated users and scoped to `resource.data.userId == request.auth.uid` for authenticated users.
5. **Terminal Delete Lock**: Once a QR code transitions to `status == "deleted"`, non-admin clients cannot reactivate or mutate it.
6. **Master Gate on Versions**: Writing or reading `qr_codes/{publicId}/versions/{versionId}` requires ownership of parent `qr_codes/{publicId}` via `get()` (single doc) or `resource.data.userId == request.auth.uid` (list).
7. **Scan Event Integrity**: Unauthenticated `scan_events` creation is allowed ONLY for existing `active` QR codes with matching `ownerId`, strict enum values, bounded strings, and `scannedAt == request.time`.
8. **Temporal Integrity**: All `createdAt`, `updatedAt`, and `scannedAt` timestamps must strictly equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Privilege Escalation on Profile Create**: `users/{uid}` create with `{ role: "admin", plan: "business" }`.
2. **Shadow Field Injection on Profile Update**: `users/{uid}` update adding ghost key `isSuperAdmin: true`.
3. **Cross-Tenant PII Read**: Authenticated User B attempts `get` on `users/{userA}`.
4. **Unverified Email Spoofing**: Unverified token claiming admin email (`email_verified: false`) attempts `list` on `users`.
5. **QR Owner Spoofing**: User A creates `qr_codes/{id}` with `userId: "userB"`.
6. **Public Enumeration Scrape**: Unauthenticated visitor attempts `list` on `qr_codes`.
7. **Inactive/Deleted QR Exposure**: Unauthenticated visitor attempts `get` on `qr_codes/{inactiveId}` or `qr_codes/{deletedId}`.
8. **Immutable Public ID Tampering**: Owner attempts to alter `publicId`, `userId`, or `createdAt` during an update of `qr_codes/{id}`.
9. **Terminal State Resurrection**: Non-admin owner attempts to update a `status: "deleted"` QR code back to `status: "active"`.
10. **Orphaned Version Injection**: User B attempts to create `qr_codes/{userA_qr}/versions/v99` under User A's QR code.
11. **Fake Scan Event for Deleted/Nonexistent QR**: Visitor posts `scan_events/{id}` pointing to a deleted QR code or mismatched `ownerId`.
12. **Denial-of-Wallet Payload Poisoning**: Attacker submits a 2KB document ID or a 5,000-character `title` or client-forged timestamp (`createdAt != request.time`).
