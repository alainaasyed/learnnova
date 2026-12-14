import React from 'react';
import { BookOpen, Calendar, CheckCircle2, TrendingUp } from 'lucide-react';
import type { QuizAttempt, StudyNote, StudyPlan } from '../types/learning';

interface ProgressViewProps {
  notes: StudyNote[];
  plans: StudyPlan[];
  attempts: QuizAttempt[];
  onOpenPlan: (planId: string) => void;
  onGoToNotes: () => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  notes,
  plans,
  attempts,
  onOpenPlan,
  onGoToNotes,
}) => {
  const totalSessions = plans.reduce((acc, p) => acc + p.sessions.length, 0);
  const completedSessions = plans.reduce((acc, p) => acc + p.completedSessionIds.length, 0);
  const avgScore =
    attempts.length > 0
      ? Math.round(attempts.reduce((acc, a) => acc + a.percentage, 0) / attempts.length)
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold text-slate-900 mb-1">
          Learning Progress
        </h1>
        <p className="text-sm text-slate-600">
          Your saved notes, completed study sessions, and recorded quiz performance.
        </p>
      </div>

      {/* 4-Column Quantitative Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Saved Notes</span>
            <BookOpen className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {notes.length}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Study Sessions Done</span>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {completedSessions}
            <span className="text-lg text-slate-400 font-normal"> / {totalSessions}</span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Quizzes Completed</span>
            <CheckCircle2 className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {attempts.length}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span>Average Quiz Score</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-3xl font-semibold text-blue-700 tabular-nums">
            {avgScore !== null ? `${avgScore}%` : '—'}
          </p>
        </div>
      </div>

      {/* Study Plan Completion Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-sans text-base font-semibold text-slate-900 mb-4">
          Active Study Plans
        </h2>

        {plans.length === 0 ? (
          <div className="py-6 text-sm text-slate-500 flex flex-wrap items-center justify-between gap-4">
            <span>No study plans yet. Generate one from any saved note.</span>
            <button
              type="button"
              onClick={onGoToNotes}
              className="text-blue-700 font-medium hover:underline whitespace-nowrap shrink-0"
            >
              Open Notes
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {plans.map((plan) => {
              const done = plan.completedSessionIds.length;
              const total = plan.sessions.length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <div
                  key={plan.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenPlan(plan.id)}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left truncate block"
                    >
                      {plan.title}
                    </button>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span>{plan.noteTitle}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {done} of {total} sessions
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-4 sm:w-56 shrink-0">
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-medium text-slate-700 tabular-nums w-10 text-right">
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quiz Attempt History Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-sans text-base font-semibold text-slate-900 mb-4">
          Quiz History
        </h2>

        {attempts.length === 0 ? (
          <p className="py-6 text-sm text-slate-500">
            Complete a practice quiz to see your score history and concepts to revisit.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 pr-4">Quiz</th>
                  <th className="py-3 px-4">Score</th>
                  <th className="py-3 px-4">Accuracy</th>
                  <th className="py-3 px-4">Topics to Review</th>
                  <th className="py-3 pl-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {attempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td className="py-3.5 pr-4 font-medium text-slate-900">
                      {attempt.quizTitle}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                      {attempt.score}/{attempt.totalQuestions}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums font-medium text-slate-900">
                      {attempt.percentage}%
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 text-xs">
                      {attempt.missedTopics.length > 0
                        ? attempt.missedTopics.join(' · ')
                        : 'All concepts mastered'}
                    </td>
                    <td className="py-3.5 pl-4 text-right text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                      {attempt.completedAt.toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
