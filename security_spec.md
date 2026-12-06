# Security Specification — The Memory Museum

## 1. Data Invariants
1. **Identity Integrity**: No user may create or mutate a profile, memory, post, comment, reaction, chat message, or report with an `ownerId`, `authorId`, `senderId`, `userId`, or `reporterId` differing from `request.auth.uid`.
2. **No Self-Assigned Privilege**: Users registering in `/users/{userId}` must initialize `role: 'user'` and `isVerified: false` (unless matching the verified bootstrap admin email). Users cannot modify their own `role` or `isVerified`.
3. **PII Isolation**: User emails, blocked-user lists, and notification preferences live exclusively in `/users/{userId}/private/{settingId}` and are readable/writable only by `userId` or an admin.
4. **Master Gate Containment**: Subcollections (`/posts/{postId}/comments`, `/posts/{postId}/reactions`, `/memories/{memoryId}/favorites`, `/chats/{chatId}/messages`) validate existence and access via `exists()`/`get()` on their parent document.
5. **Temporal Integrity**: `createdAt` is locked to `request.time` on creation and immutable afterward; `updatedAt` is locked to `request.time` on creation and updates.
6. **Path Variable Hardening**: Every single-document operation validates `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars).
7. **Verification Authority**: Only administrators may set `verificationStatus: 'verified'` or `isMemoryOfTheDay: true` on museum items, and only administrators may manage `/categories`, `/admins`, or resolve `/reports`.
8. **Private Chat Isolation**: Only the two listed `participants` of `/chats/{chatId}` may read or send messages; recipients may only update `isRead` on messages addressed to them.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Escalation on Signup**: `POST /users/{uid}` with `{ role: 'admin', isVerified: true }` -> DENIED.
2. **Self-Promotion via Profile Update**: `PATCH /users/{uid}` with `{ role: 'admin' }` -> DENIED.
3. **PII Scraping**: Signed-in user B reads `/users/{userA}/private/settings` -> DENIED.
4. **Shadow Field Injection on Memory**: `POST /memories/{id}` with extra undocumented field `adminApproved: true` -> DENIED.
5. **Forged Verification Badge**: Non-admin user creates `/memories/{id}` with `verificationStatus: 'verified'` -> DENIED.
6. **Timestamp Forgery**: `POST /posts/{id}` with backdated `createdAt` instead of `request.time` -> DENIED.
7. **Immutable Owner Tampering**: `PATCH /memories/{id}` changing `ownerId` to another user -> DENIED.
8. **ID Poisoning**: Document ID of 200 characters or containing `../` -> DENIED by `isValidId()`.
9. **Chat Eavesdropping**: User C (not in `participants`) reads `/chats/{a_b}/messages/{m1}` -> DENIED.
10. **Sender Spoofing in Chat**: User A sends message in `chats/{a_b}` with `senderId: userB` -> DENIED.
11. **Unbounded Array / Resource Exhaustion**: `POST /memories/{id}` with 100 tags or 50KB title -> DENIED.
12. **Report Tampering**: Regular user updates `/reports/{id}` to `{ status: 'resolved' }` -> DENIED.
