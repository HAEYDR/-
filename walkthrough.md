# Security Summary

**Reviewed Files**: 28 server, middleware, database, and frontend integration files  
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Sensitive Data Exposure | `src/server/routes/gym-owner.ts` | 244 | `PATCH /api/gym/staff/:userId` used `.returning()` without field projection, which returned the full user record including `passwordHash`. | High | Fixed | Replaced `.returning()` with an explicit safe column selection (`id`, `fullName`, `email`, `phone`, `isActive`, `roleId`, `gymId`) and added `parsePositiveInt` validation on `userId`. |
| Authentication & Rate Limiting | `src/server/routes/auth.ts`, `src/lib/security.ts` | 161, 217 | `POST /api/auth/login` accepted unlimited consecutive password attempts per identifier/IP without throttling or lockout. | High | Fixed | Added sliding-window login rate limiting (`checkLoginRateLimit`, `recordLoginFailure`, `clearLoginRateLimit`) blocking further attempts with HTTP `429` and `Retry-After` for 15 minutes after 5 failed attempts. |
| Tenant Reference Isolation | `src/server/routes/gym-operations.ts`, `src/server/routes/gym-finance.ts` | 670, 843, 488 | Updating `trainerId` in `PATCH /api/gym/classes/:id`, supplying `classId` in `POST /api/gym/attendance/checkin`, or supplying `gymMemberId` in `POST /api/gym/payments` did not consistently verify that the referenced entity belonged to `req.authUser.gymId`. | High | Fixed | Added `parsePositiveInt` checks and tenant-scoped `and(eq(..., id), eq(..., gymId))` existence queries returning `400`/`404` before writing. |
| Business Logic Validation | `src/server/routes/member-app.ts` | 509 | `POST /api/member/subscriptions/request` needed strict validation against enabled per-gym payment methods so disabled or unknown `methodKey` values cannot bypass payment rules. | Medium | Fixed | Enforced lookup against `gym_payment_methods` filtered by `gymId`, `methodKey`, and `isEnabled = true`, returning `400` if unavailable. |
| Input & Path ID Validation | `src/server/routes/super-admin.ts`, `src/server/routes/notifications-support.ts`, `src/server/routes/account.ts`, `src/server/routes/gym-operations.ts`, `src/server/routes/gym-finance.ts`, `src/server/routes/member-app.ts` | 116, 102, 254, 282, 137, 293 | Several path/body numeric IDs used `Number(...)`, allowing non-numeric or negative IDs (e.g., `abc`) to reach PostgreSQL queries and cause `500` errors. | Medium | Fixed | Standardized on `parsePositiveInt` returning HTTP `400` immediately on malformed IDs. |
| URL & Preference Sanitization | `src/server/routes/super-admin.ts`, `src/server/routes/account.ts` | 187, 112 | `qiCardQrUrl` in platform settings needed scheme validation, and `notificationPrefs` accepted arbitrary keys into stored JSON. | Medium | Fixed | Applied `sanitizeExternalOrRelativeUrl` (allowing only `https://` or local `/...` paths, or validated image data URLs) and `sanitizeNotificationPrefs` (strictly whitelisting the 4 boolean preference keys). |
| Password Lifecycle | `src/server/routes/account.ts` | 327 | `POST /api/account/change-password` did not reject reusing the identical current password. | Low | Fixed | Added explicit equality rejection (`400`) while incrementing `tokenVersion` and revoking other active sessions. |
| Production Demo Safeguard | `src/server/routes/auth.ts`, `src/server/routes/public.ts` | 36, 17 | Demo login mode needed explicit runtime gating consistent across backend routes and landing metadata. | Medium | Fixed | Enforced `isDemoModeEnabled()` (`ALLOW_DEMO_MODE` disabled in production unless explicitly `'true'`) across `/api/auth/demo-accounts`, `/api/auth/demo-login` (`403`), and `/api/public/landing`. |
| Spreadsheet Formula Escaping | `src/server/routes/gym-owner.ts` | 270 | CSV exports could pass formula-leading characters (`=`, `+`, `-`, `@`) unescaped to spreadsheet software. | Medium | Fixed | Added formula-prefix neutralization (`'=`, `'+`, `'-`, `'@`, `'\t`, `'\r`) in `GET /api/gym/reports/export.csv` while preserving `UTF-8 BOM` for Arabic Excel compatibility. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Session Tokens | `src/middleware/auth.ts`, `src/lib/security.ts`, `src/lib/api.ts` | Protected routes accept signed `HttpOnly` session cookies or `Authorization: Bearer` tokens verified via HMAC-SHA256 (`crypto.timingSafeEqual`) against active `user_sessions` and `tokenVersion`; frontend keeps Bearer tokens in React memory only (never `localStorage`/`sessionStorage`) and uses `fetchAuthenticatedBlobUrl` / `downloadAuthenticatedFile` for private images and exports. |
| Password Hashing & Token Revocation | `src/lib/security.ts`, `src/server/routes/auth.ts` | Passwords use per-user 16-byte salted `crypto.scryptSync` (`scrypt:salt:hash`) and `crypto.timingSafeEqual`; logout revokes the session row in PostgreSQL and `logout-all` / password reset increment `tokenVersion`. |
| Role-Based Access Control (RBAC) | `src/middleware/auth.ts`, `src/server/routes/super-admin.ts`, `src/server/routes/gym-owner.ts` | Endpoints enforce `requireAuth`, `requireRole`, and `requirePermission`; registration forces `roleId = 2` (`gym_owner`), member creation forces `roleId = 5` (`member`), and demo accounts never include or allow `super_admin`. |
| Multi-Tenant Gym Isolation | `src/middleware/auth.ts`, `src/server/routes/gym-operations.ts`, `src/server/routes/gym-finance.ts`, `src/server/routes/platform-billing.ts`, `src/server/routes/account.ts` | All gym operations filter strictly by `req.authUser.gymId`; protected binary endpoints (`/api/account/avatar/:userId`, `/api/classes/:classId/image`, `/api/member-subscriptions/:subId/receipt`, `/api/platform-billing/receipts/:receiptId`) enforce cross-tenant `403` isolation and `X-Content-Type-Options: nosniff`. |
| Uploaded Image Validation | `src/lib/security.ts` | `parseAndValidateUploadedImageDataUrl` strictly allows JPG, PNG, and WebP by inspecting raw magic bytes (`FFD8FF`, `89504E47`, `RIFF....WEBP`) and enforces size limits, blocking spoofed MIME types and SVG/HTML payloads. |
| Database Queries | `src/db/index.ts`, `src/server/routes/*.ts` | Queries execute against PostgreSQL via Drizzle ORM parameterized builders with no raw string-interpolated SQL. |
| Payment Gateway Readiness | `src/server/payments/qi-card-gateway.ts` | Official Qi Card API remains disabled (`QI_CARD_OFFICIAL_API_ENABLED` unset/`false`) and falls back safely to `StaticQrQiCardProvider` with server-authoritative pricing from `platform_settings`. |
| Dependencies Audit | `package.json`, `bun.lock` | `bun audit` reported 7 transitive advisories (1 high in `unzipper` via unused `exceljs`; 6 moderate in `esbuild`, `glob`, `minimatch`, `uuid` via dev/build tooling and unused `exceljs`). No runtime route uses `exceljs` or `unzipper`. |

## PoC Verification

### 1. Login Brute-Force Rate Limiting
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication Rate Limiting |
| Impact | High |
| Affected File | `src/server/routes/auth.ts:161`, `src/lib/security.ts:217` |
| Test Scenario | 6 sequential `POST /api/auth/login` attempts against a freshly registered synthetic gym owner account (`5` invalid passwords followed by `1` valid password). |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Attempts 1–5 fail `verifyPassword` at `src/server/routes/auth.ts:184` and call `recordLoginFailure(rateKey)` | Each returns HTTP `401`; failure counter reaches `5` (`MAX_FAILURES`) and sets `blockedUntil` |
| 2 | Attempt 6 enters `checkLoginRateLimit(rateKey)` at `src/server/routes/auth.ts:163` | Returns `{ allowed: false, retryAfterSec }` before DB query |
| 3 | Route sets `Retry-After` header and responds at `src/server/routes/auth.ts:166` | **HTTP `429` returned** (even with valid password) |

#### Conclusion
**Fix Verified** — Brute-force password guessing is blocked after 5 consecutive failures.

### 2. Staff Update Password-Hash Non-Exposure & Malformed ID Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Field Projection & Missing Path ID Validation |
| Impact | High |
| Affected File | `src/server/routes/gym-owner.ts:231`, `src/server/routes/gym-operations.ts:282` |
| Test Scenario | `PATCH /api/gym/staff/:userId` on a synthetic staff account and `PATCH /api/gym/members/abc` (malformed ID) plus cross-tenant `PATCH /api/gym/members/:id`. |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated Gym A owner sends `PATCH /api/gym/staff/:staffId` (`{ isActive: true }`) | `staffMember` response returns HTTP `200` and `'passwordHash' in staffMember === false` |
| 2 | Authenticated Gym A owner sends `PATCH /api/gym/members/abc` | `parsePositiveInt('abc')` returns `null` -> HTTP `400` |
| 3 | Authenticated Gym B owner sends `PATCH /api/gym/members/:memberId` | Query filters `and(eq(gymMembers.id, id), eq(gymMembers.gymId, gymBId))` -> HTTP `404` |

#### Conclusion
**Fix Verified** — Password hashes are stripped from staff mutations, malformed IDs fail cleanly with `400`, and cross-tenant writes are blocked.

### 3. Invalid Payment Method Rejection & Cross-Tenant Receipt Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Payment Method Enforcement & Tenant Isolation |
| Impact | Medium |
| Affected File | `src/server/routes/member-app.ts:509`, `src/server/routes/gym-finance.ts:48` |
| Test Scenario | Member submits `paymentMethod: "fake_bitcoin"` to `POST /api/member/subscriptions/request`, then submits valid `zain_cash` with PNG receipt and tests receipt retrieval across Gym A member, Gym A owner, and Gym B owner. |

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Member posts `paymentMethod: "fake_bitcoin"` | Lookup in `gym_payment_methods` (`isEnabled = true`) returns 0 rows -> **HTTP `400`** |
| 2 | Member posts `paymentMethod: "zain_cash"` with PNG receipt; Gym B owner requests `/api/member-subscriptions/:subId/receipt` | Member & Gym A owner get **HTTP `200`**; Gym B owner fails `viewer.gymId === receipt.gymId` -> **HTTP `403`** |

#### Conclusion
**Fix Verified** — Unknown/disabled payment methods are rejected and uploaded receipts are strictly tenant-isolated.
