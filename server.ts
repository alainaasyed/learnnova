import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function extractGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 500,
      message: 'AI service key is missing. Check Settings > Secrets for GEMINI_API_KEY.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'The configured API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI request quota temporarily reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: 'Unable to process AI request right now. Please try again.',
  };
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/ai/study-plan', async (req: Request, res: Response) => {
  try {
    const { noteTitle, subject, content, pace = 'balanced', customGoal } = req.body ?? {};
    if (typeof content !== 'string' || content.trim().length < 20) {
      res.status(400).json({ error: 'Please provide at least 20 characters of study notes.' });
      return;
    }

    const safeTitle = clampString(noteTitle, 'Untitled Notes', 160);
    const safeSubject = clampString(subject, 'General Study', 80);
    const safeContent = content.trim().slice(0, 50000);
    const safePace = pace === 'intensive' || pace === 'deep' ? pace : 'balanced';
    const targetDays = safePace === 'intensive' ? 3 : safePace === 'balanced' ? 5 : 7;
    const goalHint = typeof customGoal === 'string' && customGoal.trim()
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
      res.status(502).json({ error: 'The model returned an empty study plan. Please try again.' });
      return;
    }

    const sessions = rawSessions.map((s: Record<string, unknown>, idx: number) => ({
      id: `day-${idx + 1}`,
      dayNumber: typeof s.dayNumber === 'number' && Number.isFinite(s.dayNumber) ? Math.max(1, Math.round(s.dayNumber)) : idx + 1,
      title: clampString(s.title, `Day ${idx + 1} Study Session`, 140),
      focusTopic: clampString(s.focusTopic, safeSubject, 120),
      durationMinutes:
        typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes)
          ? Math.min(360, Math.max(10, Math.round(s.durationMinutes)))
          : 45,
      tasks: Array.isArray(s.tasks) && s.tasks.length > 0
        ? s.tasks.slice(0, 6).map((t) => clampString(t, 'Review core concepts from notes', 240))
        : ['Review and summarize core concepts from your notes'],
      activeRecallPrompt: clampString(
        s.activeRecallPrompt,
        'Close your notes and write out the main mechanism in your own words.',
        350
      ),
    }));

    const keyConcepts = Array.isArray(parsed.keyConcepts) && parsed.keyConcepts.length > 0
      ? parsed.keyConcepts.slice(0, 15).map((c: unknown) => clampString(c, safeSubject, 80))
      : [safeSubject];

    const computedMinutes = sessions.reduce((acc: number, s: { durationMinutes: number }) => acc + s.durationMinutes, 0);

    res.json({
      title: clampString(parsed.title, `${safeTitle} — Study Plan`, 160),
      goal: clampString(parsed.goal, `Master key ideas from ${safeTitle}.`, 500),
      pace: safePace,
      totalMinutes: Math.min(10000, Math.max(1, computedMinutes)),
      keyConcepts,
      sessions,
    });
  } catch (error) {
    console.error('Error generating study plan:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

app.post('/api/ai/quiz', async (req: Request, res: Response) => {
  try {
    const { noteTitle, subject, content, questionCount = 5, difficulty = 'intermediate', focusTopic } = req.body ?? {};
    if (typeof content !== 'string' || content.trim().length < 20) {
      res.status(400).json({ error: 'Please provide at least 20 characters of study notes.' });
      return;
    }

    const safeTitle = clampString(noteTitle, 'Untitled Notes', 160);
    const safeSubject = clampString(subject, 'General Study', 80);
    const safeContent = content.trim().slice(0, 50000);
    const safeCount = typeof questionCount === 'number' ? Math.min(15, Math.max(3, Math.round(questionCount))) : 5;
    const safeDifficulty =
      difficulty === 'foundational' || difficulty === 'exam-ready' ? difficulty : 'intermediate';
    const focusClause = typeof focusTopic === 'string' && focusTopic.trim()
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
      res.status(502).json({ error: 'The model could not generate quiz questions from those notes.' });
      return;
    }

    const questions = rawQuestions.map((q: Record<string, unknown>, idx: number) => {
      const rawOpts = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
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

    res.json({
      title: clampString(parsed.title, `${safeTitle} — Practice Quiz`, 160),
      difficulty: safeDifficulty,
      questionCount: questions.length,
      questions,
    });
  } catch (error) {
    console.error('Error generating quiz:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

app.post('/api/ai/explain', async (req: Request, res: Response) => {
  try {
    const { noteContent, questionPrompt, selectedOption, correctOption, followUp } = req.body ?? {};
    if (typeof questionPrompt !== 'string' || !questionPrompt.trim()) {
      res.status(400).json({ error: 'Missing question context for explanation.' });
      return;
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
        systemInstruction: 'You are LearnMate AI, a patient and precise academic tutor. Be concise, clear, and avoid fluff.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({
      explanation: (response.text ?? 'Review this concept in your notes for full details.').trim(),
    });
  } catch (error) {
    console.error('Error explaining concept:', error);
    const err = extractGeminiError(error);
    res.status(err.status).json({ error: err.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LearnMate AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
