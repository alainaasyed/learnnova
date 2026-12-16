// Shared AI logic used by BOTH the local Express server (server.ts)
// and the Vercel serverless functions (api/*.ts). Keep all Gemini code here.
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

export interface AiResult {
  status: number;
  body: unknown;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({ apiKey });
}

function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function toAiError(error: unknown): AiResult {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 500,
      body: { error: 'AI service key is missing. Add GEMINI_API_KEY to your environment variables (.env locally, Vercel > Settings > Environment Variables when deployed).' },
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return { status: 403, body: { error: 'The GEMINI_API_KEY was rejected. Please check that the key is correct.' } };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return { status: 429, body: { error: 'AI request quota temporarily reached. Please wait a moment and try again.' } };
  }
  return { status: 500, body: { error: 'Unable to process AI request right now. Please try again.' } };
}

function asObject(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export async function generateStudyPlan(rawBody: unknown): Promise<AiResult> {
  try {
    const { noteTitle, subject, content, pace = 'balanced', customGoal } = asObject(rawBody);
    if (typeof content !== 'string' || content.trim().length < 20) {
      return { status: 400, body: { error: 'Please provide at least 20 characters of study notes.' } };
    }

    const safeTitle = clampString(noteTitle, 'Untitled Notes', 160);
    const safeSubject = clampString(subject, 'General Study', 80);
    const safeContent = content.trim().slice(0, 50000);
    const safePace = pace === 'intensive' || pace === 'deep' ? pace : 'balanced';
    const targetDays = safePace === 'intensive' ? 3 : safePace === 'balanced' ? 5 : 7;
    const goalHint =
      typeof customGoal === 'string' && customGoal.trim()
        ? `Learner goal: ${customGoal.trim().slice(0, 300)}`
        : 'Learner goal: Achieve strong conceptual mastery and exam readiness.';

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Create a structured ${targetDays}-day study plan strictly grounded in these learner notes.
Subject: ${safeSubject}
Note Title: ${safeTitle}
${goalHint}

Learner Notes:
"""
${safeContent}
"""`,
      config: {
        systemInstruction: `You are an expert academic tutor and curriculum designer.
Build a practical, concrete ${targetDays}-day study plan directly from the user's notes.
Every session must reference actual concepts, terms, or mechanisms found in the notes.
Include an active recall self-test prompt for each day. Keep text crisp and readable.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Clear study plan title under 120 characters.' },
            goal: { type: Type.STRING, description: 'Concise learning goal summary under 350 characters.' },
            totalMinutes: { type: Type.INTEGER, description: 'Total estimated minutes across all days.' },
            keyConcepts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 to 10 key concepts extracted from the notes.',
            },
            sessions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  focusTopic: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  tasks: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: '2 to 4 concrete study tasks for this session.',
                  },
                  activeRecallPrompt: {
                    type: Type.STRING,
                    description: 'One self-testing question the learner should answer from memory.',
                  },
                },
                required: ['dayNumber', 'title', 'focusTopic', 'durationMinutes', 'tasks', 'activeRecallPrompt'],
              },
            },
          },
          required: ['title', 'goal', 'totalMinutes', 'keyConcepts', 'sessions'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const rawSessions = Array.isArray(parsed.sessions) ? parsed.sessions.slice(0, 14) : [];
    if (rawSessions.length === 0) {
      return { status: 502, body: { error: 'The model returned an empty study plan. Please try again.' } };
    }

    const sessions = rawSessions.map((s: Record<string, unknown>, idx: number) => ({
      id: `day-${idx + 1}`,
      dayNumber:
        typeof s.dayNumber === 'number' && Number.isFinite(s.dayNumber)
          ? Math.max(1, Math.round(s.dayNumber))
          : idx + 1,
      title: clampString(s.title, `Day ${idx + 1} Study Session`, 140),
      focusTopic: clampString(s.focusTopic, safeSubject, 120),
      durationMinutes:
        typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
          ? Math.min(360, Math.max(10, Math.round(s.durationMinutes)))
          : 45,
      tasks:
        Array.isArray(s.tasks) && s.tasks.length > 0
          ? s.tasks.slice(0, 6).map((t: unknown) => clampString(t, 'Review core concepts from notes', 240))
          : ['Review and summarize core concepts from your notes'],
      activeRecallPrompt: clampString(
        s.activeRecallPrompt,
        'Close your notes and write out the main mechanism in your own words.',
        350
      ),
    }));

    const keyConcepts =
      Array.isArray(parsed.keyConcepts) && parsed.keyConcepts.length > 0
        ? parsed.keyConcepts.slice(0, 15).map((c: unknown) => clampString(c, safeSubject, 80))
        : [safeSubject];

    const computedMinutes = sessions.reduce(
      (acc: number, s: { durationMinutes: number }) => acc + s.durationMinutes,
      0
    );

    return {
      status: 200,
      body: {
        title: clampString(parsed.title, `${safeTitle} — Study Plan`, 160),
        goal: clampString(parsed.goal, `Master key ideas from ${safeTitle}.`, 500),
        pace: safePace,
        totalMinutes: Math.min(10000, Math.max(1, computedMinutes)),
        keyConcepts,
        sessions,
      },
    };
  } catch (error) {
    console.error('Error generating study plan:', error);
    return toAiError(error);
  }
}

export async function generateQuiz(rawBody: unknown): Promise<AiResult> {
  try {
    const {
      noteTitle,
      subject,
      content,
      questionCount = 5,
      difficulty = 'intermediate',
      focusTopic,
    } = asObject(rawBody);
    if (typeof content !== 'string' || content.trim().length < 20) {
      return { status: 400, body: { error: 'Please provide at least 20 characters of study notes.' } };
    }

    const safeTitle = clampString(noteTitle, 'Untitled Notes', 160);
    const safeSubject = clampString(subject, 'General Study', 80);
    const safeContent = content.trim().slice(0, 50000);
    const safeCount =
      typeof questionCount === 'number' ? Math.min(15, Math.max(3, Math.round(questionCount))) : 5;
    const safeDifficulty =
      difficulty === 'foundational' || difficulty === 'exam-ready' ? difficulty : 'intermediate';
    const focusClause =
      typeof focusTopic === 'string' && focusTopic.trim()
        ? `Prioritize testing the concept: "${focusTopic.trim().slice(0, 120)}".`
        : '';

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Generate a ${safeCount}-question multiple-choice quiz at the "${safeDifficulty}" difficulty level based strictly on these notes.
Subject: ${safeSubject}
Note Title: ${safeTitle}
${focusClause}

Learner Notes:
"""
${safeContent}
"""`,
      config: {
        systemInstruction: `You are an expert educator creating fair, diagnostic multiple-choice assessments.
Each question must have exactly 4 plausible options, 1 unambiguously correct answer (correctIndex 0-3), a concise explanation grounded in the notes, and a short 1-3 word topicTag.
Avoid trick wording; test genuine understanding, application, or recall of the notes.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Concise quiz title under 120 characters.' },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Exactly 4 answer choices.',
                  },
                  correctIndex: { type: Type.INTEGER, description: 'Zero-based index (0 to 3).' },
                  explanation: { type: Type.STRING },
                  topicTag: { type: Type.STRING },
                },
                required: ['prompt', 'options', 'correctIndex', 'explanation', 'topicTag'],
              },
            },
          },
          required: ['title', 'questions'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 20) : [];
    if (rawQuestions.length === 0) {
      return { status: 502, body: { error: 'The model could not generate quiz questions from those notes.' } };
    }

    const questions = rawQuestions.map((q: Record<string, unknown>, idx: number) => {
      const rawOpts: unknown[] = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
      while (rawOpts.length < 4) {
        rawOpts.push(`Option ${rawOpts.length + 1}`);
      }
      const options = rawOpts.map((o) => clampString(o, 'Option', 220));
      const rawCorrect = typeof q.correctIndex === 'number' ? Math.round(q.correctIndex) : 0;
      const correctIndex = Math.min(3, Math.max(0, rawCorrect));

      return {
        id: `q-${idx + 1}`,
        prompt: clampString(q.prompt, 'Review this concept from your notes.', 400),
        options,
        correctIndex,
        explanation: clampString(q.explanation, 'Refer back to the core mechanism in your notes.', 500),
        topicTag: clampString(q.topicTag, safeSubject, 50),
      };
    });

    return {
      status: 200,
      body: {
        title: clampString(parsed.title, `${safeTitle} — Practice Quiz`, 160),
        difficulty: safeDifficulty,
        questionCount: questions.length,
        questions,
      },
    };
  } catch (error) {
    console.error('Error generating quiz:', error);
    return toAiError(error);
  }
}

export async function explainAnswer(rawBody: unknown): Promise<AiResult> {
  try {
    const { noteContent, questionPrompt, selectedOption, correctOption, followUp } = asObject(rawBody);
    if (typeof questionPrompt !== 'string' || !questionPrompt.trim()) {
      return { status: 400, body: { error: 'Missing question context for explanation.' } };
    }

    const safeNotes = typeof noteContent === 'string' ? noteContent.trim().slice(0, 20000) : '';
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `A student is reviewing a quiz question based on their notes.
Question: ${clampString(questionPrompt, '', 400)}
Student selected: ${clampString(selectedOption, 'No selection', 220)}
Correct answer: ${clampString(correctOption, '', 220)}
${followUp ? `Student follow-up question: ${clampString(followUp, '', 300)}` : ''}

Reference Notes:
"""
${safeNotes}
"""

Provide a clear, encouraging 3-5 sentence explanation directly clarifying why the correct answer is right (and if applicable, why the selected distractor is inaccurate), anchored in the notes.`,
      config: {
        systemInstruction:
          'You are LearnMate AI, a patient and precise academic tutor. Be concise, clear, and avoid fluff.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    return {
      status: 200,
      body: { explanation: (response.text ?? 'Review this concept in your notes for full details.').trim() },
    };
  } catch (error) {
    console.error('Error explaining concept:', error);
    return toAiError(error);
  }
}
