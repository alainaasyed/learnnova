export type WorkspaceTab = 'notes' | 'study-plan' | 'quizzes' | 'progress';

export type StudyPace = 'intensive' | 'balanced' | 'deep';
export type QuizDifficulty = 'foundational' | 'intermediate' | 'exam-ready';

export interface StudyNote {
  id: string;
  userId: string;
  title: string;
  subject: string;
  content: string;
  wordCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface StudySession {
  id: string;
  dayNumber: number;
  title: string;
  focusTopic: string;
  durationMinutes: number;
  tasks: string[];
  activeRecallPrompt: string;
}

export interface StudyPlan {
  id: string;
  userId: string;
  noteId: string;
  noteTitle: string;
  title: string;
  goal: string;
  pace: StudyPace;
  totalMinutes: number;
  keyConcepts: string[];
  sessions: StudySession[];
  completedSessionIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topicTag: string;
}

export interface Quiz {
  id: string;
  userId: string;
  noteId: string;
  noteTitle: string;
  title: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  questions: QuizQuestion[];
  createdAt: Date;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  quizTitle: string;
  noteId: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  selectedAnswers: number[];
  missedTopics: string[];
  completedAt: Date;
}
