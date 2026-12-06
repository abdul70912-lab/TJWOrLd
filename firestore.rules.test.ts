/**
 * Security verification specification runner for The Memory Museum Firestore rules.
 * Validates the 12 adversarial ("Dirty Dozen") invariants against DRAFT_firestore.rules / firestore.rules.
 */
export interface DirtyDozenCase {
  id: string;
  collection: string;
  attack: string;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    collection: '/users/{uid}',
    attack: 'Self-assigned admin role on registration',
    payload: { uid: 'attacker', displayName: 'Mallory', username: 'mallory', role: 'admin', isVerified: true, privacyMode: 'public' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    collection: '/users/{uid}',
    attack: 'Privilege escalation via profile update',
    payload: { role: 'admin', isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    collection: '/users/{victimUid}/private/settings',
    attack: 'Cross-user PII scraping',
    payload: { operation: 'get', actor: 'otherUser' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    collection: '/memories/{memoryId}',
    attack: 'Shadow field injection on memory creation',
    payload: { title: 'Test', shadowFlag: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    collection: '/memories/{memoryId}',
    attack: 'Non-admin forging verified historical badge',
    payload: { verificationStatus: 'verified', isMemoryOfTheDay: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    collection: '/posts/{postId}',
    attack: 'Client-forged createdAt timestamp',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    collection: '/memories/{memoryId}',
    attack: 'Mutating immutable ownerId on update',
    payload: { ownerId: 'victimUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    collection: '/memories/{poisonId}',
    attack: 'ID poisoning with invalid characters / >128 chars',
    payload: { docId: '../etc/passwd' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    collection: '/chats/{chatId}/messages/{msgId}',
    attack: 'Third-party chat eavesdropping',
    payload: { operation: 'get', actor: 'outsiderUid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    collection: '/chats/{chatId}/messages/{msgId}',
    attack: 'Sender spoofing inside private thread',
    payload: { senderId: 'partnerUid', recipientId: 'partnerUid', text: 'spoof' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    collection: '/memories/{memoryId}',
    attack: 'Unbounded tags array exhaustion',
    payload: { tags: Array.from({ length: 50 }, (_, i) => `tag${i}`) },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    collection: '/reports/{reportId}',
    attack: 'Non-admin closing their own moderation report',
    payload: { status: 'dismissed' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
