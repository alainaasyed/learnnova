# LearnMate AI Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every user profile (`/users/{userId}`), study note (`/users/{userId}/notes/{noteId}`), study plan (`/users/{userId}/studyPlans/{planId}`), quiz (`/users/{userId}/quizzes/{quizId}`), and quiz attempt (`/users/{userId}/quizAttempts/{attemptId}`) is strictly readable and writable only by the verified authenticated owner (`request.auth.uid == userId` and `request.auth.token.email_verified == true`). Blanket `allow list` on `/users` is forbidden.
2. **Relational Referential Integrity**:
   - Notes, StudyPlans, Quizzes, and QuizAttempts require `/users/{userId}` to exist.
   - StudyPlans and Quizzes require the referenced `noteId` to exist under `/users/{userId}/notes/{noteId}` at creation time.
   - QuizAttempts require the referenced `quizId` to exist under `/users/{userId}/quizzes/{quizId}` at creation time.
3. **Immutable Ownership & Timestamps**: `userId`, `uid`, `noteId`, `quizId`, `createdAt`, and `completedAt` are immutable after creation; creation timestamps must equal `request.time`, and update timestamps (`updatedAt`) must equal `request.time`.
4. **Bounded Payloads & Action-Based Updates**:
   - StudyNote updates only modify `['title', 'subject', 'content', 'wordCount', 'updatedAt']`.
   - StudyPlan updates only modify `['completedSessionIds', 'updatedAt']`.
   - Quiz and QuizAttempt documents are immutable after creation (`allow update: if false`).
   - Arrays (`keyConcepts`, `sessions`, `completedSessionIds`, `questions`, `selectedAnswers`, `missedTopics`) and all strings are strictly bounded in size and type.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Profile Create**: Creating `/users/victim_uid` with `{ uid: "victim_uid" }` while signed in as `attacker_uid`.
2. **Unverified Email Bypass**: Attempting to write `/users/attacker_uid/notes/note1` when `request.auth.token.email_verified == false`.
3. **Shadow / Ghost Field Injection**: Creating a note with an extra field `{ ..., isAdmin: true }`.
4. **Timestamp Forgery**: Creating a note with a backdated `createdAt` not equal to `request.time`.
5. **Orphaned StudyPlan Creation**: Creating a `studyPlans` doc referencing a nonexistent `noteId: "missing_note"`.
6. **Cross-Tenant List Scraping**: Listing `/users/victim_uid/notes` while authenticated as `attacker_uid`.
7. **ID Poisoning**: Creating a document with a malformed or oversized `noteId` containing spaces/slashes or >128 chars.
8. **Update-Gap Mutating Immutable Owner**: Updating a `StudyNote` with `{ userId: "other_user", ... }` in `affectedKeys()`.
9. **Update-Gap Mutating Plan Curriculum**: Updating `StudyPlan` `sessions` or `goal` instead of only `['completedSessionIds', 'updatedAt']`.
10. **Quiz Attempt Tampering**: Attempting to `update` an existing `QuizAttempt` to inflate `score` or `percentage`.
11. **Unbounded Array / Denial-of-Wallet Payload**: Creating a `StudyPlan` with 50 `sessions` (>14 limit) or >50KB `content` on a `StudyNote`.
12. **PII Leak via Users List**: Attempting to `list` `/users` collection to harvest learner emails.
