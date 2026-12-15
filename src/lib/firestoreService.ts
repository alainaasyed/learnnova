import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  Quiz,
  QuizAttempt,
  QuizDifficulty,
  QuizQuestion,
  StudyNote,
  StudyPace,
  StudyPlan,
  StudySession,
} from '../types/learning';

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  return new Date();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export function truncateUtf8(text: string, maxBytes: number): string {
  const encoded = utf8Encoder.encode(text);
  if (encoded.length <= maxBytes) return text;
  return utf8Decoder.decode(encoded.slice(0, maxBytes)).replace(/\uFFFD/g, '');
}

export function formatErrorMessage(error: unknown, fallback = 'An error occurred.'): string {
  if (!(error instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(error.message);
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // not JSON
  }
  return error.message || fallback;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Learner').slice(0, 120);
  const email = (user.email || 'learner@example.com').slice(0, 254);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || existing.email !== email) {
        await updateDoc(ref, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserWorkspace(uid: string): Promise<{
  notes: StudyNote[];
  studyPlans: StudyPlan[];
  quizzes: Quiz[];
  attempts: QuizAttempt[];
}> {
  const notesPath = `users/${uid}/notes`;
  const plansPath = `users/${uid}/studyPlans`;
  const quizzesPath = `users/${uid}/quizzes`;
  const attemptsPath = `users/${uid}/quizAttempts`;

  const notesPromise = getDocs(
    query(collection(db, notesPath), orderBy('updatedAt', 'desc'), limit(50))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, notesPath));

  const plansPromise = getDocs(
    query(collection(db, plansPath), orderBy('createdAt', 'desc'), limit(50))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, plansPath));

  const quizzesPromise = getDocs(
    query(collection(db, quizzesPath), orderBy('createdAt', 'desc'), limit(50))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, quizzesPath));

  const attemptsPromise = getDocs(
    query(collection(db, attemptsPath), orderBy('completedAt', 'desc'), limit(50))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, attemptsPath));

  const [notesSnap, plansSnap, quizzesSnap, attemptsSnap] = await Promise.all([
    notesPromise,
    plansPromise,
    quizzesPromise,
    attemptsPromise,
  ]);

  const notes: StudyNote[] = notesSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      userId: String(data.userId),
      title: String(data.title),
      subject: String(data.subject),
      content: String(data.content),
      wordCount: Number(data.wordCount ?? 0),
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
    };
  });

  const studyPlans: StudyPlan[] = plansSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      userId: String(data.userId),
      noteId: String(data.noteId),
      noteTitle: String(data.noteTitle),
      title: String(data.title),
      goal: String(data.goal),
      pace: (data.pace as StudyPace) || 'balanced',
      totalMinutes: Number(data.totalMinutes ?? 0),
      keyConcepts: Array.isArray(data.keyConcepts) ? data.keyConcepts.map(String) : [],
      sessions: Array.isArray(data.sessions) ? (data.sessions as StudySession[]) : [],
      completedSessionIds: Array.isArray(data.completedSessionIds)
        ? data.completedSessionIds.map(String)
        : [],
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
    };
  });

  const quizzes: Quiz[] = quizzesSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      userId: String(data.userId),
      noteId: String(data.noteId),
      noteTitle: String(data.noteTitle),
      title: String(data.title),
      difficulty: (data.difficulty as QuizDifficulty) || 'intermediate',
      questionCount: Number(data.questionCount ?? 0),
      questions: Array.isArray(data.questions) ? (data.questions as QuizQuestion[]) : [],
      createdAt: toDate(data.createdAt),
    };
  });

  const attempts: QuizAttempt[] = attemptsSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      userId: String(data.userId),
      quizId: String(data.quizId),
      quizTitle: String(data.quizTitle),
      noteId: String(data.noteId),
      score: Number(data.score ?? 0),
      totalQuestions: Number(data.totalQuestions ?? 0),
      percentage: Number(data.percentage ?? 0),
      selectedAnswers: Array.isArray(data.selectedAnswers) ? data.selectedAnswers.map(Number) : [],
      missedTopics: Array.isArray(data.missedTopics) ? data.missedTopics.map(String) : [],
      completedAt: toDate(data.completedAt),
    };
  });

  return { notes, studyPlans, quizzes, attempts };
}

export async function createNote(
  uid: string,
  input: { title: string; subject: string; content: string }
): Promise<StudyNote> {
  const path = `users/${uid}/notes`;
  const title = truncateUtf8(input.title.trim(), 160) || 'Untitled Note';
  const subject = truncateUtf8(input.subject.trim(), 80) || 'General';
  const content = truncateUtf8(input.content.trim(), 49500);
  const wordCount = Math.min(100000, countWords(content));

  try {
    const docRef = await addDoc(collection(db, path), {
      userId: uid,
      title,
      subject,
      content,
      wordCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date();
    return {
      id: docRef.id,
      userId: uid,
      title,
      subject,
      content,
      wordCount,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNote(
  uid: string,
  noteId: string,
  input: { title: string; subject: string; content: string }
): Promise<{ title: string; subject: string; content: string; wordCount: number; updatedAt: Date }> {
  const path = `users/${uid}/notes/${noteId}`;
  const title = truncateUtf8(input.title.trim(), 160) || 'Untitled Note';
  const subject = truncateUtf8(input.subject.trim(), 80) || 'General';
  const content = truncateUtf8(input.content.trim(), 49500);
  const wordCount = Math.min(100000, countWords(content));

  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), {
      title,
      subject,
      content,
      wordCount,
      updatedAt: serverTimestamp(),
    });
    return { title, subject, content, wordCount, updatedAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNoteById(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createStudyPlan(
  uid: string,
  plan: {
    noteId: string;
    noteTitle: string;
    title: string;
    goal: string;
    pace: StudyPace;
    totalMinutes: number;
    keyConcepts: string[];
    sessions: StudySession[];
  }
): Promise<StudyPlan> {
  const path = `users/${uid}/studyPlans`;
  const payload = {
    userId: uid,
    noteId: plan.noteId,
    noteTitle: truncateUtf8(plan.noteTitle, 160) || 'Untitled Note',
    title: truncateUtf8(plan.title, 160) || 'Study Plan',
    goal: truncateUtf8(plan.goal, 500) || 'Master key concepts from your notes.',
    pace: plan.pace,
    totalMinutes: Math.min(10000, Math.max(1, Math.round(plan.totalMinutes))),
    keyConcepts: plan.keyConcepts.slice(0, 15).map((c) => truncateUtf8(c, 80) || 'Concept'),
    sessions: plan.sessions.slice(0, 14),
    completedSessionIds: [] as string[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, path), payload);
    const now = new Date();
    return {
      id: docRef.id,
      userId: uid,
      noteId: payload.noteId,
      noteTitle: payload.noteTitle,
      title: payload.title,
      goal: payload.goal,
      pace: payload.pace,
      totalMinutes: payload.totalMinutes,
      keyConcepts: payload.keyConcepts,
      sessions: payload.sessions,
      completedSessionIds: [],
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCompletedSessions(
  uid: string,
  planId: string,
  completedSessionIds: string[]
): Promise<void> {
  const path = `users/${uid}/studyPlans/${planId}`;
  const bounded = completedSessionIds.slice(0, 14);
  try {
    await updateDoc(doc(db, 'users', uid, 'studyPlans', planId), {
      completedSessionIds: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudyPlanById(uid: string, planId: string): Promise<void> {
  const path = `users/${uid}/studyPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createQuiz(
  uid: string,
  quiz: {
    noteId: string;
    noteTitle: string;
    title: string;
    difficulty: QuizDifficulty;
    questions: QuizQuestion[];
  }
): Promise<Quiz> {
  const path = `users/${uid}/quizzes`;
  const boundedQuestions = quiz.questions.slice(0, 20);
  const payload = {
    userId: uid,
    noteId: quiz.noteId,
    noteTitle: truncateUtf8(quiz.noteTitle, 160) || 'Untitled Note',
    title: truncateUtf8(quiz.title, 160) || 'Practice Quiz',
    difficulty: quiz.difficulty,
    questionCount: boundedQuestions.length,
    questions: boundedQuestions,
    createdAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, path), payload);
    return {
      id: docRef.id,
      userId: uid,
      noteId: payload.noteId,
      noteTitle: payload.noteTitle,
      title: payload.title,
      difficulty: payload.difficulty,
      questionCount: payload.questionCount,
      questions: payload.questions,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteQuizById(uid: string, quizId: string): Promise<void> {
  const path = `users/${uid}/quizzes/${quizId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'quizzes', quizId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createQuizAttempt(
  uid: string,
  attempt: {
    quizId: string;
    quizTitle: string;
    noteId: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    selectedAnswers: number[];
    missedTopics: string[];
  }
): Promise<QuizAttempt> {
  const path = `users/${uid}/quizAttempts`;
  const payload = {
    userId: uid,
    quizId: attempt.quizId,
    quizTitle: truncateUtf8(attempt.quizTitle, 160) || 'Practice Quiz',
    noteId: attempt.noteId,
    score: Math.max(0, Math.round(attempt.score)),
    totalQuestions: Math.max(1, Math.min(20, Math.round(attempt.totalQuestions))),
    percentage: Math.max(0, Math.min(100, Math.round(attempt.percentage))),
    selectedAnswers: attempt.selectedAnswers.slice(0, 20),
    missedTopics: attempt.missedTopics.slice(0, 20).map((t) => truncateUtf8(t, 60) || 'Concept'),
    completedAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, path), payload);
    return {
      id: docRef.id,
      ...payload,
      completedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export const SAMPLE_NOTES: Array<{ title: string; subject: string; content: string }> = [
  {
    title: 'Cellular Respiration & ATP Synthesis',
    subject: 'Biology',
    content: `Cellular respiration converts biochemical energy from nutrients into adenosine triphosphate (ATP) through four coordinated stages:

1. Glycolysis (Cytosol):
- Anaerobic breakdown of 1 glucose (6C) into 2 pyruvate (3C) molecules.
- Investment phase consumes 2 ATP; payoff phase generates 4 ATP (net gain: 2 ATP) and 2 NADH.
- Key regulatory enzyme: Phosphofructokinase (PFK-1), inhibited by high ATP and citrate, activated by AMP and fructose-2,6-bisphosphate.

2. Pyruvate Oxidation (Mitochondrial Matrix):
- Pyruvate dehydrogenase complex converts each pyruvate into Acetyl-CoA (2C), releasing 1 CO2 and generating 1 NADH per pyruvate (2 NADH per glucose).

3. Citric Acid Cycle / Krebs Cycle (Mitochondrial Matrix):
- Acetyl-CoA (2C) combines with oxaloacetate (4C) to form citrate (6C).
- Per glucose (2 turns): produces 6 NADH, 2 FADH2, 2 GTP/ATP, and 4 CO2.

4. Oxidative Phosphorylation (Inner Mitochondrial Membrane):
- Electron Transport Chain (Complexes I–IV) transfers electrons from NADH and FADH2 to oxygen (terminal electron acceptor), forming H2O.
- Proton pumping creates an electrochemical proton gradient (proton-motive force) across the inner membrane.
- Chemiosmosis through ATP synthase drives phosphorylation of ADP to ~26–28 ATP per glucose (total yield ~30–32 ATP).
- Cyanide inhibits Complex IV (cytochrome c oxidase), halting both electron transport and proton gradient formation.`,
  },
  {
    title: 'Central Bank Monetary Policy & Transmission',
    subject: 'Economics',
    content: `Monetary policy refers to actions taken by a central bank to manage money supply, interest rates, and credit conditions to achieve price stability and maximum sustainable employment.

1. Core Policy Instruments:
- Open Market Operations (OMOs): Buying government securities injects reserves into the banking system and lowers short-term interest rates; selling securities drains reserves and raises rates.
- Policy Interest Rate (e.g., Federal Funds Rate / Interest on Reserve Balances): Sets the floor and target corridor for overnight interbank lending.
- Reserve Requirements & Discount Window: Backstop liquidity facilities that stabilize commercial banks during funding stress.

2. Transmission Channels:
- Interest Rate Channel: Lower policy rates reduce real borrowing costs, stimulating business capital investment and household durable consumption.
- Asset Price & Wealth Channel: Lower discount rates lift equity and housing valuations, increasing household net worth and spending.
- Exchange Rate Channel: Lower domestic rates relative to foreign rates can depreciate the domestic currency, boosting net exports.

3. Policy Lags & Trade-offs:
- Recognition and implementation lags are relatively short for monetary policy compared to fiscal policy, but impact lags typically span 12 to 18 months.
- Supply shocks (e.g., energy price spikes) create stagflation trade-offs where raising rates cools inflation at the cost of higher unemployment.`,
  },
];
