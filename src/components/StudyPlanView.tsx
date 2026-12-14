import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  HelpCircle,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { StudyNote, StudyPlan } from '../types/learning';

interface StudyPlanViewProps {
  plans: StudyPlan[];
  notes: StudyNote[];
  activePlanId: string | null;
  onSelectPlan: (planId: string) => void;
  onToggleSession: (planId: string, sessionId: string) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onQuizTopic: (note: StudyNote, focusTopic: string) => Promise<void>;
  onGoToNotes: () => void;
  generatingTopicQuiz: string | null;
  actionError: string | null;
}

const PACE_LABELS: Record<StudyPlan['pace'], string> = {
  intensive: '3-Day Intensive',
  balanced: '5-Day Balanced',
  deep: '7-Day Deep Mastery',
};

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({
  plans,
  notes,
  activePlanId,
  onSelectPlan,
  onToggleSession,
  onDeletePlan,
  onQuizTopic,
  onGoToNotes,
  generatingTopicQuiz,
  actionError,
}) => {
  const [updatingSession, setUpdatingSession] = useState<string | null>(null);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const linkedNote = useMemo(
    () => (activePlan ? notes.find((n) => n.id === activePlan.noteId) ?? null : null),
    [notes, activePlan]
  );

  if (plans.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-slate-200 rounded-xl p-10">
          <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="font-display text-2xl font-semibold text-slate-900 mb-2">
            No study plans created yet
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6 leading-relaxed">
            Open any note in your library and choose Generate Study Plan to build a structured day-by-day curriculum.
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

  if (!activePlan) return null;

  const completedCount = activePlan.completedSessionIds.length;
  const totalSessions = activePlan.sessions.length;
  const progressPct = totalSessions > 0 ? Math.round((completedCount / totalSessions) * 100) : 0;

  async function handleToggle(sessionId: string) {
    if (!activePlan) return;
    setUpdatingSession(sessionId);
    try {
      await onToggleSession(activePlan.id, sessionId);
    } finally {
      setUpdatingSession(null);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Saved Study Plans Sidebar */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-sans text-sm font-semibold text-slate-900">Study Plans</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{plans.length}</span>
          </div>

          <ul className="divide-y divide-slate-100">
            {plans.map((plan) => {
              const selected = plan.id === activePlan.id;
              const done = plan.completedSessionIds.length;
              const total = plan.sessions.length;
              return (
                <li key={plan.id} className="py-1.5">
                  <div
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-lg transition-colors ${
                      selected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPlan(plan.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p
                        className={`text-sm font-medium truncate ${
                          selected ? 'text-blue-700' : 'text-slate-900'
                        }`}
                      >
                        {plan.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        <span>{plan.noteTitle}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {done}/{total} days
                        </span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlan(plan.id)}
                      title="Delete study plan"
                      aria-label={`Delete ${plan.title}`}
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

        {/* Active Study Plan Details */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{PACE_LABELS[activePlan.pace]}</span>
                <span aria-hidden="true">·</span>
                <span>Source: {activePlan.noteTitle}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activePlan.totalMinutes} min total</span>
              </div>
              <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                {completedCount} of {totalSessions} sessions complete ({progressPct}%)
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 [text-wrap:balance] mb-3">
              {activePlan.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-6">
              {activePlan.goal}
            </p>

            {/* Progress Bar */}
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-6">
              <div
                className="h-full bg-blue-700 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Key Concepts (clean unboxed typographic list) */}
            <div className="pt-5 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-500 mb-2">Key Concepts Covered</p>
              <p className="text-sm text-slate-800 leading-relaxed">
                {activePlan.keyConcepts.join(' · ')}
              </p>
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
            >
              {actionError}
            </div>
          )}

          {/* Day-by-Day Sessions */}
          <div className="space-y-4">
            {activePlan.sessions.map((session) => {
              const isCompleted = activePlan.completedSessionIds.includes(session.id);
              const isToggling = updatingSession === session.id;
              const isQuizzing = generatingTopicQuiz === session.id;

              return (
                <article
                  key={session.id}
                  className={`bg-white border rounded-xl p-6 transition-colors ${
                    isCompleted ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                        <span className="font-mono font-medium text-slate-700 tabular-nums">
                          Day {String(session.dayNumber).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{session.focusTopic}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{session.durationMinutes} min</span>
                      </div>
                      <h3 className="text-lg font-semibold text-slate-900">{session.title}</h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggle(session.id)}
                      disabled={isToggling}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        isCompleted
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isToggling ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-400" />
                      )}
                      {isCompleted ? 'Completed' : 'Mark complete'}
                    </button>
                  </div>

                  <ul className="space-y-2 mb-5 text-sm text-slate-700">
                    {session.tasks.map((task, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="leading-relaxed">{task}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500 mb-1">
                        Active Recall Check
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {session.activeRecallPrompt}
                      </p>
                    </div>

                    {linkedNote && (
                      <button
                        type="button"
                        onClick={() => onQuizTopic(linkedNote, session.focusTopic)}
                        disabled={Boolean(generatingTopicQuiz)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {isQuizzing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <HelpCircle className="w-3.5 h-3.5" />
                        )}
                        Quiz this topic
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
