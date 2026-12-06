# Security Summary

**Reviewed Files**: 11 (`server.ts`, `firestore.rules`, `src/App.tsx`, `src/lib/api.ts`, `src/components/LoginModeModal.tsx`, `src/components/ProtectedMedia.tsx`, `src/components/ArchiveExplorer.tsx`, `src/components/FriendsAndCommunity.tsx`, `src/components/PrivateChat.tsx`, `src/components/ProfileSettingsAdmin.tsx`, `package.json`)
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Privileged Session Control | `server.ts`, `src/App.tsx` | `server.ts:407`, `src/App.tsx:472` | Admin sign-in for `abdul70912@gmail.com` could become active automatically upon Google sign-in without a per-login role choice or separate server session verification. | High | Fixed | Added `POST /api/auth/session-mode` issuing a signed 4-hour HMAC `adminSessionToken` only when Admin Login is explicitly chosen, kept strictly in React memory so every login prompts User vs Admin choice. |
| Token Exposure in Media URLs | `src/lib/api.ts`, `src/components/ProtectedMedia.tsx` | `src/lib/api.ts:175` | Protected files were previously fetched with Firebase ID tokens in `?token=` URL query parameters, risking token leakage in browser history, caches, and referrer headers. | High | Fixed | Removed `?token=` query auth from `server.ts` (`verifyBearer`) and switched protected images, videos, audio, and PDFs to `fetch(..., { headers: { Authorization: 'Bearer ...' } })` rendered via short-lived Blob URLs. |
| File Type Spoofing on Upload | `server.ts` | `server.ts:135` | File uploads validated only filename extensions, allowing renamed files with mismatched binary contents to be accepted. | High | Fixed | Added `validateFileMagicBytes` inspecting binary headers (JPEG, PNG, GIF, WEBP, PDF, ZIP/APK/DOCX, MP4/MOV/M4A, WEBM, WAV, OGG, MP3, and plain text) and deleting mismatches immediately. |
| Object Lookup & Path Safety | `server.ts` | `server.ts:60`, `server.ts:526` | JSON file ledger keys and `:fileId` route parameters needed strict prototype-safe lookups and UUID validation before disk access. | Medium | Fixed | Switched ledger storage to a null-prototype map (`Object.create(null)` + `hasOwnProperty`), enforced UUID format via `FILE_ID_RE`, and verified `resolvedPath.startsWith(UPLOADS_DIR + path.sep)`. |
| Unsafe URL Schemes | `firestore.rules`, `src/lib/api.ts` | `firestore.rules:54`, `src/lib/api.ts:13` | Profile, memory, post, comment, and chat media URL fields lacked strict scheme validation at both database rule and UI layers. | High | Fixed | Added `isSafeUrlOptional` in Firestore rules permitting only `/api/files/`, `/src/assets/`, or `https://` URLs, paired with client-side `sanitizeSafeUrl()` before rendering links or media. |
| Inline Script & MIME Sniffing on Downloads | `server.ts` | `server.ts:395`, `server.ts:563` | Served user-uploaded files needed stronger sandboxing headers to prevent browser MIME sniffing or script execution inside `/api/files/:fileId`. | Medium | Fixed | Applied global `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: private, no-store` on non-public files, and `Content-Security-Policy: default-src 'none'; sandbox` on served artifacts. |
| Missing Rate Limits & WebSocket Guards | `server.ts` | `server.ts:301`, `server.ts:700` | File upload, session-mode verification, and WebSocket presence lacked per-user throttling, payload size caps, and auth timeouts. | Medium | Fixed | Added sliding-window rate limiting on `/api/files/upload` and `/api/auth/session-mode`, plus WebSocket `maxPayload: 4096`, a 10-second authentication timeout, and a 5-connection-per-user limit. |
| Firestore Validation Gaps | `firestore.rules` | `firestore.rules:65`, `firestore.rules:256`, `firestore.rules:650` | Tag lists only validated the first element, empty chat messages were permitted, and `securityLogs` creation lacked strict non-admin severity bounds. | Medium | Fixed | Validated all 8 tag list slots, required non-empty text or attachment on chat messages, bounded notifications self-writes to security alerts, and limited non-admin `securityLogs` writes to own `info` events. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Verified Email & Dual-Role Admin Boundary | `server.ts:340`, `server.ts:350` | Every protected Express route validates Firebase ID tokens with `email_verified === true`; admin storage and overrides additionally verify `abdul70912@gmail.com` plus a timing-safe `X-Admin-Session` HMAC token. |
| Firestore Access Rules | `firestore.rules:1` | Default-deny fallback rejects unmatched paths; collection schemas restrict allowed keys, field lengths, timestamps (`request.time`), and role/ownership invariants. (Deployed to project `gen-lang-client-0063738927`.) |
| Memory-Only Privileged State | `src/App.tsx:87` | `sessionRoleMode` and `adminSessionToken` live exclusively in React state and are cleared on sign-out and sign-in, ensuring `abdul70912@gmail.com` chooses User Login or Admin Login on every session. |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` found zero vulnerabilities in direct app imports; two transitive advisories exist inside upstream `firebase`/`firebase-admin` `@grpc/grpc-js` dependencies, with no direct client/server usage of gRPC APIs. |

---

## PoC Verification

### 1. Admin Endpoints Blocked Without Explicit Admin Login Choice
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role-Session Separation |
| Impact | High |
| Affected File | `server.ts:350`, `server.ts:661`, `src/App.tsx:472` |
| Test Scenario | Calling `GET /api/admin/storage` with a standard User Login Firebase ID token (missing `X-Admin-Session`), or signing in as `abdul70912@gmail.com` without selecting **Admin Login**. |

#### How It Was Fixed
Choosing **User Login** in `LoginModeModal` sets `isAdmin = false` and `adminSessionToken = null`. Server routes requiring admin access execute `requireAdminSession`, which cryptographically verifies the `X-Admin-Session` HMAC token bound to `uid`, `email`, `mode: 'admin'`, and expiration.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `abdul70912@gmail.com` completes Google Sign-In; `onAuthStateChanged` (`src/App.tsx:311`) resets `sessionRoleMode` to `'pending'`, `isAdmin` to `false`, and `adminSessionToken` to `null`. | Admin Dashboard remains hidden; `LoginModeModal` blocks admin selection until chosen. |
| 2 | User selects **User Login**; `handleChooseLoginMode('user')` calls `POST /api/auth/session-mode` (`server.ts:407`) which returns `{ mode: 'user', adminSessionToken: null }`. | Standard user workspace loads with zero admin credentials in memory or storage. |
| 3 | A direct request to `GET /api/admin/storage` without a valid `X-Admin-Session` header hits `requireAdminSession` (`server.ts:350`), where `verifyAdminSessionToken` returns `false`. | **Handled Safely** (`HTTP 403` JSON error; storage data withheld). |

---

### 2. Query-String Token Removal & Prototype-Safe File Access
#### Summary
| Field | Value |
|---|---|
| Issue Type | Credential Leakage in URLs & Unsafe File ID Lookup |
| Impact | High |
| Affected File | `server.ts:524`, `src/lib/api.ts:175` |
| Test Scenario | Requesting `GET /api/files/constructor` or `GET /api/files/<uuid>?token=<firebase-id-token>` on a private artifact. |

#### How It Was Fixed
`verifyBearer` (`server.ts:322`) inspects only the `Authorization: Bearer <token>` header and ignores URL query parameters. File IDs are validated with `FILE_ID_RE` before touching the null-prototype ledger map.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request `GET /api/files/constructor` arrives at `server.ts:524`. | Enters file handler. |
| 2 | `FILE_ID_RE.test('constructor')` at `server.ts:526` fails immediately because `'constructor'` is not a UUID. | Returns `HTTP 400 Invalid file identifier.` before any ledger lookup. |
| 3 | Request `GET /api/files/<uuid>?token=<id-token>` on a private artifact reaches `verifyBearer(req)` at `server.ts:539`. Query params are ignored; without an `Authorization: Bearer` header, `verifyBearer` returns `null`. | **Handled Safely** (`HTTP 401` returned; protected UI loads via header-authenticated `fetch` + Blob URL). |

---

### 3. Magic-Byte Validation Rejects Disguised File Uploads
#### Summary
| Field | Value |
|---|---|
| Issue Type | Disguised File Upload Bypass |
| Impact | High |
| Affected File | `server.ts:135`, `server.ts:454` |
| Test Scenario | Uploading an HTML/script payload renamed to `artifact.png` (`multipart/form-data`). |

#### How It Was Fixed
After Multer receives an allowed extension, `validateFileMagicBytes` reads the first 4 KB of the file on disk and confirms the magic-byte signature matches the declared extension. Mismatches are immediately deleted from disk.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `artifact.png` containing `<script>alert(1)</script>` passes extension filter and writes temporarily to `uploads/<uuid>.png`. | Temporary write inspected before ledger entry. |
| 2 | `validateFileMagicBytes(uploadedPath, '.png')` (`server.ts:149`) checks for the 8-byte PNG header `89 50 4E 47 0D 0A 1A 0A`. Signature check returns `false`. | File contents rejected. |
| 3 | `server.ts:460` executes `fs.unlinkSync(uploadedPath)` and skips `writeLedger`, returning `HTTP 400`. | **Handled Safely** (Temporary file deleted; no ledger record created). |

---

### 4. Unsafe URL Schemes Blocked at Database Rules & UI
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL Scheme Injection (`javascript:` / `data:`) |
| Impact | High |
| Affected File | `firestore.rules:54`, `src/lib/api.ts:13` |
| Test Scenario | Submitting `javascript:alert(document.domain)` as a website link, avatar URL, or attachment URL. |

#### How It Was Fixed
`isSafeUrlOptional` in `firestore.rules` restricts URL fields across user profiles, memories, posts, comments, and chat attachments to `/api/files/`, `/src/assets/`, or `https://`. On the client, `sanitizeSafeUrl()` rejects any non-HTTPS or non-relative-asset link before rendering.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct Firestore write sets `socialWebsite: "javascript:alert(1)"` on `/users/{uid}`. | Evaluated by `isValidUserProfile` (`firestore.rules:104`). |
| 2 | `isSafeUrlOptional` checks `data[key].matches('^(/api/files/|/src/assets/|https://)...')`, returning `false`. | Firestore rejects the write with `PERMISSION_DENIED`. |
| 3 | Even if legacy data held an unexpected scheme, `sanitizeSafeUrl()` (`src/lib/api.ts:13`) returns `undefined` before JSX renders `<a href>` or `<img>`. | **Handled Safely** (Unsafe URL blocked at both database and UI boundaries). |
