/**
 * Security Rules Specification Verification Matrix (Dirty Dozen Payloads)
 * Reference specification for /firestore.rules against LearnMate AI invariants.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Profile Create',
    operation: 'create',
    path: 'users/victim_uid',
    auth: { uid: 'attacker_uid', email_verified: true },
    payload: { uid: 'victim_uid', displayName: 'Attacker', email: 'a@example.com' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) && data.uid == request.auth.uid',
  },
  {
    id: 2,
    name: 'Unverified Email Bypass',
    operation: 'create',
    path: 'users/attacker_uid/notes/note1',
    auth: { uid: 'attacker_uid', email_verified: false },
    payload: { userId: 'attacker_uid', title: 'Test', subject: 'Bio', content: 'Body', wordCount: 1 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection',
    operation: 'create',
    path: 'users/user1/notes/note1',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'user1', title: 'Test', subject: 'Bio', content: 'Body', wordCount: 1, isAdmin: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.keys().hasOnly([...]) inside isValidStudyNote',
  },
  {
    id: 4,
    name: 'Timestamp Forgery',
    operation: 'create',
    path: 'users/user1/notes/note1',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'user1', title: 'Test', subject: 'Bio', content: 'Body', wordCount: 1, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 5,
    name: 'Orphaned StudyPlan Creation',
    operation: 'create',
    path: 'users/user1/studyPlans/plan1',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'user1', noteId: 'nonexistent_note', title: 'Plan' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'exists(/databases/$(database)/documents/users/$(userId)/notes/$(incoming().noteId))',
  },
  {
    id: 6,
    name: 'Cross-Tenant List Scraping',
    operation: 'list',
    path: 'users/victim_uid/notes',
    auth: { uid: 'attacker_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) binds request.auth.uid == userId on the parent path wildcard',
  },
  {
    id: 7,
    name: 'ID Poisoning',
    operation: 'create',
    path: 'users/user1/notes/bad id with spaces!',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'user1', title: 'Test', subject: 'Bio', content: 'Body', wordCount: 1 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(noteId)',
  },
  {
    id: 8,
    name: 'Update-Gap Mutating Immutable Owner',
    operation: 'update',
    path: 'users/user1/notes/note1',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'other_user', title: 'Updated' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().userId == existing().userId && affectedKeys().hasOnly([...])',
  },
  {
    id: 9,
    name: 'Update-Gap Mutating Plan Curriculum',
    operation: 'update',
    path: 'users/user1/studyPlans/plan1',
    auth: { uid: 'user1', email_verified: true },
    payload: { goal: 'Tampered goal', sessions: [] },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "incoming().diff(existing()).affectedKeys().hasOnly(['completedSessionIds', 'updatedAt'])",
  },
  {
    id: 10,
    name: 'Quiz Attempt Tampering',
    operation: 'update',
    path: 'users/user1/quizAttempts/attempt1',
    auth: { uid: 'user1', email_verified: true },
    payload: { score: 10, percentage: 100 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update: if false;',
  },
  {
    id: 11,
    name: 'Unbounded Array / Denial-of-Wallet Payload',
    operation: 'create',
    path: 'users/user1/studyPlans/plan1',
    auth: { uid: 'user1', email_verified: true },
    payload: { userId: 'user1', sessions: new Array(50).fill({}) },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.sessions.size() <= 14',
  },
  {
    id: 12,
    name: 'PII Leak via Users List',
    operation: 'list',
    path: 'users',
    auth: { uid: 'attacker_uid', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if false;',
  },
];
