import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  MessageSquare,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { Quiz, QuizAttempt, StudyNote } from '../types/learning';

interface QuizViewProps {
  quizzes: Quiz[];
  notes: StudyNote[];
  activeQuizId: string | null;
  onSelectQuiz: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onRecordAttempt: (attempt: {
    quizId: string;
    quizTitle: string;
    noteId: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    selectedAnswers: number[];
    missedTopics: string[];
  }) => Promise<QuizAttempt>;
  onGoToNotes: () => void;
  onGoToPlan: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export const QuizView: React.FC<QuizViewProps> = ({
  quizzes,
  notes,
  activeQuizId,
  onSelectQuiz,
  onDeleteQuiz,
  onRecordAttempt,
  onGoToNotes,
  onGoToPlan,
}) => {
  const activeQuiz = useMemo(
    () => quizzes.find((q) => q.id === activeQuizId) ?? quizzes[0] ?? null,
    [quizzes, activeQuizId]
  );

  const linkedNote = useMemo(
    () => (activeQuiz ? notes.find((n) => n.id === activeQuiz.noteId) ?? null : null),
    [notes, activeQuiz]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [finishedAttempt, setFinishedAttempt] = useState<QuizAttempt | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);

  // Tutor deeper explanation state
  const [tutorExplanations, setTutorExplanations] = useState<Record<number, string>>({});
  const [loadingExplain, setLoadingExplain] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  useEffect(() => {
    setCurrentIndex(0);
    setSelectedAnswers({});
    setCheckedQuestions({});
    setFinishedAttempt(null);
    setTutorExplanations({});
    setExplainError(null);
  }, [activeQuiz?.id]);

  // Keyboard shortcuts 1-4 for selecting answer
  useEffect(() => {
    if (!activeQuiz || finishedAttempt) return;
    const isChecked = Boolean(checkedQuestions[currentIndex]);
    if (isChecked) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        setSelectedAnswers((prev) => ({ ...prev, [currentIndex]: idx }));
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeQuiz, currentIndex, checkedQuestions, finishedAttempt]);

  if (quizzes.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-10">
          <HelpCircle className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="font-display text-2xl font-semibold text-slate-900 mb-2">
            No quizzes generated yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6 leading-relaxed">
            Select a note in your library and click Generate Quiz to test your recall with note-grounded questions.
          </p>
          <button
            type="button"
            onClick={onGoToNotes}
            className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Go to Notes
          </button>
        </div>
      </div>
    );
  }

  if (!activeQuiz) return null;

  const question = activeQuiz.questions[currentIndex];
  const selectedOption = selectedAnswers[currentIndex];
  const isChecked = Boolean(checkedQuestions[currentIndex]);
  const isLastQuestion = currentIndex === activeQuiz.questions.length - 1;

  function handleCheckAnswer() {
    if (selectedOption === undefined) return;
    setCheckedQuestions((prev) => ({ ...prev, [currentIndex]: true }));
  }

  async function handleNextOrFinish() {
    if (!activeQuiz) return;
    if (!isLastQuestion) {
      setCurrentIndex((prev) => prev + 1);
      setExplainError(null);
      return;
    }

    const total = activeQuiz.questions.length;
    const answersList = activeQuiz.questions.map((_, idx) => selectedAnswers[idx] ?? 0);
    let score = 0;
    const missedSet = new Set<string>();

    activeQuiz.questions.forEach((q, idx) => {
      if (answersList[idx] === q.correctIndex) {
        score += 1;
      } else {
        missedSet.add(q.topicTag);
      }
    });

    const percentage = Math.round((score / total) * 100);
    setSavingAttempt(true);
    try {
      const attempt = await onRecordAttempt({
        quizId: activeQuiz.id,
        quizTitle: activeQuiz.title,
        noteId: activeQuiz.noteId,
        score,
        totalQuestions: total,
        percentage,
        selectedAnswers: answersList,
        missedTopics: Array.from(missedSet),
      });
      setFinishedAttempt(attempt);
    } finally {
      setSavingAttempt(false);
    }
  }

  async function handleAskTutor() {
    if (!question || loadingExplain) return;
    setLoadingExplain(true);
    setExplainError(null);
    try {
      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          noteContent: linkedNote?.content ?? '',
          questionPrompt: question.prompt,
          selectedOption:
            selectedOption !== undefined ? question.options[selectedOption] : 'None',
          correctOption: question.options[question.correctIndex],
        }),
      });
      const raw = await res.text();
      let data: Record<string, unknown> = {};
      if (raw) {
        try {
          data = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          throw new Error(`Tutor endpoint unavailable (${res.status}).`);
        }
      }
      if (!res.ok) {
        throw new Error(
          typeof data.error === 'string' ? data.error : 'Could not load tutor explanation.'
        );
      }
      if (typeof data.explanation === 'string') {
        const text = data.explanation;
        setTutorExplanations((prev) => ({ ...prev, [currentIndex]: text }));
      }
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Unable to reach AI tutor.');
    } finally {
      setLoadingExplain(false);
    }
  }

  function handleRetake() {
    setCurrentIndex(0);
    setSelectedAnswers({});
    setCheckedQuestions({});
    setFinishedAttempt(null);
    setTutorExplanations({});
    setExplainError(null);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Saved Quizzes Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-sans text-sm font-semibold text-slate-900">Your Quizzes</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{quizzes.length}</span>
          </div>

          <ul className="divide-y divide-slate-100">
            {quizzes.map((quiz) => {
              const selected = quiz.id === activeQuiz.id;
              return (
                <li key={quiz.id} className="py-1.5">
                  <div
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-lg transition-colors ${
                      selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectQuiz(quiz.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p
                        className={`text-sm font-medium truncate ${
                          selected ? 'text-blue-700' : 'text-slate-900'
                        }`}
                      >
                        {quiz.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate capitalize">
                        <span>{quiz.difficulty}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{quiz.questionCount} Qs</span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteQuiz(quiz.id)}
                      title="Delete quiz"
                      aria-label={`Delete ${quiz.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Active Quiz Stage */}
        <section className="lg:col-span-8 xl:col-span-9">
          {finishedAttempt ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-10">
              <p className="text-xs font-medium text-slate-500 mb-2">
                Quiz Complete · {activeQuiz.noteTitle}
              </p>
              <h1 className="font-display text-3xl font-semibold text-slate-900 mb-6">
                {activeQuiz.title}
              </h1>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-6 border-y border-slate-200 mb-8">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Final Score</p>
                  <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {finishedAttempt.score} / {finishedAttempt.totalQuestions}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Accuracy</p>
                  <p className="font-mono text-3xl font-semibold text-blue-700 tabular-nums">
                    {finishedAttempt.percentage}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Status</p>
                  <p className="text-base font-semibold text-slate-900 mt-1.5 flex items-center gap-2">
                    {finishedAttempt.percentage >= 80 ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        Strong Mastery
                      </>
                    ) : (
                      <>
                        <HelpCircle className="w-5 h-5 text-amber-600 shrink-0" />
                        Review Recommended
                      </>
                    )}
                  </p>
                </div>
              </div>

              {finishedAttempt.missedTopics.length > 0 ? (
                <div className="mb-8">
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Concepts to Revisit in Your Notes
                  </p>
                  <p className="text-sm text-slate-800">
                    {finishedAttempt.missedTopics.join(' · ')}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-4 mb-8">
                  You answered every question accurately across all tested concepts.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  Retake Quiz
                </button>
                <button
                  type="button"
                  onClick={onGoToPlan}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Review Study Plan
                </button>
              </div>
            </div>
          ) : (
            question && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
                {/* Quiz Header Metadata */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">
                      <span>{activeQuiz.noteTitle}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="capitalize">{activeQuiz.difficulty}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{question.topicTag}</span>
                    </p>
                    <h1 className="text-base font-semibold text-slate-900">{activeQuiz.title}</h1>
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-600 tabular-nums">
                    Question {currentIndex + 1} of {activeQuiz.questions.length}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-8">
                  <div
                    className="h-full bg-blue-700 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        ((currentIndex + (isChecked ? 1 : 0)) / activeQuiz.questions.length) * 100
                      )}%`,
                    }}
                  />
                </div>

                {/* Question Prompt */}
                <h2 className="font-display text-xl sm:text-2xl font-medium text-slate-900 leading-snug mb-6">
                  {question.prompt}
                </h2>

                {/* Answer Choices */}
                <div className="space-y-3 mb-6">
                  {question.options.map((opt, idx) => {
                    const isSelected = selectedOption === idx;
                    const isCorrectOption = idx === question.correctIndex;

                    let stateClasses =
                      'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                    if (!isChecked && isSelected) {
                      stateClasses = 'border-blue-700 bg-blue-50/60 text-slate-900';
                    } else if (isChecked && isCorrectOption) {
                      stateClasses = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                    } else if (isChecked && isSelected && !isCorrectOption) {
                      stateClasses = 'border-red-400 bg-red-50 text-red-950';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isChecked}
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [currentIndex]: idx }))
                        }
                        className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${stateClasses}`}
                      >
                        <div className="flex items-start gap-3.5">
                          <span className="font-mono text-xs font-semibold text-slate-500 mt-0.5 shrink-0">
                            {OPTION_LETTERS[idx]}
                          </span>
                          <span className="text-sm sm:text-base leading-relaxed">{opt}</span>
                        </div>

                        {isChecked && isCorrectOption && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 shrink-0 mt-0.5">
                            <CheckCircle2 className="w-4 h-4" />
                            Correct
                          </span>
                        )}
                        {isChecked && isSelected && !isCorrectOption && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 shrink-0 mt-0.5">
                            <XCircle className="w-4 h-4" />
                            Incorrect
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation & Tutor Deep-Dive */}
                {isChecked && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-700">
                        Explanation from your notes
                      </span>
                      {!tutorExplanations[currentIndex] && (
                        <button
                          type="button"
                          onClick={handleAskTutor}
                          disabled={loadingExplain}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          {loadingExplain ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5" />
                          )}
                          Ask Tutor to Explain Further
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">{question.explanation}</p>

                    {explainError && (
                      <p className="text-xs text-red-700">{explainError}</p>
                    )}

                    {tutorExplanations[currentIndex] && (
                      <div className="pt-3 border-t border-slate-200">
                        <p className="text-xs font-semibold text-blue-700 mb-1">
                          Tutor Breakdown
                        </p>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                          {tutorExplanations[currentIndex]}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Action Footer */}
                <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    Press 1–4 to choose an option
                  </span>

                  <div className="ml-auto flex items-center gap-3">
                    {!isChecked ? (
                      <button
                        type="button"
                        onClick={handleCheckAnswer}
                        disabled={selectedOption === undefined}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Check Answer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleNextOrFinish}
                        disabled={savingAttempt}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {savingAttempt ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Saving Score...
                          </>
                        ) : isLastQuestion ? (
                          'Finish Quiz'
                        ) : (
                          <>
                            Next Question
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
};
