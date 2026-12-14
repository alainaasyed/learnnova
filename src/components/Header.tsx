import React from 'react';
import { Plus } from 'lucide-react';
import type { WorkspaceTab } from '../types/learning';

interface HeaderProps {
  isAuthenticated: boolean;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onNewNote: () => void;
  onSignIn: () => void;
  signingIn?: boolean;
}

const AUTH_NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'notes', label: 'Notes' },
  { id: 'study-plan', label: 'Study Plan' },
  { id: 'quizzes', label: 'Quizzes' },
  { id: 'progress', label: 'Progress' },
];

const PUBLIC_NAV_ITEMS: Array<{ href: string; label: string }> = [
  { href: '#workflow', label: 'Workflow' },
  { href: '#study-plans', label: 'Study Plans' },
  { href: '#quizzes', label: 'Quizzes' },
  { href: '#start', label: 'Get Started' },
];

export const Header: React.FC<HeaderProps> = ({
  isAuthenticated,
  activeTab,
  onSelectTab,
  onNewNote,
  onSignIn,
  signingIn = false,
}) => {
  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => isAuthenticated && onSelectTab('notes')}
          className="font-display text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md"
        >
          LearnMate AI
        </button>

        {/* Zone 2: 4 single-line text nav links */}
        {isAuthenticated ? (
          <nav
            aria-label="Workspace navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {AUTH_NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                    active
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        ) : (
          <nav
            aria-label="Landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {PUBLIC_NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="py-1.5 border-b-2 border-transparent hover:text-slate-900 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onNewNote}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700"
            >
              <Plus className="w-4 h-4" />
              New Note
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700"
            >
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </div>

      {/* Mobile workspace navigation */}
      {isAuthenticated && (
        <nav
          aria-label="Mobile workspace navigation"
          className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto"
        >
          {AUTH_NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
};
