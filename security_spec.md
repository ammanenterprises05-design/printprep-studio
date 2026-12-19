# Phase 0 Security Specification — PrintPrep Studio Auth, Trial & Manual Subscriptions

## 1. Data Invariants
1. **Master Admin Authority**: Only users verified via `request.auth.token.email_verified == true` AND either matching the bootstrapped owner email (`ammanenterprises05@gmail.com`) or existing in `/admins/{request.auth.uid}` possess admin privileges.
2. **Immutable Trial Anchor**: Every `/shops/{uid}` document MUST bind `uid == request.auth.uid == {uid}`, `createdAt == request.time`, `status == 'trial'`, `planName == 'trial-3d'`, `subscriptionExpiresAtMs == 0`, and `lastKeyUsed == ''` on initial registration. Users cannot extend their own `createdAt` or self-promote `status` to `'active'` without an Admin write or an atomic single-use `/activationKeys/{code}` redemption.
3. **PII Isolation**: `/shops/{uid}` contains `email`, `ownerName`, `phone`, and `address`. `get` and `list` are strictly restricted to the owning `uid` (`request.auth.uid == uid` or `resource.data.uid == request.auth.uid`) or `isAdmin()`. No blanket `isSignedIn()` read or list is ever allowed.
4. **Manual Request Integrity**: `/subscriptionRequests/{requestId}` MUST have `shopUid == request.auth.uid`, `ownerName`, `shopName`, `phone`, `address`, `status == 'pending'`, and `adminNote == ''` on creation. Once approved or rejected by an Admin, non-admin owners cannot edit terminal records or flip `status`.
5. **Atomic Key Redemption**: `/activationKeys/{codeId}` CANNOT be listed by non-admins. Redeeming a key requires an atomic batch modifying `/activationKeys/{code}` (`used: false -> true`, `usedByUid == request.auth.uid`) synchronized via `getAfter` with `/shops/{uid}` (`subscriptionExpiresAtMs` strictly bounded by `durationDays`).
6. **Multi-Device Shop Login**: Each `/shops/{uid}` allows multiple concurrent devices/browsers signed in via the same verified email without session eviction (`activeSessionId` <= 64 chars remains informational).
7. **Shop Desk Capability Separation**: `/shops/{uid}` stores write-only QR dropoff `deskCode` (`DK-<16 hex>`) and owner-private `deskSecret` (<= 64 chars). Reading/downloading incoming QR customer jobs requires `deskSecret` (matching `SHA-256(deskSecret)` -> `deskCode`) strictly restricted to `isOwner(uid) || isAdmin()`.
8. **Shop Pricing Isolation**: `/shopRates/{uid}` binds `shopUid == uid == request.auth.uid`. Only the owning shop or Admin may read/create/update pricing rates within integer bounds `0..10000`.
9. **Immutable Print Earnings Ledger**: `/earnings/{entryId}` MUST have `shopUid == request.auth.uid` on creation, `createdAt == request.time`, valid `dayKey` (`YYYY-MM-DD`) and `monthKey` (`YYYY-MM`), integer `amountInr` (`0..500000`), and `update: if false` so earnings records cannot be tampered with retroactively.

## 2. Dirty Dozen Attack Payloads (Expected: `PERMISSION_DENIED`)
1. `create /shops/victimUid` as attackerUid (Identity Spoofing).
2. `create /shops/attackerUid` with `status: "active", subscriptionExpiresAtMs: 9999999999999` (Free Trial Bypass).
3. `create /shops/attackerUid` with `createdAt: "2099-01-01T00:00:00Z"` instead of `request.time` (Timestamp Spoofing).
4. `create /shops/attackerUid` with ghost key `isAdmin: true` (Shadow Field Injection).
5. `update /shops/attackerUid` modifying `status` or `subscriptionExpiresAtMs` without valid unused key batch (Self-Activation).
6. `update /shops/attackerUid` modifying `createdAt` (Trial Reset Attack).
7. `get /shops/otherShopUid` or `list /shops` as non-admin (PII Harvesting).
8. `create /admins/attackerUid` as non-admin (Privilege Escalation).
9. `create /subscriptionRequests/req1` with `status: "approved"` as non-admin (Request Self-Approval).
10. `list /subscriptionRequests` without `shopUid == request.auth.uid` as non-admin (Customer Request Scraping).
11. `list /activationKeys` as non-admin (License Key Enumeration).
12. `update /activationKeys/USED_KEY` setting `usedByUid` again or changing `durationDays` (Double-Spend / Tampered Duration).
13. `update /shops/victimUid` changing `deskSecret` or `address` as `attackerUid` (Desk Secret Hijack).
14. `create /shopRates/victimUid` or `create /earnings/e1` with `shopUid: victimUid` as `attackerUid` (Cross-Shop Rate/Revenue Spoofing).
15. `list /earnings` without `shopUid == request.auth.uid` as non-admin, or `update /earnings/e1` modifying `amountInr` (Revenue Scraping / Ledger Tampering).
