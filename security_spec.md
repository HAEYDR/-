# Gym Iraq — Security Specification (Phase 2)

## 1. Data Invariants
1. **No Self-Assigned Super Admin**: Only the verified owner account (`hhmyd6748@gmail.com` with `email_verified == true`) or a document created server-side under `/admins/{uid}` holds `super_admin` privileges. Client SDKs can never write to `/admins/{uid}`.
2. **Strict Role Integrity**: On `/users/{uid}` creation, non-admin callers can only set `role` to `'gym_owner'` or `'member'`. Role modification by non-admins is forbidden on update.
3. **Strict Tenant Isolation**: A `gym_owner` can read/update only gyms where `ownerId == request.auth.uid` and memberships strictly beneath `/gyms/{theirGymId}`. A `member` can read only their own profile, their own membership document, and their joined gym's details.
4. **Master Gate Sync**: Every write or read under `/gyms/{gymId}/memberships/{memberUid}` validates parent `/gyms/{gymId}` existence and ownership.
5. **No Blanket Reads**: No collection permits `allow list: if isSignedIn()`. Every `allow list` verifies `resource.data` or parent path ownership.
6. **Temporal Integrity**: `createdAt`, `joinedAt`, and `updatedAt` must equal `request.time`.
7. **PII Isolation**: User email and phone are stored in `/users/{uid}` readable exclusively by self, their gym owner (when linked via `gymId`), or Super Admin.
8. **Audit Log Immutability**: `/auditLogs/{logId}` is append-only (`update`/`delete` forbidden) and readable only by Super Admin.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Self-assign Super Admin on signup**: `POST /users/u1` with `{ role: "super_admin", ... }` -> DENIED
2. **Privilege escalation on update**: `PATCH /users/u1` updating `{ role: "super_admin" }` -> DENIED
3. **Shadow field injection on user create**: `{ ..., isVerified: true, credits: 9999 }` -> DENIED
4. **Client write to `/admins/{uid}`**: `POST /admins/u1` -> DENIED
5. **Cross-tenant gym read**: Gym Owner A reading `/gyms/gymB` -> DENIED
6. **Cross-tenant gym update**: Gym Owner A updating `/gyms/gymB` -> DENIED
7. **Cross-tenant membership list**: Gym Owner A listing `/gyms/gymB/memberships` -> DENIED
8. **Member self-approval**: Member updating own `/gyms/gymA/memberships/m1` to `{ status: "active" }` -> DENIED
9. **Spoofed email claim**: Request with `email == "hhmyd6748@gmail.com"` and `email_verified == false` -> DENIED
10. **ID Poisoning**: Creating `/gyms/invalid$$$id_1500chars...` -> DENIED
11. **Timestamp spoofing**: Creating `/gyms/gym1` with client-supplied past `createdAt` -> DENIED
12. **Audit log tampering**: Calling `update` or `delete` on `/auditLogs/log1` -> DENIED
