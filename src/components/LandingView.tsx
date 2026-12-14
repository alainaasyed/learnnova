import React, { useState } from 'react';
import { ArrowRight, BookOpen, Calendar, CheckSquare, TrendingUp } from 'lucide-react';

interface LandingViewProps {
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}

const ImageWithFallback: React.FC<ImageWithFallbackProps> = ({
  src,
  alt,
  fallbackTitle,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-slate-100 border border-slate-200 flex flex-col items-center justify-center p-8 text-center ${className}`}
      >
        <BookOpen className="w-8 h-8 text-slate-400 mb-3" />
        <p className="text-sm font-medium text-slate-700">{fallbackTitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const LandingView: React.FC<LandingViewProps> = ({
  onSignIn,
  signingIn,
  authError,
}) => {
  return (
    <main className="bg-slate-50">
      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-blue-700 mb-4">
              Personal Learning Assistant
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance] mb-6">
              Turn your study notes into structured mastery.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
              Capture or upload your lecture notes, generate day-by-day study schedules tailored to your timeline, and practice with diagnostic quizzes anchored directly in your material.
            </p>

            {authError && (
              <div
                role="alert"
                className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800"
              >
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 mb-8">
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700"
              >
                {signingIn ? 'Connecting your workspace...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#workflow"
                className="inline-flex items-center px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                See how it works
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Markdown & plain-text notes</span>
              <span aria-hidden="true">·</span>
              <span>3 to 7-day study plans</span>
              <span aria-hidden="true">·</span>
              <span>Synced personal library</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-white">
              <ImageWithFallback
                src="/src/assets/images/hero_study_atelier_1797268314306.jpg"
                alt="Sunlit study desk with an open notebook containing diagrams and a fountain pen"
                fallbackTitle="Study Notes Workspace"
                className="w-full h-full lg:h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 4-column workflow strip below hero */}
        <div
          id="workflow"
          className="mt-16 pt-12 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
        >
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-2">
              <BookOpen className="w-4 h-4 text-blue-700 shrink-0" />
              <span>01. Organize Notes</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Write directly in the studio or import lecture transcripts and markdown files by subject.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-2">
              <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
              <span>02. Build Study Plans</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Choose an intensive, balanced, or deep pace to break notes into daily focus blocks and recall prompts.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-2">
              <CheckSquare className="w-4 h-4 text-blue-700 shrink-0" />
              <span>03. Practice Quizzes</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Test comprehension with targeted multiple-choice questions and instant note-grounded explanations.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base mb-2">
              <TrendingUp className="w-4 h-4 text-blue-700 shrink-0" />
              <span>04. Review Weak Spots</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Track session completion and quiz scores across subjects to see exactly which concepts need another pass.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Editorial Sections */}
      <section className="bg-white border-t border-slate-200 py-16 lg:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20">
          <div
            id="study-plans"
            className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch"
          >
            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
              <ImageWithFallback
                src="/src/assets/images/concept_study_plan_1797268314677.jpg"
                alt="Stepped archival blocks and indexed cards representing structured daily study plans"
                fallbackTitle="Custom Study Curriculum"
                className="w-full h-full lg:h-full object-cover"
              />
            </div>
            <div className="lg:col-span-6 flex flex-col justify-center lg:pl-6">
              <p className="text-xs font-medium text-slate-500 mb-2">
                Curriculum Design · Adaptive Pacing
              </p>
              <h2 className="font-display text-3xl font-semibold text-slate-900 [text-wrap:balance] mb-4">
                Study plans shaped around what you actually wrote
              </h2>
              <p className="text-base text-slate-600 leading-relaxed mb-6">
                Instead of generic checklists, LearnMate AI extracts the key concepts from your notes and distributes them across realistic daily sessions—each paired with concrete tasks and an active recall prompt.
              </p>
              <div className="text-sm text-slate-700 space-y-2 border-t border-slate-200 pt-5">
                <p>3-Day Intensive, 5-Day Balanced, or 7-Day Deep pacing options</p>
                <p>Interactive session completion tracking saved to your library</p>
                <p>One-click topic quizzes launched directly from any study day</p>
              </div>
            </div>
          </div>

          <div
            id="quizzes"
            className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch"
          >
            <div className="lg:col-span-6 flex flex-col justify-center lg:pr-6 order-2 lg:order-1">
              <p className="text-xs font-medium text-slate-500 mb-2">
                Active Recall · Diagnostic Feedback
              </p>
              <h2 className="font-display text-3xl font-semibold text-slate-900 [text-wrap:balance] mb-4">
                Practice quizzes that explain the why behind every answer
              </h2>
              <p className="text-base text-slate-600 leading-relaxed mb-6">
                Generate 5 to 15-question quizzes at foundational, intermediate, or exam-ready difficulty. Every missed question surfaces a clear explanation and lets you ask for deeper clarification on the spot.
              </p>
              <div className="text-sm text-slate-700 space-y-2 border-t border-slate-200 pt-5">
                <p>Keyboard-friendly quiz runner with instant answer verification</p>
                <p>On-demand tutor follow-up explanations grounded in your notes</p>
                <p>Automatic missed-topic summaries saved to your progress log</p>
              </div>
            </div>
            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 order-1 lg:order-2">
              <ImageWithFallback
                src="/src/assets/images/concept_active_recall_1797268315967.jpg"
                alt="Optical glass prism refracting light onto grid paper representing conceptual clarity"
                fallbackTitle="Diagnostic Quizzes"
                className="w-full h-full lg:h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA & Quiet Footer */}
      <section id="start" className="bg-slate-50 border-t border-slate-200 py-16">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="font-display text-3xl font-semibold text-slate-900 [text-wrap:balance] mb-4">
            Ready to organize your next study session?
          </h2>
          <p className="text-base text-slate-600 mb-8">
            Sign in with Google to save your notes, study schedules, and quiz history in one personal workspace.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {signingIn ? 'Connecting...' : 'Sign in with Google'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      <footer className="bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>LearnMate AI · Personal Study Studio</span>
          <span>Notes, Study Plans & Practice Quizzes</span>
        </div>
      </footer>
    </main>
  );
};
