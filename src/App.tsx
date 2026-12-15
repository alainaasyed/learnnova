import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { NotesWorkspace } from './components/NotesWorkspace';
import { ProgressView } from './components/ProgressView';
import { QuizView } from './components/QuizView';
import { StudyPlanView } from './components/StudyPlanView';
import { auth, googleProvider } from './lib/firebase';
import {
  createNote,
  createQuiz,
  createQuizAttempt,
  createStudyPlan,
  deleteNoteById,
  deleteQuizById,
  deleteStudyPlanById,
  ensureUserProfile,
  fetchUserWorkspace,
  formatErrorMessage,
  SAMPLE_NOTES,
  updateCompletedSessions,
  updateNote,
} from './lib/firestoreService';
import type {
  Quiz,
  QuizAttempt,
  QuizDifficulty,
  StudyNote,
  StudyPace,
  StudyPlan,
  WorkspaceTab,
} from './types/learning';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('notes');
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [studyPlans, setStudyPlans] = useState<StudyPlan[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);

  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [generatingTopicQuiz, setGeneratingTopicQuiz] = useState<string | null>(null);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setNotes([]);
        setStudyPlans([]);
        setQuizzes([]);
        setAttempts([]);
        setActiveNoteId(null);
        setActivePlanId(null);
        setActiveQuizId(null);
      }
    });
    return unsubscribe;
  }, []);

  const loadWorkspace = useCallback(async (currentUser: User) => {
    setLoadingWorkspace(true);
    try {
      await ensureUserProfile(currentUser);
      const data = await fetchUserWorkspace(currentUser.uid);
      setNotes(data.notes);
      setStudyPlans(data.studyPlans);
      setQuizzes(data.quizzes);
      setAttempts(data.attempts);
      setActiveNoteId((prev) => prev ?? data.notes[0]?.id ?? null);
      setActivePlanId((prev) => prev ?? data.studyPlans[0]?.id ?? null);
      setActiveQuizId((prev) => prev ?? data.quizzes[0]?.id ?? null);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      loadWorkspace(user);
    }
  }, [authReady, user, loadWorkspace]);

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
        return;
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Sign-in is not yet authorized for "${host}". Open the Development App URL or add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return;
      }
      if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups for this site and try again.');
        return;
      }
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setActiveTab('notes');
  }

  async function handleCreateNote(input: {
    title: string;
    subject: string;
    content: string;
  }): Promise<StudyNote> {
    if (!user) throw new Error('Not authenticated');
    const created = await createNote(user.uid, input);
    setNotes((prev) => [created, ...prev]);
    setActiveNoteId(created.id);
    return created;
  }

  async function handleUpdateNote(
    noteId: string,
    input: { title: string; subject: string; content: string }
  ): Promise<void> {
    if (!user) return;
    const updated = await updateNote(user.uid, noteId, input);
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, ...updated } : n))
    );
  }

  async function handleDeleteNote(noteId: string): Promise<void> {
    if (!user) return;
    await deleteNoteById(user.uid, noteId);
    setNotes((prev) => {
      const remaining = prev.filter((n) => n.id !== noteId);
      if (activeNoteId === noteId) {
        setActiveNoteId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }

  async function handleLoadSamples(): Promise<void> {
    if (!user) return;
    setLoadingSamples(true);
    setActionError(null);
    try {
      const createdList: StudyNote[] = [];
      for (const sample of SAMPLE_NOTES) {
        const created = await createNote(user.uid, sample);
        createdList.push(created);
      }
      setNotes((prev) => [...createdList, ...prev]);
      if (createdList[0]) {
        setActiveNoteId(createdList[0].id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load sample notes.');
    } finally {
      setLoadingSamples(false);
    }
  }

  async function postAiJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const raw = await res.text();
    let parsed: Record<string, unknown> = {};
    if (raw) {
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new Error(
          res.ok
            ? 'Received an unexpected response from the AI service.'
            : `AI endpoint unavailable (${res.status}). If running on Vercel, ensure /api/ai routes are deployed and GEMINI_API_KEY is configured.`
        );
      }
    }
    if (!res.ok) {
      throw new Error(
        typeof parsed.error === 'string'
          ? parsed.error
          : `Request failed with status ${res.status}.`
      );
    }
    return parsed as T;
  }

  async function handleGenerateStudyPlan(
    note: StudyNote,
    pace: StudyPace,
    customGoal: string
  ): Promise<void> {
    if (!user) return;
    setGeneratingPlan(true);
    setActionError(null);
    try {
      const data = await postAiJson<{
        title: string;
        goal: string;
        pace: StudyPace;
        totalMinutes: number;
        keyConcepts: string[];
        sessions: StudyPlan['sessions'];
      }>('/api/ai/study-plan', {
        noteTitle: note.title,
        subject: note.subject,
        content: note.content,
        pace,
        customGoal,
      });

      const savedPlan = await createStudyPlan(user.uid, {
        noteId: note.id,
        noteTitle: note.title,
        title: data.title,
        goal: data.goal,
        pace: data.pace,
        totalMinutes: data.totalMinutes,
        keyConcepts: data.keyConcepts,
        sessions: data.sessions,
      });

      setStudyPlans((prev) => [savedPlan, ...prev]);
      setActivePlanId(savedPlan.id);
      setActiveTab('study-plan');
    } catch (err) {
      setActionError(
        formatErrorMessage(err, 'Unable to generate study plan right now.')
      );
    } finally {
      setGeneratingPlan(false);
    }
  }

  async function handleGenerateQuiz(
    note: StudyNote,
    questionCount: number,
    difficulty: QuizDifficulty,
    focusTopic?: string
  ): Promise<void> {
    if (!user) return;
    setGeneratingQuiz(true);
    if (focusTopic) {
      setGeneratingTopicQuiz(focusTopic);
    }
    setActionError(null);
    try {
      const data = await postAiJson<{
        title: string;
        difficulty: QuizDifficulty;
        questions: Quiz['questions'];
      }>('/api/ai/quiz', {
        noteTitle: note.title,
        subject: note.subject,
        content: note.content,
        questionCount,
        difficulty,
        focusTopic,
      });

      const savedQuiz = await createQuiz(user.uid, {
        noteId: note.id,
        noteTitle: note.title,
        title: data.title,
        difficulty: data.difficulty,
        questions: data.questions,
      });

      setQuizzes((prev) => [savedQuiz, ...prev]);
      setActiveQuizId(savedQuiz.id);
      setActiveTab('quizzes');
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Unable to generate quiz right now.'));
    } finally {
      setGeneratingQuiz(false);
      setGeneratingTopicQuiz(null);
    }
  }

  async function handleTogglePlanSession(planId: string, sessionId: string): Promise<void> {
    if (!user) return;
    const plan = studyPlans.find((p) => p.id === planId);
    if (!plan) return;

    const exists = plan.completedSessionIds.includes(sessionId);
    const nextIds = exists
      ? plan.completedSessionIds.filter((id) => id !== sessionId)
      : [...plan.completedSessionIds, sessionId];

    await updateCompletedSessions(user.uid, planId, nextIds);
    setStudyPlans((prev) =>
      prev.map((p) =>
        p.id === planId ? { ...p, completedSessionIds: nextIds, updatedAt: new Date() } : p
      )
    );
  }

  async function handleDeletePlan(planId: string): Promise<void> {
    if (!user) return;
    await deleteStudyPlanById(user.uid, planId);
    setStudyPlans((prev) => {
      const remaining = prev.filter((p) => p.id !== planId);
      if (activePlanId === planId) {
        setActivePlanId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }

  async function handleDeleteQuiz(quizId: string): Promise<void> {
    if (!user) return;
    await deleteQuizById(user.uid, quizId);
    setQuizzes((prev) => {
      const remaining = prev.filter((q) => q.id !== quizId);
      if (activeQuizId === quizId) {
        setActiveQuizId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }

  async function handleRecordAttempt(attemptInput: {
    quizId: string;
    quizTitle: string;
    noteId: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    selectedAnswers: number[];
    missedTopics: string[];
  }): Promise<QuizAttempt> {
    if (!user) throw new Error('Not authenticated');
    const saved = await createQuizAttempt(user.uid, attemptInput);
    setAttempts((prev) => [saved, ...prev]);
    return saved;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-blue-700 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Header
        isAuthenticated={Boolean(user)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewNote={() => {
          setActiveNoteId(null);
          setActiveTab('notes');
        }}
        onSignIn={handleSignIn}
        signingIn={signingIn}
      />

      {!user ? (
        <LandingView
          onSignIn={handleSignIn}
          signingIn={signingIn}
          authError={authError}
        />
      ) : loadingWorkspace ? (
        <div className="flex-1 flex flex-col items-center justify-center py-24 text-slate-500">
          <Loader2 className="w-6 h-6 text-blue-700 animate-spin mb-3" />
          <p className="text-sm">Loading your study library...</p>
        </div>
      ) : (
        <main className="flex-1">
          {activeTab === 'notes' && (
            <NotesWorkspace
              userDisplayName={user.displayName || user.email?.split('@')[0] || 'Learner'}
              userEmail={user.email || ''}
              notes={notes}
              activeNoteId={activeNoteId}
              onSelectNote={setActiveNoteId}
              onCreateNote={handleCreateNote}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              onLoadSamples={handleLoadSamples}
              onGenerateStudyPlan={handleGenerateStudyPlan}
              onGenerateQuiz={(note, count, diff) => handleGenerateQuiz(note, count, diff)}
              onSignOut={handleSignOut}
              generatingPlan={generatingPlan}
              generatingQuiz={generatingQuiz}
              loadingSamples={loadingSamples}
              actionError={actionError}
              onClearError={() => setActionError(null)}
            />
          )}

          {activeTab === 'study-plan' && (
            <StudyPlanView
              plans={studyPlans}
              notes={notes}
              activePlanId={activePlanId}
              onSelectPlan={setActivePlanId}
              onToggleSession={handleTogglePlanSession}
              onDeletePlan={handleDeletePlan}
              onQuizTopic={async (note, focusTopic) => {
                setGeneratingTopicQuiz(
                  studyPlans
                    .find((p) => p.id === activePlanId)
                    ?.sessions.find((s) => s.focusTopic === focusTopic)?.id ?? 'topic'
                );
                await handleGenerateQuiz(note, 5, 'intermediate', focusTopic);
              }}
              onGoToNotes={() => setActiveTab('notes')}
              generatingTopicQuiz={generatingTopicQuiz}
              actionError={actionError}
            />
          )}

          {activeTab === 'quizzes' && (
            <QuizView
              quizzes={quizzes}
              notes={notes}
              activeQuizId={activeQuizId}
              onSelectQuiz={setActiveQuizId}
              onDeleteQuiz={handleDeleteQuiz}
              onRecordAttempt={handleRecordAttempt}
              onGoToNotes={() => setActiveTab('notes')}
              onGoToPlan={() => setActiveTab('study-plan')}
            />
          )}

          {activeTab === 'progress' && (
            <ProgressView
              notes={notes}
              plans={studyPlans}
              attempts={attempts}
              onOpenPlan={(planId) => {
                setActivePlanId(planId);
                setActiveTab('study-plan');
              }}
              onGoToNotes={() => setActiveTab('notes')}
            />
          )}
        </main>
      )}
    </div>
  );
}
